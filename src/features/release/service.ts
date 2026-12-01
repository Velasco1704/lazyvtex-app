import { F, PROMPT_NOTE, act, initialValues } from '../../app/actions.js';
import { saveConfig } from '../../app/config.js';
import { openModal } from '../../app/modal.js';
import { schedule } from '../../app/scheduler.js';
import type { Env, EnvRef, Job, Project, ReleaseCheck, ReleaseCheckDone, ReleaseRecord } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import type { ExecResult } from '../../platform/desktop.js';
import { readText } from '../../platform/fs.js';
import { P } from '../../platform/paths.js';
import { gitExec } from '../../platform/process.js';
import { bumpVersion } from '../../shared/semver.js';
import { startJob } from '../output/index.js';
import { changelogStatus } from './domain/changelog.js';

const relKey = (env: EnvRef, project: Pick<Project, 'id'>): string =>
  (rt(env).session.account || '?') + '/' + project.id;
export const relRec = (env: EnvRef, project: Pick<Project, 'id'>): ReleaseRecord =>
  S.config.releases[relKey(env, project)] || {};
function setRel(env: EnvRef, project: Pick<Project, 'id'>, patch: ReleaseRecord): void {
  S.config.releases[relKey(env, project)] = { ...relRec(env, project), ...patch };
  saveConfig();
  schedule();
}
export function relChecks(env: EnvRef, p: Pick<Project, 'dir'>): ReleaseCheckDone | null {
  const r = rt(env);
  r.relc ||= {};
  const hit: ReleaseCheck | undefined = r.relc[p.dir];
  if (!hit || (Date.now() - hit.at > 90000 && !hit.loading)) {
    r.relc[p.dir] = { ...(hit || {}), at: Date.now(), loading: true };
    const first = (res: ExecResult | null | undefined): string | null =>
      String((res && res.stdout) || '')
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean)[0] || null;
    Promise.all([
      gitExec(p.dir, 'fetch --quiet --tags origin', 25000).then(
        (x) => x.code === 0,
        () => false,
      ),
      gitExec(p.dir, 'symbolic-ref --quiet --short refs/remotes/origin/HEAD', 8000).then(
        (x) => (x.code === 0 ? first(x) : null),
        () => null,
      ),
      gitExec(p.dir, 'branch --list main master --format="%(refname:short)"', 8000).then(
        (x) => (x.code === 0 ? first(x) : null),
        () => null,
      ),
      readText(P(p.dir, 'CHANGELOG.md')),
    ]).then(([fetched, head, local, text]) => {
      (r.relc ||= {})[p.dir] = {
        at: Date.now(),
        loading: false,
        done: true,
        fetched,
        base: head ? head.replace(/^origin\//, '') : local,
        changelog: changelogStatus(text),
      };
      if (r.git) delete r.git[p.dir];
      schedule();
    });
  }
  return hit && hit.done ? hit : null;
}
export const recheck = (env: EnvRef, p: Pick<Project, 'dir'>): void => {
  const r = rt(env);
  if (r.relc) delete r.relc[p.dir];
  if (r.git) delete r.git[p.dir];
  schedule();
};
export const jobFor = (env: EnvRef, kind: string, p: Pick<Project, 'dir'>): Job | undefined =>
  rt(env).jobs.find((j) => j.kind === kind && j.key === p.dir && j.state === 'running');
export function doRelease(env: Env, p: Project): void {
  const r = rt(env),
    type = r.relType,
    tag = r.relTag,
    nv = bumpVersion(p.version, type, tag);
  const a = act('Release ' + p.name + ' ' + nv, () => ['release', type, tag], {
    cwd: p.dir,
    kind: 'release',
    key: p.dir,
    tagName: p.name,
    refresh: { projects: true, git: true },
    warn:
      'Bumps ' +
      p.id +
      ' from ' +
      p.version +
      ' to ' +
      nv +
      ', commits, tags and pushes to the git remote. ' +
      PROMPT_NOTE,
    runLabel: 'Yes, release ' + nv,
    onDone: (job) => {
      if (job.state === 'done')
        setRel(env, p, {
          version: nv,
          releasedAt: Date.now(),
          publishedAt: p.autoPublish ? Date.now() : null,
          deployedVersion: null,
          deployedAt: null,
          undone: false,
        });
    },
  });
  openModal({ type: 'form', env, a, values: [] });
}
export function doPublish(env: Env, p: Project): void {
  const a = act('Publish ' + p.name + ' ' + p.version, (v) => ['publish', '--yes', v[0], v[1] ? ['--tag', v[1]] : []], {
    cwd: p.dir,
    kind: 'publish',
    key: p.dir,
    tagName: p.name,
    fields: [F.check('Ignore SemVer rules', '--force'), F.text('Tag', 'optional', false)],
    warn: 'Publishes ' + p.id + '@' + p.version + ' as a release candidate.',
    runLabel: 'Yes, publish ' + p.version,
    onDone: (job) => {
      if (job.state === 'done') setRel(env, p, { version: p.version, publishedAt: Date.now() });
    },
  });
  openModal({ type: 'form', env, a, values: initialValues(a) });
}
export function runDeploy(env: Env, p: Project, force: boolean): void {
  startJob(env, {
    args: ['deploy', '--yes', ...(force ? ['--force'] : [])],
    cwd: p.dir,
    kind: 'deploy',
    key: p.dir,
    tagName: p.name,
    onDone: (job: Job) => {
      if (job.state === 'done') setRel(env, p, { deployedVersion: p.version, deployedAt: Date.now(), undone: false });
    },
  });
}
export function runUndo(env: Env, p: Project, version: string): void {
  startJob(env, {
    args: ['deprecate', p.id + '@' + version, '--yes'],
    cwd: S.home,
    kind: 'undo',
    key: p.dir,
    tagName: p.name,
    onDone: (job: Job) => {
      if (job.state === 'done') setRel(env, p, { undone: true });
    },
  });
}
export function runRestore(env: Env, p: Project, version: string): void {
  startJob(env, {
    args: ['undeprecate', p.id + '@' + version, '--yes'],
    cwd: S.home,
    kind: 'undo',
    key: p.dir,
    tagName: p.name,
    onDone: (job: Job) => {
      if (job.state === 'done') setRel(env, p, { undone: false });
    },
  });
}
