import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fill } from '../../ui/dom.js';
import { closeMenu, setMenuRenderer } from '../menu.js';
import { setRender } from '../scheduler.js';
import type { Env } from '../state.js';
import { S, rt } from '../state.js';
import { fakeEnv, fakeProject, logIn, resetState } from './fake-state.js';
import { headerView } from './header.js';
import { renderMenu } from './menu.js';

const env: Env = fakeEnv('main', { folder: '/Users/me/apps' });
const show = (): HTMLElement => {
  const root = document.createElement('header');
  fill(root, headerView(env));
  document.body.replaceChildren(root, menuRoot());
  return root;
};
const menuRoot = (): HTMLElement => {
  const root = document.createElement('div');
  root.id = 'menu-root';
  return root;
};
const picks = (root: ParentNode): string[][] =>
  [...root.querySelectorAll('.pick')].map((p) => [
    p.querySelector('.cap')?.textContent || '',
    p.querySelector('.v .ell')?.textContent || '',
  ]);

beforeEach(() => {
  vi.useFakeTimers();
  resetState([env]);
  setRender(() => {});
  setMenuRenderer(renderMenu);
});
afterEach(() => {
  closeMenu();
  vi.useRealTimers();
});

describe('headerView', () => {
  it('shows the environment and its account, workspace and folder pickers', () => {
    const root = show();
    expect(root.querySelector('h1')?.textContent).toBe('main');
    expect(picks(root)).toEqual([
      ['Account', 'Log in'],
      ['Workspace', '—'],
      ['Folder', '~/apps'],
    ]);
    expect(root.querySelector('[aria-label="Environment options"]')).not.toBe(null);
    expect(root.querySelector('[aria-label="Refresh"]')).not.toBe(null);
    expect(root.querySelector('[aria-label="Settings and shortcuts"]')?.getAttribute('title')).toBe(
      'Settings and shortcuts (⌘,)',
    );
    expect(root.querySelector('[aria-label="Show the side panel"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('a.btn')).toBe(null);
    expect(root.textContent).not.toContain('Copy token');
  });
  it('adds the login, the token and the store links once logged in', () => {
    logIn(env, 'acme', 'dev');
    rt(env).projects = [fakeProject('/Users/me/apps/store', 'store')];
    const root = show();
    expect(picks(root)).toEqual([
      ['Account', 'acme'],
      ['Workspace', 'dev'],
      ['Folder', '~/apps'],
    ]);
    expect(root.querySelector('.pick .extra')?.textContent).toBe('1 app');
    expect(root.querySelector('.row.green')?.textContent).toBe('Login valid 5h 0m');
    expect(root.querySelector('.btn.sm')?.textContent).toBe('Copy token');
    expect([...root.querySelectorAll('a.btn')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Store', 'https://dev--acme.myvtex.com'],
      ['Admin', 'https://dev--acme.myvtex.com/admin'],
    ]);
  });
  it('toggles the side panel', () => {
    show().querySelector<HTMLButtonElement>('[aria-label="Show the side panel"]')?.click();
    expect(S.config.rpanel).toBe('git');
    expect(show().querySelector('[aria-label="Hide the side panel"]')?.getAttribute('aria-pressed')).toBe('true');
  });
  it('merges the pickers into one menu on a compact window', () => {
    logIn(env, 'acme', 'dev');
    S.size = 'compact';
    const root = show();
    expect(root.querySelector('[data-sidetoggle]')?.getAttribute('aria-label')).toBe('Show the list of environments');
    expect(root.querySelector('.pick.merged .ell')?.textContent).toBe('acme / dev');
    expect(root.querySelector('a.iconbtn')?.getAttribute('aria-label')).toBe('Open the store');
    root.querySelector<HTMLButtonElement>('.pick.merged')?.click();
    expect([...document.querySelectorAll('#menu-root .mi')].map((m) => m.textContent)).toEqual([
      'Account: acme',
      'Workspace: dev',
      'Folder: ~/apps',
    ]);
  });
  it('keeps the token and the folder in the More menu of a medium window', () => {
    logIn(env, 'acme', 'dev');
    S.size = 'medium';
    const root = show();
    expect(picks(root).map(([cap]) => cap)).toEqual(['Account', 'Workspace']);
    root.querySelector<HTMLButtonElement>('[title="Token and folder"]')?.click();
    expect([...document.querySelectorAll('#menu-root .mi')].map((m) => m.textContent)).toEqual([
      'Copy token',
      'Folder: ~/apps',
    ]);
  });
});
