import { errorText } from './error.js';

export type JsonResult =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string };
export function parseJson(text: string): JsonResult {
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
