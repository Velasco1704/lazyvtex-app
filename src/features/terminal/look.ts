import { saveConfig } from '../../app/config.js';
import { schedule } from '../../app/scheduler.js';
import { allSessions } from '../../app/selectors.js';
import { S } from '../../app/state.js';
import type { DesktopTerminal } from '../../platform/desktop.js';
import { desktop } from '../../platform/desktop.js';
import type { GhosttyReport, TerminalLook } from './domain/look.js';
import {
  DEFAULT_LOOK,
  NO_GHOSTTY,
  fontChoices,
  inherits,
  lookOf,
  reportOf,
  sameLook,
  sameReport,
  xtermFamily,
} from './domain/look.js';
import { nativeHost, nativeTerm } from './native.js';

const PANEL_COLOUR = '--term-bg';
let sent: TerminalLook | null = null;
let installed: readonly string[] | null = null;
let asked = false;
let report: GhosttyReport = NO_GHOSTTY;
let reportAsked = false;
let reportChanged: (() => void) | null = null;
let watchingHost = false;

export const terminalLook = (): TerminalLook => lookOf(S.config.terminal);
export function setTerminalLook(change: Partial<TerminalLook>): void {
  const next = lookOf({ ...terminalLook(), ...change });
  S.config.terminal = next;
  saveConfig();
  applyLook();
  schedule();
}
export function resetTerminalLook(): void {
  setTerminalLook(DEFAULT_LOOK);
}
function paintPanel(): void {
  const colour = inherits(terminalLook(), report) ? report.background : '';
  const style = document.documentElement.style;
  if (colour) style.setProperty(PANEL_COLOUR, colour);
  else style.removeProperty(PANEL_COLOUR);
}
function noteReport(next: GhosttyReport): void {
  const same = sameReport(report, next);
  report = next;
  paintPanel();
  if (!same && reportChanged) reportChanged();
}
function watchHost(host: DesktopTerminal): void {
  if (watchingHost || !host.watchLook) return;
  watchingHost = true;
  Promise.resolve(host.watchLook((answer) => noteReport(reportOf(answer)))).catch(() => {
    watchingHost = false;
  });
}
export function sendNativeLook(again = false): void {
  if (!nativeTerm()) return;
  const look = terminalLook();
  if (!again && sent && sameLook(sent, look)) return;
  const host = nativeHost();
  if (!host.configure) return;
  watchHost(host);
  sent = look;
  Promise.resolve(host.configure(look)).then(
    (answer) => noteReport(reportOf(answer)),
    () => {
      sent = null;
    },
  );
}
export function ghosttyLook(changed: () => void): GhosttyReport {
  reportChanged = changed;
  if (!reportAsked && nativeTerm()) {
    reportAsked = true;
    sendNativeLook(true);
  }
  return report;
}
export function forgetNativeLook(): void {
  sent = null;
  report = NO_GHOSTTY;
  reportAsked = false;
  reportChanged = null;
  watchingHost = false;
  paintPanel();
}
export function applyLook(): void {
  sendNativeLook();
  paintPanel();
  const look = terminalLook();
  for (const s of allSessions()) {
    const term = s.term;
    if (!term) continue;
    term.options.fontFamily = xtermFamily(look.font);
    term.options.fontSize = look.fontSize;
    term.options.fontWeight = look.thicker ? '500' : 'normal';
    s.fit?.fit();
  }
}
export function terminalFonts(listed: () => void): string[] {
  if (!asked) {
    asked = true;
    const host = desktop?.terminal;
    if (host?.fonts)
      Promise.resolve(host.fonts()).then(
        (names) => {
          installed = Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : null;
          listed();
        },
        () => {},
      );
  }
  return fontChoices(installed, terminalLook().font);
}
