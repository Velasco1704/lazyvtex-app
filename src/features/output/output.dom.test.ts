import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onJobEnd, onStatusChange } from '../../app/events.js';
import { setSessionLoader } from '../../app/providers.js';
import { setRender } from '../../app/scheduler.js';
import type { Env, Job } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import type { ChildProcess, SpawnOptions } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { registerFeatures } from '../../app/wiring.js';
import { bindHost } from '../../platform/host.js';
import { loadSession } from '../environments/index.js';
import { closeJob, pushLine, sendInput, startJob, stopJob } from './jobs.js';
import { ansiSpan, flushLog, lineClass } from './log.js';
import { outputView } from './ui/output.js';

interface Spawned {
  readonly command: string | null;
  readonly args: readonly string[];
  readonly options: SpawnOptions | undefined;
}
interface FakeProcess {
  readonly proc: ChildProcess;
  readonly written: string[];
  readonly killed: string[];
  readonly ended: number[];
  out(chunk: string): void;
  err(chunk: string): void;
  emit(event: 'exit' | 'close', code: number | null): void;
  fail(error: unknown): void;
}
type Listener = (...args: never[]) => void;
const fakeProcess = (): FakeProcess => {
  const listeners = new Map<string, Listener[]>(),
    written: string[] = [],
    killed: string[] = [],
    ended: number[] = [];
  const add = (event: string, listener: Listener): void => {
    listeners.set(event, [...(listeners.get(event) ?? []), listener]);
  };
  const fire = (event: string, ...args: unknown[]): void => {
    for (const listener of listeners.get(event) ?? []) Reflect.apply(listener, undefined, args);
  };
  const proc: ChildProcess = {
    pid: Promise.resolve(42),
    stdout: { on: (_event, listener) => add('stdout', listener) },
    stderr: { on: (_event, listener) => add('stderr', listener) },
    stdin: {
      write: (data) => {
        written.push(data);
      },
      end: () => {
        ended.push(written.length);
      },
    },
    on: (event: string, listener: Listener) => add(event, listener),
    kill: (signal) => {
      killed.push(signal ?? '');
    },
  };
  return {
    proc,
    written,
    killed,
    ended,
    out: (chunk) => fire('stdout', chunk),
    err: (chunk) => fire('stderr', chunk),
    emit: (event, code) => fire(event, code, null),
    fail: (error) => fire('error', error),
  };
};
const env: Env = { id: 'e1', name: 'Acme', color: '#c7eeff', home: null, folder: null };
let spawned: Spawned[] = [];
let procs: FakeProcess[] = [];
const lastProc = (): FakeProcess => {
  const p = procs.at(-1);
  if (!p) throw new Error('Nothing was spawned');
  return p;
};
const texts = (job: Job): string[] => job.lines.map((l) => l.k + ':' + l.t);
const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
};
const ends: [Env, Job, boolean][] = [];
let changes = 0;
registerFeatures();
onJobEnd((e, job, selected) => ends.push([e, job, selected]));
onStatusChange(() => changes++);

beforeEach(() => {
  spawned = [];
  procs = [];
  ends.length = 0;
  changes = 0;
  S.home = '/home/u';
  S.sep = '/';
  S.vtex = '/usr/local/bin/vtex';
  S.git = 'git';
  S.rt = {};
  S.config.envs = [env];
  S.config.selected = env.id;
  S.log = { jobId: null, upto: 0 };
  S.composerText = '';
  bindHost(S, rt);
  setRender(() => {});
  setDesktop(
    fakeDesktop({
      childProcess: {
        exec: () => Promise.reject(new Error('no exec here')),
        spawn: (command, args, options) => {
          spawned.push({ command, args, options });
          const p = fakeProcess();
          procs.push(p);
          return p.proc;
        },
      },
    }),
  );
  document.body.innerHTML =
    '<div id="ohl"></div><div id="jobs"></div><div id="ohr"></div><div id="composer"></div><div id="log"></div>';
});
afterEach(() => {
  vi.useRealTimers();
  setDesktop(null);
});

