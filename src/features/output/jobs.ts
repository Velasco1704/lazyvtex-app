import type { JobRequest } from '../../app/actions.js';
import { emitJobEnd, emitStatusChange } from '../../app/events.js';
import { revealOutput } from '../../app/layout.js';
import { loadSession } from '../../app/providers.js';
import { schedule } from '../../app/scheduler.js';
import { runningCount } from '../../app/selectors.js';
import type { Env, Job, JobLineKind } from '../../app/state.js';
import { MAX_LINES, MAX_PROCS, S, curEnv, rt } from '../../app/state.js';
import { notify } from '../../platform/notify.js';
import { spawnGit, spawnVtex } from '../../platform/process.js';
import type { AnsiSegment } from '../../shared/ansi.js';
import { ansiLine, cleanLine } from '../../shared/ansi.js';
import { errorText, messageOf } from '../../shared/error.js';
import { tildify } from '../../shared/path.js';
import { span } from '../../shared/time.js';
import { toast } from '../../ui/toast.js';
import { looksLikePrompt } from './domain/prompt.js';
import { scheduleLog } from './log.js';

type Slot = 0 | 1;
let jobSeq = 0;
export function pushLine(job: Job, kind: JobLineKind, text: string, segs?: AnsiSegment[] | null): void {
  const last = job.lines[job.lines.length - 1];
  if (text === '' && (!last || last.t === '')) return;
  job.lines.push(segs ? { k: kind, t: text, s: segs } : { k: kind, t: text });
  job.total++;
  if (job.lines.length > MAX_LINES) job.lines.splice(0, job.lines.length - MAX_LINES);
}
const asked = (job: Job): string =>
  cleanLine(job.partial[0]) || cleanLine(job.partial[1]) || (job.lines.at(-1)?.t ?? '');
