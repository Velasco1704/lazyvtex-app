import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env, Job } from './state.js';

type Events = typeof import('./events.js');
let events: Events;
const env: Env = { id: 'e1', name: 'Acme', color: '#c7eeff', home: null, folder: null };
const other: Env = { id: 'e2', name: 'Beta', color: '#a78bfa', home: null, folder: null };
const job = (id: number): Job => ({
  id,
  envId: env.id,
  args: ['link'],
  title: 'vtex link',
  program: 'vtex',
  kind: 'cmd',
  key: null,
  tagName: '',
  cwd: null,
  state: 'done',
  code: 0,
  lines: [],
  total: 0,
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

beforeEach(async () => {
  vi.resetModules();
  events = await import('./events.js');
});

describe('onJobEnd and emitJobEnd', () => {
  it('does nothing while nobody listens', () => {
    expect(() => events.emitJobEnd(env, job(1), true)).not.toThrow();
  });
  it('calls every listener at once, in the order they were added, with the same arguments', () => {
    const log: string[] = [];
    const ended = job(7);
    events.onJobEnd((e, j, selected) => log.push('first ' + e.id + ' ' + j.id + ' ' + selected));
    events.onJobEnd((e, j, selected) => log.push('second ' + e.id + ' ' + j.id + ' ' + selected));
    events.onJobEnd((e, j, selected) => log.push('third ' + e.id + ' ' + j.id + ' ' + selected));
    events.emitJobEnd(env, ended, false);
    log.push('after');
    expect(log).toStrictEqual(['first e1 7 false', 'second e1 7 false', 'third e1 7 false', 'after']);
  });
  it('stops at a listener that throws and hands the error to the caller, like a direct call', () => {
    const log: string[] = [];
    events.onJobEnd(() => log.push('first'));
    events.onJobEnd(() => {
      throw new Error('broken listener');
    });
    events.onJobEnd(() => log.push('third'));
    expect(() => events.emitJobEnd(env, job(1), true)).toThrow('broken listener');
    expect(log).toStrictEqual(['first']);
  });
});

describe('onEnvRemove and emitEnvRemove', () => {
  it('calls the listeners in order with the environment being removed', () => {
    const log: string[] = [];
    events.onEnvRemove((e) => log.push('first ' + e.id));
    events.onEnvRemove((e) => log.push('second ' + e.id));
    events.emitEnvRemove(other);
    expect(log).toStrictEqual(['first e2', 'second e2']);
  });
  it('lets a throwing listener stop the rest', () => {
    const log: string[] = [];
    events.onEnvRemove(() => {
      throw new Error('cannot close');
    });
    events.onEnvRemove(() => log.push('second'));
    expect(() => events.emitEnvRemove(env)).toThrow('cannot close');
    expect(log).toStrictEqual([]);
  });
});

describe('onStatusChange and emitStatusChange', () => {
  it('calls every listener in order each time the status changes', () => {
    const log: string[] = [];
    events.onStatusChange(() => log.push('tray'));
    events.onStatusChange(() => log.push('badge'));
    events.emitStatusChange();
    events.emitStatusChange();
    expect(log).toStrictEqual(['tray', 'badge', 'tray', 'badge']);
  });
  it('keeps the events apart', () => {
    const log: string[] = [];
    events.onStatusChange(() => log.push('status'));
    events.onEnvRemove(() => log.push('remove'));
    events.onJobEnd(() => log.push('job'));
    events.emitJobEnd(env, job(1), true);
    events.emitEnvRemove(env);
    events.emitStatusChange();
    expect(log).toStrictEqual(['job', 'remove', 'status']);
  });
});
