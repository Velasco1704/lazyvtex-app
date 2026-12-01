import { isRecord } from '../../../shared/json.js';

export interface TerminalLook {
  readonly font: string;
  readonly fontSize: number;
  readonly thicker: boolean;
  readonly inherit: boolean;
}
export interface GhosttyReport {
  readonly found: boolean;
  readonly theme: string;
  readonly font: string;
  readonly fontSize: number;
  readonly background: string;
  readonly missingTheme: string;
}
export const TERM_SIZE_MIN = 10,
  TERM_SIZE_MAX = 20;
export const DEFAULT_LOOK: TerminalLook = { font: '', fontSize: 13, thicker: true, inherit: true };
export const NO_GHOSTTY: GhosttyReport = {
  found: false,
  theme: '',
  font: '',
  fontSize: 0,
  background: '',
  missingTheme: '',
};
const FALLBACK_FONTS = "ui-monospace, 'SF Mono', SFMono-Regular, 'JetBrains Mono', Menlo, Consolas, monospace";
const COMMON_FONTS = [
  'SF Mono',
  'Menlo',
  'Monaco',
  'JetBrains Mono',
  'Fira Code',
  'Cascadia Code',
  'Source Code Pro',
  'IBM Plex Mono',
  'Consolas',
  'Courier New',
];
const FONT_NAME_MAX = 64;
const UNSAFE_NAME = /[\u0000-\u001f\u007f"'\\]/;
const fontName = (value: unknown): string => {
  if (typeof value !== 'string') return DEFAULT_LOOK.font;
  const name = value.trim();
  return name.length > FONT_NAME_MAX || UNSAFE_NAME.test(name) ? DEFAULT_LOOK.font : name;
};
const size = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(TERM_SIZE_MAX, Math.max(TERM_SIZE_MIN, value))
    : DEFAULT_LOOK.fontSize;
export function lookOf(saved: unknown): TerminalLook {
  const from = isRecord(saved) ? saved : {};
  return {
    font: fontName(from.font),
    fontSize: size(from.fontSize),
    thicker: typeof from.thicker === 'boolean' ? from.thicker : DEFAULT_LOOK.thicker,
    inherit: typeof from.inherit === 'boolean' ? from.inherit : DEFAULT_LOOK.inherit,
  };
}
export const sameLook = (a: TerminalLook, b: TerminalLook): boolean =>
  a.font === b.font && a.fontSize === b.fontSize && a.thicker === b.thicker && a.inherit === b.inherit;
const REPORT_NAME_MAX = 128;
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const reportName = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const name = value.trim();
  return name.length > REPORT_NAME_MAX || UNSAFE_NAME.test(name) ? '' : name;
};
export function reportOf(answer: unknown): GhosttyReport {
  if (!isRecord(answer)) return NO_GHOSTTY;
  const missingTheme = reportName(answer.missingTheme);
  if (answer.found !== true) return { ...NO_GHOSTTY, missingTheme };
  const size = answer.fontSize,
    colour = answer.background;
  return {
    found: true,
    theme: reportName(answer.theme),
    font: reportName(answer.font),
    fontSize: typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 0,
    background: typeof colour === 'string' && HEX_COLOUR.test(colour) ? colour.toLowerCase() : '',
    missingTheme,
  };
}
export const sameReport = (a: GhosttyReport, b: GhosttyReport): boolean =>
  a.found === b.found &&
  a.theme === b.theme &&
  a.font === b.font &&
  a.fontSize === b.fontSize &&
  a.background === b.background &&
  a.missingTheme === b.missingTheme;
export const inherits = (look: TerminalLook, report: GhosttyReport): boolean => look.inherit && report.found;
function foundLook(look: TerminalLook, report: GhosttyReport): string {
  const size = (report.fontSize || look.fontSize) + ' px';
  return (
    (report.theme ? 'the theme ' + report.theme : 'the colours') +
    ' and ' +
    (report.font ? 'the font ' + report.font + ' at ' + size : 'the text at ' + size)
  );
}
export function ghosttyHint(look: TerminalLook, report: GhosttyReport): string {
  const missing = report.missingTheme;
  if (!report.found)
    return missing
      ? 'The theme ' +
          missing +
          ' of your Ghostty configuration was not found, so the terminals keep the look of LazyVtex.'
      : 'No Ghostty configuration was found on this computer, so the terminals keep the look of LazyVtex.';
  const told = look.inherit
    ? 'The terminals use ' + foundLook(look, report) + ' of your Ghostty configuration.'
    : 'Found ' + foundLook(look, report) + ' in your Ghostty configuration. The terminals keep the look of LazyVtex.';
  return missing ? told + ' Its theme ' + missing + ' was not found.' : told;
}
export const xtermFamily = (font: string): string => (font ? "'" + font + "', " + FALLBACK_FONTS : FALLBACK_FONTS);
export function fontChoices(installed: readonly string[] | null, current: string): string[] {
  const names = new Set((installed ?? COMMON_FONTS).map(fontName).filter(Boolean));
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  return current && !names.has(current) ? [current, ...sorted] : sorted;
}
