import { act, runAction } from '../../app/actions.js';
import { schedule } from '../../app/scheduler.js';
import type {
  Env,
  EnvRef,
  FinderFile,
  GitCacheEntry,
  GitCaches,
  GitCommit,
  GitFileChange,
  GitGlance,
  GitRelease,
  GitRepoStatus,
  GitStatus,
  Job,
  LoadFailure,
  Loaded,
  ParsedDiff,
  Project,
} from '../../app/state.js';
import { rt } from '../../app/state.js';
import type { ExecResult } from '../../platform/desktop.js';
import { bridge } from '../../platform/desktop.js';
import { readText, walkFiles } from '../../platform/fs.js';
import { P } from '../../platform/paths.js';
import { gitExec } from '../../platform/process.js';
import { messageOf } from '../../shared/error.js';
import { baseName } from '../../shared/path.js';
import { isStableVersion } from '../../shared/semver.js';
import { plural } from '../../shared/text.js';
import { toast } from '../../ui/toast.js';
import { startJob } from '../output/index.js';
import { git, pathsOf, stagePaths } from './domain/commands.js';
import { parseBranchLine, parseDescribe, parseDiff, parseLog, parseNumstat, parseStatus } from './domain/parse.js';
import type { GitRunOptions } from './types.js';

type GitGlanceData = Omit<GitGlance, 'at' | 'loading'>;
interface TagRef {
  readonly name: string;
  readonly when: string;
}
const gx = (env: EnvRef): GitCaches => (rt(env).gx ||= { st: {}, diff: {}, log: {}, show: {}, rel: {}, files: {} });
const gout = (res: Pick<ExecResult, 'stdout'> | null | undefined): string => String((res && res.stdout) || '');
const resetAt = (store: Readonly<Record<string, { at: number }>>): void => {
  for (const hit of Object.values(store)) hit.at = 0;
};
export const failed = <T extends object>(value: Loaded<T>): value is LoadFailure => 'error' in value;
export function gitStale(env: EnvRef): void {
  const all = rt(env).gx;
  if (!all) return;
  for (const k of ['st', 'diff', 'log', 'rel', 'files'] as const) resetAt(all[k]);
}
export function resetAfterJob(env: Env, job: Job): void {
  if (job.refresh.git) {
    rt(env).git = {};
    rt(env).relc = {};
    gitStale(env);
  }
}
function cached<T>(
  store: Record<string, GitCacheEntry<T | LoadFailure>>,
  key: string,
  ttl: number,
  load: () => Promise<T | LoadFailure>,
): T | LoadFailure | undefined {
  const hit = store[key];
  if (!hit || (ttl && Date.now() - hit.at > ttl && !hit.loading)) {
    store[key] = { ...(hit || {}), at: Date.now(), loading: true };
    Promise.resolve()
      .then(load)
      .catch((e: unknown): LoadFailure => ({ error: messageOf(e) || 'It failed' }))
      .then((val) => {
        const changed = !hit || !hit.done || JSON.stringify(hit.val) !== JSON.stringify(val);
        store[key] = { val, at: Date.now(), loading: false, done: true };
        if (changed) schedule();
      });
  }
  return hit && hit.done ? hit.val : undefined;
}
export function gitStatus(env: EnvRef, p: Pick<Project, 'dir'>): GitStatus | undefined {
  return cached(gx(env).st, p.dir, 2500, async (): Promise<GitStatus> => {
    const top = await gitExec(p.dir, git.top, 8000).catch(() => null),
      root = top && top.code === 0 ? gout(top).trim() : null;
    if (!root) return { ok: false };
    const [st, num, rev] = await Promise.all([
      gitExec(root, git.status, 15000),
      gitExec(root, git.numstat, 15000).catch(() => null),
      gitExec(root, git.reverting, 8000).catch(() => null),
    ]);
    if (st.code !== 0) return { ok: false };
    return {
      ok: true,
      root,
      files: parseStatus(gout(st)),
      num: parseNumstat(gout(num)),
      reverting: !!(rev && rev.code === 0),
    };
  });
}
export function fileDiff(env: EnvRef, st: GitRepoStatus, f: GitFileChange): Loaded<ParsedDiff> | undefined {
  return cached(gx(env).diff, st.root + '\n' + f.path, 6000, async (): Promise<Loaded<ParsedDiff>> => {
    if (f.kind === 'untracked') {
      const text = await readText(P(st.root, f.path));
      if (text == null) return { error: 'Could not read the file' };
      if (text.includes('\0'))
        return { files: [{ path: f.path, lines: [], binary: true, add: 0, del: 0 }], cut: false };
      const rows = text.split(/\r?\n/);
      if (rows[rows.length - 1] === '') rows.pop();
      return {
        files: [
          {
            path: f.path,
            lines: rows.slice(0, 1500).map((s, i) => ({ t: '+', s, b: i + 1 })),
            binary: false,
            add: rows.length,
            del: 0,
          },
        ],
        cut: rows.length > 1500,
      };
    }
    const res = await gitExec(st.root, git.diff(f), 20000);
    return parseDiff(gout(res));
  });
}
export const gitLog = (env: EnvRef, st: GitRepoStatus): Loaded<GitCommit[]> | undefined =>
  cached(gx(env).log, st.root, 15000, async () => parseLog(gout(await gitExec(st.root, git.log(80), 15000))));
