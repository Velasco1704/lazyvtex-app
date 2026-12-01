import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeMenu, openMenu, openMenuAt, setMenuRenderer } from '../menu.js';
import type { MenuItem } from '../state.js';
import { S } from '../state.js';
import { renderMenu } from './menu.js';

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
const trigger = (label = 'More', rect: Rect | null = null): HTMLButtonElement => {
  const button = document.createElement('button');
  button.setAttribute('aria-label', label);
  if (rect) button.getBoundingClientRect = () => ({ ...new DOMRect(), ...rect });
  document.body.append(button);
  return button;
};
const from = (button: HTMLButtonElement, detail = 0): MouseEvent => {
  const ev = new MouseEvent('click', { detail });
  Object.defineProperty(ev, 'currentTarget', { value: button });
  return ev;
};
const anchor = (): MouseEvent => from(trigger());
const menus = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('#menu-root > .menu')];
const menu = (): HTMLElement => {
  const first = menus()[0];
  if (!first) throw new Error('No menu is open');
  return first;
};
const items = (): Element[] => [...document.querySelectorAll('#menu-root .menu > :not(.ghi)')];
const rows = (of: HTMLElement = menu()): HTMLElement[] => [...of.querySelectorAll<HTMLElement>(':scope > .mi')];
const row = (label: string): HTMLElement => {
  const found = [...document.querySelectorAll<HTMLElement>('#menu-root .mi')].find(
    (r) => r.querySelector('.grow')?.textContent?.startsWith(label) === true,
  );
  if (!found) throw new Error('No row ' + label);
  return found;
};
const focused = (): string | null =>
  document.activeElement?.classList.contains('menu')
    ? 'menu'
    : (document.activeElement?.querySelector('.grow')?.textContent ??
      document.activeElement?.getAttribute('aria-label') ??
      null);
const press = (key: string): KeyboardEvent => {
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(ev);
  return ev;
};
const over = (node: Element): boolean => node.dispatchEvent(new Event('pointermove', { bubbles: true }));
const sized = (width: number, height: number): void => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
};
const noop = (): void => {};
const tabMenu = (): MenuItem[] => [
  { label: 'Close', icon: 'close', shortcut: '⌘W', onclick: noop },
  { label: 'Close others', description: 'Every tab but this one', onclick: noop },
  { label: 'Word wrap', on: true, type: 'checkbox', onclick: noop },
  { label: 'Minimap', on: false, type: 'checkbox', onclick: noop },
  { sep: true },
  { label: 'Remove…', danger: true, icon: 'trash', onclick: noop },
];

