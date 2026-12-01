import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fill } from '../../ui/dom.js';
import { editorOf } from '../../features/editor/index.js';
import { setRender } from '../scheduler.js';
import type { EditorTab, Env, GitFileChange, GitRepoStatus } from '../state.js';
import { S, rt } from '../state.js';
import { fakeEnv, fakeProject, resetState } from './fake-state.js';
import { changedFiles, paneView, tabList, tabsView } from './tabs.js';

const env: Env = fakeEnv('main', { folder: '/Users/me/apps' });
const openTab = (path: string): EditorTab => ({
  id: path,
  env,
  root: '/Users/me/apps/store',
  path,
  full: '/Users/me/apps/store/' + path,
  kind: 'text',
  image: null,
  card: null,
  view: 'source',
  zoom: 'fit',
  preview: false,
  doc: null,
  disk: null,
  conflict: null,
  deleted: false,
});
const show = (): HTMLElement => {
  const root = document.createElement('nav');
  fill(root, tabsView(env));
  return root;
};

beforeEach(() => {
  resetState([env]);
  vi.stubGlobal('innerWidth', 1400);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('changedFiles', () => {
  const change = (path: string): GitFileChange => ({ path, orig: null, kind: 'modified', xy: ' M', code: 'M' });
  const repo = (files: GitFileChange[]): GitRepoStatus => ({ ok: true, root: '/r', files, num: {}, reverting: false });
  it('counts the files of a finished git status that worked', () => {
    const three = repo([change('a'), change('b'), change('c')]);
    expect(changedFiles({ at: 1, loading: false, done: true, val: three })).toBe(3);
    expect(changedFiles({ at: 1, loading: false, done: true, val: repo([]) })).toBe(0);
  });
  it('has no count while loading, after a failure or without an entry', () => {
    expect(changedFiles(undefined)).toBe(null);
    expect(changedFiles({ at: 1, loading: true })).toBe(null);
    expect(changedFiles({ at: 1, loading: false, done: true, val: { ok: false } })).toBe(null);
    expect(changedFiles({ at: 1, loading: false, done: true, val: { error: 'It failed' } })).toBe(null);
  });
});

describe('tabList', () => {
  it('lists the ten sections in order with their icons and colors', () => {
    expect(tabList(env)).toEqual([
      ['projects', 'Projects', '', 'apps', '#5ed3f3'],
      ['git', 'Git', '', 'branch', '#f9826c'],
      ['editor', 'Editor', '', 'pen', '#8fd0ff'],
      ['release', 'Release', '', 'tag', '#4ade9a'],
      ['workspace', 'Workspace', '', 'layers', '#c4a3ff'],
      ['apps', 'Installed apps', '', 'box', '#fbbf24'],
      ['masterdata', 'Master Data', '', 'database', '#7dd3c0'],
      ['api', 'API', '', 'send', '#ff9f6b'],
      ['agents', 'Agents', '', 'bot', '#f5a8d8'],
      ['tools', 'Tools', '', 'toolbox', '#9fb4c7'],
    ]);
  });
  it('counts projects, workspaces, installed apps, git changes and open files', () => {
    const r = rt(env),
      p = fakeProject('/Users/me/apps/store', 'store');
    r.projects = [p, fakeProject('/Users/me/apps/blog', 'blog')];
    r.workspaces = [
      { name: 'master', weight: 0, production: true },
      { name: 'dev', weight: 0, production: false },
      { name: 'qa', weight: 0, production: false },
    ];
    r.apps = { edition: [], installed: [{ name: 'vtex.store', version: '2.1.0' }], linked: [] };
    r.git = { [p.dir]: { ok: true, branch: 'main', changes: 4, at: Date.now(), loading: false } };
    editorOf(env).tabs = [openTab('manifest.json'), openTab('README.md')];
    const counts = Object.fromEntries(tabList(env).map(([id, , n]) => [id, n]));
    expect(counts).toEqual({
      projects: 2,
      git: 4,
      editor: 2,
      release: '',
      workspace: 3,
      apps: 1,
      masterdata: '',
      api: '',
      agents: '',
      tools: '',
    });
    S.tab = 'git';
    const change = (path: string): GitFileChange => ({ path, orig: null, kind: 'modified', xy: ' M', code: 'M' });
    const status = (files: GitFileChange[]): GitRepoStatus => ({
      ok: true,
      root: p.dir,
      files,
      num: {},
      reverting: false,
    });
    const gx = {
      st: { [p.dir]: { at: 0, loading: false, done: true, val: status([change('a.txt'), change('b.txt')]) } },
      diff: {},
      log: {},
      show: {},
      rel: {},
      files: {},
    };
    r.gx = gx;
    expect(tabList(env)[1]).toEqual(['git', 'Git', 2, 'branch', '#f9826c']);
    gx.st[p.dir] = { at: 0, loading: false, done: true, val: status([]) };
    expect(tabList(env)[1]?.[2]).toBe('');
  });
});

describe('tabsView', () => {
  it('renders one tab per section and marks the current one', () => {
    S.tab = 'release';
    const root = show();
    const tabs = [...root.querySelectorAll<HTMLButtonElement>('.tabscroll button.tab')];
    expect(tabs.map((t) => t.getAttribute('aria-label'))).toEqual([
      'Projects',
      'Git',
      'Editor',
      'Release',
      'Workspace',
      'Installed apps',
      'Master Data',
      'API',
      'Agents',
      'Tools',
    ]);
    expect(tabs.every((t) => t.getAttribute('role') === 'tab')).toBe(true);
    const on = root.querySelectorAll('.tab.on');
    expect(on.length).toBe(1);
    expect(on[0]?.getAttribute('aria-selected')).toBe('true');
    expect(on[0]?.hasAttribute('data-tip')).toBe(false);
    expect(on[0]?.querySelector('.tl')?.textContent).toBe('Release');
    expect(tabs[0]?.getAttribute('data-tip')).toBe('Projects');
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('false');
    expect(tabs[0]?.getAttribute('style')).toBe('--tc:#5ed3f3');
    expect(root.querySelector('.tab .n')).toBe(null);
  });
  it('switches the section on click and asks for a render', () => {
    const render = vi.fn(),
      frames: FrameRequestCallback[] = [];
    setRender(render);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    show().querySelector<HTMLButtonElement>('.tab[aria-label="Tools"]')?.click();
    expect(S.tab).toBe('tools');
    frames[0]?.(0);
    expect(render).toHaveBeenCalledTimes(1);
  });
  it('offers the terminal toggle only while the terminal is hidden beside the work area', () => {
    S.config.termOpen = false;
    const toggle = show().querySelector('.termtoggle');
    expect(toggle?.textContent).toBe('Terminal');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(toggle?.getAttribute('data-tip')).toBe('Show the terminal (⌘J)');
    S.platform = 'linux';
    expect(show().querySelector('.termtoggle')?.getAttribute('data-tip')).toBe('Show the terminal (Ctrl J)');
    S.config.termOpen = true;
    expect(show().querySelector('.termtoggle')).toBe(null);
    S.config.termOpen = false;
    S.size = 'compact';
    expect(show().querySelector('.termtoggle')).toBe(null);
  });
});

describe('paneView', () => {
  it('draws the editor in its own section', () => {
    S.tab = 'editor';
    const root = document.createElement('div');
    fill(root, paneView(env));
    expect(root.querySelector('.edpane .edempty h2')?.textContent).toBe('No file is open');
  });
  it('draws the pane of the current section and falls back to Projects', () => {
    S.tab = 'tools';
    const root = document.createElement('div');
    fill(root, paneView(env));
    expect([...root.querySelectorAll('.card.tool h2')].map((h) => h.textContent)).toContain('VTEX CLI');
    S.tab = 'nothing';
    fill(root, paneView(env));
    expect(root.querySelector('.card.tool')).toBe(null);
  });
});
