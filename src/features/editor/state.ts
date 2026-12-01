import type { FileKind } from './domain/kind.js';
import type { EditorPrefs } from './domain/prefs.js';
import type { Zoom } from './domain/zoom.js';
import type { EditorDoc } from './types.js';

declare module '../../app/state.js' {
  type EditorView = 'source' | 'preview';
  interface EditorImage {
    readonly url: string;
    readonly bytes: number;
  }
  interface EditorCard {
    readonly what: string;
    readonly why: string;
    readonly bytes: number | null;
  }
  interface EditorTab {
    readonly id: string;
    readonly env: Env;
    readonly root: string;
    readonly path: string;
    readonly full: string;
    readonly kind: FileKind;
    readonly image: EditorImage | null;
    readonly card: EditorCard | null;
    preview: boolean;
    doc: EditorDoc | null;
    disk: string | null;
    conflict: string | null;
    deleted: boolean;
    view: EditorView;
    zoom: Zoom;
  }
  interface EditorState {
    tabs: EditorTab[];
    active: string | null;
  }
  interface CloseTabsModal {
    readonly env: Env;
    readonly ids: readonly string[];
  }
  interface ModalRegistry {
    closeTabs: CloseTabsModal;
  }
  interface EnvRuntime {
    editor?: EditorState;
  }
  interface AppConfig {
    editor?: Partial<EditorPrefs>;
  }
}
