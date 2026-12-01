import { beforeEach, describe, expect, it, vi } from 'vitest';
import { el } from './dom.js';
import type { MenuKeys } from './menu-keys.js';
import { bindMenuKeys, menuRows } from './menu-keys.js';

const row = (name: string, off = false): HTMLButtonElement =>
  el('button', { role: 'menuitem', tabindex: '-1', 'aria-disabled': off ? 'true' : null }, name);
const focused = (): string | null =>
  document.activeElement?.getAttribute('role') === 'menu' ? 'menu' : (document.activeElement?.textContent ?? null);
const spies = () => ({
  pick: vi.fn<(row: HTMLElement) => void>(),
  close: vi.fn<() => void>(),
  leave: vi.fn<() => void>(),
  into: vi.fn<(row: HTMLElement) => boolean>(() => true),
  back: vi.fn<() => void>(),
  moved: vi.fn<() => void>(),
});
let list: HTMLElement, seen: ReturnType<typeof spies>;
const mount = (keys: Partial<MenuKeys> = {}): void => {
  seen = spies();
  list = el(
    'div',
    { role: 'menu', tabindex: '-1' },
    el('div', { class: 'cap' }, 'Group'),
    row('Alpha'),
    row('Beta', true),
    el('div', { role: 'separator' }),
    row('Bravo'),
    row('Brick'),
    row('Charlie'),
  );
  document.body.replaceChildren(list);
  bindMenuKeys(list, { pick: seen.pick, close: seen.close, leave: seen.leave, moved: seen.moved, ...keys });
  list.focus();
};
const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? list).dispatchEvent(ev);
  return ev;
};

beforeEach(() => {
  vi.useRealTimers();
});

describe('bindMenuKeys', () => {
  it('lists the rows the keyboard can reach, without the disabled ones', () => {
    mount();
    expect(menuRows(list).map((r) => r.textContent)).toEqual(['Alpha', 'Bravo', 'Brick', 'Charlie']);
  });
  it('walks down from the menu itself, skips a disabled row and wraps to the first', () => {
    mount();
    expect(focused()).toBe('menu');
    expect(press('ArrowDown').defaultPrevented).toBe(true);
    expect(focused()).toBe('Alpha');
    press('ArrowDown');
    expect(focused()).toBe('Bravo');
    press('ArrowDown');
    press('ArrowDown');
    expect(focused()).toBe('Charlie');
    press('ArrowDown');
    expect(focused()).toBe('Alpha');
    expect(seen.moved).toHaveBeenCalledTimes(5);
  });
  it('walks up from the menu itself to the last row and wraps from the first', () => {
    mount();
    press('ArrowUp');
    expect(focused()).toBe('Charlie');
    press('ArrowUp');
    expect(focused()).toBe('Brick');
    press('Home');
    expect(focused()).toBe('Alpha');
    press('ArrowUp');
    expect(focused()).toBe('Charlie');
  });
  it('jumps to the first and the last row with Home, End, Page Up and Page Down', () => {
    mount();
    press('End');
    expect(focused()).toBe('Charlie');
    press('Home');
    expect(focused()).toBe('Alpha');
    press('PageDown');
    expect(focused()).toBe('Charlie');
    press('PageUp');
    expect(focused()).toBe('Alpha');
  });
  it('jumps to the next row that starts with what is typed', () => {
    vi.useFakeTimers();
    mount();
    expect(press('c').defaultPrevented).toBe(true);
    expect(focused()).toBe('Charlie');
    vi.advanceTimersByTime(800);
    press('b');
    expect(focused()).toBe('Bravo');
    press('r');
    expect(focused()).toBe('Bravo');
    press('i');
    expect(focused()).toBe('Brick');
    vi.advanceTimersByTime(800);
    press('b');
    expect(focused()).toBe('Bravo');
    vi.advanceTimersByTime(800);
    press('b');
    expect(focused()).toBe('Brick');
    vi.advanceTimersByTime(800);
    press('z');
    expect(focused()).toBe('Brick');
  });
  it('leaves a key pressed with a modifier to the shortcuts of the app', () => {
    mount();
    const ev = press('k', { metaKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect(focused()).toBe('menu');
  });
  it('picks the focused row with Enter and with Space, and nothing when no row has the focus', () => {
    vi.useFakeTimers();
    mount();
    press('Enter');
    expect(seen.pick).not.toHaveBeenCalled();
    press('ArrowDown');
    expect(press('Enter').defaultPrevented).toBe(true);
    expect(seen.pick.mock.lastCall?.[0].textContent).toBe('Alpha');
    press('ArrowDown');
    expect(press(' ').defaultPrevented).toBe(true);
    expect(seen.pick.mock.lastCall?.[0].textContent).toBe('Bravo');
    expect(seen.pick).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(800);
    press('c');
    press(' ');
    expect(seen.pick).toHaveBeenCalledTimes(2);
  });
  it('closes with Escape at the top level, and steps back with Escape and ← inside a submenu', () => {
    mount();
    const esc = press('Escape');
    expect(esc.defaultPrevented).toBe(true);
    expect(seen.close).toHaveBeenCalledTimes(1);
    expect(press('ArrowLeft').defaultPrevented).toBe(false);
    mount({ back: () => seen.back() });
    press('Escape');
    press('ArrowLeft');
    expect(seen.back).toHaveBeenCalledTimes(2);
    expect(seen.close).not.toHaveBeenCalled();
  });
  it('steps into the submenu of the focused row with →', () => {
    mount({ into: (r) => seen.into(r) });
    expect(press('ArrowRight').defaultPrevented).toBe(false);
    press('ArrowDown');
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(seen.into.mock.lastCall?.[0].textContent).toBe('Alpha');
    mount({ into: () => false });
    press('ArrowDown');
    expect(press('ArrowRight').defaultPrevented).toBe(false);
  });
  it('leaves with Tab without holding the key back', () => {
    mount();
    const tab = press('Tab');
    expect(seen.leave).toHaveBeenCalledTimes(1);
    expect(tab.defaultPrevented).toBe(false);
  });
  it('keeps the keys it handles away from the listeners above it', () => {
    mount();
    const above = vi.fn();
    document.body.addEventListener('keydown', above);
    press('ArrowDown');
    press('Escape');
    press('x');
    expect(above).not.toHaveBeenCalled();
    press('k', { ctrlKey: true });
    expect(above).toHaveBeenCalledTimes(1);
    document.body.removeEventListener('keydown', above);
  });
});