export const gitShow = (env: EnvRef, st: GitRepoStatus, c: Pick<GitCommit, 'hash'>): Loaded<ParsedDiff> | undefined =>
  cached(gx(env).show, st.root + '\n' + c.hash, 0, async () =>
    parseDiff(gout(await gitExec(st.root, git.show(c.hash), 20000))),
  );
export const gitFileList = (env: EnvRef, st: GitRepoStatus): Loaded<string[]> | undefined =>
  cached(gx(env).files, st.root, 30000, async () =>
    gout(await gitExec(st.root, git.files, 20000))
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, 20000),
  );
export function gitReleases(env: EnvRef, st: GitRepoStatus): Loaded<GitRelease[]> | undefined {
  return cached(gx(env).rel, st.root, 60000, async (): Promise<GitRelease[]> => {
    const tags = gout(await gitExec(st.root, git.tags, 10000))
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l): TagRef => {
        const [name, when] = l.split('\t');
        return { name: name ?? '', when: when || '' };
      });
    const first = tags[0];
    if (!first) return [];
    const stable = tags.find((t) => isStableVersion(t.name.replace(/^v/, ''))),
      picks = stable && stable !== first ? [stable, first] : [first];
    return Promise.all(
      picks.map(async (t): Promise<GitRelease> => {
        const [br, sha, cnt, anc] = await Promise.all(
          [
            gitExec(st.root, git.contains(t.name), 10000),
            gitExec(st.root, git.short(t.name), 8000),
            gitExec(st.root, git.after(t.name), 8000),
            gitExec(st.root, git.inHead(t.name), 8000),
          ].map((x) => x.catch(() => null)),
        );
        const names = gout(br)
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter((x) => x && !x.startsWith('(') && !x.endsWith('/HEAD'));
        const locals = new Set(names.filter((n) => !/^(origin|upstream)\//.test(n)));
        const branches = names.filter(
          (n) => !/^(origin|upstream)\//.test(n) || !locals.has(n.replace(/^(origin|upstream)\//, '')),
        );
        return {
          tag: t.name,
          when: t.when,
          stable: t === stable,
          short: gout(sha).trim(),
          branches,
          inHead: !!(anc && anc.code === 0),
          after: parseInt(gout(cnt), 10) || 0,
        };
      }),
    );
  });
}
export const gitRun = (env: Env, root: string, args: readonly string[], o: GitRunOptions = {}): Job =>
  startJob(env, {
    program: 'git',
    args,
    cwd: root,
    kind: 'git',
    key: root,
    tagName: o.tag || '',
    refresh: { projects: true, git: true },
    onDone: o.onDone,
  });
export const gitBusy = (env: EnvRef, st: Pick<GitRepoStatus, 'root'>): boolean =>
  rt(env).jobs.some((j) => j.kind === 'git' && j.key === st.root && j.state === 'running');