beforeEach(() => {
  S.menu = null;
  setMenuRenderer(renderMenu);
  document.body.innerHTML = '<div id="menu-root"></div>';
});
afterEach(() => {
  closeMenu();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('renderMenu', () => {
  it('plays the entrance when a menu opens and never when it is drawn again', () => {
    openMenu(anchor(), [{ label: 'acme', onclick: () => {} }]);
    expect(document.querySelector('#menu-root .menu')?.classList.contains('enter')).toBe(true);
    renderMenu();
    expect(document.querySelector('#menu-root .menu')?.classList.contains('enter')).toBe(false);
  });
  it('draws captions, separators, links and buttons', () => {
    openMenu(anchor(), [
      { cap: 'Saved logins' },
      { label: 'acme', on: true, onclick: () => {} },
      { label: 'beta', on: false, mono: true, onclick: () => {} },
      null,
      false,
      { sep: true },
      { label: 'Open the admin', href: 'https://dev--acme.myvtex.com/admin' },
      { label: 'Log out…', red: true, onclick: () => {} },
    ]);
    const menu = document.querySelector('#menu-root .menu');
    expect(menu?.getAttribute('role')).toBe('menu');
    expect(items().map((n) => n.className)).toEqual(['cap', 'mi on', 'mi mono', 'sep', 'mi', 'mi red']);
    expect(document.querySelectorAll('#menu-root .menu.glides > .ghi[aria-hidden="true"]').length).toBe(1);
    expect(items().map((n) => n.getAttribute('role'))).toEqual([
      null,
      'menuitemradio',
      'menuitemradio',
      'separator',
      'menuitem',
      'menuitem',
    ]);
    expect(items()[1]?.getAttribute('aria-checked')).toBe('true');
    expect(items()[2]?.getAttribute('aria-checked')).toBe('false');
    expect(items()[5]?.hasAttribute('aria-checked')).toBe(false);
    const link = items()[4];
    expect(link?.tagName).toBe('A');
    expect(link?.getAttribute('href')).toBe('https://dev--acme.myvtex.com/admin');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener');
    expect(document.activeElement).toBe(items()[1]);
  });
  it('focuses the first item when none is checked', () => {
    openMenu(anchor(), [{ cap: 'Group' }, { label: 'Rename…', onclick: () => {} }]);
    expect(document.activeElement?.textContent).toBe('Rename…');
  });
  it('closes before it runs the chosen item', () => {
    const run = vi.fn(() => expect(S.menu).toBe(null));
    openMenu(anchor(), [{ label: 'Rename…', onclick: run }]);
    document.querySelector<HTMLButtonElement>('#menu-root .mi')?.click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#menu-root')?.childNodes.length).toBe(0);
  });
  it('empties its root when the menu closes', () => {
    openMenu(anchor(), [{ label: 'Rename…', onclick: () => {} }]);
    closeMenu();
    expect(document.querySelector('#menu-root')?.childNodes.length).toBe(0);
  });
  it('draws the menus that only use the old fields exactly as before', () => {
    const pre = document.createElement('span'),
      right = document.createElement('span');
    pre.className = 'dot green';
    right.textContent = 'valid 23 h';
    openMenu(anchor(), [
      { cap: 'Saved logins' },
      { label: 'acme', pre, right, onclick: noop },
      { sep: true },
      { label: 'Log out…', red: true, onclick: noop },
    ]);
    expect(rows().map((r) => [r.tagName, r.className, r.textContent])).toEqual([
      ['BUTTON', 'mi', 'acmevalid 23 h'],
      ['BUTTON', 'mi red', 'Log out…'],
    ]);
    expect([...(rows()[0]?.children ?? [])].map((n) => n.className)).toEqual(['dot green', 'grow ell', '']);
    expect(document.querySelector('#menu-root .mico, #menu-root .mtick, #menu-root .mkey, #menu-root .mdesc')).toBe(
      null,
    );
    expect(menus().length).toBe(1);
  });
});

describe('the rows of a menu', () => {
  it('draw an icon, a second line, a shortcut and a tick, each in its own column', () => {
    openMenu(anchor(), tabMenu());
    const [close, others, wrap, minimap, remove] = rows();
    expect(close?.querySelector('.mico[aria-hidden="true"] svg')).not.toBe(null);
    expect(close?.querySelector('kbd.mkey')?.textContent).toBe('⌘W');
    expect(others?.classList.contains('rich')).toBe(true);
    expect(others?.querySelector('.mdesc')?.textContent).toBe('Every tab but this one');
    expect(wrap?.querySelector('.mtick[aria-hidden="true"] svg path')?.getAttribute('pathLength')).toBe('1');
    expect(remove?.className).toBe('mi red');
    expect(remove?.querySelector('.mico svg')).not.toBe(null);
    expect(close?.classList.contains('rich')).toBe(false);
    expect(minimap?.querySelector('kbd')).toBe(null);
  });
  it('keep the place of an icon and of a tick that are not there, so nothing shifts', () => {
    openMenu(anchor(), tabMenu());
    const [, others, wrap, minimap] = rows();
    expect(others?.querySelector('.mico')?.childElementCount).toBe(0);
    expect(wrap?.querySelector('.mico')?.childElementCount).toBe(0);
    expect(minimap?.querySelector('.mtick')?.childElementCount).toBe(0);
    expect(others?.querySelector('.mtick')).toBe(null);
  });
  it('say whether a choice is one of a set or stands on its own', () => {
    openMenu(anchor(), [
      { label: 'JSON', on: true, onclick: noop },
      { label: 'Word wrap', on: false, type: 'checkbox', onclick: noop },
      { label: 'Rename…', onclick: noop },
    ]);
    expect(rows().map((r) => [r.getAttribute('role'), r.getAttribute('aria-checked')])).toEqual([
      ['menuitemradio', 'true'],
      ['menuitemcheckbox', 'false'],
      ['menuitem', null],
    ]);
  });
  it('show a disabled row that the click, the focus and the arrows skip', () => {
    const run = vi.fn();
    openMenu(anchor(), [
      { label: 'Close others', disabled: true, onclick: run },
      { label: 'Close all', onclick: noop },
      { label: 'Copy path', onclick: noop },
    ]);
    const off = row('Close others');
    expect(off.getAttribute('aria-disabled')).toBe('true');
    expect(row('Close all').hasAttribute('aria-disabled')).toBe(false);
    expect(focused()).toBe('Close all');
    off.click();
    expect(run).not.toHaveBeenCalled();
    expect(S.menu).not.toBe(null);
    press('ArrowUp');
    expect(focused()).toBe('Copy path');
    press('ArrowDown');
    expect(focused()).toBe('Close all');
    over(off);
    expect(focused()).toBe('menu');
  });
});

describe('the keyboard of a menu', () => {
  it('moves with the arrows, Home, End and what is typed, and picks with Enter', () => {
    const run = vi.fn();
    openMenu(anchor(), [
      { label: 'Close', onclick: noop },
      { label: 'Close others', description: 'Every tab but this one', onclick: noop },
      { sep: true },
      { label: 'Show in Finder', onclick: run },
    ]);
    expect(focused()).toBe('Close');
    press('ArrowUp');
    expect(focused()).toBe('Show in Finder');
    press('ArrowDown');
    expect(focused()).toBe('Close');
    press('End');
    expect(focused()).toBe('Show in Finder');
    press('Home');
    press('s');
    expect(focused()).toBe('Show in Finder');
    press('Enter');
    expect(run).toHaveBeenCalledTimes(1);
    expect(S.menu).toBe(null);
  });
  it('waits on the menu itself when the pointer opened it, so no row looks picked', () => {
    openMenu(from(trigger(), 1), [
      { label: 'Rename…', onclick: noop },
      { label: 'Change folder…', onclick: noop },
    ]);
    expect(focused()).toBe('menu');
    expect(menu().getAttribute('tabindex')).toBe('-1');
    press('ArrowDown');
    expect(focused()).toBe('Rename…');
  });
  it('starts on the chosen row of a choice, whatever opened it', () => {
    const languages = (): MenuItem[] => [
      { label: 'JSON', on: false, onclick: noop },
      { label: 'YAML', on: true, onclick: noop },
    ];
    openMenu(from(trigger(), 1), languages());
    expect(focused()).toBe('YAML');
    closeMenu();
    openMenuAt(40, 60, languages());
    expect(focused()).toBe('YAML');
  });
  it('gives the focus to the row under the pointer and takes it back when the pointer leaves', () => {
    openMenu(from(trigger(), 1), [
      { label: 'Close', onclick: noop },
      { label: 'Close all', onclick: noop },
    ]);
    over(row('Close all'));
    expect(focused()).toBe('Close all');
    expect(menu().querySelector('.ghi')?.classList.contains('show')).toBe(true);
    menu().dispatchEvent(new Event('pointerleave'));
    expect(focused()).toBe('menu');
    expect(menu().querySelector('.ghi')?.classList.contains('show')).toBe(false);
  });
  it('says whether the pointer or the keys are moving the focus, so the ring is only drawn for the keys', () => {
    openMenu(from(trigger(), 1), [
      { label: 'Close', onclick: noop },
      { label: 'Close all', onclick: noop },
    ]);
    over(row('Close all'));
    expect(menu().classList.contains('pointing')).toBe(true);
    press('ArrowUp');
    expect(menu().classList.contains('pointing')).toBe(false);
  });
  it('closes with Escape and gives the focus back to what opened it', () => {
    const button = trigger();
    openMenu(from(button), [{ label: 'Rename…', onclick: noop }]);
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(S.menu).toBe(null);
    expect(document.activeElement).toBe(button);
  });
  it('gives the focus back before it runs the chosen item, so the item can move it on', () => {
    const button = trigger(),
      field = document.createElement('input');
    document.body.append(field);
    openMenu(from(button), [
      { label: 'Refresh', onclick: () => expect(document.activeElement).toBe(button) },
      { label: 'Rename…', onclick: () => field.focus() },
    ]);
    row('Refresh').click();
    openMenu(from(button), [{ label: 'Rename…', onclick: () => field.focus() }]);
    row('Rename…').click();
    expect(document.activeElement).toBe(field);
  });
  it('closes with Tab and leaves the focus on what opened it, for the key to move on from there', () => {
    const button = trigger();
    openMenu(from(button), [{ label: 'Rename…', onclick: noop }]);
    expect(press('Tab').defaultPrevented).toBe(false);
    expect(S.menu).toBe(null);
    expect(document.activeElement).toBe(button);
  });
  it('does not take the focus back when a press elsewhere had already moved it', () => {
    const elsewhere = trigger('Settings');
    openMenu(anchor(), [{ label: 'Rename…', onclick: noop }]);
    elsewhere.focus();
    closeMenu();
    expect(document.activeElement).toBe(elsewhere);
  });
  it('finds what opened it again when a render rebuilt it in the meantime', () => {
    const button = trigger('Environment options');
    openMenu(from(button), [{ label: 'Rename…', onclick: noop }]);
    const rebuilt = button.cloneNode(true);
    button.replaceWith(rebuilt);
    press('Escape');
    expect(document.activeElement).toBe(rebuilt);
  });
  it('gives the focus of a menu at the pointer back to what had it', () => {
    const tab = trigger('manifest.json');
    tab.focus();
    openMenuAt(40, 60, [{ label: 'Close', onclick: noop }]);
    expect(focused()).toBe('menu');
    press('ArrowDown');
    expect(focused()).toBe('Close');
    press('Escape');
    expect(document.activeElement).toBe(tab);
  });
  it('opens the menu of an item where the pick came from: on a row for the keyboard, on itself for the pointer', () => {
    const button = trigger(),
      next = (): void => openMenu({ currentTarget: button, stopPropagation: noop }, [{ label: 'acme', onclick: noop }]);
    openMenu(from(button), [{ label: 'Account: acme', onclick: next }]);
    press('Enter');
    expect(focused()).toBe('acme');
    closeMenu();
    openMenu(from(button), [{ label: 'Account: acme', onclick: next }]);
    row('Account: acme').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(focused()).toBe('menu');
    press('Escape');
    expect(document.activeElement).toBe(button);
  });
});

describe('what opens a menu', () => {
  it('says it has a menu, whether it is open, and names it', () => {
    const button = trigger('More');
    openMenu(from(button), [{ label: 'Rename…', onclick: noop }]);
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(menu().getAttribute('aria-label')).toBe('More');
    closeMenu();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    openMenu(from(button), [{ label: 'Rename…', onclick: noop }], { label: 'Options of acme' });
    expect(menu().getAttribute('aria-label')).toBe('Options of acme');
  });
  it('is left alone by a menu at the pointer', () => {
    const tab = trigger('manifest.json');
    tab.focus();
    openMenuAt(40, 60, [{ label: 'Close', onclick: noop }]);
    expect(tab.hasAttribute('aria-haspopup')).toBe(false);
    expect(tab.hasAttribute('aria-expanded')).toBe(false);
  });
});

describe('where a menu opens', () => {
  it('opens under what opened it, with the left edges lined up', () => {
    sized(240, 300);
    openMenu(from(trigger('More', { left: 100, top: 50, right: 180, bottom: 80 })), [{ label: 'Rename…' }]);
    expect([menu().style.left, menu().style.top, menu().dataset.side, menu().dataset.align]).toEqual([
      '100px',
      '86px',
      'bottom',
      'start',
    ]);
  });
  it('opens above it when there is no room below, and lines up the right edges near the side', () => {
    sized(240, 300);
    openMenu(from(trigger('Language', { left: 900, top: 700, right: 1000, bottom: 730 })), [{ label: 'JSON' }]);
    expect([menu().style.left, menu().style.top, menu().dataset.side, menu().dataset.align]).toEqual([
      '760px',
      '394px',
      'top',
      'end',
    ]);
  });
  it('opens above it when it is asked to', () => {
    sized(240, 300);
    openMenu(from(trigger('Language', { left: 100, top: 400, right: 180, bottom: 430 })), [{ label: 'JSON' }], {
      side: 'top',
    });
    expect([menu().style.top, menu().dataset.side]).toEqual(['94px', 'top']);
  });
  it('puts its corner on the pointer, and turns away from the edges of the window', () => {
    sized(240, 300);
    openMenuAt(300, 200, [{ label: 'Close' }]);
    expect([menu().style.left, menu().style.top, menu().dataset.side, menu().dataset.align]).toEqual([
      '300px',
      '200px',
      'bottom',
      'start',
    ]);
    openMenuAt(1000, 750, [{ label: 'Close' }]);
    expect([menu().style.left, menu().style.top, menu().dataset.side, menu().dataset.align]).toEqual([
      '760px',
      '450px',
      'top',
      'end',
    ]);
  });
  it('closes when the window changes size or loses the focus', () => {
    openMenu(anchor(), [{ label: 'Rename…' }]);
    window.dispatchEvent(new Event('resize'));
    expect(S.menu).toBe(null);
    openMenu(anchor(), [{ label: 'Rename…' }]);
    window.dispatchEvent(new Event('blur'));
    expect(S.menu).toBe(null);
    window.dispatchEvent(new Event('resize'));
    expect(document.querySelector('#menu-root')?.childNodes.length).toBe(0);
  });
  it('closes when a scroll moves what opened it, and stays for a scroll that does not', () => {
    const list = document.createElement('div'),
      button = trigger('More', { left: 100, top: 50, right: 180, bottom: 80 });
    list.append(button);
    document.body.append(list);
    openMenu(from(button), [{ label: 'Rename…' }]);
    list.dispatchEvent(new Event('scroll'));
    expect(S.menu, 'a scroll that ended before it opened, or of another list').not.toBe(null);
    button.getBoundingClientRect = () => ({ ...new DOMRect(), left: 100, top: 20, right: 180, bottom: 50 });
    menu().dispatchEvent(new Event('scroll'));
    expect(S.menu, 'its own scroll').not.toBe(null);
    list.dispatchEvent(new Event('scroll'));
    expect(S.menu).toBe(null);
  });
});

describe('a submenu', () => {
  const run = vi.fn();
  const withGroups = (): MenuItem[] => [
    { label: 'Rename…', onclick: noop },
    {
      label: 'Move to',
      submenu: [{ label: 'Globex', on: true, onclick: run }, { label: 'Retail', on: false, onclick: run }, null],
    },
    { label: 'Remove…', danger: true, onclick: noop },
  ];
  const sub = (): HTMLElement | undefined => menus()[1];
  beforeEach(() => run.mockClear());

  it('is announced by its row, which shows a chevron', () => {
    openMenu(anchor(), withGroups());
    const owner = row('Move to');
    expect(owner.getAttribute('role')).toBe('menuitem');
    expect(owner.getAttribute('aria-haspopup')).toBe('menu');
    expect(owner.getAttribute('aria-expanded')).toBe('false');
    expect(owner.querySelector('.mmore[aria-hidden="true"] svg')).not.toBe(null);
    expect(row('Rename…').hasAttribute('aria-haspopup')).toBe(false);
    expect(sub()).toBe(undefined);
  });
  it('opens beside its row with → and with Enter, and steps back with ← and with Escape', () => {
    openMenu(anchor(), withGroups());
    press('ArrowDown');
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(sub()?.className).toContain('menu sub');
    expect(sub()?.getAttribute('role')).toBe('menu');
    expect(sub()?.getAttribute('aria-label')).toBe('Move to');
    expect(sub()?.dataset.side).toBe('right');
    expect(rows(sub()).map((r) => r.textContent)).toEqual(['Globex', 'Retail']);
    expect(row('Move to').getAttribute('aria-expanded')).toBe('true');
    expect(row('Move to').classList.contains('open')).toBe(true);
    expect(focused()).toBe('Globex');
    press('ArrowLeft');
    expect(sub()).toBe(undefined);
    expect(focused()).toBe('Move to');
    expect(row('Move to').getAttribute('aria-expanded')).toBe('false');
    press('Enter');
    expect(focused()).toBe('Globex');
    expect(S.menu).not.toBe(null);
    press('Escape');
    expect(sub()).toBe(undefined);
    expect(S.menu).not.toBe(null);
    expect(focused()).toBe('Move to');
  });
  it('runs its item and closes every level', () => {
    const button = trigger();
    openMenu(from(button), withGroups());
    press('ArrowDown');
    press('ArrowRight');
    press('ArrowDown');
    press('Enter');
    expect(run).toHaveBeenCalledTimes(1);
    expect(S.menu).toBe(null);
    expect(menus().length).toBe(0);
    expect(document.activeElement).toBe(button);
  });
  it('closes when the arrows move on from its row', () => {
    openMenu(anchor(), withGroups());
    press('ArrowDown');
    press('ArrowRight');
    row('Move to').focus();
    press('ArrowDown');
    expect(sub()).toBe(undefined);
    expect(focused()).toBe('Remove…');
  });
  it('opens when the pointer rests on its row and closes a beat after it moves to another one', () => {
    vi.useFakeTimers();
    openMenu(from(trigger(), 1), withGroups());
    over(row('Move to'));
    vi.advanceTimersByTime(80);
    expect(sub()).toBe(undefined);
    vi.advanceTimersByTime(20);
    expect(sub()?.classList.contains('enter')).toBe(true);
    expect(focused()).toBe('Move to');
    over(row('Rename…'));
    vi.advanceTimersByTime(200);
    expect(sub()).not.toBe(undefined);
    vi.advanceTimersByTime(30);
    expect(sub()).toBe(undefined);
  });
  it('stays open when the pointer reaches it across another row', () => {
    vi.useFakeTimers();
    openMenu(from(trigger(), 1), withGroups());
    over(row('Move to'));
    vi.advanceTimersByTime(100);
    over(row('Remove…'));
    sub()?.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(400);
    expect(sub()).not.toBe(undefined);
    over(row('Retail'));
    expect(focused()).toBe('Retail');
  });
  it('opens and closes with a click on its row', () => {
    openMenu(from(trigger(), 1), withGroups());
    const click = (): boolean => row('Move to').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    click();
    expect(sub()).not.toBe(undefined);
    expect(S.menu).not.toBe(null);
    click();
    expect(sub()).toBe(undefined);
  });
});
