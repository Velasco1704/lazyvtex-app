import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from '../../../app/actions.js';
import { setMenuRenderer } from '../../../app/menu.js';
import { setModalRenderer } from '../../../app/modal.js';
import { setGitGlance, setNewEnvOpener } from '../../../app/providers.js';
import type { Env, GitGlance, MenuItem, ModalOf, NewEnvModal, Project } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { bindHost } from '../../../platform/host.js';
import { appPicker } from './app-picker.js';
import { folderModal } from './folder-browser.js';
import { paneProjects } from './pane.js';

const seen = vi.hoisted(() => {
  const jobs: JobRequest[] = [];
  const glances = new Map<string, GitGlance>();
  const moves: [string, string][] = [];
  const opened: (Partial<NewEnvModal> | null | undefined)[] = [];
  return { jobs, glances, moves, opened };
});
vi.mock('../service.js', async (original) => ({
  ...(await original<typeof import('../service.js')>()),
  workOnCopy: async (_env: Env, p: Project, dir: string) => {
    seen.moves.push([p.dir, dir]);
  },
}));
vi.mock('../../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../output/index.js', () => ({
  startJob: (_env: Env, request: JobRequest) => {
    seen.jobs.push(request);
  },
  stopJob: vi.fn(),
  scheduleLog: vi.fn(),
}));
setNewEnvOpener((prefill) => seen.opened.push(prefill));
setMenuRenderer(vi.fn());
setGitGlance({
  gitInfo: (_env, p) => seen.glances.get(p.dir) ?? null,
  branchChip: () => null,
});

const project = (name: string, version: string, extra: Partial<Project> = {}): Project => ({
  dir: '/Users/fake/dev/' + name,
  rel: name,
  id: 'acme.' + name,
  vendor: 'acme',
  name,
  version,
  title: '',
  builders: ['store', 'react'],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  worktrees: [],
  ...extra,
});
const theme = project('theme', '1.2.3', {
  worktrees: [{ dir: '/Users/fake/wt/theme', rel: 'theme', branch: 'feature/x', version: '1.2.3' }],
});
const checkout = project('checkout', '2.0.0');
const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: '/Users/fake/dev' };
const pane = (): HTMLElement => {
  const host = document.createElement('div');
  host.id = 'pane';
  host.append(...paneProjects(env));
  document.body.replaceChildren(host);
  return host;
};
const texts = (sel: string): (string | null)[] => [...document.querySelectorAll(sel)].map((n) => n.textContent);
const text = (child: MenuItem['label']): string =>
  child instanceof Node ? (child.textContent ?? '') : child == null ? '' : String(child);
const copiesMenu = (): MenuItem[] => {
  document.querySelector<HTMLButtonElement>('#pane .arow button.copies')?.click();
  return (S.menu?.items ?? []).filter((it): it is MenuItem => Boolean(it));
};
const shown = (items: readonly MenuItem[]): (string | (string | boolean)[])[] =>
  items.map((it) => (it.sep ? '-' : it.cap ? text(it.cap) : [text(it.label), text(it.right), it.on ?? '']));

beforeEach(() => {
  seen.jobs.length = 0;
  seen.moves.length = 0;
  seen.opened.length = 0;
  seen.glances.clear();
  S.menu = null;
  S.home = '/Users/fake';
  S.sep = '/';
  S.size = 'regular';
  S.vtexError = null;
  S.rt = {};
  S.config.envs = [env];
  bindHost(S, rt);
  const r = rt(env);
  r.session = { account: 'acme', workspace: 'dev' };
  r.workspaces = [{ name: 'dev', weight: 0, production: false }];
  r.projects = [theme, checkout];
  r.selProject = theme.dir;
  r.apps = { edition: [], installed: [{ name: 'acme.theme', version: '1.2.0' }], linked: [] };
  seen.glances.set(theme.dir, {
    at: 0,
    loading: false,
    ok: true,
    branch: 'main',
    changes: 2,
    ahead: 1,
    behind: 0,
    upstream: 'origin/main',
    gone: false,
    tag: '1.2.0',
    since: 3,
  });
  seen.glances.set(checkout.dir, {
    at: 0,
    loading: false,
    ok: true,
    branch: 'main',
    changes: 0,
    upstream: 'origin/main',
    tag: '2.0.0',
    since: 0,
  });
});

