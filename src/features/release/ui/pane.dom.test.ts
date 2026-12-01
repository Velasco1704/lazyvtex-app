import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from '../../../app/actions.js';
import { setModalRenderer } from '../../../app/modal.js';
import type { Env, GitGlance, Project } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { bindHost } from '../../../platform/host.js';
import { deployModal, undoModal } from './modals.js';
import { paneRelease } from './pane.js';

const seen = vi.hoisted(() => {
  const jobs: JobRequest[] = [];
  const glance: { value: GitGlance | null } = { value: null };
  return { jobs, glance };
});
vi.mock('../../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../output/index.js', () => ({
  startJob: (_env: Env, request: JobRequest) => {
    seen.jobs.push(request);
  },
  stopJob: vi.fn(),
  scheduleLog: vi.fn(),
}));
vi.mock('../../git/index.js', () => ({
  gitInfo: () => seen.glance.value,
  branchChip: () => null,
}));

const p: Project = {
  dir: '/Users/fake/dev/theme',
  rel: 'theme',
  id: 'acme.theme',
  vendor: 'acme',
  name: 'theme',
  version: '1.2.3',
  title: '',
  builders: [],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  worktrees: [],
};
const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: '/Users/fake/dev' };
const clean: GitGlance = {
  at: 0,
  loading: false,
  ok: true,
  branch: 'main',
  changes: 0,
  ahead: 0,
  behind: 0,
  upstream: 'origin/main',
};
const pane = (): HTMLElement => {
  const host = document.createElement('div');
  host.id = 'pane';
  host.append(...paneRelease(env));
  document.body.replaceChildren(host);
  return host;
};
const showModal = (): void => {
  const m = S.modal;
  document.body.replaceChildren(m && m.type === 'deploy' ? deployModal(m) : m && m.type === 'undo' ? undoModal(m) : '');
};
const texts = (sel: string): (string | null)[] => [...document.querySelectorAll(sel)].map((n) => n.textContent);
const button = (label: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};

beforeEach(() => {
  seen.jobs.length = 0;
  seen.glance.value = clean;
  S.home = '/Users/fake';
  S.sep = '/';
  S.vtexError = null;
  S.modal = null;
  S.rt = {};
  S.config.envs = [env];
  S.config.releases = {};
  bindHost(S, rt);
  setModalRenderer(showModal);
  const r = rt(env);
  r.session = { account: 'acme', workspace: 'dev' };
  r.projects = [p];
  r.selProject = p.dir;
  r.relc = {
    [p.dir]: {
      at: Date.now(),
      loading: false,
      done: true,
      fetched: true,
      base: 'main',
      changelog: { state: 'ok', entries: 2 },
    },
  };
});

