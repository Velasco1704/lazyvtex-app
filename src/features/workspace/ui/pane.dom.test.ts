import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from '../../../app/actions.js';
import { setJobRunner } from '../../../app/actions.js';
import { setMenuRenderer } from '../../../app/menu.js';
import type { Env } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { bindHost } from '../../../platform/host.js';
import { openWorkspaceMenu, renderWsMenu } from './menu.js';
import { paneWorkspace } from './pane.js';

const seen = vi.hoisted(() => {
  const jobs: JobRequest[] = [];
  return { jobs };
});
vi.mock('../../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../output/index.js', () => ({
  startJob: (_env: Env, request: JobRequest) => {
    seen.jobs.push(request);
  },
  pushLine: vi.fn(),
  scheduleLog: vi.fn(),
}));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const qa: Env = { id: 'qa', name: 'qa', color: '#a78bfa', home: '/Users/fake/.lazyvtex/envs/qa', folder: null };
const pane = (): HTMLElement => {
  const host = document.createElement('div');
  host.id = 'pane';
  host.append(...paneWorkspace(env));
  document.body.replaceChildren(host);
  return host;
};
const texts = (sel: string): (string | null)[] => [...document.querySelectorAll(sel)].map((n) => n.textContent);
const button = (label: string, root: ParentNode = document): HTMLButtonElement => {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};

beforeEach(() => {
  seen.jobs.length = 0;
  S.home = '/Users/fake';
  S.sep = '/';
  S.rt = {};
  S.menu = null;
  S.config.envs = [env, qa];
  S.config.favWs = {};
  bindHost(S, rt);
  setJobRunner((_env, request) => seen.jobs.push(request));
  rt(env).session = { account: 'acme', workspace: 'dev' };
  rt(env).workspaces = [
    { name: 'master', weight: 100, production: true },
    { name: 'dev', weight: 0, production: false },
    { name: 'feat', weight: 0, production: false },
  ];
  rt(qa).session = { account: 'acme', workspace: 'feat' };
});

describe('paneWorkspace', () => {
  it('asks to log in first', () => {
    rt(env).session = {};
    expect(pane().querySelector('.empty')?.textContent).toBe('Log in to see the workspaces of an account.');
  });
  it('lists the workspaces with the current one and the ones other environments use', () => {
    pane();
    expect(texts('#pane .wrow .ell')).toEqual(['master', 'dev', 'feat']);
    expect(document.querySelector('#pane .wrow.on')?.textContent).toContain('this environment');
    expect(document.querySelectorAll('#pane .wrow')[2]?.textContent).toContain('used by qa');
    expect(texts('#pane .seg button')).toEqual(['All 3', 'Favorites 0', 'Dev', 'Production']);
    expect(texts('#pane .sec h2')).toEqual(['Workspaces in acme', 'For dev', 'Danger zone · always asks first']);
    expect(texts('#pane .box.danger .line .lab')).toEqual(['Reset dev…', 'Delete dev…']);
  });
  it('filters by kind and splits out the favorites', () => {
    rt(env).wsFilter = 'prod';
    pane();
    expect(texts('#pane .wrow .ell')).toEqual(['master']);
    rt(env).wsFilter = 'all';
    pane();
    document.querySelectorAll<HTMLButtonElement>('#pane .wrow .star')[2]?.click();
    expect(S.config.favWs).toEqual({ acme: ['feat'] });
    pane();
    expect(texts('#pane .wcap')).toEqual(['Favorites', 'Everything else']);
    expect(texts('#pane .wrow .ell')).toEqual(['feat', 'master', 'dev']);
    expect(document.querySelector('#pane .star.on')?.getAttribute('aria-label')).toBe('Remove feat from favorites');
  });
  it('switches to another workspace with Use', () => {
    pane();
    const feat = document.querySelectorAll('#pane .wrow')[2];
    if (!feat) throw new Error('No row');
    button('Use', feat).click();
    expect(seen.jobs.map((j) => j.args)).toEqual([['workspace', 'use', 'feat']]);
  });
});
describe('workspace menu', () => {
  const root = document.createElement('div');
  const open = (): void => {
    setMenuRenderer(() => (S.menu ? renderWsMenu(root) : root.replaceChildren()));
    const anchor = document.createElement('button');
    document.body.replaceChildren(anchor, root);
    anchor.addEventListener('click', (ev) => openWorkspaceMenu(ev, env));
    anchor.click();
  };
  it('lists the workspaces of the account and finds one as you type', () => {
    open();
    expect(root.querySelector('.menu.wsmenu')).not.toBe(null);
    expect(root.querySelector('.wlist')?.getAttribute('aria-label')).toBe('Workspaces in acme');
    expect([...root.querySelectorAll('.wsmenu .wsi .grow')].map((n) => n.textContent)).toEqual([
      'master',
      'dev',
      'feat',
    ]);
    expect(root.querySelector('.wsi.on')?.getAttribute('aria-selected')).toBe('true');
    const input = root.querySelector<HTMLInputElement>('.wsmenu input');
    if (!input) throw new Error('No input');
    expect(input.placeholder).toBe('Find a workspace…');
    input.value = 'fe';
    input.dispatchEvent(new Event('input'));
    expect([...root.querySelectorAll('.wsmenu .wsi .grow')].map((n) => n.textContent)).toEqual(['feat']);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(seen.jobs.map((j) => j.args)).toEqual([['workspace', 'use', 'feat']]);
    expect(S.menu).toBe(null);
  });
  it('does not switch to the workspace already in use', () => {
    open();
    const dev = [...root.querySelectorAll<HTMLElement>('.wsmenu .wsi')][1];
    dev?.click();
    expect(seen.jobs).toEqual([]);
    expect(S.menu).toBe(null);
  });
});
