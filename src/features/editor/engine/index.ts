import type { EditorPrefs } from '../domain/prefs.js';
import type { EditorSurface, SurfaceEvents } from '../types.js';
import { monacoSurface, prepareMonaco } from './monaco.js';
import { plainSurface } from './plain.js';

let current: EditorSurface | null = null,
  events: SurfaceEvents | null = null,
  wanted: EditorPrefs | null = null;
export function surface(): EditorSurface {
  if (current) return current;
  current = monacoSurface() ?? plainSurface();
  if (events) current.listen(events);
  if (wanted) current.configure(wanted);
  return current;
}
export function configureSurface(prefs: EditorPrefs): void {
  wanted = prefs;
  current?.configure(prefs);
}
export async function prepareSurface(): Promise<void> {
  if (!current) await prepareMonaco();
}
export const startedSurface = (): EditorSurface | null => current;
export function onSurfaceEvents(next: SurfaceEvents): void {
  events = next;
  current?.listen(next);
}
export function forgetSurface(): void {
  current = null;
}
