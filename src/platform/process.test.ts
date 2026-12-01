import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChildProcess, SpawnOptions } from './desktop.js';
import { setDesktop } from './desktop.js';
import { fakeDesktop } from './fake-desktop.js';
import type { HostState } from './host.js';
import { bindHost } from './host.js';
import { capture, spawnVtex, waitForVtex } from './process.js';

const NOT_FOUND = 'The VTEX CLI (vtex) was not found in your PATH.';
interface ProcessListeners {
  readonly exit: (code: number | null, signal: string | null) => void;
  readonly close: (code: number | null, signal: string | null) => void;
  readonly error: (error: unknown) => void;
}
interface FakeProcess extends ChildProcess {
  readonly input: string[];
  readonly kills: (string | undefined)[];
  out(chunk: string): void;
  err(chunk: string): void;
  exit(code: number | null, signal: string | null): void;
  close(code: number | null): void;
  fail(error: unknown): void;
}
let writeAnswer: () => Promise<unknown> = () => Promise.resolve('written');
let killAnswer: () => Promise<unknown> = () => Promise.resolve('killed');
function fakeProcess(pid: number): FakeProcess {
  const outs: ((chunk: string) => void)[] = [],
    errs: ((chunk: string) => void)[] = [],
    own: { readonly [K in keyof ProcessListeners]: ProcessListeners[K][] } = { exit: [], close: [], error: [] },
    input: string[] = [],
    kills: (string | undefined)[] = [];
  const on = <E extends keyof ProcessListeners>(event: E, listener: ProcessListeners[E]): void => {
    own[event].push(listener);
  };
  return {
    pid: Promise.resolve(pid),
    stdout: { on: (_event, listener) => outs.push(listener) },
    stderr: { on: (_event, listener) => errs.push(listener) },
    stdin: {
      write: (data) => {
        input.push('write ' + data);
        return writeAnswer();
      },
      end: () => {
        input.push('end');
        return 'ended';
      },
    },
    on,
    kill: (signal) => {
      kills.push(signal);
      return killAnswer();
    },
    input,
    kills,
    out: (chunk) => outs.forEach((l) => l(chunk)),
    err: (chunk) => errs.forEach((l) => l(chunk)),
    exit: (code, signal) => own.exit.forEach((l) => l(code, signal)),
    close: (code) => own.close.forEach((l) => l(code, null)),
    fail: (error) => own.error.forEach((l) => l(error)),
  };
}
const state: HostState = {
  home: '/Users/me',
  sep: '/',
  platform: 'darwin',
  tmp: '/tmp',
  baseEnv: null,
  gitconfig: false,
  vtex: null,
  vtexError: null,
  config: { bin: 'vtex' },
  can: { notify: false },
};
const spawned: [command: string | null, args: readonly string[], options: SpawnOptions | undefined][] = [];
const procs: FakeProcess[] = [];
const spawn = vi.fn((command: string | null, args: readonly string[], options?: SpawnOptions): ChildProcess => {
  spawned.push([command, args, options]);
  const p = fakeProcess(100 + procs.length);
  procs.push(p);
  return p;
});
const exec = vi.fn(() => Promise.reject(new Error('no command is probed in this test')));
const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
interface Probe {
  readonly found: (path: string) => void;
  readonly missing: () => void;
  readonly ends: () => void;
  readonly fails: (error: Error) => void;
}
const probe = (): Probe => {
  let end: () => void = () => {},
    reject: (error: Error) => void = () => {};
  waitForVtex(
    new Promise<void>((done, failed) => {
      end = done;
      reject = failed;
    }),
  );
  return {
    ends: () => end(),
    fails: (error) => reject(error),
    found: (path) => {
      state.vtex = path;
      state.baseEnv = { PATH: '/opt/vtex/bin:/usr/bin' };
      end();
    },
    missing: () => {
      state.vtex = 'vtex';
      state.vtexError = NOT_FOUND;
      end();
    },
  };
};

beforeEach(() => {
  writeAnswer = () => Promise.resolve('written');
  killAnswer = () => Promise.resolve('killed');
  spawned.length = 0;
  procs.length = 0;
  spawn.mockClear();
  exec.mockClear();
  state.vtex = null;
  state.vtexError = null;
  state.baseEnv = null;
  bindHost(state, () => ({ session: {} }));
  setDesktop(fakeDesktop({ childProcess: { exec, spawn } }));
});
afterEach(async () => {
  const settled = Promise.resolve();
  waitForVtex(settled);
  await settled;
  await flush();
  setDesktop(null);
});

