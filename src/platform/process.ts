import { errorText } from '../shared/error.js';
import type { EnvMap } from '../shared/shell.js';
import { quoteArg } from '../shared/shell.js';
import type { ChildProcess, ExecOptions, ExecResult, SpawnOptions } from './desktop.js';
import { bridge } from './desktop.js';
import type { HostEnv } from './host.js';
import { host } from './host.js';
import { win } from './paths.js';
import { envVars } from './shell-env.js';

export interface CaptureResult {
  readonly ok: boolean;
  readonly code: number | null;
  readonly out: string;
  readonly err: string;
}
const inFolder = (e: EnvMap | undefined, cwd: string | null | undefined): EnvMap | undefined => {
  if (e && cwd) {
    e.PWD = cwd;
    delete e.OLDPWD;
  }
  return e;
};
const winArgs = (args: readonly string[]): string[] =>
  args.map((a) => (/[\s"&|<>^]/.test(a) ? '"' + a.replace(/"/g, '\\"') + '"' : a));
export function gitExec(cwd: string, cmd: string, timeout = 10000): Promise<ExecResult> {
  const S = host();
  const opts: ExecOptions = { cwd, timeout };
  const e = inFolder(envVars(null), cwd);
  if (e) opts.env = e;
  return bridge().childProcess.exec((S.git && S.git !== 'git' ? quoteArg(S.git) : 'git') + ' ' + cmd, opts);
}
export function spawnGit(args: readonly string[], cwd?: string | null): ChildProcess {
  const S = host();
  const opts: SpawnOptions = { cwd: cwd || S.home };
  const e = inFolder(envVars(null), opts.cwd);
  if (e) opts.env = e;
  if (win()) {
    opts.shell = true;
    return bridge().childProcess.spawn('git', winArgs(args), opts);
  }
  return bridge().childProcess.spawn(S.git || 'git', args, opts);
}
interface ProcessListeners {
  readonly exit: (code: number | null, signal: string | null) => void;
  readonly close: (code: number | null, signal: string | null) => void;
  readonly error: (error: unknown) => void;
}
let locating: Promise<unknown> | null = null;
export function waitForVtex(probe: Promise<unknown>): void {
  locating = probe;
  const done = (): void => {
    if (locating === probe) locating = null;
  };
  probe.then(done, done);
}
function afterProbe(probe: Promise<unknown>, run: () => ChildProcess): ChildProcess {
  const out: ((chunk: string) => void)[] = [],
    err: ((chunk: string) => void)[] = [],
    own: { readonly [K in keyof ProcessListeners]: ProcessListeners[K][] } = { exit: [], close: [], error: [] },
    input: ((p: ChildProcess | null) => void)[] = [];
  let proc: ChildProcess | null = null,
    ended = false,
    gotPid: (pid: number | undefined) => void = () => {};
  const pid = new Promise<number | undefined>((done) => (gotPid = done));
  const end = (): void => {
    ended = true;
    gotPid(undefined);
    for (const step of input.splice(0)) step(null);
  };
  const fail = (e: unknown): void => {
    end();
    for (const l of own.error) l(e);
  };
  const start = (): void => {
    if (ended) return;
    const failure = host().vtexError;
    if (failure) return fail(new Error(failure));
    let p: ChildProcess;
    try {
      p = run();
    } catch (e) {
      return fail(e);
    }
    proc = p;
    p.pid.then(gotPid, () => gotPid(undefined));
    p.stdout.on('data', (c) => out.forEach((l) => l(c)));
    p.stderr.on('data', (c) => err.forEach((l) => l(c)));
    p.on('exit', (code, signal) => own.exit.forEach((l) => l(code, signal)));
    p.on('close', (code, signal) => own.close.forEach((l) => l(code, signal)));
    p.on('error', (e) => own.error.forEach((l) => l(e)));
    for (const step of input.splice(0)) step(p);
  };
  const send = (step: (p: ChildProcess) => unknown): unknown => {
    if (proc) return step(proc);
    if (ended) return Promise.resolve(undefined);
    return new Promise((resolve, reject) =>
      input.push((p) => {
        if (!p) return resolve(undefined);
        try {
          Promise.resolve(step(p)).then(resolve, reject);
        } catch (e) {
          reject(e);
        }
      }),
    );
  };
  const on = <E extends keyof ProcessListeners>(event: E, listener: ProcessListeners[E]): void => {
    own[event].push(listener);
  };
  probe.then(start, start);
  return {
    pid,
    stdout: { on: (_event, listener) => out.push(listener) },
    stderr: { on: (_event, listener) => err.push(listener) },
    stdin: { write: (data) => send((p) => p.stdin.write(data)), end: () => send((p) => p.stdin.end()) },
    on,
    kill: (signal) => {
      if (proc) return proc.kill(signal);
      if (!ended) {
        end();
        for (const l of own.close) l(null, signal ?? null);
      }
      return Promise.resolve(undefined);
    },
  };
}
export function spawnVtex(
  env: HostEnv | null,
  args: readonly string[],
  cwd?: string | null,
  color?: boolean,
): ChildProcess {
  const run = (): ChildProcess => {
    const S = host();
    const opts: SpawnOptions = { cwd: cwd || S.home };
    const e = inFolder(envVars(env, color), opts.cwd);
    if (e) opts.env = e;
    if (win()) {
      opts.shell = true;
      return bridge().childProcess.spawn(S.vtex, winArgs(args), opts);
    }
    return bridge().childProcess.spawn(S.vtex, args, opts);
  };
  return host().vtex === null && locating ? afterProbe(locating, run) : run();
}
export function capture(env: HostEnv | null, args: readonly string[], timeoutMs = 90000): Promise<CaptureResult> {
  return new Promise((resolve) => {
    let out = '',
      err = '',
      done = false,
      timer: ReturnType<typeof setTimeout> | undefined = undefined,
      proc: ChildProcess;
    const finish = (code: number | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, code, out, err });
    };
    try {
      proc = spawnVtex(env, args, host().home);
    } catch (e) {
      resolve({ ok: false, code: null, out: '', err: errorText(e) });
      return;
    }
    proc.stdout.on('data', (c) => {
      out += c;
    });
    proc.stderr.on('data', (c) => {
      err += c;
    });
    proc.on('error', (e) => {
      err += errorText(e);
      finish(null);
    });
    proc.on('close', (code) => finish(code));
    proc.on('exit', (code) => setTimeout(() => finish(code), 400));
    Promise.resolve(proc.stdin.end()).catch(() => {});
    timer = setTimeout(() => {
      Promise.resolve(proc.kill()).catch(() => {});
      err += 'Timed out';
      finish(null);
    }, timeoutMs);
  });
}
