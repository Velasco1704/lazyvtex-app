export type { EditorPrefs } from './domain/prefs.js';
export { DEFAULT_PREFS, FONT_MAX, FONT_MIN, samePrefs } from './domain/prefs.js';
export { registerEditor } from './register.js';
export {
  closeActive,
  editorOf,
  editorPrefs,
  editorProbe,
  openFile,
  refocus as refocusEditor,
  resetEditorPrefs,
  saveActive,
  setEditorPrefs,
  stepTab,
  syncActive,
  togglePreview,
} from './service.js';
export { closeTabsModal } from './ui/close-dialog.js';
export { paneEditor } from './ui/pane.js';
