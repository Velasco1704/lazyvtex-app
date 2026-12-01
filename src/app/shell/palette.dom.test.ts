import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setRender } from '../scheduler.js';
import type { Env, PaletteItem } from '../state.js';
import { S, rt } from '../state.js';
import { fakeEnv, fakeProject, logIn, resetState } from './fake-state.js';
import { closePalette, openPalette, paletteItems, paletteMatches } from './palette.js';

const main: Env = fakeEnv('main', { folder: '/Users/me/apps' }),
  other: Env = fakeEnv('other');
const item = (label: string, hint = ''): PaletteItem => ({ label, hint, run: () => {} });
const labels = (list: readonly PaletteItem[]): string[] => list.map((it) => it.label);
const options = (): string[] => [...document.querySelectorAll('#palette-root .pi')].map((n) => n.textContent || '');
const input = (): HTMLInputElement => {
  const found = document.querySelector('#palette-root input');
  if (!(found instanceof HTMLInputElement)) throw new Error('The palette is closed');
  return found;
};
const type = (text: string): void => {
  input().value = text;
  input().dispatchEvent(new Event('input'));
};
const press = (key: string): void => {
  input().dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
};
const render = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  resetState([main, other]);
  render.mockClear();
  setRender(render);
  document.body.innerHTML = '<div id="palette-root"></div><div id="menu-root"></div>';
});
afterEach(() => {
  vi.useRealTimers();
});

describe('paletteMatches', () => {
  const list = [
    item('Link store', 'vtex link'),
    item('Link store with -c (clean cache)', 'vtex link --clean'),
    item('Switch branch of store…', 'git switch'),
    item('Refresh'),
  ];
  it('keeps every item for an empty or blank query', () => {
    expect(labels(paletteMatches(list, ''))).toEqual(labels(list));
    expect(labels(paletteMatches(list, '   '))).toEqual(labels(list));
  });
  it('needs every word somewhere in the label or the hint, ignoring case', () => {
    expect(labels(paletteMatches(list, 'LINK store'))).toEqual(['Link store', 'Link store with -c (clean cache)']);
    expect(labels(paletteMatches(list, '  link   --clean '))).toEqual(['Link store with -c (clean cache)']);
    expect(labels(paletteMatches(list, 'git store'))).toEqual(['Switch branch of store…']);
    expect(paletteMatches(list, 'deploy')).toEqual([]);
  });
  it('shows at most sixty items', () => {
    const many = Array.from({ length: 75 }, (_, i) => item('Action ' + i));
    const shown = paletteMatches(many, 'action');
    expect(shown.length).toBe(60);
    expect(shown[59]?.label).toBe('Action 59');
  });
});

describe('paletteItems', () => {
  it('offers the environments, the terminal panels and the CLI actions when logged out', () => {
    const list = labels(paletteItems());
    expect(list.slice(0, 8)).toEqual([
      'Go to environment other',
      'Settings and shortcuts…',
      'New environment…',
      'New group of environments…',
      'Show the terminal',
      'Show the output of commands',
      'Refresh',
      'Release a new version…',
    ]);
    expect(list).toContain('Create workspace…');
    expect(list).toContain('Log in to another account…');
    expect(list).toContain('Dependencies: List');
    expect(list).toContain('VTEX CLI: CLI path…');
    expect(list.some((l) => l.startsWith('Master Data'))).toBe(false);
    expect(list.some((l) => /deploy/i.test(l))).toBe(false);
  });
  it('adds the account, the apps of the folder and the workspaces once logged in', () => {
    logIn(main, 'acme', 'dev');
    logIn(other, 'beta', 'master');
    const r = rt(main),
      p = fakeProject('/Users/me/apps/store', 'store');
    r.projects = [p];
    r.workspaces = [
      { name: 'dev', weight: 0, production: false },
      { name: 'qa', weight: 0, production: false },
    ];
    const list = paletteItems();
    const byLabel = new Map(list.map((it) => [it.label, it.hint]));
    expect(byLabel.get('Go to environment other')).toBe('beta › master');
    expect(byLabel.get('Master Data: entities, schemas and triggers of acme')).toBe('');
    expect(byLabel.get('API: send requests to acme')).toBe('VTEX OpenAPI');
    expect(byLabel.get('Go to a file…')).toBe('⌘P');
    expect(byLabel.get('Settings and shortcuts…')).toBe('⌘,');
    expect(byLabel.get('Copy token of acme')).toBe('vtex local token');
    expect(byLabel.get('Link store')).toBe('vtex link');
    expect(byLabel.get('Link store with -c (clean cache)')).toBe('vtex link --clean');
    expect(byLabel.get('Switch branch of store…')).toBe('git switch');
    expect(byLabel.get('Changes and history of store')).toBe('opens the Git tab');
    expect(byLabel.get('Use workspace qa')).toBe('vtex workspace use qa');
    expect(byLabel.has('Use workspace dev')).toBe(false);
    expect(byLabel.has('Copy token')).toBe(false);
    expect(byLabel.get('Browse: A path…')).toBe('vtex browse {path}');
    expect(byLabel.has('Browse: Store')).toBe(false);
    expect(byLabel.has('Browse: Admin')).toBe(false);
    expect(labels(list).filter((l) => l.startsWith('store: ')).length).toBeGreaterThan(0);
  });
  it('offers the accounts always and the pull request of the selected app, after what was there', () => {
    const logged = labels(paletteItems());
    expect(logged).toContain('Accounts: GitHub and Bitbucket…');
    expect(logged.some((l) => l.startsWith('Pull request of'))).toBe(false);
    rt(main).projects = [fakeProject('/Users/me/apps/store', 'store'), fakeProject('/Users/me/apps/api', 'api')];
    const byLabel = new Map(paletteItems().map((it) => [it.label, it.hint]));
    expect(byLabel.get('Accounts: GitHub and Bitbucket…')).toBe('opens Settings');
    expect(byLabel.get('Pull request of store')).toBe('opens the Git tab');
    expect(byLabel.get('Pull request of store: refresh')).toBe('reads it again');
    expect(byLabel.has('Pull request of api')).toBe(false);
    expect(byLabel.has('Sign in with GitHub')).toBe(false);
    const list = labels(paletteItems());
    expect(list.indexOf('Accounts: GitHub and Bitbucket…')).toBeGreaterThan(list.indexOf('Release a new version…'));
  });
});

