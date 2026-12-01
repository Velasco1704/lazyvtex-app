import { saveConfig } from '../../app/config.js';
import { schedule } from '../../app/scheduler.js';
import type { Env, FolderPlace, Job, Project, WorktreeRef } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import type { DirEntry } from '../../platform/desktop.js';
import { bridge } from '../../platform/desktop.js';
import { listDirs, readText } from '../../platform/fs.js';
import { P, parentDir, resolvePath, win } from '../../platform/paths.js';
import { toast } from '../../ui/toast.js';
import { parseManifest } from './domain/manifest.js';
import type { GitRoot, RegisteredWorktree, ScanEntry, WorktreeProject } from './types.js';

export async function loadPlaces(): Promise<FolderPlace[]> {
  const places: FolderPlace[] = [{ label: 'Home', path: S.home }];
  const add = async (root: string, tag: boolean): Promise<void> => {
    for (const name of await listDirs(root, new Set()).catch((): string[] => []))
      places.push({ label: name, path: P(root, name), disk: tag });
  };
  if (S.platform === 'darwin') await add('/Volumes', true);
  else if (!win()) {
    await add(P('/media', S.home.split('/').pop()), true);
    await add('/mnt', true);
    await add('/run/media/' + S.home.split('/').pop(), true);
  }
  return places;
}
export async function scanFolder(
  root: string,
  picked: Readonly<Record<string, string>> = {},
  maxDepth = 3,
  maxDirs = 600,
): Promise<Project[]> {
  const found: Project[] = [];
  let visited = 0;
  const queue: ScanEntry[] = [{ dir: root, depth: 0 }];
  let next: ScanEntry | undefined;
  while (visited < maxDirs && (next = queue.shift())) {
    const { dir, depth } = next;
    visited++;
    const app = await projectAt(root, dir);
    if (app) {
      found.push(app);
      continue;
    }
    if (depth >= maxDepth) continue;
    for (const name of await listDirs(dir).catch((): string[] => []))
      queue.push({ dir: P(dir, name), depth: depth + 1 });
  }
  return groupWorktrees(root, found, picked);
}
const relTo = (root: string, dir: string): string =>
  dir === root
    ? ''
    : dir.startsWith(root) && /^[\\/]/.test(dir.slice(root.length))
      ? dir.slice(root.length).replace(/^[\\/]+/, '')
      : dir;
