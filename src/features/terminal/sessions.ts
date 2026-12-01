import { act, runAction } from '../../app/actions.js';
import { saveConfig } from '../../app/config.js';
import { applyLayout, setDock, stacked } from '../../app/layout.js';
import { render, schedule } from '../../app/scheduler.js';
import { pickedProject, runningCount } from '../../app/selectors.js';
import type {
  Env,
  HistoryItem,
  OpenSessionOptions,
  Project,
  SessionKind,
  TerminalBackend,
  TerminalSession,
} from '../../app/state.js';
import { MAX_PROCS, S, curEnv, tx } from '../../app/state.js';
import { bridge, desktop } from '../../platform/desktop.js';
import { readText } from '../../platform/fs.js';
import { P } from '../../platform/paths.js';
import { baseName } from '../../shared/path.js';
import { uuid } from '../../shared/uuid.js';
import { el } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { nativeBackend, xtermBackend } from './backends.js';
import { PRELOAD } from './domain/claude.js';
import { histStale } from './history.js';
import { dropQuick, preloadPath } from './lifecycle.js';
import { nativeTerm } from './native.js';

let termSeq = 0;
const unset = (): never => {
  throw new Error('The terminal backend is not set yet');
};
const PENDING_BACKEND: TerminalBackend = {
  open: unset,
  start: unset,
  fit: unset,
  focus: unset,
  paste: unset,
  notice: unset,
  tail: unset,
  kill: unset,
  dispose: unset,
};
export async function writePreload(): Promise<void> {
  try {
    const d = bridge();
    await d.fs.mkdir(P(S.home, '.lazyvtex', 'term'), { recursive: true });
    if ((await readText(preloadPath())) !== PRELOAD) await d.fs.writeFile(preloadPath(), PRELOAD, 'utf8');
    S.preload = true;
  } catch {
    S.preload = false;
  }
}
export const canTerminal = (): boolean =>
  !!(desktop && (nativeTerm() || (desktop.pty && typeof Terminal !== 'undefined')));
export function openSession(env: Env, kind: SessionKind, o: OpenSessionOptions = {}): TerminalSession | null {
  if (!canTerminal()) {
    toast('This version of the Claude desktop app cannot open a terminal. Update it and try again.', true);
    return null;
  }
  if (runningCount() >= MAX_PROCS) {
    toast('Too many commands and terminals are open at once. Close one and try again.', true);
    return null;
  }
  const x = tx(env),
    s = makeSession(env, kind, o);
  x.sessions.push(s);
  x.active = s.id;
  S.config.dock = 'terminal';
  S.config.termOpen = true;
  if (stacked()) S.config.drawerOpen = true;
  saveConfig();
  applyLayout();
  schedule();
  return s;
}
export function makeSession(env: Env, kind: SessionKind, o: OpenSessionOptions = {}): TerminalSession {
  const p = o.dir ? null : o.project === undefined ? pickedProject(env) : o.project;
  const cwd = o.dir || (p && p.dir) || env.folder || S.home;
  const resumeId = kind === 'claude' && o.resumeId ? o.resumeId : null;
  const s: TerminalSession = {
    id: 't' + ++termSeq,
    envId: env.id,
    kind,
    resume: !resumeId && !!o.resume,
    resumeId,
    claudeId: kind === 'claude' ? resumeId || (o.resume ? null : uuid()) : null,
    title: o.title || '',
    cwd,
    name: p ? p.name : baseName(cwd) || 'home',
    ...(kind === 'shell' && o.command ? { command: o.command } : {}),
    state: 'idle',
    exited: false,
    code: null,
    pty: null,
    opened: false,
    started: false,
    lastData: 0,
    lastKey: 0,
    burst: 0,
    tray: [],
    n: 0,
    cols: 80,
    rows: 24,
    host: el('div', { class: 'xhost' }),
    t: PENDING_BACKEND,
  };
  s.t = nativeTerm() ? nativeBackend(env, s) : xtermBackend(env, s);
  return s;
}
export function toggleQuick(force?: boolean): void {
  const env = curEnv();
  if (!env || S.phase !== 'ready') return;
  const open = force === undefined ? !S.quickOpen : !!force,
    x = tx(env);
  if (!open) {
    S.quickOpen = false;
    if (x.quick && x.quick.native) Promise.resolve(x.quick.native.blur()).catch(() => {});
    schedule();
    return;
  }
  if (!canTerminal()) {
    toast('This version of the Claude desktop app cannot open a terminal. Update it and try again.', true);
    return;
  }
  if (!x.quick) {
    if (runningCount() >= MAX_PROCS) {
      toast('Too many commands and terminals are open at once. Close one and try again.', true);
      return;
    }
    x.quick = makeSession(env, 'shell', {});
    x.quick.quick = true;
  }
  S.quickOpen = true;
  render();
  const q = x.quick;
  for (const ms of [30, 250, 700])
    setTimeout(() => {
      if (S.quickOpen && tx(env).quick === q && q.opened && !q.exited) q.t.focus();
    }, ms);
}
export function restartQuick(): void {
  const env = curEnv();
  if (!env || S.phase !== 'ready') return;
  dropQuick(tx(env));
  toggleQuick(true);
}
export function closeSession(env: Env, s: TerminalSession): void {
  const x = tx(env);
  s.t.kill();
  s.exited = true;
  try {
    s.t.dispose();
  } catch {}
  x.sessions = x.sessions.filter((v) => v !== s);
  if (s.kind === 'claude') histStale(s.cwd);
  const last = x.sessions[x.sessions.length - 1];
  if (x.active === s.id) x.active = last ? last.id : null;
  schedule();
}
export function askCloseSession(env: Env, s: TerminalSession): void {
  if (s.exited || s.kind !== 'claude') return closeSession(env, s);
  runAction(
    env,
    act('Close the session in ' + s.name + '?', null, {
      warn: 'Claude Code stops. The conversation stays under History in the sidebar, and you can open it again from there.',
      runLabel: 'Close it',
      submit: () => closeSession(env, s),
    }),
  );
}
export function closeAllSessions(env: Env): void {
  for (const s of [...tx(env).sessions]) closeSession(env, s);
  dropQuick(tx(env));
}
export function resumeConversation(env: Env, p: Project | null, item: HistoryItem, dir?: string | null): void {
  const x = tx(env),
    open = x.sessions.find((v) => v.claudeId === item.id);
  if (open) {
    x.active = open.id;
    setDock('terminal');
    return;
  }
  openSession(env, 'claude', { project: p, dir, resumeId: item.id, title: item.title });
}