describe('paneRelease', () => {
  it('asks for an app first', () => {
    rt(env).projects = [];
    const host = pane();
    expect(host.querySelector('.empty .white.b')?.textContent).toBe('No app to release yet');
  });
  it('shows the three steps, the version grid and a passing checklist', () => {
    pane();
    expect(document.querySelectorAll('#pane .step')).toHaveLength(3);
    expect(texts('#pane .rgrid .cell')).toEqual([
      '1.2.4',
      '1.2.4-beta.0',
      '1.2.4-hkignore.0',
      '1.3.0',
      '1.3.0-beta.0',
      '1.3.0-hkignore.0',
      '2.0.0',
      '2.0.0-beta.0',
      '2.0.0-hkignore.0',
      '1.2.4-0 · same for every channel',
    ]);
    expect(texts('#pane .rgrid .cell.on')).toEqual(['1.2.4']);
    expect(texts('#pane .checks .chk .lab')).toEqual([
      'Nothing left to commit',
      'CHANGELOG.md has 2 lines under Unreleased',
    ]);
    expect(document.querySelector('#pane .checks .row .grow')?.textContent).toBe('everything is ready');
    expect(button('Release 1.2.4').disabled).toBe(false);
    expect(button('Check again').disabled).toBe(false);
    expect(document.body.textContent).toContain('vtex release patch stable');
  });
  it('blocks the release while there are uncommitted changes', () => {
    seen.glance.value = { ...clean, changes: 2 };
    pane();
    expect(texts('#pane .chk.hard .lab')).toEqual(['2 uncommitted changes']);
    expect(document.querySelector('#pane .chk.hard .sr')?.textContent).toBe('To fix: ');
    const release = button('Release 1.2.4');
    expect(release.disabled).toBe(true);
    expect(release.title).toBe('Finish the checklist above first');
    expect(document.querySelector('#pane .checks label.check')).toBe(null);
  });
  it('offers to pull when the branch is behind, and to release anyway', () => {
    seen.glance.value = { ...clean, behind: 3 };
    pane();
    expect(texts('#pane .chk.bad .lab')).toEqual(['3 commits behind origin/main']);
    button('Pull').click();
    expect(seen.jobs.map((j) => [j.program, j.args])).toEqual([['git', ['pull', '--ff-only']]]);
    const skip = document.querySelector<HTMLInputElement>('#pane .checks label.check input');
    expect(skip?.checked).toBe(false);
    expect(button('Release 1.2.4').disabled).toBe(true);
    skip?.click();
    expect(rt(env).relSkip).toBe(p.dir + '@1.2.3');
    pane();
    expect(button('Release 1.2.4').disabled).toBe(false);
  });
  it('shows the checklist loading, not an error, while git reloads after Check again', () => {
    pane();
    button('Check again').click();
    expect(rt(env).relc?.[p.dir]).toBe(undefined);
    seen.glance.value = { at: Date.now(), loading: true };
    pane();
    expect(texts('#pane .checks .chk')).toEqual(['Checking: Reading git…']);
    expect(document.querySelector('#pane .checks .chk')?.className).toBe('chk wait');
    expect(document.querySelector('#pane .checks .row .grow')?.textContent).toBe('checking…');
    expect(button('Release 1.2.4').disabled).toBe(true);
  });
  it('still says when the folder is not a git repository, and reads git first', () => {
    const notRepo: GitGlance = { at: 0, loading: false, ok: false, branch: null, changes: 0 };
    const seenChecks = [null, notRepo, { ...notRepo, loading: true }].map((glance) => {
      seen.glance.value = glance;
      pane();
      return [texts('#pane .checks .chk .lab'), document.querySelector('#pane .checks .chk')?.className];
    });
    expect(seenChecks).toEqual([
      [['Reading git…'], 'chk wait'],
      [['This folder is not a git repository'], 'chk hard'],
      [['This folder is not a git repository'], 'chk hard'],
    ]);
  });
  it('leaves the time out of the deployed note when the record has none', () => {
    const deployed = { version: '1.2.3', deployedVersion: '1.2.3', undone: false };
    const notes = [deployed, { ...deployed, deployedAt: null }].map((rec) => {
      S.config.releases = { 'acme/acme.theme': rec };
      pane();
      return document.querySelector('#pane .green.b .small.mute')?.textContent;
    });
    expect(notes).toEqual(['Deployed by you. Accounts are updating.', 'Deployed by you. Accounts are updating.']);
  });
  it('says how long ago the version was deployed', () => {
    S.config.releases = {
      'acme/acme.theme': {
        version: '1.2.3',
        deployedVersion: '1.2.3',
        deployedAt: Date.now() - (2 * 3600 + 5 * 60) * 1000,
        undone: false,
      },
    };
    pane();
    expect(document.querySelector('#pane .green.b')?.firstChild?.textContent).toBe('1.2.3 is the stable version.');
    expect(document.querySelector('#pane .green.b .small.mute')?.textContent).toBe(
      'Deployed by you 2h 5m ago. Accounts are updating.',
    );
    expect(button('Undo deploy…').disabled).toBe(false);
  });
  it('opens the deploy confirmation and starts nothing by itself', () => {
    pane();
    button('Deploy 1.2.3…').click();
    expect(S.modal?.type).toBe('deploy');
    expect(seen.jobs).toEqual([]);
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Deploy theme');
  });
});
describe('deployModal', () => {
  it('deploys only from its confirmation button, with --force when ticked', () => {
    S.modal = { type: 'deploy', env, p, force: false, left: 3 };
    showModal();
    expect(document.querySelector('.preview')?.textContent).toBe('$ vtex deploy --yes');
    expect(document.body.textContent).toContain('Do not wait the 3 min of testing that are left');
    document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    expect(document.querySelector('.preview')?.textContent).toBe('$ vtex deploy --yes --force');
    expect(seen.jobs).toEqual([]);
    button('Yes, deploy 1.2.3').click();
    expect(S.modal).toBe(null);
    expect(seen.jobs.map((j) => [j.args, j.cwd, j.kind])).toEqual([[['deploy', '--yes', '--force'], p.dir, 'deploy']]);
  });
  it('runs nothing when cancelled', () => {
    S.modal = { type: 'deploy', env, p, force: false, left: 0 };
    showModal();
    button('Cancel').click();
    expect(S.modal).toBe(null);
    expect(seen.jobs).toEqual([]);
  });
});
describe('undoModal', () => {
  it('deprecates the version only once confirmed', () => {
    S.modal = { type: 'undo', env, p, version: '1.2.3' };
    showModal();
    expect(document.querySelector('.preview')?.textContent).toBe('$ vtex deprecate acme.theme@1.2.3 --yes');
    expect(seen.jobs).toEqual([]);
    button('Yes, undo deploy').click();
    expect(seen.jobs.map((j) => j.args)).toEqual([['deprecate', 'acme.theme@1.2.3', '--yes']]);
  });
});
