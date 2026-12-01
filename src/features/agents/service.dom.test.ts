import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schedule } from '../../app/scheduler.js';
import { fakeEnv, fakeProject, resetState } from '../../app/shell/fake-state.js';
import type { Env, TerminalSession } from '../../app/state.js';
import { S, rt, tx } from '../../app/state.js';
import type { ExecResult } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { makeSession } from '../terminal/sessions.js';
import {
  REFRESH_MS,
  agentReads,
  agentsUi,
  fleet,
  graphAgentOf,
  openAgentOf,
  refreshAgents,
  resetAgents,
  scanOf,
  setAgentsView,
  showInTerminal,
  showSteps,
  toggleAgent,
  watchAgents,
} from './service.js';

vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn(), render: vi.fn() }));
vi.mock('../environments/index.js', () => ({
  selectEnv: vi.fn((env: Env) => {
    S.config.selected = env.id;
  }),
}));

const qa: Env = fakeEnv('qa', { name: 'COL QA', folder: '/work/col' }),
  prod: Env = fakeEnv('prod', { name: 'COL', folder: '/work/prod' });
const commands: string[] = [];
let answer: (command: string) => ExecResult = () => ({ stdout: '', stderr: '', code: 0 });
const out = (session: string, rows: readonly string[] = []): ExecResult => ({
  stdout: ['@scan\t' + session, ...rows].join('\n') + '\n',
  stderr: '',
  code: 0,
});
const sessionIn = (command: string): string => /\nS=(\S+)\n/.exec(command)?.[1] ?? '';
const AT = '2026-12-01T10:00:00.000Z';
const rows = (offset: number, tokens: number): string[] => [
  '@file\tmain\t' + offset + '\t' + AT + '\t' + AT + '\tclaude-fable-5-2',
  'G\tF\tmsg_1\t' + tokens + '\t0\t0\t0',
  'N\tBash\t2',
];
function open(env: Env, kind: 'claude' | 'shell' = 'claude'): TerminalSession {
  const s = makeSession(env, kind, { dir: env.folder + '/store-theme' });
  tx(env).sessions.push(s);
  return s;
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

beforeEach(() => {
  resetState([qa, prod]);
  resetAgents();
  commands.length = 0;
  answer = (command) => out(sessionIn(command), rows(500, 1200));
  rt(qa).projects = [fakeProject('/work/col/store-theme', 'store-theme')];
  setDesktop(
    fakeDesktop({
      native: true,
      terminal: {
        create: () => {
          throw new Error('no native terminal is created in this test');
        },
        setOccluders: () => Promise.resolve(),
      },
      childProcess: {
        exec: (command: string) => {
          commands.push(command);
          return Promise.resolve(answer(command));
        },
        spawn: () => {
          throw new Error('nothing is spawned in this test');
        },
      },
    }),
  );
  vi.mocked(schedule).mockClear();
});
afterEach(() => {
  resetAgents();
  setDesktop(null);
  vi.useRealTimers();
});

describe('refreshAgents', () => {
  it('reads every Claude Code session of every environment with one script each, and no shell', async () => {
    const a = open(qa),
      b = open(prod);
    open(qa, 'shell');
    await refreshAgents();
    expect(commands.length).toBe(2);
    expect(commands[0]?.split('\n').slice(0, 3)).toEqual([
      'cd /Users/me/.claude/projects/-work-col-store-theme 2>/dev/null || exit 0',
      'export LC_ALL=C',
      'S=' + a.claudeId,
    ]);
    expect(commands[1]).toContain('cd /Users/me/.claude/projects/-work-prod-store-theme ');
    expect(sessionIn(commands[1] ?? '')).toBe(b.claudeId);
    expect(scanOf(a.claudeId)?.main.offset).toBe(500);
    expect(schedule).toHaveBeenCalledTimes(1);
  });
  it('waits a few seconds before it reads a session again, and then asks only for what is new', async () => {
    const a = open(qa);
    await refreshAgents();
    await refreshAgents();
    expect(commands.length).toBe(1);
    answer = (command) => out(sessionIn(command));
    await refreshAgents(true);
    expect(commands.length).toBe(2);
    expect(commands[1]).toContain('    main) echo 500 ;;');
    expect(scanOf(a.claudeId)?.main.offset).toBe(500);
    expect(schedule, 'nothing changed, so nothing is drawn again').toHaveBeenCalledTimes(1);
    vi.useFakeTimers({ now: Date.now() + REFRESH_MS + 1 });
    await refreshAgents();
    expect(commands.length).toBe(3);
  });
  it('reads a session that ended once more and then leaves it alone', async () => {
    const a = open(qa);
    await refreshAgents();
    a.exited = true;
    await refreshAgents(true);
    await refreshAgents(true);
    expect(commands.length).toBe(2);
    expect(fleet()[0]?.status).toBe('stopped');
  });
  it('keeps what it had when a read fails or answers for another session', async () => {
    const a = open(qa);
    await refreshAgents();
    answer = () => ({ stdout: '', stderr: 'no', code: 1 });
    await refreshAgents(true);
    answer = () => out('someone-else', rows(900, 5));
    await refreshAgents(true);
    expect(scanOf(a.claudeId)?.main.offset).toBe(500);
    setDesktop(
      fakeDesktop({
        childProcess: { exec: () => Promise.reject(new Error('gone')), spawn: () => ({}) as never },
      }),
    );
    await refreshAgents(true);
    expect(scanOf(a.claudeId)?.main.offset).toBe(500);
  });
  it('forgets a session that was closed', async () => {
    const a = open(qa);
    await refreshAgents();
    tx(qa).sessions = [];
    await refreshAgents(true);
    expect(scanOf(a.claudeId)).toBe(undefined);
  });
  it('reads nothing without the bridge, on Windows, or for a conversation whose id is not known', async () => {
    const s = makeSession(qa, 'claude', { resume: true });
    tx(qa).sessions.push(s);
    expect(s.claudeId).toBe(null);
    await refreshAgents();
    expect(commands.length).toBe(0);
    expect(fleet().map((a) => [a.loaded, a.claudeId])).toEqual([[false, null]]);
    open(qa);
    S.platform = 'win32';
    await refreshAgents();
    S.platform = 'darwin';
    setDesktop(null);
    await refreshAgents();
    expect(commands.length).toBe(0);
  });
});

describe('fleet', () => {
  it('describes each session with its environment, its place, its state and what was read', async () => {
    const a = open(qa);
    a.state = 'needs';
    expect(fleet().map((x) => [x.id, x.title, x.envName, x.place, x.status, x.loaded])).toEqual([
      [a.id, 'Claude Code in store-theme', 'COL QA', 'store-theme', 'waiting', false],
    ]);
    await refreshAgents();
    const [agent] = fleet();
    expect([agent?.loaded, agent?.model, agent?.own.input, agent?.started]).toEqual([
      true,
      'claude-fable-5-2',
      1200,
      Date.parse(AT),
    ]);
    expect(agentReads()).toBe(1);
  });
});

describe('watchAgents', () => {
  it('reads at once, then every few seconds, and only while the Agents tab is shown', async () => {
    vi.useFakeTimers();
    open(qa);
    S.tab = 'agents';
    watchAgents();
    await settle();
    expect(commands.length).toBe(1);
    watchAgents();
    await settle();
    expect(commands.length, 'a render does not read again').toBe(1);
    await vi.advanceTimersByTimeAsync(REFRESH_MS + 50);
    expect(commands.length).toBe(2);
    await vi.advanceTimersByTimeAsync(REFRESH_MS + 50);
    expect(commands.length).toBe(3);
    S.tab = 'projects';
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 5);
    expect(commands.length, 'another tab is shown').toBe(3);
    S.tab = 'agents';
    watchAgents();
    await settle();
    expect(commands.length).toBe(4);
  });
  it('does not read while the window is hidden', async () => {
    vi.useFakeTimers();
    open(qa);
    S.tab = 'agents';
    watchAgents();
    await settle();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(commands.length).toBe(1);
    hidden.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(REFRESH_MS + 50);
    expect(commands.length).toBe(2);
    hidden.mockRestore();
  });
});

