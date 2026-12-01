import { schedule } from '../../app/scheduler.js';
import { envOfSession, liveSessions } from '../../app/selectors.js';
import type { TerminalImage, TerminalSession } from '../../app/state.js';
import { tx } from '../../app/state.js';
import { escPath, needsReply } from './domain/prompt.js';
import { scanImages } from './images.js';
import { setSessionState } from './lifecycle.js';
import { tailLines } from './tail.js';

const TRAY_GRACE = 2500;
function inPrompt(g: TerminalImage, text: string, flat: string): boolean {
  if (g.n && new RegExp('\\[Image #' + g.n + '\\]').test(text)) return true;
  const esc = escPath(g.path);
  return flat.includes(g.path) || flat.includes(esc) || (!!g.name && flat.includes(g.name));
}
function pruneTray(s: TerminalSession, lines: readonly string[]): void {
  const env = envOfSession(s);
  if (!env || !s.tray.length) return;
  const x = tx(env),
    text = lines.join('\n'),
    flat = lines.join(''),
    now = Date.now(),
    miss = (s.trayMiss ||= {});
  const keep = s.tray.filter((id) => {
    const g = x.images.find((v) => v.id === id);
    if (!g) return false;
    if (now - (g.sentAt || g.at) < TRAY_GRACE || inPrompt(g, text, flat)) {
      delete miss[id];
      return true;
    }
    const seen = (miss[id] || 0) + 1;
    miss[id] = seen;
    return seen < 2;
  });
  if (keep.length !== s.tray.length) {
    for (const id of s.tray) if (!keep.includes(id)) delete miss[id];
    s.tray = keep;
    schedule();
  }
}
export function termTick(): void {
  const now = Date.now();
  for (const s of liveSessions()) {
    if (!s.tray.length || s.trayChecking) continue;
    s.trayChecking = true;
    tailLines(s, 12).then(
      (lines) => {
        s.trayChecking = false;
        if (!s.exited) pruneTray(s, lines);
      },
      () => {
        s.trayChecking = false;
      },
    );
  }
  for (const s of liveSessions()) {
    if (s.kind !== 'claude') continue;
    if (s.state === 'working' && now - s.lastData > 1500) {
      s.burst = 0;
      if (s.checking) continue;
      s.checking = true;
      const at = s.lastData;
      tailLines(s, 16).then(
        (lines) => {
          s.checking = false;
          if (s.exited || s.lastData !== at || s.state !== 'working') return;
          setSessionState(s, needsReply(lines) ? 'needs' : 'idle');
          const env = envOfSession(s);
          if (env) scanImages(env, s);
        },
        () => {
          s.checking = false;
        },
      );
    } else if (s.state !== 'working' && now - s.lastData > 1500) s.burst = 0;
  }
}