describe('spawnVtex', () => {
  it('runs the CLI at once when it was already found', () => {
    state.vtex = '/usr/local/bin/vtex';
    const proc = spawnVtex(null, ['ls'], '/Users/me/work');
    expect(spawned).toEqual([['/usr/local/bin/vtex', ['ls'], { cwd: '/Users/me/work' }]]);
    expect(proc).toBe(procs[0]);
  });
  it('waits for the probe that is running and then runs once with the path it found', async () => {
    const located = probe();
    const proc = spawnVtex({ id: 'qa', home: '/Users/me/.lazyvtex/qa' }, ['workspace', 'list'], null, true);
    const seen: string[] = [];
    proc.stdout.on('data', (c) => seen.push('out ' + c));
    proc.stderr.on('data', (c) => seen.push('err ' + c));
    proc.on('close', (code) => seen.push('close ' + code));
    proc.on('error', (e) => seen.push('error ' + String(e)));
    const written = proc.stdin.write('y\n');
    const ended = proc.stdin.end();
    await flush();
    expect(spawned).toEqual([]);
    located.found('/opt/vtex/bin/vtex');
    await flush();
    expect(await written).toBe('written');
    expect(await ended).toBe('ended');
    expect(spawned).toEqual([
      [
        '/opt/vtex/bin/vtex',
        ['workspace', 'list'],
        {
          cwd: '/Users/me',
          env: {
            PATH: '/opt/vtex/bin:/usr/bin',
            FORCE_COLOR: '3',
            HOME: '/Users/me/.lazyvtex/qa',
            XDG_DATA_HOME: '/Users/me/.local/share',
            PWD: '/Users/me',
          },
        },
      ],
    ]);
    const real = procs[0];
    expect(real?.input).toEqual(['write y\n', 'end']);
    real?.out('a');
    real?.err('b');
    real?.close(0);
    expect(seen).toEqual(['out a', 'err b', 'close 0']);
    expect(await proc.pid).toBe(100);
    proc.stdout.on('data', (c) => seen.push('late ' + c));
    real?.out('c');
    expect(seen).toEqual(['out a', 'err b', 'close 0', 'out c', 'late c']);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(exec).not.toHaveBeenCalled();
  });
  it('keeps waiting as long as the probe runs, with no time limit of its own', async () => {
    vi.useFakeTimers();
    try {
      const located = probe();
      const proc = spawnVtex(null, ['ls']);
      const errors: unknown[] = [];
      proc.on('error', (e) => errors.push(e));
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(spawned).toEqual([]);
      expect(errors).toEqual([]);
      located.found('/opt/vtex/bin/vtex');
      await vi.runAllTimersAsync();
      expect(spawned.map((s) => s[0])).toEqual(['/opt/vtex/bin/vtex']);
      expect(errors).toEqual([]);
      expect(exec).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it('runs a command started after the probe ended as before', async () => {
    const located = probe();
    located.found('/opt/vtex/bin/vtex');
    await flush();
    const proc = spawnVtex(null, ['whoami']);
    expect(spawned.map((s) => [s[0], s[1]])).toEqual([['/opt/vtex/bin/vtex', ['whoami']]]);
    expect(proc).toBe(procs[0]);
  });
  it('ends a waiting command with the not found error when the probe finds no CLI', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['ls']);
    const errors: unknown[] = [];
    const closes: (number | null)[] = [];
    proc.on('error', (e) => errors.push(e));
    proc.on('close', (code) => closes.push(code));
    located.missing();
    await flush();
    expect(spawned).toEqual([]);
    expect(errors).toEqual([new Error(NOT_FOUND)]);
    expect(closes).toEqual([]);
    expect(await proc.pid).toBe(undefined);
  });
  it('ends a waiting command that is stopped without running it', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    const closes: [number | null, string | null][] = [];
    proc.on('close', (code, signal) => closes.push([code, signal]));
    const written = proc.stdin.write('y\n');
    const stopped = proc.kill('SIGINT');
    expect(closes).toEqual([[null, 'SIGINT']]);
    expect(stopped).toBeInstanceOf(Promise);
    expect(await stopped).toBe(undefined);
    expect(await written).toBe(undefined);
    expect(await proc.stdin.write('n\n')).toBe(undefined);
    expect(await proc.kill('SIGTERM')).toBe(undefined);
    expect(closes).toEqual([[null, 'SIGINT']]);
    expect(await proc.pid).toBe(undefined);
    located.found('/opt/vtex/bin/vtex');
    await flush();
    expect(spawned).toEqual([]);
  });
  it('gives a write sent while waiting the answer of the process once it started', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    const written = proc.stdin.write('y\n');
    expect(written).toBeInstanceOf(Promise);
    located.found('/opt/vtex/bin/vtex');
    expect(await written).toBe('written');
    expect(procs[0]?.input).toEqual(['write y\n']);
  });
  it('rejects a write sent while waiting when the process refuses it', async () => {
    writeAnswer = () => Promise.reject(new Error('This process has already ended'));
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    const written = proc.stdin.write('y\n');
    located.found('/opt/vtex/bin/vtex');
    await expect(written).rejects.toThrow('This process has already ended');
  });
  it('rejects a write sent while waiting when the process throws on it', async () => {
    writeAnswer = () => {
      throw new Error('broken pipe');
    };
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    const written = proc.stdin.write('y\n');
    located.found('/opt/vtex/bin/vtex');
    await expect(written).rejects.toThrow('broken pipe');
  });
  it('answers a write sent while waiting with nothing when the probe finds no CLI', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    const written = proc.stdin.write('y\n');
    located.missing();
    expect(await written).toBe(undefined);
    expect(await proc.stdin.write('n\n')).toBe(undefined);
  });
  it('starts a waiting command when the probe fails, with the CLI the host holds', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['ls']);
    located.fails(new Error('no login shell'));
    await flush();
    expect(spawned).toEqual([[null, ['ls'], { cwd: '/Users/me' }]]);
    expect(await proc.pid).toBe(100);
  });
  it('forwards an error of the process to listeners added while waiting and after the start', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['ls']);
    const seen: unknown[] = [];
    proc.on('error', (e) => seen.push(['waiting', e]));
    located.found('/opt/vtex/bin/vtex');
    await flush();
    proc.on('error', (e) => seen.push(['started', e]));
    const boom = new Error('spawn vtex EACCES');
    procs[0]?.fail(boom);
    expect(seen).toEqual([
      ['waiting', boom],
      ['started', boom],
    ]);
  });
  it('forwards exit and close of the process to listeners added while waiting and after the start', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['ls']);
    const seen: string[] = [];
    proc.on('exit', (code, signal) => seen.push('waiting exit ' + code + ' ' + signal));
    proc.on('close', (code, signal) => seen.push('waiting close ' + code + ' ' + signal));
    located.found('/opt/vtex/bin/vtex');
    await flush();
    proc.on('exit', (code, signal) => seen.push('started exit ' + code + ' ' + signal));
    proc.on('close', (code, signal) => seen.push('started close ' + code + ' ' + signal));
    procs[0]?.exit(130, 'SIGINT');
    procs[0]?.close(130);
    expect(seen).toEqual([
      'waiting exit 130 SIGINT',
      'started exit 130 SIGINT',
      'waiting close 130 null',
      'started close 130 null',
    ]);
  });
  it('stops the process itself once a waiting command started', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    const closes: (number | null)[] = [];
    proc.on('close', (code) => closes.push(code));
    located.found('/opt/vtex/bin/vtex');
    await flush();
    expect(await proc.kill('SIGTERM')).toBe('killed');
    expect(procs[0]?.kills).toEqual(['SIGTERM']);
    expect(closes).toEqual([]);
    killAnswer = () => Promise.reject(new Error('no such process'));
    await expect(proc.kill('SIGKILL')).rejects.toThrow('no such process');
  });
  it('sends input written after the start straight to the process', async () => {
    const located = probe();
    const proc = spawnVtex(null, ['link']);
    located.found('/opt/vtex/bin/vtex');
    await flush();
    expect(await proc.stdin.write('later\n')).toBe('written');
    await proc.stdin.end();
    expect(procs[0]?.input).toEqual(['write later\n', 'end']);
  });
  it('ends a waiting command whose spawn throws through its error listeners', async () => {
    spawn.mockImplementationOnce(() => {
      throw new Error('spawn failed');
    });
    const located = probe();
    const proc = spawnVtex(null, ['ls']);
    const errors: unknown[] = [];
    proc.on('error', (e) => errors.push(e));
    const written = proc.stdin.write('y\n');
    located.found('/opt/vtex/bin/vtex');
    await flush();
    expect(errors).toEqual([new Error('spawn failed')]);
    expect(await proc.pid).toBe(undefined);
    expect(await written).toBe(undefined);
  });
  it('keeps waiting for the newest probe when an older one ends after it', async () => {
    const older = probe();
    const newer = probe();
    older.ends();
    await flush();
    spawnVtex(null, ['ls']);
    await flush();
    expect(spawned).toEqual([]);
    newer.found('/opt/vtex/bin/vtex');
    await flush();
    expect(spawned.map((s) => [s[0], s[1]])).toEqual([['/opt/vtex/bin/vtex', ['ls']]]);
  });
  it('runs at once when the CLI is already known, even while a probe runs', () => {
    probe();
    state.vtex = '/usr/local/bin/vtex';
    const proc = spawnVtex(null, ['whoami']);
    expect(spawned.map((s) => [s[0], s[1]])).toEqual([['/usr/local/bin/vtex', ['whoami']]]);
    expect(proc).toBe(procs[0]);
  });
});

describe('capture', () => {
  it('captures a command started before the CLI was found', async () => {
    const located = probe();
    const result = capture(null, ['workspace', 'list']);
    await flush();
    expect(spawned).toEqual([]);
    located.found('/opt/vtex/bin/vtex');
    await flush();
    expect(procs[0]?.input).toEqual(['end']);
    procs[0]?.out('master');
    procs[0]?.close(0);
    expect(await result).toEqual({ ok: true, code: 0, out: 'master', err: '' });
  });
  it('gives the not found error when the probe finds no CLI', async () => {
    const located = probe();
    const result = capture(null, ['ls']);
    located.missing();
    expect(await result).toEqual({ ok: false, code: null, out: '', err: NOT_FOUND });
    expect(spawned).toEqual([]);
  });
});