function closeInput(job: Job): void {
  if (job.inputClosed || !job.proc) return;
  job.inputClosed = true;
  job.ask = false;
  Promise.resolve(job.proc.stdin.end()).catch(() => {});
  schedule();
}
function feed(job: Job, slot: Slot, chunk: string): void {
  let pending = job.partial[slot] + chunk,
    i: number;
  while ((i = pending.indexOf('\n')) !== -1) {
    const l = ansiLine(pending.slice(0, i), job.sgr[slot]);
    pushLine(job, slot ? 'err' : 'out', l.t, l.s);
    if (job.inputEnd?.line.test(l.t)) closeInput(job);
    pending = pending.slice(i + 1);
  }
  if (pending.length > 8192) {
    const at = pending.lastIndexOf('\r');
    pending = at > 0 ? pending.slice(at) : pending.slice(-4096);
  }
  job.partial[slot] = pending;
  const question = asked(job);
  if (job.autoYes && !job.answered && job.autoYes.test(question)) {
    job.answered = true;
    pushLine(job, 'meta', '↳ answered yes: you confirmed it in LazyVtex');
    sendInput(job, 'y\n');
    return scheduleLog();
  }
  const ask = !job.inputClosed && looksLikePrompt(question);
  if (ask !== job.ask) {
    job.ask = ask;
    schedule();
  }
  scheduleLog();
}
export function startJob(env: Env, o: JobRequest): Job {
  const r = rt(env);
  const job: Job = {
    id: ++jobSeq,
    envId: env.id,
    args: o.args,
    title: (o.program === 'git' ? 'git ' : 'vtex ') + o.args.join(' '),
    program: o.program || 'vtex',
    kind: o.kind || 'cmd',
    key: o.key || null,
    tagName: o.tagName || '',
    cwd: o.cwd || null,
    state: 'running',
    code: null,
    lines: [],
    total: 0,
    partial: ['', ''],
    startedAt: Date.now(),
    endedAt: null,
    stopRequested: false,
    ask: false,
    proc: null,
    refresh: o.refresh || {},
    onDone: o.onDone || null,
    quiet: !!o.quiet,
    autoYes: o.autoYes || null,
    answered: false,
    inputEnd: o.inputEnd || null,
    inputClosed: false,
    sgr: [{}, {}],
  };
  pushLine(job, 'meta', '$ ' + job.title);
  if (o.cwd && o.cwd !== S.home) pushLine(job, 'where', '  in ' + tildify(o.cwd, S.home));
  r.jobs.push(job);
  r.activeJob = job.id;
  if (runningCount() > MAX_PROCS) {
    job.state = 'failed';
    job.endedAt = Date.now();
    pushLine(job, 'err', '✗ Too many commands and terminals are running at once. Stop one and try again.');
    schedule();
    return job;
  }
  try {
    const proc = o.program === 'git' ? spawnGit(o.args, o.cwd) : spawnVtex(env, o.args, o.cwd, true);
    job.proc = proc;
    proc.stdout.on('data', (c) => feed(job, 0, c));
    proc.stderr.on('data', (c) => feed(job, 1, c));
    proc.on('error', (e) => endJob(job, null, errorText(e)));
    proc.on('close', (code) => endJob(job, code));
    proc.on('exit', (code) => setTimeout(() => endJob(job, code), 500));
  } catch (e) {
    endJob(job, null, errorText(e));
  }
  if (!o.quiet) revealOutput();
  schedule();
  scheduleLog();
  emitStatusChange();
  return job;
}
function endJob(job: Job, code: number | null, failure?: string): void {
  if (job.state !== 'running') return;
  for (const slot of [0, 1] as const) {
    const l = ansiLine(job.partial[slot], job.sgr[slot]);
    if (l.t) pushLine(job, slot ? 'err' : 'out', l.t, l.s);
    job.partial[slot] = '';
  }
  job.endedAt = Date.now();
  job.code = code;
  job.ask = false;
  const secs = Math.max(1, Math.round((job.endedAt - job.startedAt) / 1000));
  if (failure) {
    job.state = 'failed';
    pushLine(job, 'err', '✗ cannot run ' + (job.program === 'git' ? 'git' : S.vtex) + ': ' + failure);
  } else if (job.stopRequested) {
    job.state = 'stopped';
    pushLine(job, 'meta', '■ stopped');
  } else if (code === 0) {
    job.state = 'done';
    pushLine(job, 'meta', '✓ finished in ' + span(secs).replace('<1m', secs + 's'));
  } else {
    job.state = 'failed';
    pushLine(job, 'meta', '✗ exit code ' + (code == null ? '?' : code));
  }
  const env = S.config.envs.find((e) => e.id === job.envId);
  if (env) {
    const sel = env === curEnv();
    loadSession(env).then(() => {
      emitJobEnd(env, job, sel);
      schedule();
      emitStatusChange();
    });
    if (job.onDone) {
      try {
        job.onDone(job);
      } catch (e) {
        console.error(e);
      }
    }
    if (
      !job.quiet &&
      (!document.hasFocus() || !sel) &&
      (secs >= 15 || job.state === 'failed') &&
      job.state !== 'stopped'
    ) {
      notify(env.name + ': ' + job.title + (job.state === 'done' ? ' finished in ' + secs + 's' : ' failed'));
    }
  }
  schedule();
  scheduleLog();
  emitStatusChange();
}
export function stopJob(job: Job | null | undefined): void {
  if (!job || job.state !== 'running' || !job.proc) return;
  const proc = job.proc;
  job.stopRequested = true;
  const kill = (sig: string): Promise<unknown> => Promise.resolve(proc.kill(sig)).catch(() => {});
  kill('SIGINT');
  setTimeout(() => {
    if (job.state === 'running') kill('SIGTERM');
  }, 2500);
  setTimeout(() => {
    if (job.state === 'running') {
      kill('SIGKILL');
      endJob(job, null);
    }
  }, 6000);
  schedule();
}
export function sendInput(job: Job | null | undefined, text: string): void {
  if (!job || job.state !== 'running' || !job.proc || job.inputClosed) return;
  const last = !!job.inputEnd?.question?.test(asked(job));
  const sent = Promise.resolve(job.proc.stdin.write(text));
  sent.catch((e: unknown) => toast('Could not send: ' + messageOf(e), true));
  if (last) sent.then(() => closeInput(job)).catch(() => {});
  job.ask = false;
  schedule();
}
export function closeJob(env: Env, job: Job): void {
  const r = rt(env);
  r.jobs = r.jobs.filter((j) => j !== job);
  if (r.activeJob === job.id) r.activeJob = r.jobs.at(-1)?.id ?? null;
  schedule();
  scheduleLog();
}
