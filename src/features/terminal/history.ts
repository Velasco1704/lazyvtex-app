import { schedule } from '../../app/scheduler.js';
import type { HistoryEntry, TerminalSession } from '../../app/state.js';
import { S } from '../../app/state.js';
import { bridge, desktop } from '../../platform/desktop.js';
import { win } from '../../platform/paths.js';
import { claudeProjectDir, historyScript, parseHistory } from './domain/claude.js';

const HIST_TTL = 20000;
export function histOf(dir: string | null | undefined): HistoryEntry | null {
  if (!dir || win() || !desktop || !desktop.childProcess || !S.home) return null;
  const h = ((S.hist ||= {})[dir] ||= { items: null, at: 0, busy: false });
  if (!h.busy && Date.now() - h.at > HIST_TTL) loadHist(dir, h);
  return h;
}
async function loadHist(dir: string, h: HistoryEntry): Promise<void> {
  h.busy = true;
  try {
    const r = await bridge().childProcess.exec(historyScript(claudeProjectDir(S.home, dir)), {
      timeout: 8000,
    });
    h.items = r && r.code === 0 ? parseHistory(r.stdout) : h.items || [];
  } catch {
    h.items = h.items || [];
  }
  h.at = Date.now();
  h.busy = false;
  schedule();
}
export function histStale(dir: string): void {
  const h = S.hist && S.hist[dir];
  if (h) h.at = 0;
}
export function sessionTitle(s: TerminalSession): string {
  if (s.kind !== 'claude' || !s.claudeId) return s.title || '';
  const h = histOf(s.cwd),
    hit = h && h.items && h.items.find((i) => i.id === s.claudeId);
  return hit ? hit.title : s.title || '';
}
