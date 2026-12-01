import type { EditorPrefs } from './domain/prefs.js';

export interface CursorPosition {
  readonly line: number;
  readonly column: number;
}
export interface LanguageInfo {
  readonly id: string;
  readonly name: string;
}
export type LineEnding = 'LF' | 'CRLF';
export interface EditorDoc {
  text(): string;
  load(text: string): void;
  dirty(): boolean;
  markSaved(): void;
  language(): LanguageInfo;
  setLanguage(id: string): void;
  lineEnding(): LineEnding;
  indentation(): string;
  dispose(): void;
}
export interface SurfaceEvents {
  change(doc: EditorDoc): void;
  cursor(): void;
}
export interface OpenedFile {
  readonly full: string;
  readonly name: string;
  readonly text: string;
}
export type SurfaceKind = 'monaco' | 'plain';
export interface EditorSurface {
  readonly kind: SurfaceKind;
  readonly host: HTMLElement;
  open(file: OpenedFile): EditorDoc;
  show(doc: EditorDoc | null): void;
  focus(): void;
  cursor(): CursorPosition;
  languages(): readonly LanguageInfo[];
  run(action: string): boolean;
  listen(events: SurfaceEvents): void;
  configure(prefs: EditorPrefs): void;
}
