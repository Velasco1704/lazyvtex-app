import type { Tokens } from '../types.js';

export const NO_TOKENS: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
export const totalTokens = (t: Tokens): number => t.input + t.output + t.cacheRead + t.cacheWrite;
export const addTokens = (a: Tokens, b: Tokens): Tokens => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});
const UNITS: readonly (readonly [number, string])[] = [
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'k'],
];
const trimmed = (value: number, digits: number): string => String(Number(value.toFixed(digits)));
export function compactTokens(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  const n = Math.round(count);
  for (const [size, unit] of UNITS) {
    if (n < size) continue;
    const scaled = n / size,
      text = scaled >= 99.95 ? String(Math.round(scaled)) : trimmed(scaled, 1);
    if (text === '1000') continue;
    return text + unit;
  }
  const next = UNITS.find(([size]) => n >= size * 0.9995);
  return next ? '1' + next[1] : String(n);
}
export const tokenBreakdown = (t: Tokens): string =>
  compactTokens(t.input) +
  ' in · ' +
  compactTokens(t.output) +
  ' out · ' +
  compactTokens(t.cacheRead) +
  ' cache read · ' +
  compactTokens(t.cacheWrite) +
  ' cache written';
const two = (n: number): string => (n < 10 ? '0' + n : String(n));
export function runningTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return d + 'd ' + h + 'h';
  if (h > 0) return h + 'h ' + two(m) + 'm';
  if (m > 0) return m + 'm ' + two(s % 60) + 's';
  return s + 's';
}
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
export function modelName(id: string): string {
  if (!id.startsWith('claude-')) return id;
  const parts = id
    .slice(7)
    .replace(/-\d{8}$/, '')
    .split('-');
  const words = parts.filter((p) => /^[a-z]+$/.test(p)),
    numbers = parts.filter((p) => /^\d+$/.test(p));
  if (!words.length) return id;
  return words.map(capital).join(' ') + (numbers.length ? ' ' + numbers.join('.') : '');
}
export function cutText(raw: string, max = 0): string {
  let s = raw;
  const tail = s.match(/\\+$/);
  if (tail && tail[0].length % 2) s = s.slice(0, -1);
  s = s.replace(/\\u[0-9a-fA-F]{0,3}$/, '');
  let text = s;
  try {
    const v: unknown = JSON.parse('"' + s + '"');
    if (typeof v === 'string') text = v;
  } catch {}
  text = text.replace(/\s+/g, ' ').trim();
  return max > 0 && text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}
