import { closeActive, saveActive, stepTab, togglePreview } from '../features/editor/index.js';
import { closeFinder, openFinder } from '../features/git/index.js';
import { restartQuick, toggleQuick } from '../features/terminal/index.js';
import { setDrawer, setTerminal, stacked, termShown, toggleSide } from './layout.js';
import { closeMenu } from './menu.js';
import { dismissModal } from './modal.js';
import { schedule } from './scheduler.js';
import { closePalette, openPalette } from './shell/palette.js';
import { toggleRightPanel } from './shell/right-panel.js';
import { openSettings } from './shell/settings.js';
import { S, curEnv } from './state.js';

const inside = (target: EventTarget | null, selector: string): boolean =>
  target instanceof Element && !!target.closest(selector);
function editorShortcut(ev: KeyboardEvent): boolean {
  if (S.tab !== 'editor' || S.phase !== 'ready' || S.modal || S.palette || S.finder) return false;
  if (inside(ev.target, '.xhost')) return false;
  const env = curEnv();
  if (!env) return false;
  const mod = ev.metaKey || ev.ctrlKey,
    key = ev.key.toLowerCase();
  if (ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key === 'Tab') {
    stepTab(env, ev.shiftKey ? -1 : 1);
    return true;
  }
  if (!mod || ev.altKey) return false;
  if (ev.shiftKey && (ev.code === 'BracketRight' || key === ']' || key === '}')) {
    stepTab(env, 1);
    return true;
  }
  if (ev.shiftKey && (ev.code === 'BracketLeft' || key === '[' || key === '{')) {
    stepTab(env, -1);
    return true;
  }
  if (ev.shiftKey && (key === 'v' || ev.code === 'KeyV')) return togglePreview(env);
  if (ev.shiftKey) return false;
  if (key === 's') return saveActive(env);
  if (key === 'w') return closeActive(env);
  return false;
}
function shortcut(ev: KeyboardEvent): boolean {
  const mod = ev.metaKey || ev.ctrlKey,
    key = ev.key.toLowerCase(),
    ready = S.phase === 'ready';
  if (mod && !ev.altKey && key === 't' && ready && !S.modal) {
    ev.preventDefault();
    if (ev.shiftKey) restartQuick();
    else toggleQuick();
    return true;
  }
  if (mod && key === 'b' && ready && !S.modal) {
    ev.preventDefault();
    if (ev.shiftKey) toggleRightPanel();
    else toggleSide();
    return true;
  }
  if (mod && key === 'j' && ready && !S.modal) {
    ev.preventDefault();
    if (stacked()) setDrawer(document.body.dataset.drawer === 'closed');
    else setTerminal(!termShown());
    return true;
  }
  if (mod && !ev.shiftKey && !ev.altKey && key === 'p' && ready) {
    ev.preventDefault();
    if (S.finder) closeFinder();
    else if (!S.modal) openFinder();
    return true;
  }
  if (mod && !ev.shiftKey && !ev.altKey && key === ',' && ready) {
    ev.preventDefault();
    if (S.modal?.type === 'settings') dismissModal();
    else if (!S.modal) {
      if (S.finder) closeFinder();
      if (S.palette) closePalette();
      openSettings();
    }
    return true;
  }
  if (mod && key === 'k' && ready) {
    if (S.finder) closeFinder();
    ev.preventDefault();
    if (S.palette) closePalette();
    else openPalette();
    return true;
  }
  if (editorShortcut(ev)) {
    ev.preventDefault();
    return true;
  }
  return false;
}
function escape(): void {
  if (S.finder) closeFinder();
  else if (S.palette) closePalette();
  else if (S.menu) closeMenu();
  else if (S.modal) dismissModal();
  else if (S.sideOpen) {
    S.sideOpen = false;
    schedule();
  }
}
export function bindShortcuts(): void {
  document.documentElement.addEventListener(
    'keydown',
    (ev) => {
      if (inside(ev.target, '.edhost, .monaco-editor') && shortcut(ev)) ev.stopPropagation();
    },
    true,
  );
  document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey && !ev.metaKey && inside(ev.target, '.xhost')) return;
    if (shortcut(ev)) return;
    if (ev.key === 'Escape') escape();
  });
}