describe('startJob', () => {
  it('runs vtex in the folder and keeps its output line by line', () => {
    const job = startJob(env, { args: ['link'], cwd: '/home/u/app', kind: 'link', key: '/home/u/app', tagName: 'app' });
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toBe('/usr/local/bin/vtex');
    expect(spawned[0]?.args).toStrictEqual(['link']);
    expect(spawned[0]?.options?.cwd).toBe('/home/u/app');
    expect([job.title, job.program, job.kind, job.key, job.tagName, job.state]).toStrictEqual([
      'vtex link',
      'vtex',
      'link',
      '/home/u/app',
      'app',
      'running',
    ]);
    expect(rt(env).activeJob).toBe(job.id);
    expect(rt(env).jobs).toStrictEqual([job]);
    lastProc().out('one\ntw');
    lastProc().out('o\n');
    lastProc().err('bad\n');
    expect(texts(job)).toStrictEqual(['meta:$ vtex link', 'where:  in ~/app', 'out:one', 'out:two', 'err:bad']);
    lastProc().emit('close', 0);
    expect([job.state, job.code, job.ask]).toStrictEqual(['done', 0, false]);
    expect(texts(job).at(-1)).toBe('meta:✓ finished in 1s');
  });
  it('runs git with the git binary and refreshes the git caches when it ends', async () => {
    rt(env).git = { '/home/u/app': { ok: true, branch: 'main', changes: 0, at: 1, loading: false } };
    const onDone = vi.fn();
    const job = startJob(env, { program: 'git', args: ['fetch', '--prune'], refresh: { git: true }, onDone });
    expect(spawned[0]?.command).toBe('git');
    expect(spawned[0]?.args).toStrictEqual(['fetch', '--prune']);
    expect(job.title).toBe('git fetch --prune');
    lastProc().emit('exit', 0);
    lastProc().emit('close', 0);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(job);
    await vi.waitFor(() => expect(rt(env).git).toStrictEqual({}));
  });
  it('reloads the session, then tells the job-end listeners and then the status listeners', async () => {
    const log: string[] = [];
    let release = (): void => {};
    setSessionLoader((e) => {
      log.push('load ' + e.id);
      return new Promise<boolean>((resolve) => (release = () => resolve(false)));
    });
    onJobEnd(() => log.push('job end'));
    onStatusChange(() => log.push('status'));
    try {
      const job = startJob(env, { args: ['link'], refresh: { apps: true } });
      expect(log).toStrictEqual(['status']);
      lastProc().emit('close', 0);
      expect(log).toStrictEqual(['status', 'load e1', 'status']);
      expect(ends).toStrictEqual([]);
      release();
      await vi.waitFor(() => expect(log).toStrictEqual(['status', 'load e1', 'status', 'job end', 'status']));
      expect(ends).toStrictEqual([[env, job, true]]);
      expect(changes).toBe(3);
    } finally {
      setSessionLoader(loadSession);
    }
  });
  it('says how a failed command ended', () => {
    const exited = startJob(env, { args: ['publish'] });
    lastProc().emit('close', 2);
    expect(exited.state).toBe('failed');
    expect(texts(exited).at(-1)).toBe('meta:✗ exit code 2');
    const broken = startJob(env, { program: 'git', args: ['status'] });
    lastProc().out('half a line');
    lastProc().fail(new Error('spawn ENOENT'));
    expect(broken.state).toBe('failed');
    expect(texts(broken).slice(-2)).toStrictEqual(['out:half a line', 'err:✗ cannot run git: spawn ENOENT']);
  });
  it('notifies the end of a job only from 15 seconds on, unless it failed', () => {
    const shown: string[] = [],
      couldNotify = S.can.notify;
    vi.useFakeTimers({ now: 1_000_000 });
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    S.can.notify = true;
    setDesktop(
      fakeDesktop({
        childProcess: {
          exec: () => Promise.reject(new Error('no exec here')),
          spawn: () => {
            const p = fakeProcess();
            procs.push(p);
            return p.proc;
          },
        },
        notification: {
          show: (options) => {
            shown.push(options.body);
            return Promise.resolve();
          },
        },
      }),
    );
    try {
      const run = (args: string[], ms: number, code: number): void => {
        startJob(env, { args });
        vi.advanceTimersByTime(ms);
        lastProc().emit('close', code);
      };
      run(['link'], 14_000, 0);
      run(['publish'], 15_000, 0);
      run(['deploy'], 2_000, 1);
      expect(shown).toStrictEqual(['Acme: vtex publish finished in 15s', 'Acme: vtex deploy failed']);
    } finally {
      S.can.notify = couldNotify;
      focus.mockRestore();
    }
  });
  it('notices a question and answers yes only when the user already confirmed', () => {
    const asks = startJob(env, { args: ['deploy'] });
    lastProc().out('? Continue? (Y/n)');
    expect(asks.ask).toBe(true);
    sendInput(asks, 'n\n');
    expect(lastProc().written).toStrictEqual(['n\n']);
    expect(asks.ask).toBe(false);
    const confirmed = startJob(env, { args: ['workspace', 'reset', 'dev'], autoYes: /Are you sure/ });
    lastProc().out('? Are you sure you want to reset? (y/N) ');
    expect(confirmed.answered).toBe(true);
    expect(lastProc().written).toStrictEqual(['y\n']);
    expect(texts(confirmed).at(-1)).toBe('meta:↳ answered yes: you confirmed it in LazyVtex');
  });
  it('keeps the input of a command open however many replies it gets', async () => {
    const job = startJob(env, { args: ['deploy'] });
    lastProc().out('info: Pushed commit and tags\n? Continue? (Y/n)');
    sendInput(job, 'y\n');
    sendInput(job, 'n\n');
    await settled();
    expect(lastProc().written).toStrictEqual(['y\n', 'n\n']);
    expect(lastProc().ended).toStrictEqual([]);
    expect(job.inputClosed).toBe(false);
  });
  it('closes the input when the line that ends the reading of the command arrives', async () => {
    const job = startJob(env, { args: ['release', 'patch', 'beta'], inputEnd: { line: /info: Pushed commit/ } });
    lastProc().out('? Are you sure? (Y/n)');
    sendInput(job, 'y\n');
    lastProc().out('\ninfo: Starting release...\n');
    await settled();
    expect(lastProc().ended).toStrictEqual([]);
    lastProc().err('12:00:00.000 - info: Pushed commit and tags >  git push\n');
    await settled();
    expect(lastProc().ended).toStrictEqual([1]);
    expect(job.inputClosed).toBe(true);
    expect(job.state).toBe('running');
    lastProc().out('? One more thing? (Y/n)');
    expect(job.ask).toBe(false);
    sendInput(job, 'y\n');
    lastProc().out('\ninfo: Pushed commit and tags\n');
    await settled();
    expect(lastProc().written).toStrictEqual(['y\n']);
    expect(lastProc().ended).toStrictEqual([1]);
  });
  it('closes the input after the reply to the last question of the command, and to no other', async () => {
    const job = startJob(env, {
      args: ['release'],
      inputEnd: { line: /info: Post release/, question: /Are you sure that you want to release version/ },
    });
    lastProc().out('? Are you sure? (Y/n)');
    sendInput(job, 'y\n');
    await settled();
    expect(lastProc().ended).toStrictEqual([]);
    lastProc().out('\n? Are you sure that you want to release version 1.5.0 of acme.theme? (y/N)');
    expect(job.ask).toBe(true);
    sendInput(job, 'y\n');
    await settled();
    expect(lastProc().written).toStrictEqual(['y\n', 'y\n']);
    expect(lastProc().ended).toStrictEqual([2]);
    expect(job.inputClosed).toBe(true);
    expect(job.ask).toBe(false);
  });
});

