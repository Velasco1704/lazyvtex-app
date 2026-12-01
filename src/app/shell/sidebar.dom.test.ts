import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fill } from '../../ui/dom.js';
import { setMenuRenderer } from '../menu.js';
import { setRender } from '../scheduler.js';
import type { Env } from '../state.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { S, rt, tx } from '../state.js';
import { appTree } from './app-tree.js';
import { fakeEnv, fakeProject, logIn, resetState } from './fake-state.js';
import { envStatus, sidebarView } from './sidebar.js';

const main: Env = fakeEnv('main', { folder: '/Users/me/apps' }),
  store: Env = fakeEnv('store'),
  blog: Env = fakeEnv('blog');
const show = (): HTMLElement => {
  const root = document.createElement('aside');
  fill(root, sidebarView());
  return root;
};
const menuAt = (): (number | undefined)[] | null => (S.menu && 'items' in S.menu ? [S.menu.x, S.menu.y] : null);
const labels = (root: ParentNode, sel: string): string[] =>
  [...root.querySelectorAll(sel)].map((n) => n.textContent || '');

beforeEach(() => {
  vi.useFakeTimers();
  resetState([main, store, blog]);
  setRender(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

describe('envStatus', () => {
  it('asks to log in without an account or with an expired login', () => {
    expect(envStatus(main)).toEqual({ text: 'Log in', cls: 'amber', login: true });
    logIn(main, 'acme', 'dev', -1);
    expect(envStatus(main)).toEqual({ text: 'Log in', cls: 'amber', login: true });
  });
  it('is stopped when logged in and nothing runs', () => {
    logIn(main, 'acme', 'dev');
    expect(envStatus(main)).toEqual({ text: 'Stopped', cls: '' });
  });
});

describe('sidebarView', () => {
  it('lists the search and every environment with the current one first in the tree', () => {
    logIn(main, 'acme', 'dev');
    const root = show();
    expect(root.querySelector('.brand')?.textContent).toBe('LazyVtex');
    expect(root.querySelector('.sbtn')?.textContent).toBe('Search⌘K');
    expect(root.querySelector('.snav, .snavs')).toBe(null);
    expect(root.querySelector('.shead')?.textContent).toBe('Environments');
    expect(root.querySelector('nav.envs')?.getAttribute('aria-label')).toBe('Environments');
    expect(labels(root, '.env .name')).toEqual(['main', 'store', 'blog']);
    const on = root.querySelector('.env.on');
    expect(on?.getAttribute('aria-current')).toBe('true');
    expect(on?.getAttribute('title')).toBe('Account acme · right-click for options');
    expect(on?.getAttribute('draggable')).toBe('true');
    expect(root.querySelector('.env:not(.on)')?.getAttribute('title')).toBe('Not logged in · right-click for options');
    expect(on?.nextElementSibling?.classList.contains('etree')).toBe(true);
    expect(root.querySelector('.grpcap')).toBe(null);
    expect(root.querySelector('.sidefoot')?.textContent).toBe(
      'Each environment has its own login, workspace and folder.',
    );
  });
  it('names the shortcuts of other platforms', () => {
    S.platform = 'linux';
    const root = show();
    expect(root.querySelector('.sbtn kbd')?.textContent).toBe('Ctrl K');
    expect(root.querySelector('[data-sidetoggle]')?.getAttribute('title')).toBe('Collapse to a strip (Ctrl B)');
  });
  it('draws groups, their empty state and the environments outside any group', () => {
    S.config.groups = [
      { id: 'g1', name: 'Clients' },
      { id: 'g2', name: 'Empty', open: true },
    ];
    store.group = 'g1';
    const root = show();
    const groups = [...root.querySelectorAll('.grp')];
    expect(groups.map((g) => g.querySelector('.gname')?.textContent)).toEqual(['Clients', 'Empty']);
    expect(groups[0]?.querySelector('.grpbtn')?.getAttribute('aria-expanded')).toBe('true');
    expect(groups[0]?.querySelector('.grpbody')?.getAttribute('aria-label')).toBe('Clients');
    expect(labels(groups[0] ?? root, '.env .name')).toEqual(['store']);
    expect(groups[1]?.querySelector('.grpbody p')?.textContent).toBe('Drag an environment here.');
    expect(root.querySelector('.grpcap')?.textContent).toBe('Not in a group');
    expect(labels(root, '.loose .env .name')).toEqual(['main', 'blog']);
    expect(root.querySelector('.sidefoot')?.textContent).toBe('Drag one onto a group to move it.');
    store.group = null;
  });
  it('draws a group inside its parent and counts the environments of the whole tree', () => {
    S.config.groups = [
      { id: 'globex', name: 'Globex' },
      { id: 'col', name: 'COL', parent: 'globex' },
    ];
    store.group = 'col';
    blog.group = 'globex';
    const root = show();
    const top = [...root.querySelectorAll('.envs > .grp')];
    expect(top.map((g) => g.querySelector('.gname')?.textContent)).toEqual(['Globex']);
    const inner = top[0]?.querySelector('.grpbody > .grp');
    expect(inner?.querySelector('.gname')?.textContent).toBe('COL');
    expect(labels(inner ?? root, '.env .name')).toEqual(['store']);
    expect(labels(top[0] ?? root, '.env .name')).toEqual(['store', 'blog']);
    expect(top[0]?.querySelector('.grpbtn .gcount')?.textContent).toBe('2');
    expect(inner?.querySelector('.grpbtn .gcount')?.textContent).toBe('1');
    expect(inner?.querySelector('[aria-label="Add an environment to Globex › COL"]')).not.toBe(null);
    S.config.sideCollapsed = true;
    expect([...show().querySelectorAll('.rtile')].map((n) => n.getAttribute('aria-label')?.split(',')[0])).toEqual([
      'store',
      'blog',
      'main',
    ]);
    S.config.sideCollapsed = false;
    store.group = null;
    blog.group = null;
  });
  it('starts Claude Code in the folder of a group, as the environment of the group that is in use', () => {
    S.config.groups = [
      { id: 'globex', name: 'Globex', folder: '/Users/me/globex' },
      { id: 'col', name: 'COL', parent: 'globex' },
    ];
    store.group = 'col';
    blog.group = 'globex';
    setDesktop(
      fakeDesktop({
        native: true,
        terminal: {
          create: () => {
            throw new Error('no native terminal is created in this test');
          },
          setOccluders: () => Promise.resolve(),
        },
      }),
    );
    const root = show();
    const top = root.querySelector('.envs > .grp');
    expect(top?.querySelector('.grpbody > .gfolder .hhead')?.textContent).toBe('History · globex');
    expect(root.querySelector('.grp .grp .gfolder')).toBe(null);
    const start = top?.querySelector<HTMLButtonElement>('[aria-label="Start Claude Code in ~/globex"]');
    start?.click();
    expect(S.config.selected).toBe('store');
    expect(tx(store).sessions.map((s) => [s.kind, s.cwd, s.name])).toEqual([['claude', '/Users/me/globex', 'globex']]);
    expect(labels(show(), '.envs > .grp > .grpbody > .gfolder .snode .grow')).toEqual([
      'Claude Code',
      'History · globex',
    ]);
    expect(labels(appTree(store), '.snode .grow')).not.toContain('Claude Code');
    tx(store).sessions = [];
    setDesktop(null);
    store.group = null;
    blog.group = null;
    S.config.selected = 'main';
  });
  it('opens the options of an environment where it is right-clicked, selected or not', () => {
    setMenuRenderer(() => {});
    const row = [...show().querySelectorAll('.env')].find((n) => n.querySelector('.name')?.textContent === 'store');
    const ev = new MouseEvent('contextmenu', { clientX: 40, clientY: 300, bubbles: true, cancelable: true });
    row?.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    const menu = S.menu && 'items' in S.menu ? S.menu : null;
    expect([menu?.x, menu?.y]).toEqual([40, 300]);
    expect((menu?.items ?? []).flatMap((it) => (it && it.label ? [String(it.label)] : [])).slice(0, 3)).toEqual([
      'Rename…',
      'Change folder…',
      'Show its login folder',
    ]);
    expect(S.config.selected).toBe('main');
    S.config.sideCollapsed = true;
    S.menu = null;
    show()
      .querySelector('.rtile[aria-label^="blog"]')
      ?.dispatchEvent(new MouseEvent('contextmenu', { clientX: 20, clientY: 90, bubbles: true, cancelable: true }));
    expect(menuAt()).toEqual([20, 90]);
    S.config.sideCollapsed = false;
    S.menu = null;
  });
  it('opens the options of a group where its header is right-clicked, and has no button for them', () => {
    setMenuRenderer(() => {});
    S.config.groups = [
      { id: 'globex', name: 'Globex' },
      { id: 'col', name: 'COL', parent: 'globex' },
    ];
    const root = show();
    const heads = [...root.querySelectorAll('.grphead')];
    expect(root.querySelector('[aria-label^="Options for"]')).toBe(null);
    expect(heads[1]?.querySelector('.grpbtn')?.getAttribute('title')).toBe('Globex › COL · right-click for options');
    const ev = new MouseEvent('contextmenu', { clientX: 60, clientY: 240, bubbles: true, cancelable: true });
    heads[1]?.querySelector('.gname')?.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(menuAt()).toEqual([60, 240]);
    const items = S.menu && 'items' in S.menu ? S.menu.items : [];
    expect(items.flatMap((it) => (it && it.label ? [String(it.label)] : []))).toEqual([
      'Rename…',
      'New environment here…',
      'New group inside…',
      'The top level',
      'Choose its folder…',
      'Remove group',
    ]);
    S.menu = null;
    S.config.groups = [{ id: 'globex', name: 'Globex', open: false }];
    store.group = 'globex';
    S.config.sideCollapsed = true;
    show()
      .querySelector('.rfolder[aria-label^="Globex"]')
      ?.dispatchEvent(new MouseEvent('contextmenu', { clientX: 22, clientY: 70, bubbles: true, cancelable: true }));
    expect(menuAt()).toEqual([22, 70]);
    S.config.sideCollapsed = false;
    S.menu = null;
    store.group = null;
  });
  it('folds a group from its header', () => {
    S.config.groups = [{ id: 'g1', name: 'Clients' }];
    store.group = 'g1';
    show().querySelector<HTMLButtonElement>('.grpbtn')?.click();
    expect(S.config.groups[0]?.open).toBe(false);
    expect(show().querySelector('.grpbody')).toBe(null);
    expect(show().querySelector('.grpbtn')?.getAttribute('aria-expanded')).toBe('false');
    store.group = null;
  });
  it('becomes a strip of tiles when collapsed', () => {
    S.config.sideCollapsed = true;
    const root = show();
    const tiles = [...root.querySelectorAll('.rtile')];
    expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual(['main, Log in', 'store, Log in', 'blog, Log in']);
    expect(tiles.map((t) => t.textContent)).toEqual(['M', 'S', 'B']);
    expect(tiles[0]?.classList.contains('on')).toBe(true);
    expect(root.querySelector('.rfolder.dashed')?.getAttribute('aria-label')).toBe('New environment');
    expect(root.querySelector('.env')).toBe(null);
  });
});

describe('appTree', () => {
  const tree = (env: Env): HTMLDivElement => appTree(env);
  it('asks for the folder of the apps first', () => {
    expect(tree(store).textContent).toBe('Choose the folder of your apps');
  });
  it('says it is looking for apps while the folder is scanned', () => {
    expect(tree(main).textContent).toBe('Looking for apps…');
  });
  it('lists the apps of the folder with their version and branch', () => {
    const p = fakeProject('/Users/me/apps/store', 'store'),
      q = fakeProject('/Users/me/apps/blog', 'blog');
    rt(main).projects = [p, q];
    rt(main).git = {
      [p.dir]: { ok: true, branch: 'feature/cart', changes: 2, ahead: 1, behind: 0, at: Date.now(), loading: false },
      [q.dir]: { ok: false, branch: null, changes: 0, at: Date.now(), loading: false },
    };
    rt(main).selProject = p.dir;
    const root = tree(main);
    expect(root.getAttribute('aria-label')).toBe('Apps of main');
    const nodes = [...root.querySelectorAll('.anode')];
    expect(nodes.map((n) => n.querySelector('.an')?.textContent)).toEqual(['store', 'blog']);
    expect(nodes[0]?.getAttribute('aria-pressed')).toBe('true');
    expect(nodes[0]?.getAttribute('title')).toBe('~/apps/store');
    expect(nodes[0]?.querySelector('.am')?.textContent).toBe('1.2.0');
    expect(nodes[0]?.textContent).toContain('feature/cart● 2↑1');
    expect(nodes[0]?.querySelector('.dot.amber')).not.toBe(null);
    expect(nodes[1]?.getAttribute('aria-pressed')).toBe('false');
    expect(nodes[1]?.querySelector('.row.am')).toBe(null);
    expect(root.querySelector('.hhead')?.textContent).toBe('History · whole folder');
  });
  it('says when the folder has no apps', () => {
    rt(main).projects = [];
    expect(tree(main).querySelector('.etree > .snode.mute')?.textContent).toBe('No apps in this folder');
  });
});
