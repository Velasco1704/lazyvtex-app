import { describe, expect, it } from 'vitest';
import type { AgentSource, AgentStatus, FileScan, SessionScan, SubMeta, ToolCall } from '../types.js';
import {
  ACTIVE_MS,
  fleetOf,
  fleetTotals,
  mainAgent,
  mainLabel,
  mainStatus,
  piePath,
  ringOf,
  statusLabel,
  stepLabel,
  subStatus,
} from './fleet.js';
import { totalTokens } from './format.js';
import { EMPTY_FILE, EMPTY_SCAN, QUIET_MS, applyScan } from './scan.js';

const NOW = 1_800_000_000_000;
const source = (extra: Partial<AgentSource> = {}): AgentSource => ({
  id: 't1',
  claudeId: 'c1',
  title: 'Fix the minicart',
  envId: 'qa',
  envName: 'COL QA',
  place: 'store-theme',
  state: 'working',
  exited: false,
  ...extra,
});
const meta = (extra: Partial<SubMeta> = {}): SubMeta => ({
  type: 'Explore',
  task: 'Map the checkout',
  model: 'claude-haiku-5-5',
  callId: 'toolu_a',
  finished: false,
  ...extra,
});
const call = (id: string, status: ToolCall['status'], at: number, endedAt: number | null = null): ToolCall => ({
  id,
  tool: 'Bash',
  label: 'Run ' + id,
  at,
  status,
  endedAt,
});
const file = (extra: Partial<FileScan> = {}): FileScan => ({ ...EMPTY_FILE, ...extra });
const tokens = (n: number): FileScan['sum'] => ({ input: n, output: 0, cacheRead: 0, cacheWrite: 0 });

describe('mainStatus and its words', () => {
  it('maps what the app knows about a session', () => {
    expect(mainStatus({ state: 'working', exited: false })).toBe('running');
    expect(mainStatus({ state: 'needs', exited: false })).toBe('waiting');
    expect(mainStatus({ state: 'idle', exited: false })).toBe('idle');
    expect(mainStatus({ state: 'working', exited: true })).toBe('stopped');
  });
  it('spells every status out, and a session that ended as Ended', () => {
    expect((['running', 'waiting', 'idle', 'done', 'failed', 'stopped'] as const).map(statusLabel)).toEqual([
      'Running',
      'Needs you',
      'Idle',
      'Done',
      'Failed',
      'Stopped',
    ]);
    expect([mainLabel('stopped'), mainLabel('waiting')]).toEqual(['Ended', 'Needs you']);
    expect((['running', 'done', 'failed', 'skipped'] as const).map(stepLabel)).toEqual([
      'Running',
      'Done',
      'Failed',
      'Skipped',
    ]);
  });
});

describe('subStatus', () => {
  const fresh = file({ lastAt: NOW - 5000 }),
    stale = file({ lastAt: NOW - ACTIVE_MS - 1 });
  it('is done once Claude Code marks it finished or the session got its answer', () => {
    expect(subStatus(meta({ finished: true }), undefined, fresh, 'running', NOW)).toBe('done');
    expect(subStatus(meta(), { at: NOW, status: 'completed', failed: false }, stale, 'idle', NOW)).toBe('done');
  });
  it('is failed when its answer came back as an error, finished or not', () => {
    expect(
      subStatus(meta({ finished: true }), { at: NOW, status: 'completed', failed: true }, fresh, 'idle', NOW),
    ).toBe('failed');
  });
  it('is running while it writes, also in the background of an idle session', () => {
    expect(subStatus(meta(), { at: NOW, status: 'async_launched', failed: false }, fresh, 'idle', NOW)).toBe('running');
  });
  it('still runs while it waits on a slow tool of a session that works, but not for ever', () => {
    const waiting = file({ lastAt: NOW - ACTIVE_MS - 1, calls: [call('a', 'pending', NOW - ACTIVE_MS - 1)] });
    expect(subStatus(meta(), undefined, waiting, 'running', NOW)).toBe('running');
    expect(subStatus(meta(), undefined, waiting, 'idle', NOW)).toBe('stopped');
    expect(subStatus(meta(), undefined, { ...waiting, lastAt: NOW - QUIET_MS - 1 }, 'running', NOW)).toBe('stopped');
  });
  it('is stopped when it went quiet, never wrote, or its session ended', () => {
    expect(subStatus(meta(), undefined, stale, 'running', NOW)).toBe('stopped');
    expect(subStatus(undefined, undefined, EMPTY_FILE, 'running', NOW)).toBe('stopped');
    expect(subStatus(meta(), undefined, fresh, 'stopped', NOW)).toBe('stopped');
  });
});