describe('stopJob', () => {
  it('interrupts, then terminates, then kills a command that does not stop', () => {
    vi.useFakeTimers();
    const job = startJob(env, { args: ['link'] });
    stopJob(job);
    expect(job.stopRequested).toBe(true);
    expect(lastProc().killed).toStrictEqual(['SIGINT']);
    vi.advanceTimersByTime(2500);
    expect(lastProc().killed).toStrictEqual(['SIGINT', 'SIGTERM']);
    vi.advanceTimersByTime(3500);
    expect(lastProc().killed).toStrictEqual(['SIGINT', 'SIGTERM', 'SIGKILL']);
    expect(job.state).toBe('stopped');
    expect(texts(job).at(-1)).toBe('meta:■ stopped');
  });
  it('does nothing for a command that already ended', () => {
    const job = startJob(env, { args: ['whoami'] });
    lastProc().emit('close', 0);
    stopJob(job);
    stopJob(null);
    expect(lastProc().killed).toStrictEqual([]);
  });
});

describe('pushLine and closeJob', () => {
  it('never keeps two blank lines in a row', () => {
    const job = startJob(env, { args: ['ls'] });
    pushLine(job, 'out', '');
    pushLine(job, 'out', '');
    pushLine(job, 'out', 'x');
    expect(texts(job)).toStrictEqual(['meta:$ vtex ls', 'out:', 'out:x']);
    expect(job.total).toBe(3);
  });
  it('moves the selection to the newest job that is left', () => {
    const a = startJob(env, { args: ['a'] }),
      b = startJob(env, { args: ['b'] });
    expect(rt(env).activeJob).toBe(b.id);
    closeJob(env, b);
    expect(rt(env).activeJob).toBe(a.id);
    closeJob(env, a);
    expect(rt(env).activeJob).toBe(null);
    expect(rt(env).jobs).toStrictEqual([]);
  });
});

