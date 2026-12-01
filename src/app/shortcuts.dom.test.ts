import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindShortcuts } from './shortcuts.js';
import type { Env } from './state.js';
import { S } from './state.js';

const m = vi.hoisted(() => ({
  openFinder: vi.fn(),
  closeFinder: vi.fn(),
  toggleQuick: vi.fn(),
  restartQuick: vi.fn(),
  toggleSide: vi.fn(),
  setDrawer: vi.fn(),
  setTerminal: vi.fn(),
  stacked: vi.fn(() => false),
  termShown: vi.fn(() => false),
  closeMenu: vi.fn(),
  dismissModal: vi.fn(),
  schedule: vi.fn(),
  openPalette: vi.fn(),
  closePalette: vi.fn(),
  toggleRightPanel: vi.fn(),
  saveActive: vi.fn(() => true),
  closeActive: vi.fn(() => true),
  stepTab: vi.fn(),
  togglePreview: vi.fn(() => true),
  openSettings: vi.fn(),
}));
vi.mock('../features/editor/index.js', () => ({
  saveActive: m.saveActive,
  closeActive: m.closeActive,
  stepTab: m.stepTab,
  togglePreview: m.togglePreview,
}));
vi.mock('../features/git/index.js', () => ({ openFinder: m.openFinder, closeFinder: m.closeFinder }));
vi.mock('../features/terminal/index.js', () => ({ toggleQuick: m.toggleQuick, restartQuick: m.restartQuick }));
vi.mock('./layout.js', () => ({
  toggleSide: m.toggleSide,
  setDrawer: m.setDrawer,
  setTerminal: m.setTerminal,
  stacked: m.stacked,
  termShown: m.termShown,
}));
vi.mock('./menu.js', () => ({ closeMenu: m.closeMenu }));
vi.mock('./modal.js', () => ({ dismissModal: m.dismissModal }));
vi.mock('./scheduler.js', () => ({ schedule: m.schedule }));
vi.mock('./shell/palette.js', () => ({ openPalette: m.openPalette, closePalette: m.closePalette }));
vi.mock('./shell/right-panel.js', () => ({ toggleRightPanel: m.toggleRightPanel }));
vi.mock('./shell/settings.js', () => ({ openSettings: m.openSettings }));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
interface Keys {
  readonly meta?: boolean;
  readonly ctrl?: boolean;
  readonly shift?: boolean;
  readonly alt?: boolean;
  readonly code?: string;
}
const press = (key: string, keys: Keys = {}, target: EventTarget = document.body): KeyboardEvent => {
  const ev = new KeyboardEvent('keydown', {
    key,
    code: keys.code ?? '',
    metaKey: !!keys.meta,
    ctrlKey: !!keys.ctrl,
    shiftKey: !!keys.shift,
    altKey: !!keys.alt,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(ev);
  return ev;
};
const called = (): string[] =>
  Object.entries(m)
    .filter(([name, fn]) => name !== 'stacked' && name !== 'termShown' && fn.mock.calls.length > 0)
    .map(([name]) => name);

beforeAll(() => {
  bindShortcuts();
});
beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockClear();
  m.stacked.mockReturnValue(false);
  m.termShown.mockReturnValue(false);
  m.saveActive.mockReturnValue(true);
  m.closeActive.mockReturnValue(true);
  S.config.envs = [env];
  S.config.selected = env.id;
  S.tab = 'projects';
  S.phase = 'ready';
  S.modal = null;
  S.menu = null;
  S.palette = null;
  S.finder = null;
  S.sideOpen = false;
  document.body.replaceChildren();
  delete document.body.dataset.drawer;
});