export function commitFiles(
  env: Env,
  p: Pick<Project, 'name'>,
  st: GitRepoStatus,
  files: readonly GitFileChange[],
  msg: string,
): Job | undefined {
  const all = pathsOf(files),
    add = stagePaths(files);
  const commit = (): Job =>
    gitRun(env, st.root, git.commit(msg, all), {
      tag: p.name,
      onDone: (j) => {
        if (j.state === 'done') {
          (rt(env).gitMsg ||= {})[st.root] = '';
          toast('Committed ' + plural(files.length, 'file'));
          schedule();
        } else toast('The commit did not go through. See the Output panel.', true);
      },
    });
  if (!add.length) return commit();
  gitRun(env, st.root, git.stage(add), {
    tag: 'stage',
    onDone: (j) => {
      if (j.state === 'done') commit();
      else toast('Could not stage the files, so nothing was committed', true);
    },
  });
  return undefined;
}
export function discardFile(env: Env, st: GitRepoStatus, f: GitFileChange): void {
  const name = baseName(f.path),
    fresh = f.kind === 'untracked';
  runAction(
    env,
    act('Discard changes to ' + name, null, {
      warn: fresh
        ? name + ' is a new file. It goes to the trash, so you can still get it back from there.'
        : 'Puts ' + f.path + ' back as it is in the last commit. What you changed in it is lost for good.',
      runLabel: fresh ? 'Yes, move it to the trash' : 'Yes, discard them',
      submit: async () => {
        if (!fresh) return gitRun(env, st.root, git.discard(pathsOf([f])), { tag: 'discard' });
        await bridge().shell.trashItem(P(st.root, f.path));
        toast('Moved ' + name + ' to the trash');
        gitStale(env);
        rt(env).git = {};
        schedule();
        return undefined;
      },
    }),
  );
}
export function revertCommit(env: Env, st: GitRepoStatus, c: GitCommit): void {
  runAction(
    env,
    act('Revert “' + c.subject + '”', null, {
      warn:
        'Adds a new commit that undoes exactly what ' +
        c.short +
        ' changed. The original commit stays in the history, so this is safe on a branch other people use.',
      note: 'Nothing is pushed. If the files changed again after that commit, git may stop and ask you to fix the conflict.',
      runLabel: 'Yes, revert ' + c.short,
      cwd: st.root,
      submit: () =>
        gitRun(env, st.root, git.revert(c.hash), {
          tag: 'revert ' + c.short,
          onDone: (j) => {
            if (j.state === 'done') toast('Reverted ' + c.short + ' with a new commit');
            else toast('The revert stopped. Look at the Changes view.', true);
          },
        }),
    }),
  );
}
export async function loadFinderFiles(env: EnvRef): Promise<FinderFile[]> {
  const r = rt(env),
    lists = await Promise.all(
      (r.projects || []).map(async (p): Promise<FinderFile[]> => {
        const res = await gitExec(p.dir, git.files, 20000).catch(() => null);
        const names = res && res.code === 0 ? gout(res).split(/\r?\n/).filter(Boolean) : await walkFiles(p.dir);
        return names.slice(0, 20000).map((path) => ({ p, path, key: p.name + '/' + path }));
      }),
    );
  return lists.flat();
}
export function gitInfo(env: EnvRef, p: Pick<Project, 'dir'>): GitGlance | null {
  const r = rt(env);
  r.git ||= {};
  const hit = r.git[p.dir];
  if (!hit || (Date.now() - hit.at > 12000 && !hit.loading)) {
    r.git[p.dir] = { ...(hit || {}), at: Date.now(), loading: true };
    const sig = (g: GitGlanceData | undefined): string =>
      g ? [g.ok, g.branch, g.changes, g.ahead, g.behind, g.upstream, g.gone, g.tag, g.since].join('|') : '';
    const done = (next: GitGlanceData): void => {
      const changed = sig(hit) !== sig(next);
      (r.git ||= {})[p.dir] = { ...next, at: Date.now(), loading: false };
      if (changed) schedule();
    };
    Promise.all([
      gitExec(p.dir, 'status --porcelain --branch --untracked-files=all', 8000),
      gitExec(p.dir, 'describe --tags --long --match "v[0-9]*"', 8000).catch(() => null),
    ]).then(
      ([res, desc]) => {
        const lines = String(res.stdout || '')
          .split(/\r?\n/)
          .filter(Boolean);
        const head = parseBranchLine(lines[0]);
        const rel = desc && desc.code === 0 ? parseDescribe(desc.stdout) : null;
        done({
          ok: res.code === 0 && !!head,
          branch: head ? head.branch : null,
          changes: Math.max(0, lines.length - 1),
          ahead: head ? head.ahead : 0,
          behind: head ? head.behind : 0,
          upstream: head ? head.upstream : null,
          gone: head ? head.gone : false,
          tag: rel ? rel.version : null,
          since: rel ? rel.since : 0,
        });
      },
      () => done({ ok: false, branch: null, changes: 0 }),
    );
  }
  return hit || null;
}
