import type { JsonObject, JsonProblem, ReadResult } from '../types.js';

export const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));
export const pretty = (v: unknown): string => JSON.stringify(v, null, 2);
export const list = (text: string | null | undefined): string[] =>
  String(text || '')
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
export const isObj = (v: unknown): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v);
export const isList = (v: unknown): v is unknown[] => Array.isArray(v);
export function oneOf<T>(items: readonly T[], v: unknown): v is T {
  const wide: readonly unknown[] = items;
  return wide.includes(v);
}
export function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new TypeError('Cannot read properties of ' + v);
  return v;
}
export const failed = <T>(p: ReadResult<T>): p is Extract<ReadResult<T>, { readonly error: string }> => !!p.error;
const isProblem = (e: unknown): e is JsonProblem => isObj(e) && typeof e.index === 'number';
export function jsonCheck(text: string): JsonProblem | null {
  const s = String(text),
    lit = /(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)/y;
  let i = 0;
  function fail(message: string, at = i): never {
    const before = s.slice(0, at);
    const problem: JsonProblem = {
      index: at,
      line: before.split('\n').length,
      col: at - before.lastIndexOf('\n'),
      message,
    };
    throw problem;
  }
  const ws = (): void => {
    while (i < s.length && ' \t\n\r'.includes(s.charAt(i))) i++;
  };
  const str = (): void => {
    const start = i;
    i++;
    while (i < s.length) {
      const c = s.charAt(i);
      if (c === '"') {
        i++;
        return;
      }
      if (c === '\n') break;
      if (c === '\\') {
        const n = s[i + 1] || '';
        if (n === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) fail('A \\u escape needs four hex digits');
          i += 6;
          continue;
        }
        if (!n || !'"\\/bfnrt'.includes(n)) fail('"\\' + n + '" is not a valid escape');
        i += 2;
        continue;
      }
      if (c < ' ') fail('Control characters inside a text must be escaped');
      i++;
    }
    fail('This text is missing its closing quote', start);
  };
  const value = (): void => {
    ws();
    const c = s[i];
    if (c === undefined) fail('The JSON ends too early');
    if (c === '{') {
      i++;
      ws();
      if (s[i] === '}') {
        i++;
        return;
      }
      for (let first = true; ; first = false) {
        ws();
        if (s[i] !== '"')
          fail(
            s[i] === '}' && !first
              ? 'Remove the comma before }'
              : i >= s.length
                ? 'A "}" is missing'
                : 'A property name in double quotes goes here',
          );
        str();
        ws();
        if (s[i] !== ':') fail('A ":" goes after the property name');
        i++;
        value();
        ws();
        if (s[i] === ',') {
          i++;
          continue;
        }
        if (s[i] === '}') {
          i++;
          return;
        }
        fail(i >= s.length ? 'A "}" is missing' : 'A "," or "}" goes here');
      }
    }
    if (c === '[') {
      i++;
      ws();
      if (s[i] === ']') {
        i++;
        return;
      }
      for (;;) {
        ws();
        if (s[i] === ']') fail('Remove the comma before ]');
        value();
        ws();
        if (s[i] === ',') {
          i++;
          continue;
        }
        if (s[i] === ']') {
          i++;
          return;
        }
        fail(i >= s.length ? 'A "]" is missing' : 'A "," or "]" goes here');
      }
    }
    if (c === '"') return str();
    lit.lastIndex = i;
    const m = lit.exec(s);
    if (!m) fail('A value goes here');
    i += m[0].length;
  };
  try {
    value();
    ws();
    if (i < s.length) fail('Nothing can follow the JSON value');
    return null;
  } catch (e) {
    if (isProblem(e)) return e;
    throw e;
  }
}
export const mdJsonProblem = (bad: JsonProblem): string =>
  'Line ' + bad.line + ', column ' + bad.col + ': ' + bad.message;