describe('global shortcuts', () => {
  it('⌘K opens the command palette and closes it again', () => {
    const ev = press('k', { meta: true });
    expect(ev.defaultPrevented).toBe(true);
    expect(called()).toEqual(['openPalette']);
    m.openPalette.mockClear();
    S.palette = { q: '', i: 0, items: [] };
    press('K', { ctrl: true });
    expect(called()).toEqual(['closePalette']);
  });
  it('⌘K closes the file finder before it opens the palette, even over a dialog', () => {
    S.finder = { env, q: '', i: 0, files: null };
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    press('k', { meta: true });
    expect(called()).toEqual(['closeFinder', 'openPalette']);
  });
  it('⌘, opens the settings and closes them again', () => {
    expect(press(',', { meta: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['openSettings']);
    m.openSettings.mockClear();
    S.modal = { type: 'settings' };
    expect(press(',', { ctrl: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['dismissModal']);
  });
  it('⌘, closes the palette and the finder first, and does nothing over another dialog', () => {
    S.finder = { env, q: '', i: 0, files: null };
    S.palette = { q: '', i: 0, items: [] };
    press(',', { meta: true });
    expect(called()).toEqual(['closeFinder', 'closePalette', 'openSettings']);
    for (const fn of Object.values(m)) fn.mockClear();
    S.finder = null;
    S.palette = null;
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    expect(press(',', { meta: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual([]);
    S.modal = null;
    expect(press(',', { meta: true, shift: true }).defaultPrevented).toBe(false);
    expect(press(',', { meta: true, alt: true }).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('⌘, opens the settings once while the code editor has the focus', () => {
    const editor = document.createElement('div'),
      input = document.createElement('textarea');
    editor.className = 'monaco-editor';
    editor.append(input);
    document.body.append(editor);
    expect(press(',', { meta: true }, input).defaultPrevented).toBe(true);
    expect(m.openSettings).toHaveBeenCalledTimes(1);
  });
  it('⌘P opens the file finder and closes it again', () => {
    expect(press('p', { meta: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['openFinder']);
    m.openFinder.mockClear();
    S.finder = { env, q: '', i: 0, files: null };
    press('p', { meta: true });
    expect(called()).toEqual(['closeFinder']);
  });
  it('⌘P does not open the finder over a dialog and ignores Shift and Alt', () => {
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    expect(press('p', { meta: true }).defaultPrevented).toBe(true);
    S.modal = null;
    expect(press('p', { meta: true, shift: true }).defaultPrevented).toBe(false);
    expect(press('p', { meta: true, alt: true }).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('⇧⌘B shows or hides the side panel and leaves the list of environments alone', () => {
    expect(press('B', { meta: true, shift: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['toggleRightPanel']);
    m.toggleRightPanel.mockClear();
    press('b', { meta: true });
    expect(called()).toEqual(['toggleSide']);
    m.toggleSide.mockClear();
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    press('B', { meta: true, shift: true });
    expect(called()).toEqual([]);
  });
  it('⌘J shows or hides the terminal beside the work area', () => {
    expect(press('j', { meta: true }).defaultPrevented).toBe(true);
    expect(m.setTerminal).toHaveBeenCalledWith(true);
    m.termShown.mockReturnValue(true);
    press('j', { meta: true });
    expect(m.setTerminal).toHaveBeenLastCalledWith(false);
    expect(m.setDrawer).not.toHaveBeenCalled();
  });
  it('⌘J opens or closes the drawer when the layout is stacked', () => {
    m.stacked.mockReturnValue(true);
    document.body.dataset.drawer = 'closed';
    press('j', { meta: true });
    expect(m.setDrawer).toHaveBeenCalledWith(true);
    document.body.dataset.drawer = 'open';
    press('j', { ctrl: true });
    expect(m.setDrawer).toHaveBeenLastCalledWith(false);
    expect(m.setTerminal).not.toHaveBeenCalled();
  });
  it('⌘B collapses or shows the list of environments', () => {
    expect(press('b', { meta: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['toggleSide']);
  });
  it('⌘T toggles the quick terminal and ⇧⌘T restarts it', () => {
    expect(press('t', { meta: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['toggleQuick']);
    expect(m.toggleQuick).toHaveBeenCalledWith();
    m.toggleQuick.mockClear();
    press('T', { meta: true, shift: true });
    expect(called()).toEqual(['restartQuick']);
    m.restartQuick.mockClear();
    expect(press('t', { meta: true, alt: true }).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('ignores ⌘T, ⌘B and ⌘J while a dialog is open', () => {
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    for (const key of ['t', 'b', 'j']) expect(press(key, { meta: true }).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('ignores every ⌘ shortcut before the app is ready', () => {
    S.phase = 'loading';
    for (const key of ['k', 'p', 'j', 'b', 't']) expect(press(key, { meta: true }).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('leaves Ctrl keys to the terminal while the focus is inside it', () => {
    const host = document.createElement('div'),
      inner = document.createElement('span');
    host.className = 'xhost';
    host.append(inner);
    document.body.append(host);
    for (const key of ['k', 'p', 'j', 'b', 't', 'Escape'])
      expect(press(key, { ctrl: true }, inner).defaultPrevented).toBe(false);
    S.palette = { q: '', i: 0, items: [] };
    press('Escape', { ctrl: true }, inner);
    expect(called()).toEqual([]);
    press('k', { meta: true, ctrl: true }, inner);
    expect(called()).toEqual(['closePalette']);
  });
  it('Escape closes the finder, the palette, the menu, the dialog and the list, one at a time', () => {
    S.finder = { env, q: '', i: 0, files: null };
    S.palette = { q: '', i: 0, items: [] };
    S.menu = { x: 0, y: 0, items: [] };
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    S.sideOpen = true;
    const step = (): string[] => {
      for (const fn of Object.values(m)) fn.mockClear();
      press('Escape');
      return called();
    };
    expect(step()).toEqual(['closeFinder']);
    S.finder = null;
    expect(step()).toEqual(['closePalette']);
    S.palette = null;
    expect(step()).toEqual(['closeMenu']);
    S.menu = null;
    expect(step()).toEqual(['dismissModal']);
    S.modal = null;
    expect(step()).toEqual(['schedule']);
    expect(S.sideOpen).toBe(false);
    expect(step()).toEqual([]);
  });
  it('⌘S saves the open file and ⌘W closes it while the Editor section is shown', () => {
    S.tab = 'editor';
    expect(press('s', { meta: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['saveActive']);
    expect(m.saveActive).toHaveBeenCalledWith(env);
    m.saveActive.mockClear();
    expect(press('w', { ctrl: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['closeActive']);
    expect(m.closeActive).toHaveBeenCalledWith(env);
  });
  it('⇧⌘] and ⇧⌘[, and ⌃Tab and ⌃⇧Tab, go to the next and the previous file', () => {
    S.tab = 'editor';
    expect(press('}', { meta: true, shift: true, code: 'BracketRight' }).defaultPrevented).toBe(true);
    expect(press('{', { meta: true, shift: true, code: 'BracketLeft' }).defaultPrevented).toBe(true);
    expect(press('Tab', { ctrl: true }).defaultPrevented).toBe(true);
    expect(press('Tab', { ctrl: true, shift: true }).defaultPrevented).toBe(true);
    expect(m.stepTab.mock.calls).toEqual([
      [env, 1],
      [env, -1],
      [env, 1],
      [env, -1],
    ]);
    expect(called()).toEqual(['stepTab']);
  });
  it('finds the bracket keys by their place on a layout that types another character there', () => {
    S.tab = 'editor';
    press('*', { meta: true, shift: true, code: 'BracketRight' });
    press('^', { meta: true, shift: true, code: 'BracketLeft' });
    expect(m.stepTab.mock.calls).toEqual([
      [env, 1],
      [env, -1],
    ]);
  });
  it('leaves the keys of the editor alone in every other section', () => {
    S.tab = 'git';
    expect(press('s', { meta: true }).defaultPrevented).toBe(false);
    expect(press('w', { meta: true }).defaultPrevented).toBe(false);
    expect(press('}', { meta: true, shift: true, code: 'BracketRight' }).defaultPrevented).toBe(false);
    expect(press('Tab', { ctrl: true }).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('⇧⌘V toggles the preview of a Markdown file, also while the code editor has the focus', () => {
    S.tab = 'editor';
    expect(press('V', { meta: true, shift: true }).defaultPrevented).toBe(true);
    expect(called()).toEqual(['togglePreview']);
    expect(m.togglePreview).toHaveBeenCalledWith(env);
    m.togglePreview.mockClear();
    const host = document.createElement('div'),
      inner = document.createElement('textarea'),
      seen: string[] = [];
    host.className = 'edhost';
    host.append(inner);
    document.body.append(host);
    host.addEventListener('keydown', (ev) => seen.push(ev.key));
    expect(press('V', { ctrl: true, shift: true }, inner).defaultPrevented).toBe(true);
    expect(m.togglePreview).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([]);
  });
  it('leaves ⇧⌘V to the host when the open file is not Markdown, and ⌘V always', () => {
    S.tab = 'editor';
    m.togglePreview.mockReturnValue(false);
    expect(press('V', { meta: true, shift: true }).defaultPrevented).toBe(false);
    m.togglePreview.mockClear();
    expect(press('v', { meta: true }).defaultPrevented).toBe(false);
    expect(press('V', { meta: true, shift: true, alt: true }).defaultPrevented).toBe(false);
    expect(m.togglePreview).not.toHaveBeenCalled();
    S.tab = 'git';
    m.togglePreview.mockReturnValue(true);
    expect(press('V', { meta: true, shift: true }).defaultPrevented).toBe(false);
    expect(m.togglePreview).not.toHaveBeenCalled();
  });
  it('leaves ⌘W and ⌘S to the host when no file is open', () => {
    S.tab = 'editor';
    m.closeActive.mockReturnValue(false);
    m.saveActive.mockReturnValue(false);
    expect(press('w', { meta: true }).defaultPrevented).toBe(false);
    expect(press('s', { meta: true }).defaultPrevented).toBe(false);
  });
  it('ignores the keys of the editor while a dialog, the palette or the finder is open, with Alt, and before the app is ready', () => {
    S.tab = 'editor';
    S.modal = { type: 'form', env, a: { label: 'x', build: null, fields: [], refresh: {} }, values: [] };
    press('s', { meta: true });
    press('w', { meta: true });
    S.modal = null;
    S.palette = { q: '', i: 0, items: [] };
    press('s', { meta: true });
    S.palette = null;
    S.finder = { env, q: '', i: 0, files: null };
    press('w', { meta: true });
    S.finder = null;
    press('s', { meta: true, alt: true });
    press('s', { meta: true, shift: true });
    S.phase = 'loading';
    press('s', { meta: true });
    expect(called()).toEqual([]);
  });
  it('leaves ⌃Tab to the terminal while the focus is inside it, even in the Editor section', () => {
    S.tab = 'editor';
    const host = document.createElement('div');
    host.className = 'xhost';
    document.body.append(host);
    expect(press('Tab', { ctrl: true }, host).defaultPrevented).toBe(false);
    expect(press('w', { ctrl: true }, host).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('leaves ⌘W, ⌘S and the tab keys to the terminal while the focus is inside it', () => {
    S.tab = 'editor';
    const host = document.createElement('div');
    host.className = 'xhost';
    document.body.append(host);
    expect(press('w', { meta: true }, host).defaultPrevented).toBe(false);
    expect(press('s', { meta: true }, host).defaultPrevented).toBe(false);
    expect(press('}', { meta: true, shift: true, code: 'BracketRight' }, host).defaultPrevented).toBe(false);
    expect(called()).toEqual([]);
  });
  it('handles its shortcuts before the code editor sees the key, and only once', () => {
    S.tab = 'editor';
    const host = document.createElement('div'),
      inner = document.createElement('textarea'),
      seen: string[] = [];
    host.className = 'edhost';
    host.append(inner);
    document.body.append(host);
    host.addEventListener('keydown', (ev) => seen.push(ev.key), true);
    host.addEventListener('keydown', (ev) => seen.push(ev.key));
    for (const key of ['k', 'p', 'j', 'b', 't', 's', 'w'])
      expect(press(key, { meta: true }, inner).defaultPrevented).toBe(true);
    expect(seen).toEqual([]);
    expect(called()).toEqual([
      'openFinder',
      'toggleQuick',
      'toggleSide',
      'setTerminal',
      'openPalette',
      'saveActive',
      'closeActive',
    ]);
    for (const name of ['openFinder', 'toggleQuick', 'toggleSide', 'setTerminal', 'openPalette'] as const)
      expect(m[name]).toHaveBeenCalledTimes(1);
    expect(m.saveActive).toHaveBeenCalledTimes(1);
    expect(m.closeActive).toHaveBeenCalledTimes(1);
  });
  it('lets every other key reach the code editor, Escape included', () => {
    S.tab = 'editor';
    S.menu = { x: 0, y: 0, items: [] };
    const host = document.createElement('div'),
      seen: string[] = [];
    host.className = 'edhost';
    document.body.append(host);
    host.addEventListener('keydown', (ev) => seen.push(ev.key));
    expect(press('/', { meta: true }, host).defaultPrevented).toBe(false);
    expect(press('z', { meta: true }, host).defaultPrevented).toBe(false);
    press('Escape', {}, host);
    expect(seen).toEqual(['/', 'z', 'Escape']);
    expect(called()).toEqual(['closeMenu']);
  });
  it('Escape works before the app is ready', () => {
    S.phase = 'loading';
    S.menu = { x: 0, y: 0, items: [] };
    press('Escape');
    expect(called()).toEqual(['closeMenu']);
  });
});
