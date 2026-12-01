import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from '../../app/actions.js';
import type { Env, VtexAccount } from '../../app/state.js';
import { COLORS, S, rt } from '../../app/state.js';
import type { DesktopFs } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { bindHost } from '../../platform/host.js';
import { createEnv, knownAccounts } from './service.js';

const seen = vi.hoisted(() => {
  const jobs: [Env, JobRequest][] = [];
  const scanned: Env[] = [];
  return { jobs, scanned };
});
vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../output/index.js', () => ({
  startJob: (env: Env, request: JobRequest) => {
    seen.jobs.push([env, request]);
  },
  stopJob: vi.fn(),
  scheduleLog: vi.fn(),
}));
vi.mock('../projects/index.js', () => ({
  scanProjects: async (env: Env) => {
    seen.scanned.push(env);
  },
}));

const account = (name: string, expiresAt: number | null): VtexAccount => ({
  name,
  token: 'fake.' + name,
  expiresAt,
  hasRefresh: false,
});
const files = new Map<string, string>();
const fs: DesktopFs = {
  readFile: async (path) => {
    const text = files.get(path);
    if (text === undefined) throw new Error('ENOENT ' + path);
    return text;
  },
  writeFile: async () => undefined,
  mkdir: async () => undefined,
  exists: async (path) => files.has(path),
  stat: async () => {
    throw new Error('no stat');
  },
  readdir: async () => [],
  realpath: async (path) => path,
  copyFile: async (from, to) => {
    const text = files.get(from);
    if (text !== undefined) files.set(to, text);
  },
};
const main: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: '/Users/fake/dev' };
const qa: Env = { id: 'qa', name: 'qa', color: '#a78bfa', home: '/Users/fake/.lazyvtex/envs/qa', folder: null };

beforeEach(() => {
  seen.jobs.length = 0;
  seen.scanned.length = 0;
  files.clear();
  S.home = '/Users/fake';
  S.sep = '/';
  S.rt = {};
  S.vtexError = 'not in tests';
  S.config.envs = [main, qa];
  S.config.selected = 'main';
  S.config.groups = [{ id: 'store', name: 'Store' }];
  bindHost(S, rt);
  setDesktop(fakeDesktop({ fs }));
});
afterEach(() => setDesktop(null));

describe('knownAccounts', () => {
  it('keeps each account once, from the environment whose login lasts longest', () => {
    rt(main).accounts = [account('acme', 100), account('zeta', null)];
    rt(qa).accounts = [account('acme', 200), account('beta', 50)];
    expect(knownAccounts().map((a) => [a.name, a.env.id, a.expiresAt])).toEqual([
      ['acme', 'qa', 200],
      ['beta', 'qa', 50],
      ['zeta', 'main', null],
    ]);
  });
});
describe('createEnv', () => {
  it('copies the login of the environment that knows the account and switches to it', async () => {
    files.set('/Users/fake/.lazyvtex/envs/qa/.vtex/session/tokens.json', '{"acme":"fake.acme"}');
    rt(qa).accounts = [account('acme', 200)];
    const env = await createEnv({ name: ' Checkout ', account: 'acme', workspace: 'dev', group: 'store' });
    expect(env).toEqual({
      id: 'checkout',
      name: 'Checkout',
      color: COLORS[2],
      home: '/Users/fake/.lazyvtex/envs/checkout',
      folder: null,
      group: 'store',
    });
    expect(files.get('/Users/fake/.lazyvtex/envs/checkout/.vtex/session/tokens.json')).toBe('{"acme":"fake.acme"}');
    expect(S.config.envs.at(-1)).toBe(env);
    expect(S.config.selected).toBe('checkout');
    expect(seen.jobs.map(([e, r]) => [e.id, r.args, r.refresh])).toEqual([
      ['checkout', ['switch', 'acme', '-w', 'dev'], { ws: true, apps: true }],
    ]);
    expect(seen.scanned).toEqual([env]);
  });
  it('logs in to an account no environment knows and drops an unknown group', async () => {
    const env = await createEnv({ name: 'Checkout', account: 'newco', workspace: '', group: 'gone' });
    expect(env.group).toBe(null);
    expect(seen.jobs.map(([, r]) => r.args)).toEqual([['login', 'newco']]);
  });
  it('only changes the workspace when the copied login is already on the account', async () => {
    files.set('/Users/fake/.vtex/session/session.json', '{"account":"acme","token":"fake.t"}');
    const first = await createEnv({ name: 'one', account: 'acme', workspace: 'feature' });
    expect(seen.jobs.map(([, r]) => r.args)).toEqual([['workspace', 'use', 'feature']]);
    const second = await createEnv({ name: 'one', account: 'acme', workspace: '' });
    expect([first.id, second.id]).toEqual(['one', 'one-2']);
    expect(seen.jobs).toHaveLength(1);
  });
});
