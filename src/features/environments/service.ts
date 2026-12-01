import { saveConfig } from '../../app/config.js';
import { emitEnvRemove, emitStatusChange } from '../../app/events.js';
import { schedule } from '../../app/scheduler.js';
import { loggedIn, runningJobs } from '../../app/selectors.js';
import type { Env, Job, JobRefresh } from '../../app/state.js';
import { COLORS, S, curEnv, rt, sessionDir } from '../../app/state.js';
import { bridge } from '../../platform/desktop.js';
import { P } from '../../platform/paths.js';
import { capture } from '../../platform/process.js';
import { firstError } from '../../shared/ansi.js';
import { tildify } from '../../shared/path.js';
import { slug } from '../../shared/text.js';
import { toast } from '../../ui/toast.js';
import { scheduleLog, startJob, stopJob } from '../output/index.js';
import { scanProjects } from '../projects/index.js';
import { parseApps, parseWorkspaces } from './domain/cli.js';
import { loadSession } from './session.js';
import type { KnownAccount, NewEnvData, RefreshOptions } from './types.js';

export async function refreshWorkspaces(env: Env): Promise<void> {
  const r = rt(env);
  if (!loggedIn(env) || S.vtexError) {
    r.workspaces = null;
    r.wsLoading = false;
    return;
  }
  const gen = ++r.wsGen;
  r.wsLoading = true;
  schedule();
  const res = await capture(env, ['workspace', 'list']);
  if (gen !== r.wsGen) return;
  r.wsLoading = false;
  if (res.ok) {
    r.workspaces = parseWorkspaces(res.out).sort(
      (x, y) => Number(y.name === 'master') - Number(x.name === 'master') || x.name.localeCompare(y.name),
    );
    r.wsError = null;
  } else r.wsError = firstError(res);
  schedule();
  emitStatusChange();
}
export async function refreshApps(env: Env): Promise<void> {
  const r = rt(env);
  if (!loggedIn(env) || S.vtexError) {
    r.apps = null;
    r.appsLoading = false;
    return;
  }
  const gen = ++r.appsGen;
  r.appsLoading = true;
  schedule();
  const res = await capture(env, ['list']);
  if (gen !== r.appsGen) return;
  r.appsLoading = false;
  if (res.ok) {
    r.apps = parseApps(res.out);
    r.appsError = null;
  } else r.appsError = firstError(res);
  schedule();
}
export function refreshAfterJob(env: Env, job: Job, selected: boolean): void {
  const f = job.refresh;
  if (selected) {
    if (f.ws) refreshWorkspaces(env);
    if (f.apps) refreshApps(env);
  } else if (f.ws || f.apps) rt(env).stale = true;
}
export async function refreshAll(env: Env, opts: RefreshOptions = {}): Promise<void> {
  await loadSession(env);
  schedule();
  rt(env).stale = false;
  refreshWorkspaces(env);
  refreshApps(env);
  if (opts.projects) scanProjects(env);
}
function uniqueEnvId(base: string): string {
  let id = base || 'env',
    n = 2;
  while (S.config.envs.some((e) => e.id === id)) id = base + '-' + n++;
  return id;
}
export function knownAccounts(): KnownAccount[] {
  const map = new Map<string, KnownAccount>();
  for (const env of S.config.envs)
    for (const a of rt(env).accounts) {
      const prev = map.get(a.name);
      if (!prev || (a.expiresAt || 0) > (prev.expiresAt || 0)) map.set(a.name, { ...a, env });
    }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export async function createEnv({ name, account, workspace, folder, group }: NewEnvData): Promise<Env> {
  const id = uniqueEnvId(slug(name) || 'env');
  const home = P(S.home, '.lazyvtex', 'envs', id);
  const known = knownAccounts().find((a) => a.name === account);
  const source = known ? known.env : curEnv() || S.config.envs[0];
  const dest = P(home, '.vtex', 'session');
  const fs = bridge().fs;
  await fs.mkdir(dest, { recursive: true });
  for (const file of ['session.json', 'tokens.json', 'workspace.json']) {
    if (!source) throw new Error('There is no environment to copy the login from');
    const from = P(sessionDir(source), file);
    if (await fs.exists(from).catch(() => false)) await fs.copyFile(from, P(dest, file));
  }
  const env: Env = {
    id,
    name: name.trim() || id,
    color: COLORS[S.config.envs.length % COLORS.length] ?? '',
    home,
    folder: folder || null,
    group: group && S.config.groups.some((g) => g.id === group) ? group : null,
  };
  S.config.envs.push(env);
  S.config.selected = id;
  saveConfig();
  await loadSession(env);
  const s = rt(env).session;
  const all: JobRefresh = { ws: true, apps: true };
  if (account && account !== s.account) {
    const args = [known ? 'switch' : 'login', account];
    if (workspace) args.push('-w', workspace);
    startJob(env, { args, refresh: all });
  } else if (workspace && workspace !== s.workspace)
    startJob(env, { args: ['workspace', 'use', workspace], refresh: all });
  else refreshAll(env);
  scanProjects(env);
  schedule();
  emitStatusChange();
  return env;
}
export async function removeEnv(env: Env): Promise<void> {
  const home = env.home;
  if (!home) return;
  for (const job of runningJobs(env)) stopJob(job);
  emitEnvRemove(env);
  S.config.envs = S.config.envs.filter((e) => e !== env);
  delete S.rt[env.id];
  if (S.config.selected === env.id) {
    const next = S.config.envs[0];
    if (!next) throw new Error('No environment is left to select');
    S.config.selected = next.id;
  }
  saveConfig();
  await bridge()
    .shell.trashItem(home)
    .catch(() => toast('Its login folder could not be moved to the Trash: ' + tildify(home, S.home), true));
  selectEnv(curEnv());
}
export function selectEnv(env: Env | null): void {
  if (!env) return;
  S.config.selected = env.id;
  saveConfig();
  const r = rt(env);
  S.log = { jobId: null, upto: 0 };
  if (r.workspaces === null || r.apps === null || r.stale) refreshAll(env);
  if (env.folder && r.projects === null && !r.scanning) scanProjects(env);
  schedule();
  scheduleLog();
}
