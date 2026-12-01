import { beforeEach, describe, expect, it, vi } from 'vitest';
import { previewOf } from '../../app/actions.js';
import type { JobRequest } from '../../app/actions.js';
import type { Env, Job, Project } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { bindHost } from '../../platform/host.js';
import { linkProject, listAppsAction, projectActions } from './actions.js';

const started = vi.hoisted(() => {
  const calls: [Env, JobRequest][] = [];
  return { calls };
});
vi.mock('../output/index.js', () => ({
  startJob: (env: Env, request: JobRequest) => {
    started.calls.push([env, request]);
  },
}));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: '/Users/fake/dev' };
const project: Project = {
  dir: '/Users/fake/dev/theme',
  rel: 'theme',
  id: 'acme.theme',
  vendor: 'acme',
  name: 'theme',
  version: '1.2.3',
  title: '',
  builders: ['store'],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  worktrees: [],
};

const linkJob = (key: string): Job => ({
  id: 7,
  envId: env.id,
  args: ['link'],
  title: 'vtex link',
  program: 'vtex',
  kind: 'link',
  key,
  tagName: 'theme',
  cwd: key,
  state: 'running',
  code: null,
  lines: [],
  total: 0,
  partial: ['', ''],
  startedAt: 0,
  endedAt: null,
  stopRequested: false,
  ask: false,
  proc: null,
  refresh: { apps: true },
  onDone: null,
  quiet: false,
  autoYes: null,
  inputEnd: null,
  inputClosed: false,
  answered: false,
  sgr: [{}, {}],
});

beforeEach(() => {
  started.calls.length = 0;
  S.home = '/Users/fake';
  S.sep = '/';
  S.rt = {};
  bindHost(S, rt);
  rt(env).session = { account: 'acme', workspace: 'dev' };
});

describe('projectActions', () => {
  it('lists the actions of an app with their short labels and commands', () => {
    const list = projectActions(env, project);
    expect(list.map((a) => [a.label, a.short, previewOf(a)])).toEqual([
      ['List the apps of dev', 'vtex ls', 'vtex ls'],
      ['Link with options…', 'Link options…', 'vtex link'],
      ['Install theme in dev', 'Install in dev', 'vtex install'],
      ['Set up typings and tooling…', 'Setup…', 'vtex setup'],
      ['Unlink this app', 'Unlink', 'vtex unlink'],
      ['Copy acme.theme@1.2.3', 'Copy id@version', 'copy to clipboard'],
      ['Show the folder', 'Show folder', '~/dev/theme'],
    ]);
    expect(list.slice(1, 5).every((a) => a.cwd === project.dir)).toBe(true);
  });
  it('asks before installing and says which version goes to which workspace and account', () => {
    const install = projectActions(env, project)[2];
    expect(install?.runLabel).toBe('Yes, install it');
    expect(install?.confirm).toBe(
      'Installs acme.theme@1.2.3 in the workspace dev of acme. That version has to be published already; your local code is not sent.',
    );
  });
  it('names the workspace even when the session has none', () => {
    rt(env).session = {};
    expect(listAppsAction(env).label).toBe('List the apps of this workspace');
    expect(projectActions(env, project)[2]?.confirm).toContain('in the workspace ? of this account.');
  });
});
describe('linkProject', () => {
  it('links the app in its folder, with --clean when asked', () => {
    linkProject(env, project);
    linkProject(env, project, true);
    const requests = started.calls.map((c) => c[1]);
    const expected: JobRequest = {
      args: ['link'],
      cwd: project.dir,
      kind: 'link',
      key: project.dir,
      tagName: 'theme',
      refresh: { apps: true },
    };
    expect(requests).toEqual([expected, { ...expected, args: ['link', '--clean'] }]);
    expect(started.calls[0]?.[0]).toBe(env);
  });
  it('does nothing while the app is already linking', () => {
    rt(env).jobs = [linkJob(project.dir)];
    linkProject(env, project);
    expect(started.calls).toEqual([]);
  });
});