describe('paneProjects', () => {
  it('asks for a folder first', () => {
    const none: Env = { ...env, id: 'empty', folder: null };
    const host = document.createElement('div');
    host.append(...paneProjects(none));
    expect(host.querySelector('.empty .white.b')?.textContent).toBe('Where are your VTEX apps?');
    expect(host.querySelector('.empty button.btn.primary')?.textContent).toBe('Choose a folder');
  });
  it('shows one row per app with its id, folder, git state and versions', () => {
    pane();
    expect(texts('#pane .arow code.white')).toEqual(['acme.theme', 'acme.checkout']);
    expect(document.querySelectorAll('#pane .arow.on')).toHaveLength(1);
    expect(document.querySelector('#pane .arow.on button.app')?.getAttribute('aria-pressed')).toBe('true');
    expect(texts('#pane .arow.on .vcell .val')).toEqual(['1.2.3', '1.2.0', '1.2.0']);
    expect(texts('#pane .arow.on .vcell .st')).toEqual(['manifest.json', '+3 commits after', 'older than code']);
    expect(texts('#pane .arow.on .gst .chlink')).toEqual(['● 2 changes']);
    expect(texts('#pane .arow button.badge')).toEqual(['worktrees: 1']);
    expect(texts('#pane .arow:not(.on) .gst span')).toEqual(['✓ in sync']);
    expect(texts('#pane .ahead span')).toEqual(['App', 'Branch', 'Code', 'Last release', 'In dev', '']);
    expect(document.querySelector('#pane .stats')?.textContent).toBe(
      '1 with uncommitted changes1 with commits after its last release1 different in dev',
    );
  });
  it('links an app, with -c for a clean link, and offers to link all', () => {
    pane();
    expect(document.querySelectorAll('#pane .arow .linkpair button')).toHaveLength(4);
    const pairs = [...document.querySelectorAll<HTMLButtonElement>('#pane .linkpair button')];
    expect(pairs.map((b) => b.textContent)).toEqual(['Link all', '-c', 'Link', '-c', 'Link', '-c']);
    pairs[3]?.click();
    expect(seen.jobs.map((j) => [j.args, j.key])).toEqual([[['link', '--clean'], theme.dir]]);
  });
  it('shows the actions of the selected app in the bar', () => {
    pane();
    const bar = document.querySelector('#pane .bbar');
    expect(bar?.getAttribute('aria-label')).toBe('More for theme');
    expect(texts('#pane .bbar button')).toEqual([
      'vtex ls',
      'Link options…',
      'Install in dev',
      'Setup…',
      'Unlink',
      'Copy id@version',
      'Show folder',
    ]);
    expect(bar?.querySelector('button')?.dataset.tip).toBe('vtex ls');
  });
  it('groups the bar: the app it acts on, the commands, a gap, the utilities', () => {
    pane();
    const bar = document.querySelector('#pane .bbar');
    expect(bar?.querySelector('.bfor')?.textContent).toBe('theme');
    expect([...(bar?.children ?? [])].map((n) => (n.matches('button') ? n.textContent : '.' + n.className))).toEqual([
      '.bfor',
      '.bsep',
      'vtex ls',
      'Link options…',
      'Install in dev',
      'Setup…',
      'Unlink',
      '.bgap',
      'Copy id@version',
      'Show folder',
    ]);
  });
  it('gives every action of the bar an icon and makes Unlink the only one that warns', () => {
    pane();
    const buttons = [...document.querySelectorAll('#pane .bbar button')];
    expect(buttons.every((b) => b.querySelector('.bi svg'))).toBe(true);
    expect(buttons.filter((b) => b.classList.contains('warn')).map((b) => b.textContent)).toEqual(['Unlink']);
  });
  it('keeps the first four actions and a More menu in a compact window', () => {
    S.size = 'compact';
    pane();
    expect(texts('#pane .bbar button')).toEqual(['vtex ls', 'Link options…', 'Install in dev', 'Setup…', 'More']);
    expect(document.querySelector('#pane .bbar .bgap')).toBeNull();
  });
  it('marks an app whose vendor is not the account of the login', () => {
    rt(env).projects = [theme, project('qa-theme', '1.0.0', { vendor: 'acmeqa', id: 'acmeqa.qa-theme' })];
    pane();
    const marks = [...document.querySelectorAll<HTMLElement>('#pane .arow .vend')];
    expect(marks.map((n) => n.textContent)).toEqual(['other account']);
    expect(marks[0]?.closest('.arow')?.querySelector('code')?.textContent).toBe('acmeqa.qa-theme');
    expect(marks[0]?.dataset.tip).toBe(
      'The manifest says vendor acmeqa, and this environment is logged in to acme. vtex publish will ask to switch to the account acmeqa.',
    );
    expect(texts('#pane .stat')).toContain('1 of another account');
    rt(env).session = {};
    pane();
    expect(document.querySelector('#pane .arow .vend')).toBeNull();
  });
  it('offers the copies of an app and moves to the one picked', () => {
    pane();
    expect(texts('#pane .arow button.copies')).toEqual(['worktrees: 1']);
    const items = copiesMenu();
    expect(shown(items)).toEqual([
      'Work on a copy of theme',
      ['Main copy', 'theme', true],
      ['feature/x', 'theme', false],
    ]);
    items[2]?.onclick?.();
    expect(seen.moves).toEqual([[theme.dir, '/Users/fake/wt/theme']]);
  });
  it('says which worktree an app is on, and offers the way back and its own environment', () => {
    const copy = project('theme', '1.3.0', {
      dir: '/Users/fake/wt/theme',
      rel: '/Users/fake/wt/theme',
      home: theme.dir,
      wt: { branch: 'feature/x', mainDir: theme.dir, mainReal: theme.dir },
      worktrees: [
        { dir: theme.dir, rel: 'theme', branch: 'main', version: '1.2.3', main: true },
        { dir: '/Users/fake/wt/other', rel: 'wt/other', branch: 'fix/y', version: '1.2.4' },
      ],
    });
    rt(env).projects = [copy, checkout];
    rt(env).selProject = copy.dir;
    pane();
    expect(texts('#pane .arow.on .badge.wt')).toEqual(['worktree feature/x']);
    expect(texts('#pane .arow button.copies')).toEqual(['worktrees: 2']);
    const items = copiesMenu();
    expect(shown(items)).toEqual([
      'Work on a copy of theme',
      ['Main copy', 'theme', false],
      ['feature/x', '/Users/fake/wt/theme', true],
      ['fix/y', 'wt/other', false],
      '-',
      ['Open feature/x in its own environment…', '', ''],
    ]);
    items[1]?.onclick?.();
    expect(seen.moves).toEqual([[copy.dir, theme.dir]]);
    items[5]?.onclick?.();
    expect(seen.opened).toEqual([{ name: 'feature/x', folder: '/Users/fake/wt/theme', workspace: 'featurex' }]);
  });
  it('marks a worktree that is the folder of the environment itself and offers no other copy', () => {
    rt(env).projects = [
      project('theme', '1.3.0', { wt: { branch: 'feature/x', mainDir: '/gone/theme', mainReal: '/gone/theme' } }),
    ];
    pane();
    expect(texts('#pane .arow .badge.wt')).toEqual(['worktree feature/x']);
    expect(document.querySelector('#pane .arow button.copies')).toBeNull();
  });
  it('turns linking off outside dev workspaces', () => {
    rt(env).session = { account: 'acme', workspace: 'master' };
    pane();
    expect(document.querySelector('#pane .hint')?.textContent).toBe(
      'Linking is off in master. Only dev workspaces can link. Pick one in the Workspace selector above.',
    );
    expect(
      [...document.querySelectorAll<HTMLButtonElement>('#pane .arow .linkpair button')].every((b) => b.disabled),
    ).toBe(true);
  });
  it('says so when there is no app selected', () => {
    rt(env).noSel = true;
    pane();
    expect(document.querySelector('#pane .bbar')?.getAttribute('aria-label')).toBe('For the workspace');
    expect(document.querySelector('#pane .bbar .bfor')?.textContent).toBe('dev');
    expect(texts('#pane .bbar button')).toEqual(['vtex ls']);
    expect(document.querySelector('#pane .hint.nosel')?.textContent).toContain('No app selected.');
  });
});
describe('appPicker', () => {
  it('names the app and opens a menu only when there is more than one', () => {
    const b = appPicker(env, theme, (x) => x.version);
    expect(b.getAttribute('aria-label')).toBe('App: theme. Choose another app');
    expect(b.querySelector('.apn')?.textContent).toBe('theme');
    expect(b.querySelector('.apmeta')?.textContent).toBe('1.2.3');
    expect(b.disabled).toBe(false);
    rt(env).projects = [theme];
    expect(appPicker(env, theme).disabled).toBe(true);
  });
});
describe('folderModal', () => {
  it('lists the subfolders and the apps found, and returns the path to the caller', () => {
    const picked: string[] = [];
    const m: ModalOf<'folder'> = {
      type: 'folder',
      env: null,
      onPick: (path) => picked.push(path),
      path: '/Users/fake/dev',
      entries: ['checkout', 'theme'],
      found: [checkout, theme],
      error: null,
      places: [
        { label: 'Home', path: '/Users/fake' },
        { label: 'SSD', path: '/Volumes/SSD', disk: true },
      ],
      back: null,
    };
    const rendered: number[] = [];
    setModalRenderer(() => rendered.push(1));
    S.modal = m;
    document.body.replaceChildren(folderModal(m));
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Choose a folder');
    expect(texts('.browser button .lab')).toEqual(['checkout', 'theme']);
    expect(texts('.chipbtn')).toEqual(['Home', 'SSD']);
    expect(document.querySelector<HTMLInputElement>('input[data-fid="folderpath"]')?.value).toBe('/Users/fake/dev');
    expect(document.body.textContent).toContain('✓ Found 2 apps: checkout, theme');
    const use = [...document.querySelectorAll<HTMLButtonElement>('.dfoot button')].find(
      (b) => b.textContent === 'Use this folder',
    );
    use?.click();
    expect(picked).toEqual(['/Users/fake/dev']);
    expect(S.modal).toBe(null);
    expect(rendered).toHaveLength(1);
  });
});
