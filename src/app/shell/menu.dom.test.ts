import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closeMenu, openMenu, setMenuRenderer } from '../menu.js';
import { S } from '../state.js';
import { renderMenu } from './menu.js';

const anchor = (): MouseEvent => {
  const button = document.createElement('button');
  document.body.append(button);
  const ev = new MouseEvent('click');
  Object.defineProperty(ev, 'currentTarget', { value: button });
  return ev;
};
const items = (): Element[] => [...document.querySelectorAll('#menu-root .menu > *')];

beforeEach(() => {
  S.menu = null;
  setMenuRenderer(renderMenu);
  document.body.innerHTML = '<div id="menu-root"></div>';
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
    expect(items().map((n) => n.getAttribute('role'))).toEqual([
      null,
      'menuitemradio',
      'menuitemradio',
      null,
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
});
