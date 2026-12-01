import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetNativeLook } from '../../features/terminal/look.js';
import type { TerminalLookOptions } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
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

const GHOSTTY = { found: true, theme: 'nord', font: 'Fira Code', fontSize: 14, background: '#2e3440' };
const FROM_GHOSTTY = 'Comes from your Ghostty configuration while its look is on.';
let looks: TerminalLookOptions[] = [];
const row = (label: string): Element => {
  const found = [...root.querySelectorAll('.setrow')].find(
    (item) => item.querySelector('.setname')?.textContent === label,
  );
  if (!found) throw new Error('No setting ' + label);
  return found;
};
const hint = (label: string): string => row(label).querySelector('.sethint')?.textContent ?? '';
const fontSelect = (): HTMLSelectElement => {
  const select = row('Font').querySelector('select');
  if (!select) throw new Error('No font select');
  return select;
};
const termSize = (): string => row('Thicker text').parentElement?.querySelector('.setsize')?.textContent ?? '';
const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};
async function withGhostty(answer: unknown): Promise<void> {
  looks = [];
  setDesktop(
    fakeDesktop({
      native: true,
      terminal: {
        create: () => {
          throw new Error('No terminal is opened here');
        },
        setOccluders: () => Promise.resolve(),
        configure: (look) => {
          looks.push(look);
          return Promise.resolve(answer);
        },
      },
    }),
  );
  draw();
  await settle();
}

beforeEach(() => {
  resetState();
  forgetNativeLook();
  m.saveConfig.mockClear();
  setRender(() => {});
  setModalRenderer(draw);
  openSettings();
});

describe('the settings dialog', () => {
  it('opens with the preferences of the editor and the terminal, and the shortcuts', () => {
    expect(S.modal?.type).toBe('settings');
    expect(root.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Settings');
    expect(root.querySelector('h2')?.textContent).toBe('Settings');
    expect([...root.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'Editor',
      'Terminal',
      'Accounts',
      'Keyboard shortcuts',
    ]);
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
    expect(shortcuts().size).toBe(20);
    S.platform = 'linux';
    draw();
    expect(shortcuts().get('Settings and shortcuts')).toEqual(['Ctrl ,']);
  });
  it('closes from its button', () => {
    button('Close').click();
    expect(S.modal).toBe(null);
  });
});
describe('the look of Ghostty in the settings', () => {
  it('explains that no configuration was found where the host cannot read one', () => {
    const ghostty = box('Use the look of my Ghostty');
    expect(ghostty.getAttribute('role')).toBe('switch');
    expect(ghostty.classList.contains('switch')).toBe(true);
    expect(ghostty.disabled).toBe(true);
    expect(ghostty.checked).toBe(false);
    expect(hint('Use the look of my Ghostty')).toBe(
      'No Ghostty configuration was found on this computer, so the terminals keep the look of LazyVtex.',
    );
    expect(fontSelect().disabled).toBe(false);
    expect(button('Larger terminal text').disabled).toBe(false);
    expect(box('Thicker text').disabled).toBe(false);
    expect(hint('Thicker text')).toBe('Draws the letters a little bolder, easier to read on a dark background.');
  });
  it('explains it too when the native host found none', async () => {
    await withGhostty({ ok: true, found: false });
    expect(box('Use the look of my Ghostty').disabled).toBe(true);
    expect(fontSelect().disabled).toBe(false);
    button('Larger terminal text').click();
    expect(termSize()).toBe('14 px');
  });
  it('is on when a configuration was found, and names its theme and font', async () => {
    await withGhostty(GHOSTTY);
    const ghostty = box('Use the look of my Ghostty');
    expect(ghostty.disabled).toBe(false);
    expect(ghostty.checked).toBe(true);
    expect(hint('Use the look of my Ghostty')).toBe(
      'The terminals use the theme nord and the font Fira Code at 14 px of your Ghostty configuration.',
    );
    expect(looks).toEqual([{ font: '', fontSize: 13, thicker: true, inherit: true }]);
  });
  it('locks the font, the size and the weight while the look of Ghostty is on', async () => {
    await withGhostty(GHOSTTY);
    expect(fontSelect().disabled).toBe(true);
    expect(fontSelect().value).toBe('Fira Code');
    expect([...fontSelect().options].map((o) => o.textContent)).toEqual(['Fira Code']);
    expect(termSize()).toBe('14 px');
    expect(button('Smaller terminal text').disabled).toBe(true);
    expect(button('Larger terminal text').disabled).toBe(true);
    expect(box('Thicker text').disabled).toBe(true);
    expect([hint('Font'), hint('Thicker text')]).toEqual([FROM_GHOSTTY, FROM_GHOSTTY]);
    expect(row('Thicker text').parentElement?.querySelectorAll('.sethint')[2]?.textContent).toBe(FROM_GHOSTTY);
    expect(root.querySelector('.setsize')?.textContent).toBe('12.5 px');
    expect(button('Larger text').disabled).toBe(false);
  });
  it('gives the rows back when it is switched off, and saves it', async () => {
    await withGhostty(GHOSTTY);
    box('Use the look of my Ghostty').click();
    expect(S.config.terminal).toEqual({ font: '', fontSize: 13, thicker: true, inherit: false });
    expect(m.saveConfig).toHaveBeenCalledTimes(1);
    expect(looks.at(-1)).toEqual({ font: '', fontSize: 13, thicker: true, inherit: false });
    expect(box('Use the look of my Ghostty').checked).toBe(false);
    expect(hint('Use the look of my Ghostty')).toBe(
      'Found the theme nord and the font Fira Code at 14 px in your Ghostty configuration. The terminals keep the look of LazyVtex.',
    );
    expect(fontSelect().disabled).toBe(false);
    expect(termSize()).toBe('13 px');
    expect(button('Larger terminal text').disabled).toBe(false);
    expect(box('Thicker text').disabled).toBe(false);
    const defaults = root.querySelector<HTMLButtonElement>('button[data-fid="set:term-defaults"]');
    expect(defaults?.disabled).toBe(false);
    defaults?.click();
    expect(S.config.terminal).toEqual({ font: '', fontSize: 13, thicker: true, inherit: true });
    expect(box('Use the look of my Ghostty').checked).toBe(true);
  });
});
