import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewOf } from '../../app/actions.js';
import { saveConfig } from '../../app/config.js';
import type { Env, Job, Workspace } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { createWorkspaceAction, isFav, toggleFav, workspaceActions, wsMatches } from './service.js';

vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../output/index.js', () => ({ pushLine: vi.fn(), scheduleLog: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn() }));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const ws = (name: string, production = false): Workspace => ({ name, weight: 0, production });
const fakeJob = (lines: readonly string[]): Job => ({
  id: 1,
  envId: env.id,
  args: ['workspace', 'reset', 'dev'],
  title: 'vtex workspace reset dev',
  program: 'vtex',
  kind: 'cmd',
  key: null,
  tagName: '',
  cwd: null,
  state: 'done',
  code: 0,
  lines: lines.map((t) => ({ k: 'out', t })),
  total: lines.length,
  partial: ['', ''],
  startedAt: 0,
  endedAt: 1,
  stopRequested: false,
  ask: false,
  proc: null,
  refresh: {},
  onDone: null,
  quiet: false,
  autoYes: null,
  inputEnd: null,
  inputClosed: false,
  answered: false,
  sgr: [{}, {}],
});

beforeEach(() => {
  S.rt = {};
  S.config.favWs = {};
  rt(env).session = { account: 'acme', workspace: 'dev' };
});

describe('workspaceActions', () => {
  it('offers to use a workspace only when it is not the current one', () => {
    expect(workspaceActions(env, ws('dev'), true).map((a) => a.label)).toEqual([
      'Check status of dev',
      'Compare dependencies of dev with master',
      'Reset dev…',
      'Delete dev…',
    ]);
    const other = workspaceActions(env, ws('qa'), false);
    expect(other[0]?.label).toBe('Use qa');
    expect(other[0] && previewOf(other[0])).toBe('vtex workspace use qa');
  });
  it('never offers to reset, delete or compare master', () => {
    expect(workspaceActions(env, ws('master', true), true).map((a) => a.label)).toEqual(['Check status of master']);
  });
  it('offers promote only for the current production workspace, with a warning that names the account', () => {
    const list = workspaceActions(env, ws('prod1', true), true);
    const promote = list.find((a) => a.label.startsWith('Promote'));
    expect(promote?.warn).toContain('every change goes live for acme');
    expect(promote && previewOf(promote)).toBe('vtex workspace promote --conflict=master');
    expect(workspaceActions(env, ws('prod1', true), false).some((a) => a.label.startsWith('Promote'))).toBe(false);
  });
  it('marks reset and delete as dangerous and fails a reset the CLI did not confirm', () => {
    const list = workspaceActions(env, ws('dev'), true);
    const reset = list.find((a) => a.label === 'Reset dev…');
    const del = list.find((a) => a.label === 'Delete dev…');
    expect(reset?.danger).toBe(true);
    expect(del?.danger).toBe(true);
    expect(del && previewOf(del)).toBe('vtex workspace delete dev --yes');
    expect(reset?.autoYes?.test('? Are you sure you want to reset workspace dev?')).toBe(true);
    const onDone = reset?.onDone;
    expect(onDone).toBeTypeOf('function');
    if (!onDone) return;
    const run = (...lines: string[]): Job => {
      const job = fakeJob(lines);
      onDone(job);
      return job;
    };
    expect(run('nothing happened').state).toBe('failed');
    expect(run('info: Workspace dev was reset').state).toBe('done');
  });
  it('creates a workspace with the CLI prompt note', () => {
    const a = createWorkspaceAction();
    expect(previewOf(a)).toBe('vtex workspace use {name}');
    expect(a.note).toContain('Yes / No');
  });
});
describe('favorites', () => {
  it('keeps favorites per account and toggles them', () => {
    expect(isFav('acme', 'dev')).toBe(false);
    toggleFav('acme', 'dev');
    expect(isFav('acme', 'dev')).toBe(true);
    expect(isFav('other', 'dev')).toBe(false);
    expect(isFav(null, 'dev')).toBe(false);
    toggleFav('acme', 'dev');
    expect(isFav('acme', 'dev')).toBe(false);
    expect(S.config.favWs).toEqual({ acme: [], other: [] });
  });
  it('stores and saves nothing when a workspace is starred with no account', () => {
    vi.mocked(saveConfig).mockClear();
    S.config.favWs = { null: ['qa'] };
    toggleFav(null, 'dev');
    toggleFav(undefined, 'dev');
    toggleFav('', 'dev');
    expect(S.config.favWs).toStrictEqual({ null: ['qa'] });
    expect(saveConfig).not.toHaveBeenCalled();
    expect(isFav(null, 'qa')).toBe(false);
  });
  it('saves the favorites of an account on every toggle', () => {
    vi.mocked(saveConfig).mockClear();
    toggleFav('acme', 'dev');
    toggleFav('acme', 'qa');
    expect(S.config.favWs).toStrictEqual({ acme: ['dev', 'qa'] });
    toggleFav('acme', 'dev');
    expect(S.config.favWs).toStrictEqual({ acme: ['qa'] });
    expect(saveConfig).toHaveBeenCalledTimes(3);
  });
});
describe('wsMatches', () => {
  it('puts favorites first, then names that start with the query, else keeps the order', () => {
    rt(env).workspaces = [ws('master', true), ws('alpha'), ws('beta-al'), ws('alpine'), ws('gamma')];
    expect(wsMatches(env, '').map((w) => w.name)).toEqual(['master', 'alpha', 'beta-al', 'alpine', 'gamma']);
    expect(wsMatches(env, ' AL ').map((w) => w.name)).toEqual(['alpha', 'alpine', 'beta-al']);
    toggleFav('acme', 'beta-al');
    expect(wsMatches(env, 'al').map((w) => w.name)).toEqual(['beta-al', 'alpha', 'alpine']);
  });
  it('returns nothing while the workspaces are not loaded', () => {
    rt(env).workspaces = null;
    expect(wsMatches(env, 'a')).toEqual([]);
  });
});