describe('what the user chooses', () => {
  it('opens the first agent by default, another on a click, and folds the open one', () => {
    const a = open(qa),
      b = open(prod);
    expect(openAgentOf(fleet())?.id).toBe(a.id);
    toggleAgent(b.id);
    expect([openAgentOf(fleet())?.id, graphAgentOf(fleet())?.id]).toEqual([b.id, b.id]);
    toggleAgent(b.id);
    expect(openAgentOf(fleet())).toBe(null);
    expect(graphAgentOf(fleet())?.id).toBe(a.id);
    toggleAgent(a.id);
    expect(openAgentOf(fleet())?.id).toBe(a.id);
    expect(schedule).toHaveBeenCalledTimes(3);
  });
  it('shows the steps of one sub-agent at a time and closes them with the tree', () => {
    const a = open(qa);
    showSteps('x/one');
    expect(agentsUi().steps).toBe('x/one');
    showSteps('x/one');
    expect(agentsUi().steps).toBe(null);
    showSteps('x/two');
    toggleAgent(a.id);
    expect(agentsUi().steps).toBe(null);
    showSteps('x/two');
    setAgentsView('graph');
    expect([agentsUi().view, agentsUi().steps]).toEqual(['graph', null]);
  });
  it('shows a session in the terminal of its environment', () => {
    open(qa);
    const b = open(prod),
      c = open(prod);
    tx(prod).active = c.id;
    showInTerminal(b.id);
    expect([S.config.selected, tx(prod).active, S.config.termOpen]).toEqual(['prod', b.id, true]);
  });
});
