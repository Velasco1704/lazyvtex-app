import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../modal.js';
import { setRender } from '../scheduler.js';
import { S } from '../state.js';
import { resetState } from './fake-state.js';
import { openSettings, settingsModal } from './settings.js';

const m = vi.hoisted(() => ({ saveConfig: vi.fn() }));
vi.mock('../config.js', () => ({ saveConfig: m.saveConfig }));

let root: HTMLElement;
const draw = (): void => {
  root = document.createElement('div');
  if (S.modal && S.modal.type === 'settings') root.append(settingsModal(S.modal));
  document.body.replaceChildren(root);
};
const box = (label: string): HTMLInputElement => {
  const found = [...root.querySelectorAll('label.setrow')].find(
    (row) => row.querySelector('.setname')?.textContent === label,
  );
  const input = found?.querySelector<HTMLInputElement>('input[type=checkbox]');
  if (!input) throw new Error('No setting ' + label);
  return input;
};
const button = (label: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  );
  if (!found) throw new Error('No button ' + label);
  return found;
};
const shortcuts = (): Map<string, string[]> =>
  new Map(
    [...root.querySelectorAll('.keyrow')].map((row) => [
      row.querySelector('.keyname')?.textContent ?? '',
      [...row.querySelectorAll('kbd')].map((k) => k.textContent ?? ''),
    ]),
  );

beforeEach(() => {
  resetState();
  m.saveConfig.mockClear();
  setRender(() => {});
  setModalRenderer(draw);
  openSettings();
});

describe('the settings dialog', () => {
  it('opens with the preferences of the editor and the shortcuts', () => {
    expect(S.modal?.type).toBe('settings');
    expect(root.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Settings');
    expect(root.querySelector('h2')?.textContent).toBe('Settings');
    expect([...root.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Editor', 'Keyboard shortcuts']);
    expect([...root.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['General', 'Editor', 'Terminal']);
    expect(['Wrap long lines', 'Minimap', 'Line numbers'].map((label) => box(label).checked)).toEqual([
      false,
      true,
      true,
    ]);
    expect(root.querySelector('.setsize')?.textContent).toBe('12.5 px');
    expect(button('Restore the defaults').disabled).toBe(true);
  });
  it('changes a preference at once and saves it', () => {
    box('Wrap long lines').click();
    expect(S.config.editor).toEqual({ fontSize: 12.5, wordWrap: true, minimap: true, lineNumbers: true });
    expect(m.saveConfig).toHaveBeenCalledTimes(1);
    expect(box('Wrap long lines').checked).toBe(true);
    box('Minimap').click();
    box('Line numbers').click();
    expect(S.config.editor).toEqual({ fontSize: 12.5, wordWrap: true, minimap: false, lineNumbers: false });
    expect(button('Restore the defaults').disabled).toBe(false);
  });
  it('makes the text larger and smaller between its limits', () => {
    button('Larger text').click();
    expect(root.querySelector('.setsize')?.textContent).toBe('13.5 px');
    expect(S.config.editor?.fontSize).toBe(13.5);
    [1, 2, 3, 4, 5].forEach(() => button('Smaller text').click());
    expect(root.querySelector('.setsize')?.textContent).toBe('9.5 px');
    expect(button('Smaller text').disabled).toBe(true);
    expect(button('Larger text').disabled).toBe(false);
  });
  it('restores the defaults', () => {
    button('Larger text').click();
    box('Minimap').click();
    button('Restore the defaults').click();
    expect(S.config.editor).toEqual({ fontSize: 12.5, wordWrap: false, minimap: true, lineNumbers: true });
    expect(box('Minimap').checked).toBe(true);
    expect(button('Restore the defaults').disabled).toBe(true);
  });
  it('lists the shortcuts with the keys of the platform', () => {
    expect(shortcuts().get('Settings and shortcuts')).toEqual(['⌘,']);
    expect(shortcuts().get('Next tab')).toEqual(['⇧⌘]', '⌃Tab']);
    expect(shortcuts().size).toBe(19);
    S.platform = 'linux';
    draw();
    expect(shortcuts().get('Settings and shortcuts')).toEqual(['Ctrl ,']);
  });
  it('closes from its button', () => {
    button('Close').click();
    expect(S.modal).toBe(null);
  });
});