describe('the command palette', () => {
  it('opens as a dialog with a search field and the first option selected', () => {
    openPalette();
    const dialog = document.querySelector('#palette-root .overlay .palette');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-label')).toBe('Search any action');
    expect(input().placeholder).toBe('Search any action…');
    expect(input().getAttribute('aria-label')).toBe('Search any action');
    expect(document.querySelector('#palette-root .list')?.getAttribute('role')).toBe('listbox');
    const first = document.querySelector('#palette-root .pi');
    expect(first?.classList.contains('on')).toBe(true);
    expect(first?.getAttribute('role')).toBe('option');
    expect(first?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(input());
    expect(S.palette?.items.length).toBe(paletteItems().length);
  });
  it('plays the entrance when it opens and never while typing', () => {
    openPalette();
    expect(document.querySelector('#palette-root .overlay')?.classList.contains('enter')).toBe(true);
    type('show');
    expect(document.querySelector('#palette-root .overlay')?.classList.contains('enter')).toBe(false);
  });
  it('filters while typing and moves the selection with the arrows', () => {
    openPalette();
    type('show the');
    expect(options()).toEqual(['Show the terminal', 'Show the output of commands']);
    press('ArrowDown');
    expect(document.querySelector('#palette-root .pi.on')?.textContent).toBe('Show the output of commands');
    press('ArrowDown');
    expect(document.querySelector('#palette-root .pi.on')?.textContent).toBe('Show the output of commands');
    press('ArrowUp');
    press('ArrowUp');
    expect(document.querySelector('#palette-root .pi.on')?.textContent).toBe('Show the terminal');
  });
  it('runs the selected option with Enter and closes', () => {
    openPalette();
    type('output of commands');
    press('Enter');
    expect(S.palette).toBe(null);
    expect(document.querySelector('#palette-root')?.childNodes.length).toBe(0);
    expect(S.config.outOpen).toBe(true);
    expect(render).toHaveBeenCalled();
  });
  it('keeps Enter from also pressing the button that the option gives the focus to', () => {
    openPalette();
    type('output of commands');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    input().dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
  });
  it('explains when nothing matches', () => {
    openPalette();
    type('deploy');
    expect(options()).toEqual(['Nothing matches. Deploy is only in the Release tab, on purpose.']);
    press('Enter');
    expect(S.palette).toBe(null);
  });
  it('closes from the backdrop and from closePalette', () => {
    openPalette();
    document.querySelector('#palette-root .palette')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(S.palette).not.toBe(null);
    document.querySelector('#palette-root .overlay')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(S.palette).toBe(null);
    openPalette();
    closePalette();
    expect(document.querySelector('#palette-root')?.childNodes.length).toBe(0);
  });
});