describe('mainAgent and fleetOf', () => {
  const scan: SessionScan = {
    main: file({ firstAt: NOW - 600_000, lastAt: NOW - 2000, model: 'claude-fable-5-2', sum: tokens(1000) }),
    subs: {
      late: file({
        firstAt: NOW - 100_000,
        lastAt: NOW - 1000,
        sum: tokens(50),
        pending: { id: 'm', tokens: tokens(5) },
        tools: { Bash: 7, Read: 2 },
        calls: [
          call('one', 'ok', NOW - 9000, NOW - 8000),
          call('two', 'error', NOW - 7000, NOW - 6500),
          call('three', 'pending', NOW - 1000),
        ],
      }),
      early: file({
        firstAt: NOW - 500_000,
        lastAt: NOW - 400_000,
        sum: tokens(300),
        calls: [call('left', 'pending', NOW - 400_000)],
        prompts: [{ at: NOW - 500_000, text: 'Find the total' }],
      }),
    },
    metas: {
      late: meta({ type: 'general-purpose', task: 'Write the fix', model: '' }),
      ghost: meta({ finished: true }),
    },
    results: { early: { at: NOW - 399_000, status: 'completed', failed: false } },
    subCount: 9,
  };
  it('describes a session with what the app knows and what its transcript says', () => {
    const agent = mainAgent(source(), scan, NOW);
    expect([agent.id, agent.title, agent.envName, agent.place, agent.model, agent.status]).toEqual([
      't1',
      'Fix the minicart',
      'COL QA',
      'store-theme',
      'claude-fable-5-2',
      'running',
    ]);
    expect([agent.started, agent.ended, agent.loaded, agent.older]).toEqual([NOW - 600_000, null, true, 6]);
    expect(totalTokens(agent.own)).toBe(1000);
    expect(totalTokens(agent.tokens)).toBe(1355);
  });
  it('lists the sub-agents from the first one started, each with its steps', () => {
    const [early, late, ghost] = mainAgent(source(), scan, NOW).subs;
    expect([early?.id, late?.id, ghost?.id]).toEqual(['early', 'late', 'ghost']);
    expect([early?.type, early?.task, early?.status, early?.ended]).toEqual([
      'agent',
      'Find the total',
      'done',
      NOW - 400_000,
    ]);
    expect(early?.steps.map((s) => s.status)).toEqual(['skipped']);
    expect([late?.type, late?.task, late?.status, late?.ended, late?.stepCount]).toEqual([
      'general-purpose',
      'Write the fix',
      'running',
      null,
      9,
    ]);
    expect(late?.steps.map((s) => [s.label, s.status, s.took])).toEqual([
      ['Run one', 'done', 1000],
      ['Run two', 'failed', 500],
      ['Run three', 'running', null],
    ]);
    expect([ghost?.status, ghost?.started, totalTokens(ghost?.tokens ?? tokens(1))]).toEqual(['done', null, 0]);
  });
  it('stops the clock of a session that is not working at its last line', () => {
    expect(mainAgent(source({ state: 'idle' }), scan, NOW).ended).toBe(NOW - 2000);
    expect(mainAgent(source({ exited: true }), scan, NOW).subs.map((s) => s.status)).toEqual([
      'done',
      'stopped',
      'done',
    ]);
  });
  it('shows a session it has not read yet, or one that is not a conversation, with nothing under it', () => {
    const [unread, resumed] = fleetOf([source(), source({ id: 't2', claudeId: null })], { other: scan }, NOW);
    expect([unread?.loaded, unread?.subs, unread?.model, unread?.started]).toEqual([false, [], '', null]);
    expect([resumed?.loaded, resumed?.id]).toEqual([false, 't2']);
    expect(fleetOf([source()], { c1: scan }, NOW)[0]?.subs.length).toBe(3);
  });
  it('sums the fleet: every agent, the ones that run, the ones that need you and the tokens', () => {
    const fleet = fleetOf(
      [source(), source({ id: 't2', claudeId: 'c2', state: 'needs' }), source({ id: 't3', claudeId: null })],
      { c1: scan, c2: applyScan(EMPTY_SCAN, { session: 'c2', subs: null, metas: {}, files: [], resets: [] }) },
      NOW,
    );
    const totals = fleetTotals(fleet);
    expect([totals.agents, totals.running, totals.waiting, totalTokens(totals.tokens)]).toEqual([6, 3, 1, 1355]);
    expect(fleetTotals([])).toEqual({
      agents: 0,
      running: 0,
      waiting: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
  });
});

describe('ringOf', () => {
  const of = (...statuses: readonly AgentStatus[]): ReturnType<typeof ringOf> =>
    ringOf(statuses.map((status) => ({ status })));
  it('says the most urgent thing first: needs you, failed, running, done', () => {
    expect(of('running', 'done', 'waiting', 'failed').phrase).toBe('1/4 need you');
    expect(of('running', 'done', 'failed', 'failed').phrase).toBe('2/4 failed');
    expect(of('running', 'done', 'running', 'done').phrase).toBe('2/4 running');
    expect(of('done', 'done', 'stopped').phrase).toBe('2/3 done');
    expect(of('stopped').phrase).toBe('1/1 stopped');
  });
  it('fills the pie with the share that is through: done, failed or stopped', () => {
    expect(of('running', 'done', 'failed', 'stopped')).toEqual({
      through: 3,
      total: 4,
      share: 0.75,
      phrase: '1/4 failed',
    });
    expect(of()).toEqual({ through: 0, total: 0, share: 0, phrase: 'No sub-agents' });
  });
});

describe('piePath', () => {
  it('draws nothing, a wedge from twelve o’clock, or the whole disc', () => {
    expect(piePath(0, 5)).toBe('');
    expect(piePath(0.25, 5)).toBe('M0 0L0 -5A5 5 0 0 1 5 0Z');
    expect(piePath(0.75, 5)).toBe('M0 0L0 -5A5 5 0 1 1 -5 0Z');
    expect(piePath(1, 5)).toBe('M0 -5A5 5 0 1 1 0 5A5 5 0 1 1 0 -5Z');
    expect(piePath(7, 5)).toBe(piePath(1, 5));
  });
});
