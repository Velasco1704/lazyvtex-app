import type { CursorPosition, LineEnding } from '../types.js';

export const lineEndingOf = (text: string): LineEnding => (text.includes('\r\n') ? 'CRLF' : 'LF');
export const withLineEnding = (text: string, ending: LineEnding): string =>
  ending === 'CRLF' ? text.replace(/\r?\n/g, '\r\n') : text;
export function indentationOf(text: string): string {
  const indents = text
    .slice(0, 20000)
    .split('\n')
    .map((line) => /^[ \t]+(?=\S)/.exec(line)?.[0])
    .filter((indent): indent is string => !!indent);
  if (indents.some((indent) => indent.startsWith('\t'))) return 'Tab Size: 4';
  const smallest = indents.reduce((least, indent) => Math.min(least, indent.length), Infinity);
  return 'Spaces: ' + (Number.isFinite(smallest) ? smallest : 2);
}
export function cursorAt(text: string, offset: number): CursorPosition {
  const before = text.slice(0, offset);
  let line = 1;
  for (let i = before.indexOf('\n'); i !== -1; i = before.indexOf('\n', i + 1)) line++;
  return { line, column: offset - before.lastIndexOf('\n') };
}
export const firstLineOf = (text: string): string => /^[^\r\n]*/.exec(text.slice(0, 400))?.[0] ?? '';
