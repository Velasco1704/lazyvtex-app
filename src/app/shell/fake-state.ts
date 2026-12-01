import { setDesktop } from '../../platform/desktop.js';
import { bindHost } from '../../platform/host.js';
import type { Env, Project } from '../state.js';
import { S, nowSec, rt } from '../state.js';

export const fakeEnv = (id: string, extra: Partial<Env> = {}): Env => ({
  id,
  name: id,
  color: '#c7eeff',
  home: null,
  folder: null,
  ...extra,
});
export const fakeProject = (dir: string, name: string): Project => ({
  vendor: 'acme',
  name,
  version: '1.2.0',
  title: name,
  builders: ['react'],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  dir,
  rel: name,
  id: 'acme.' + name,
  worktrees: [],
});
export function resetState(envs: readonly Env[] = [fakeEnv('main')]): void {
  setDesktop(null);
  bindHost(S, rt);
  S.phase = 'ready';
  S.gate = null;
  S.platform = 'darwin';
  S.home = '/Users/me';
  S.sep = '/';
  S.size = 'regular';
  S.sideOpen = false;
  S.max = false;
  S.omax = false;
  S.dragging = false;
  S.vtex = '/usr/local/bin/vtex';
  S.vtexError = null;
  S.config = {
    v: 1,
    envs: [...envs],
    selected: envs[0] ? envs[0].id : null,
    bin: 'vtex',
    releases: {},
    groups: [],
    dock: 'output',
    drawerOpen: false,
    outOpen: false,
  };
  S.rt = {};
  S.tab = 'projects';
  S.modal = null;
  S.menu = null;
  S.palette = null;
  S.finder = null;
  S.now = Date.now();
}
export function logIn(env: Env, account: string, workspace: string, hoursLeft = 5): void {
  const r = rt(env);
  r.session = { account, workspace, login: 'me@example.com' };
  r.accounts = [
    { name: account, token: 'fake.token.value', expiresAt: nowSec() + hoursLeft * 3600, hasRefresh: false },
  ];
}
