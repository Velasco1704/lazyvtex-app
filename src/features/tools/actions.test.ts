import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewOf } from '../../app/actions.js';
import type { Env } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { toolGroups } from './actions.js';

const calls = vi.hoisted(() => {
  const refreshed: Env[] = [];
  return { refreshed, found: 0 };
});
vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../../platform/shell-env.js', () => ({
  findVtex: async () => {
    calls.found++;
  },
}));
vi.mock('../environments/index.js', () => ({
  refreshAll: (env: Env) => {
    calls.refreshed.push(env);
  },
}));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };

beforeEach(() => {
  calls.refreshed.length = 0;
  calls.found = 0;
  S.rt = {};
  S.home = '/Users/fake';
  S.vtex = '/Users/fake/bin/vtex';
  S.vtexError = null;
  S.config.envs = [env];
  S.config.selected = env.id;
  S.config.bin = 'vtex';
  rt(env).session = { account: 'acme', workspace: 'dev' };
});

describe('toolGroups', () => {
  it('lists the groups of tools in order', () => {
    expect(toolGroups(env).map(([name]) => name)).toEqual([
      'Dependencies',
      'Edition',
      'A/B testing',
      'Logs',
      'Browse',
      'CLI plugins',
      'VTEX CLI',
    ]);
  });
  it('links the store and the admin of the current workspace', () => {
    const browse = toolGroups(env)[4]?.[2] ?? [];
    expect(browse.map((a) => [a.label, a.href ?? previewOf(a)])).toEqual([
      ['Store', 'https://dev--acme.myvtex.com'],
      ['Admin', 'https://dev--acme.myvtex.com/admin'],
      ['A path…', 'vtex browse {path}'],
    ]);
  });
  it('keeps the CLI path fourth in the VTEX CLI group, where the missing CLI banner finds it', () => {
    S.vtexError = 'The vtex command was not found.';
    expect(toolGroups(env)[6]?.[2][3]?.label).toBe('CLI path…');
  });
  it('drops the store links when not logged in and says when the CLI is missing', () => {
    rt(env).session = {};
    S.vtexError = 'not found';
    const groups = toolGroups(env);
    expect(groups[4]?.[2].map((a) => a.label)).toEqual(['A path…']);
    expect(groups[6]?.[1]).toBe('The vtex program itself: not found');
    expect(groups[3]?.[2][1] && previewOf(groups[3][2][1])).toBe('vtex logs {app}');
  });
  it('shows the CLI path and saves a new one, then reloads the environment', async () => {
    const cli = toolGroups(env)[6];
    expect(cli?.[1]).toBe('The vtex program itself: ~/bin/vtex');
    const pick = cli?.[2].find((a) => a.label === 'CLI path…');
    expect(pick?.fields[0]).toMatchObject({ type: 'text', value: 'vtex' });
    await pick?.submit?.(['/opt/vtex']);
    expect(S.config.bin).toBe('/opt/vtex');
    expect(calls.found).toBe(1);
    expect(calls.refreshed).toEqual([env]);
    await pick?.submit?.(['']);
    expect(S.config.bin).toBe('vtex');
  });
});
