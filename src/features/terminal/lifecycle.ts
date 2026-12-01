import { schedule } from '../../app/scheduler.js';
import { activeSession, allSessions, envOfSession } from '../../app/selectors.js';
import type { AgentState, Env, TerminalRuntime, TerminalSession } from '../../app/state.js';
import { S, curEnv, tx } from '../../app/state.js';
import { notify } from '../../platform/notify.js';
import { P } from '../../platform/paths.js';
import { claudeCommand, termScript } from './domain/claude.js';
import type { LengthOf } from './types.js';

export const preloadPath = (): string => P(S.home, '.lazyvtex', 'term', 'preload.cjs');
export function dropQuick(x: TerminalRuntime): void {
  const q = x.quick;
  if (!q) return;
  x.quick = null;
  try {
    q.t.kill();
  } catch {}
  q.exited = true;
  try {
    q.t.dispose();
  } catch {}
}
export function launchScript(env: Env, s: TerminalSession): string {
  return termScript({
    cwd: s.cwd,
    shell: S.baseEnv && S.baseEnv.SHELL,
    path: S.baseEnv && S.baseEnv.PATH,
    preload: S.preload ? preloadPath() : null,
    vtexHome: env.home || null,
    command: s.kind === 'claude' ? claudeLaunch(s) : s.command || null,
  });
}
export const claudeLaunch = (s: TerminalSession): string =>
  claudeCommand({ resume: s.resume, resumeId: s.resumeId, sessionId: s.resumeId ? null : s.claudeId });
export function endSession(s: TerminalSession, code: number | null, error?: string): void {
  if (s.exited) return;
  s.exited = true;
  s.code = code;
  s.state = 'idle';
  if (s.quick) {
    const e = S.config.envs.find((v) => v.id === s.envId),
      x = e && tx(e);
    if (x && x.quick === s) {
      dropQuick(x);
      if (e === curEnv()) S.quickOpen = false;
    }
    schedule();
    return;
  }
  try {
    s.t.notice(
      '\r\n\x1b[2m' +
        (error ? 'Could not run: ' + error : 'This session ended' + (code ? ' (exit ' + code + ')' : '') + '.') +
        '\x1b[0m\r\n',
    );
  } catch {}
  schedule();
}
export function noteOutput(s: TerminalSession, d: LengthOf): void {
  if (s.kind !== 'claude') return;
  const now = Date.now();
  if (now - s.lastKey < 250) return;
  s.lastData = now;
  s.burst += d.length;
  if (s.state !== 'working' && s.burst > 240) setSessionState(s, 'working');
}
const pageFocused = (): boolean => document.hasFocus() || allSessions().some((v) => v.focused);
export function setSessionState(s: TerminalSession, state: AgentState): void {
  if (s.state === state) return;
  s.state = state;
  const env = envOfSession(s);
  if (state === 'needs' && env && (document.hidden || !pageFocused() || env !== curEnv() || activeSession(env) !== s))
    notify(env.name + ': Claude needs you in ' + s.name);
  schedule();
}
