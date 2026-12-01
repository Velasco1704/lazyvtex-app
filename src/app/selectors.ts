import { ancestors } from '../shared/tree.js';
import { wsKind } from '../shared/vtex.js';
import type { WsKind } from '../shared/vtex.js';
import type { AgentState, Env, EnvRef, Group, Job, Project, TerminalSession, Workspace } from './state.js';
import { S, rt, tx } from './state.js';

export const loggedIn = (env: EnvRef): boolean => !!rt(env).session.account;
export function currentWs(env: EnvRef): Workspace | null {
  const r = rt(env);
  const name = r.session.workspace;
  if (!name) return null;
  const found = (r.workspaces || []).find((w) => w.name === name);
  return found || { name, weight: 0, production: name === 'master', unknown: name !== 'master' };
}
export function currentKind(env: EnvRef): WsKind | null {
  const w = currentWs(env);
  return !w ? null : w.unknown ? null : wsKind(w);
}
export const selProject = (env: EnvRef): Project | null => {
  const r = rt(env);
  return (r.projects || []).find((p) => p.dir === r.selProject) || (r.projects || [])[0] || null;
};
export const pickedProject = (env: EnvRef): Project | null => (rt(env).noSel ? null : selProject(env));
const allJobs = (): Job[] => S.config.envs.flatMap((e) => rt(e).jobs);
export const runningJobs = (env: EnvRef): Job[] => rt(env).jobs.filter((j) => j.state === 'running');
export const runningCount = (): number => allJobs().filter((j) => j.state === 'running').length + liveSessions().length;
export const linkJob = (env: EnvRef, project: Pick<Project, 'dir'>): Job | null =>
  rt(env).jobs.find((j) => j.kind === 'link' && j.key === project.dir && j.state === 'running') || null;
export const linkCount = (env: EnvRef): number => runningJobs(env).filter((j) => j.kind === 'link').length;
export const activeJob = (env: EnvRef): Job | null => {
  const r = rt(env);
  return r.jobs.find((j) => j.id === r.activeJob) || r.jobs[r.jobs.length - 1] || null;
};
export const allSessions = (): TerminalSession[] =>
  S.config.envs.flatMap((e) => {
    const x = tx(e);
    return x.quick ? [...x.sessions, x.quick] : x.sessions;
  });
export const liveSessions = (): TerminalSession[] => allSessions().filter((s) => !s.exited);
export const activeSession = (env: EnvRef): TerminalSession | null => {
  const x = tx(env);
  return x.sessions.find((s) => s.id === x.active) || x.sessions[x.sessions.length - 1] || null;
};
export const envOfSession = (s: Pick<TerminalSession, 'envId'>): Env | null =>
  S.config.envs.find((e) => e.id === s.envId) || null;
export function agentState(env: EnvRef): Exclude<AgentState, 'idle'> | null {
  const list = tx(env).sessions.filter((s) => s.kind === 'claude' && !s.exited);
  return list.some((s) => s.state === 'needs') ? 'needs' : list.some((s) => s.state === 'working') ? 'working' : null;
}
export interface GroupFolder {
  readonly group: Group;
  readonly dir: string;
}
export function groupFolders(env: Pick<Env, 'group'>): GroupFolder[] {
  const own = S.config.groups.find((g) => g.id === env.group);
  if (!own) return [];
  return [own, ...ancestors(S.config.groups, own)].flatMap((group) =>
    group.folder ? [{ group, dir: group.folder }] : [],
  );
}
