import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from '../../app/actions.js';
import { previewOf } from '../../app/actions.js';
import type { Env, Job, JobLineKind, Modal, ModalOf, Project, ReleaseCheckDone } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { doPublish, doRelease, jobFor, recheck, relChecks, relRec, runDeploy, runRestore, runUndo } from './service.js';

const seen = vi.hoisted(() => {
  const jobs: JobRequest[] = [];
  const modals: Modal[] = [];
  return { jobs, modals };
});
vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../../app/modal.js', () => ({
  openModal: (m: Modal) => {
    seen.modals.push(m);
  },
}));
vi.mock('../output/index.js', () => ({
  startJob: (_env: Env, request: JobRequest) => {
    seen.jobs.push(request);
  },
  pushLine: (target: Job, k: JobLineKind, t: string) => {
    target.lines.push({ k, t });
  },
  scheduleLog: vi.fn(),
}));

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const project: Project = {
  dir: '/Users/fake/dev/theme',
  rel: 'theme',
  id: 'acme.theme',
  vendor: 'acme',
  name: 'theme',
  version: '1.2.3',
  title: '',
  builders: [],
  autoPublish: true,
  postScript: 'vtex publish',
  deps: [],
  peers: [],
  worktrees: [],
};
const job = (state: Job['state'], kind = 'cmd', key: string | null = null): Job => ({
  id: 1,
  envId: env.id,
  args: [],
  title: 'vtex',
  program: 'vtex',
  kind,
  key,
  tagName: '',
  cwd: null,
  state,
  code: state === 'done' ? 0 : null,
  lines: [],
  total: 0,
  partial: ['', ''],
  startedAt: 0,
  endedAt: null,
  stopRequested: false,
  ask: false,
  proc: null,
  refresh: {},
  onDone: null,
  quiet: false,
  autoYes: null,
  answered: false,
  inputEnd: null,
  inputClosed: false,
  sgr: [{}, {}],
});
const said = (state: Job['state'], ...lines: string[]): Job => ({
  ...job(state),
  lines: lines.map((t) => ({ k: 'out', t })),
});
const PUSHED = '15:57:58.230 - info: Pushed commit and tags >  git push && git push origin v1.3.0-beta.0';
const POST_DONE = '15:58:20.114 - info: Post release >  vtex publish';
const CANCELLED = '15:57:12.180 - info: Cancelled by user';
const FAILED = '15:57:40.002 - error: Failed to release ';
const byHand: Project = { ...project, autoPublish: false, postScript: '' };
const lastJob = (): JobRequest => {
  const request = seen.jobs.at(-1);
  if (!request) throw new Error('No job was started');
  return request;
};
const lastForm = (): ModalOf<'form'> => {
  const m = seen.modals.at(-1);
  if (!m || m.type !== 'form') throw new Error('No form was opened');
  return m;
};

beforeEach(() => {
  seen.jobs.length = 0;
  seen.modals.length = 0;
  S.rt = {};
  S.home = '/Users/fake';
  S.config.releases = {};
  rt(env).session = { account: 'acme', workspace: 'dev' };
});