async function projectAt(root: string, dir: string): Promise<Project | null> {
  const text = await readText(P(dir, 'manifest.json'));
  const manifest = text ? parseManifest(text) : null;
  if (!manifest) return null;
  return { dir, rel: relTo(root, dir), ...manifest, id: manifest.vendor + '.' + manifest.name, worktrees: [] };
}
async function gitRootOf(dir: string, cache: Map<string, GitRoot>): Promise<GitRoot | null> {
  let d: string | null = dir;
  for (let i = 0; i < 5 && d; i++) {
    const hit = cache.get(d);
    if (hit) return hit;
    const text = await readText(P(d, '.git'));
    let info: GitRoot | null = null;
    if (text && /^gitdir:/.test(text.trim())) {
      const gitdir = resolvePath(d, text.trim().slice(7).trim());
      const m = /^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(gitdir);
      info = m ? { worktree: true, root: d, mainRoot: m[1] ?? '', gitdir } : { worktree: false, root: d };
    } else if (
      text !== null ||
      (await bridge()
        .fs.exists(P(d, '.git'))
        .catch(() => false))
    )
      info = { worktree: false, root: d };
    if (info) {
      cache.set(d, info);
      return info;
    }
    d = parentDir(d);
  }
  return null;
}
const branchOf = async (gitdir: string, fallback: string): Promise<string> => {
  const head = await readText(P(gitdir, 'HEAD'));
  const ref = head && /ref:\s*refs\/heads\/(.+)/.exec(head);
  return ref ? (ref[1] ?? '').trim() : fallback;
};
const lastPart = (path: string): string => path.split(/[\\/]/).pop() ?? '';
async function registeredWorktrees(repo: string): Promise<RegisteredWorktree[]> {
  const base = P(repo, '.git', 'worktrees');
  const entries = await bridge()
    .fs.readdir(base)
    .catch((): DirEntry[] => []);
  const out: RegisteredWorktree[] = [];
  for (const e of entries.filter((x) => x.isDirectory).sort((a, b) => a.name.localeCompare(b.name))) {
    const pointer = await readText(P(base, e.name, 'gitdir'));
    const root = pointer ? parentDir(resolvePath(P(base, e.name), pointer.trim())) : null;
    if (root) out.push({ name: e.name, root, gitdir: P(base, e.name) });
  }
  return out;
}
const isWorktree = (p: Project): p is WorktreeProject => !!p.wt;
const refOf = (p: Project, branch: string): WorktreeRef => ({ dir: p.dir, rel: p.rel, branch, version: p.version });
async function groupWorktrees(
  root: string,
  found: Project[],
  picked: Readonly<Record<string, string>>,
): Promise<Project[]> {
  const cache = new Map<string, GitRoot>();
  const repoOf = new Map<Project, GitRoot>();
  for (const p of found) {
    p.worktrees = [];
    const g = await gitRootOf(p.dir, cache).catch(() => null);
    if (g) repoOf.set(p, g);
    if (!g || !g.worktree) continue;
    const mainDir = P(g.mainRoot, p.dir.slice(g.root.length));
    p.wt = {
      branch: await branchOf(g.gitdir, lastPart(g.root)),
      mainDir,
      mainReal: await bridge()
        .fs.realpath(mainDir)
        .catch(() => mainDir),
    };
  }
  const originals = found.filter((p) => !p.wt);
  for (const o of originals) {
    const g = repoOf.get(o);
    if (!g || g.worktree) continue;
    o.repo = g.root;
    const inRepo = o.dir.slice(g.root.length);
    for (const w of await registeredWorktrees(g.root)) {
      const dir = P(w.root, inRepo);
      if (found.some((p) => p.dir === dir)) continue;
      const copy = await projectAt(root, dir);
      if (copy)
        found.push({ ...copy, wt: { branch: await branchOf(w.gitdir, w.name), mainDir: o.dir, mainReal: o.dir } });
    }
  }
  const copies = new Map<Project, WorktreeProject[]>(),
    loose: Project[] = [];
  for (const p of found.filter(isWorktree)) {
    const host =
      originals.find((o) => o.dir === p.wt.mainDir || o.dir === p.wt.mainReal) || originals.find((o) => o.id === p.id);
    if (host) copies.set(host, [...(copies.get(host) ?? []), p]);
    else loose.push(p);
  }
  const out: { readonly at: string; readonly p: Project }[] = loose.map((p) => ({ at: p.rel, p }));
  for (const o of originals) {
    const mine = copies.get(o) ?? [],
      on = mine.find((c) => c.dir === picked[o.dir]);
    const others = mine.filter((c) => c !== on).map((c) => refOf(c, c.wt.branch));
    if (!on) {
      o.worktrees = others;
      out.push({ at: o.rel, p: o });
      continue;
    }
    const main: WorktreeRef = {
      ...refOf(o, o.repo ? await branchOf(P(o.repo, '.git'), 'main') : 'main'),
      main: true,
    };
    out.push({ at: o.rel, p: { ...on, home: o.dir, repo: o.repo, worktrees: [main, ...others] } });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.p);
}
const homeOf = (p: Project): string => p.home ?? p.dir;
async function copySignature(projects: readonly Project[]): Promise<string> {
  const parts: string[] = [];
  for (const p of projects) {
    if (!p.repo) continue;
    const home = homeOf(p),
      inRepo = home.slice(p.repo.length);
    for (const w of await registeredWorktrees(p.repo)) {
      const there = await bridge()
        .fs.exists(P(w.root, inRepo, 'manifest.json'))
        .catch(() => false);
      if (there) parts.push(home + '>' + w.root);
    }
  }
  return parts.join('\n');
}
export async function copiesChanged(env: Env): Promise<boolean> {
  const r = rt(env);
  if (!env.folder || !r.projects || r.scanning || r.copySig === undefined) return false;
  const gen = r.scanGen,
    now = await copySignature(r.projects);
  return gen === r.scanGen && now !== r.copySig;
}
function dropLostCopies(env: Env, found: readonly Project[]): void {
  const copies = env.copies;
  if (!copies) return;
  const lost = Object.keys(copies).filter((home) => !found.some((p) => p.dir === copies[home]));
  if (!lost.length) return;
  env.copies = Object.fromEntries(Object.entries(copies).filter(([home]) => !lost.includes(home)));
  saveConfig();
  for (const home of lost) {
    const app = found.find((p) => p.dir === home);
    toast('The worktree of ' + (app ? app.name : lastPart(home)) + ' is gone, so it is back on its main copy');
  }
}
export async function scanProjects(env: Env, quiet = false): Promise<void> {
  const r = rt(env);
  if (!env.folder) {
    r.projects = null;
    return;
  }
  const gen = ++r.scanGen;
  if (!quiet) {
    r.scanning = true;
    schedule();
  }
  const found = await scanFolder(env.folder, env.copies ?? {}).catch((): Project[] => []);
  const sig = await copySignature(found).catch(() => '');
  if (gen !== r.scanGen) return;
  r.scanning = false;
  dropLostCopies(env, found);
  r.projects = found;
  r.copySig = sig;
  if (!found.some((p) => p.dir === r.selProject)) r.selProject = found[0] ? found[0].dir : null;
  schedule();
}
export async function workOnCopy(env: Env, p: Project, dir: string): Promise<void> {
  const home = homeOf(p),
    r = rt(env),
    selected = r.selProject === p.dir;
  const copies = Object.fromEntries(Object.entries(env.copies ?? {}).filter(([key]) => key !== home));
  if (dir !== home) copies[home] = dir;
  env.copies = copies;
  saveConfig();
  await scanProjects(env, true);
  if (selected && r.projects?.some((x) => x.dir === dir)) r.selProject = dir;
  schedule();
}
export async function watchCopies(env: Env | null): Promise<void> {
  if (env && (await copiesChanged(env))) await scanProjects(env, true);
}
export function scanAfterJob(env: Env, job: Job): void {
  if (job.refresh.projects) scanProjects(env);
}