describe('the log', () => {
  it('explains the panel before any command ran', () => {
    flushLog();
    expect(S.log.jobId).toBe('none');
    expect(document.querySelector('#log .dim')?.textContent).toContain('Every command you run shows up here');
  });
  it('writes the lines of the active job with their colours and the unfinished line last', () => {
    startJob(env, { args: ['link'] });
    lastProc().out('Error: no manifest\nwarning: old node\nsuccess: linked\nplain\nloading…');
    flushLog();
    const rows = [...document.querySelectorAll<HTMLElement>('#log > div')];
    expect(rows.map((r) => [r.className, r.textContent])).toStrictEqual([
      ['meta', '$ vtex link'],
      ['err', 'Error: no manifest'],
      ['warn', 'warning: old node'],
      ['ok', 'success: linked'],
      ['', 'plain'],
      ['', 'loading…'],
    ]);
    expect(rows.at(-1)?.dataset.tail).toBe('1');
  });
  it('classifies lines and styles coloured segments', () => {
    expect(lineClass({ k: 'where', t: 'error' })).toBe('dim');
    expect(lineClass({ k: 'out', t: 'An ERROR' })).toBe('err');
    expect(ansiSpan({ t: 'x', f: null, g: null, b: false, d: false, i: false, u: false })).toBe('x');
    const span = ansiSpan({ t: 'y', f: '#ff0000', g: null, b: true, d: false, i: false, u: true });
    if (!(span instanceof HTMLElement)) throw new Error('not a span');
    expect([span.textContent, span.style.color, span.style.fontWeight, span.style.textDecoration]).toStrictEqual([
      'y',
      'rgb(255, 0, 0)',
      '700',
      'underline',
    ]);
  });
});

describe('outputView', () => {
  it('lists the jobs, marks the active one and offers Stop or Close', () => {
    startJob(env, { args: ['whoami'] });
    lastProc().emit('close', 0);
    startJob(env, { args: ['list'] });
    lastProc().emit('close', 1);
    const running = startJob(env, { args: ['link'], tagName: 'store' });
    outputView(env);
    const rows = [...document.querySelectorAll<HTMLElement>('#jobs .job')];
    expect(rows.map((r) => r.dataset.job)).toStrictEqual(rt(env).jobs.map((j) => String(j.id)));
    expect(rows.map((r) => r.classList.contains('on'))).toStrictEqual([false, false, true]);
    expect(rows.map((r) => r.querySelector('.dot')?.className)).toStrictEqual(['dot green', 'dot red', 'dot blue']);
    expect(rows.map((r) => r.querySelector('button.x')?.getAttribute('aria-label'))).toStrictEqual([
      'Close vtex whoami',
      'Close vtex list',
      'Stop vtex link',
    ]);
    expect(rows[2]?.querySelector('[role="tab"]')?.getAttribute('aria-selected')).toBe('true');
    expect(rows[2]?.textContent).toContain('store');
    expect(document.querySelector('#composer input')?.getAttribute('data-fid')).toBe('composer');
    expect([...document.querySelectorAll('#composer button')].map((b) => b.textContent)).toStrictEqual([
      'Yes',
      'No',
      'Enter ⏎',
      'Stop',
    ]);
    const clear = [...document.querySelectorAll<HTMLElement>('#ohr button')].find((b) => b.textContent === 'Clear');
    expect(document.querySelector('#ohl [role="tablist"]')?.getAttribute('aria-label')).toBe('Panel');
    clear?.click();
    expect(rt(env).jobs).toStrictEqual([running]);
    expect(rt(env).activeJob).toBe(running.id);
  });
  it('shows when the command is asking something', () => {
    startJob(env, { args: ['deploy'] });
    lastProc().out('? Deploy now? (y/N)');
    outputView(env);
    expect(document.querySelector('#composer .composer')?.className).toBe('composer ask');
    expect(document.querySelector('#composer')?.textContent).toContain('The command is asking you something');
  });
  it('offers only Stop once the command takes no more replies', () => {
    const job = startJob(env, { args: ['release'], inputEnd: { line: /info: Pushed commit/ } });
    lastProc().out('info: Pushed commit and tags\n');
    outputView(env);
    expect(job.inputClosed).toBe(true);
    expect(document.querySelector('#composer input')).toBe(null);
    expect([...document.querySelectorAll('#composer button')].map((b) => b.textContent)).toStrictEqual(['Stop']);
    expect(document.querySelector('#composer')?.textContent).toContain('The command takes no more replies');
  });
  it('says where the commands of an environment will show up', () => {
    outputView(env);
    expect(document.querySelector('#jobs')?.textContent).toBe('of Acme · every command you run shows up here');
    expect(document.querySelector('#composer')?.childElementCount).toBe(0);
  });
});