describe('release records', () => {
  it('keeps one record per account and app', () => {
    S.config.releases['acme/acme.theme'] = { version: '1.2.3', publishedAt: 5 };
    expect(relRec(env, project)).toEqual({ version: '1.2.3', publishedAt: 5 });
    rt(env).session = { account: 'other' };
    expect(relRec(env, project)).toEqual({});
  });
  it('records a deploy, an undo and a restore only when the command finished', () => {
    runDeploy(env, project, false);
    expect(lastJob()).toMatchObject({ args: ['deploy', '--yes'], cwd: project.dir, kind: 'deploy', key: project.dir });
    lastJob().onDone?.(job('failed'));
    expect(relRec(env, project)).toEqual({});
    lastJob().onDone?.(job('done'));
    expect(relRec(env, project)).toMatchObject({ deployedVersion: '1.2.3', undone: false });
    runUndo(env, project, '1.2.3');
    expect(lastJob()).toMatchObject({ args: ['deprecate', 'acme.theme@1.2.3', '--yes'], cwd: '/Users/fake' });
    lastJob().onDone?.(job('done'));
    expect(relRec(env, project).undone).toBe(true);
    runRestore(env, project, '1.2.3');
    expect(lastJob()).toMatchObject({ args: ['undeprecate', 'acme.theme@1.2.3', '--yes'], kind: 'undo' });
    lastJob().onDone?.(job('done'));
    expect(relRec(env, project).undone).toBe(false);
  });
  it('adds --force to the deploy only when asked', () => {
    runDeploy(env, project, true);
    expect(lastJob().args).toEqual(['deploy', '--yes', '--force']);
  });
});
describe('doRelease and doPublish', () => {
  it('asks before releasing and names the new version', () => {
    rt(env).relType = 'minor';
    rt(env).relTag = 'beta';
    doRelease(env, project);
    expect(seen.jobs).toEqual([]);
    const { a } = lastForm();
    expect(a.label).toBe('Release theme 1.3.0-beta.0');
    expect(previewOf(a)).toBe('vtex release minor beta');
    expect(a.warn).toContain('Bumps acme.theme from 1.2.3 to 1.3.0-beta.0, commits, tags and pushes');
    expect(a.runLabel).toBe('Yes, release 1.3.0-beta.0');
    a.onDone?.(said('done', PUSHED, POST_DONE));
    expect(relRec(env, project)).toMatchObject({ version: '1.3.0-beta.0', deployedVersion: null, undone: false });
    expect(relRec(env, project).publishedAt).toBeTypeOf('number');
  });
  it('records nothing when the release was cancelled or the command only ended', () => {
    doRelease(env, project);
    lastForm().a.onDone?.(said('done', CANCELLED));
    lastForm().a.onDone?.(said('done'));
    lastForm().a.onDone?.(said('stopped', PUSHED));
    expect(relRec(env, project)).toEqual({});
  });
  it('marks as failed a release the CLI could not finish, keeping what was already pushed', () => {
    doRelease(env, project);
    const early = said('done', FAILED);
    lastForm().a.onDone?.(early);
    expect(early.state).toBe('failed');
    expect(early.lines.at(-1)).toEqual({ k: 'err', t: '✗ The CLI said the release failed: read its error above.' });
    expect(relRec(env, project)).toEqual({});
    const late = said('done', PUSHED, FAILED);
    lastForm().a.onDone?.(late);
    expect(late.state).toBe('failed');
    expect(relRec(env, project)).toMatchObject({ version: '1.2.4', publishedAt: null });
  });
  it('tells the job when the release reads no more replies, by what runs after it', () => {
    const question = '? Are you sure that you want to release version 1.2.4 of acme.theme? › (y/N)';
    doRelease(env, byHand);
    const alone = lastForm().a.inputEnd;
    expect([PUSHED, CANCELLED, FAILED, POST_DONE].map((line) => alone?.line.test(line))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(alone?.question ?? null).toBe(null);
    doRelease(env, project);
    const scripted = lastForm().a.inputEnd;
    expect([PUSHED, CANCELLED, FAILED, POST_DONE].map((line) => scripted?.line.test(line))).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(scripted?.question?.test(question)).toBe(true);
    expect(scripted?.question?.test('? Are you sure? › (Y/n)')).toBe(false);
  });
  it('leaves the input of a publish alone, since --yes makes it ask nothing', () => {
    doPublish(env, project);
    expect(lastForm().a.inputEnd ?? null).toBe(null);
  });
  it('asks before publishing, with the optional tag and --force', () => {
    doPublish(env, project);
    const { a } = lastForm();
    expect(a.warn).toBe('Publishes acme.theme@1.2.3 as a release candidate.');
    expect(a.build?.(['--force', 'beta']).flat()).toEqual(['publish', '--yes', '--force', '--tag', 'beta']);
    expect(a.build?.([null, '']).flat()).toEqual(['publish', '--yes', null]);
  });
});
describe('jobs and checks', () => {
  it('finds the running job of a kind for an app', () => {
    rt(env).jobs = [job('done', 'deploy', project.dir), job('running', 'publish', project.dir)];
    expect(jobFor(env, 'deploy', project)).toBe(undefined);
    expect(jobFor(env, 'publish', project)?.state).toBe('running');
  });
  it('returns a finished check and forgets it on recheck', () => {
    const done: ReleaseCheckDone = {
      at: Date.now(),
      loading: false,
      done: true,
      fetched: true,
      base: 'main',
      changelog: { state: 'ok', entries: 2 },
    };
    rt(env).relc = { [project.dir]: done };
    rt(env).git = { [project.dir]: { at: 0, loading: false, ok: true, branch: 'main', changes: 0 } };
    expect(relChecks(env, project)).toBe(done);
    recheck(env, project);
    expect(rt(env).relc).toEqual({});
    expect(rt(env).git).toEqual({});
  });
});
