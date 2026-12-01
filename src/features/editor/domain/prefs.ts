import { isRecord } from '../../../shared/json.js';

export interface EditorPrefs {
  readonly fontSize: number;
  readonly wordWrap: boolean;
  readonly minimap: boolean;
  readonly lineNumbers: boolean;
}
export const FONT_MIN = 9.5,
  FONT_MAX = 21.5;
const LINE_RATIO = 1.52;
export const DEFAULT_PREFS: EditorPrefs = { fontSize: 12.5, wordWrap: false, minimap: true, lineNumbers: true };
const flag = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
const size = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(FONT_MAX, Math.max(FONT_MIN, value))
    : DEFAULT_PREFS.fontSize;
export function prefsOf(saved: unknown): EditorPrefs {
  const from = isRecord(saved) ? saved : {};
  return {
    fontSize: size(from.fontSize),
    wordWrap: flag(from.wordWrap, DEFAULT_PREFS.wordWrap),
    minimap: flag(from.minimap, DEFAULT_PREFS.minimap),
    lineNumbers: flag(from.lineNumbers, DEFAULT_PREFS.lineNumbers),
  };
}
export const lineHeightOf = (fontSize: number): number => Math.round(fontSize * LINE_RATIO);
export const samePrefs = (a: EditorPrefs, b: EditorPrefs): boolean =>
  a.fontSize === b.fontSize && a.wordWrap === b.wordWrap && a.minimap === b.minimap && a.lineNumbers === b.lineNumbers;
