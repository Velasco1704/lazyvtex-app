import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from '../../../app/actions.js';
import { setJobRunner } from '../../../app/actions.js';
import { setModalRenderer } from '../../../app/modal.js';
import type { Env, Project } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { paneApps } from './pane.js';

vi.mock('../../../app/scheduler.js', () => ({ schedule: vi.fn() }));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const mine: Project = {
  dir: '/Users/fake/dev/theme',
  rel: 'theme',
  id: 'mine.theme',
  vendor: 'mine',
  name: 'theme',
  version: '1.0.0',
  title: '',
  builders: [],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  worktrees: [],
};
const jobs: JobRequest[] = [];
const pane = (): HTMLElement => {
  const host = document.createElement('div');
  host.id = 'pane';
  host.append(...paneApps(env));
  document.body.replaceChildren(host);
  return host;
};
const texts = (sel: string): (string | null)[] => [...document.querySelectorAll(sel)].map((n) => n.textContent);

beforeEach(() => {
  jobs.length = 0;
  S.rt = {};
  S.modal = null;
  setJobRunner((_env, request) => jobs.push(request));
  setModalRenderer(() => undefined);
  const r = rt(env);
  r.session = { account: 'acme', workspace: 'dev' };
  r.projects = [mine];
  r.apps = {
    edition: [{ name: 'vtex.store', version: '2.1.0' }],
    installed: [
      { name: 'acme.theme', version: '1.0.0' },
      { name: 'vtex.reviews', version: '3.2.0' },
      { name: 'mine.theme', version: '1.0.0' },
    ],
    linked: [],
  };
});

describe('paneApps', () => {
  it('asks to log in first', () => {
    rt(env).session = {};
    expect(pane().querySelector('.empty')?.textContent).toBe('Log in to see the apps of this workspace.');
  });
  it('shows the tabs with their counts and marks the apps of your vendors', () => {
    pane();
    expect(texts('#pane .seg button')).toEqual(['Installed 3', 'Edition 1', 'Linked 0']);
    expect(document.querySelector('#pane .seg button.on')?.getAttribute('aria-pressed')).toBe('true');
    expect(texts('#pane .wrow code.grow')).toEqual(['acme.theme', 'vtex.reviews', 'mine.theme']);
    expect(texts('#pane .wrow.own .vend')).toEqual(['acme.', 'mine.']);
    expect(document.querySelector('#pane .ownkey')?.textContent).toBe('2 are yours');
    expect(document.body.textContent).toContain('(vendor acme, mine).');
    expect(texts('#pane .wrow')[1]).toBe('vtex.reviews3.2.0UpdateLogsUninstall…Copy');
    expect(document.querySelectorAll('#pane .wrow .btn.danger')).toHaveLength(3);
  });
  it('filters by name and says when nothing matches', () => {
    rt(env).appFilter = 'REV';
    pane();
    expect(texts('#pane .wrow code.grow')).toEqual(['vtex.reviews']);
    rt(env).appFilter = 'nothing';
    pane();
    expect(document.querySelector('#pane .empty')?.textContent).toBe('No app matches “nothing”.');
    rt(env).appFilter = '';
    rt(env).appTab = 'linked';
    pane();
    expect(document.querySelector('#pane .empty')?.textContent).toBe(
      'Nothing here. Apps linked right now to this workspace.',
    );
  });
  it('runs an action that needs no confirmation straight away', () => {
    pane();
    const update = [...document.querySelectorAll<HTMLButtonElement>('#pane .wrow button')].find(
      (b) => b.textContent === 'Update',
    );
    update?.click();
    expect(jobs.map((j) => j.args)).toEqual([['deps', 'update', 'acme.theme']]);
  });
  it('asks before uninstalling', () => {
    pane();
    const uninstall = document.querySelector<HTMLButtonElement>('#pane .wrow .btn.danger');
    uninstall?.click();
    expect(jobs).toEqual([]);
    expect(S.modal?.type).toBe('form');
  });
});
