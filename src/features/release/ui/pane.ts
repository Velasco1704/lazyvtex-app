import { act, runAction } from '../../../app/actions.js';
import { openModal } from '../../../app/modal.js';
import { schedule } from '../../../app/scheduler.js';
import { loggedIn, selProject } from '../../../app/selectors.js';
import type { Env, GitGlance, ReleaseChannel, ReleaseType } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { bridge } from '../../../platform/desktop.js';
import { P } from '../../../platform/paths.js';
import { messageOf } from '../../../shared/error.js';
import { bumpVersion, isStableVersion } from '../../../shared/semver.js';
import { ago } from '../../../shared/time.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { toast } from '../../../ui/toast.js';
import { emptyBox } from '../../../ui/widgets.js';
import { branchChip, gitInfo } from '../../git/index.js';
import { startJob } from '../../output/index.js';
import { appPicker } from '../../projects/index.js';
import { doPublish, doRelease, jobFor, recheck, relChecks, relRec, runRestore } from '../service.js';
import type { CheckItem, CheckState } from '../types.js';

export function paneRelease(env: Env): HTMLDivElement[] {
  const r = rt(env),
    p = selProject(env);
  if (!p)
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'No app to release yet'),
        el('p', {}, 'Choose a folder with a manifest.json in the Projects tab.'),
      ),
    ];
  const rec = relRec(env, p),
    type = r.relType,
    tag = r.relTag,
    nv = bumpVersion(p.version, type, tag) || '?';
  const git: GitGlance | null = gitInfo(env, p),
    relJob = jobFor(env, 'release', p),
    pubJob = jobFor(env, 'publish', p),
    depJob = jobFor(env, 'deploy', p),
    undoJob = jobFor(env, 'undo', p);
  const ok = !S.vtexError && loggedIn(env);
  const chips = el(
    'div',
    { class: 'row nowrap', style: 'flex-wrap:wrap' },
    appPicker(env, p, (x) => el('span', { class: 'mute' }, x.version)),
    el('span', { class: 'grow' }),
    git && git.ok ? branchChip(env, p) : null,
  );
  const c = git && git.ok ? relChecks(env, p) : null,
    isTest = type === 'prerelease' || tag !== 'stable',
    plural = (n: number, w: string): string => n + ' ' + w + (n === 1 ? '' : 's');
  const gitJob = (args: readonly string[]): unknown =>
    startJob(env, {
      program: 'git',
      args,
      cwd: p.dir,
      kind: 'git',
      key: p.dir,
      tagName: p.name,
      refresh: { projects: true, git: true },
    });
  const fix = (label: string, onclick: () => unknown): HTMLButtonElement =>
    el('button', { class: 'btn sm', onclick }, label);
  const openLog = (): Promise<unknown> =>
    bridge()
      .shell.openPath(P(p.dir, 'CHANGELOG.md'))
      .catch((e: unknown) => toast(messageOf(e), true));
  const checks: CheckItem[] = [];
  const add = (state: CheckState, label: string, sub?: string, ...fixes: HTMLButtonElement[]): number =>
    checks.push({ state, label, sub, fixes });
  if (!git || (git.loading && git.ok === undefined)) add('wait', 'Reading git…');
  else if (!git.ok)
    add('hard', 'This folder is not a git repository', 'vtex release commits, tags and pushes, so it needs one.');
  else {
    if (git.changes)
      add(
        'hard',
        plural(git.changes, 'uncommitted change'),
        'Commit or stash them first, so the release commit only carries the new version.',
      );
    else add('ok', 'Nothing left to commit');
    if (!c) add('wait', 'Checking the remote…');
    else if (!git.upstream)
      add(
        'bad',
        git.branch + ' is not on the remote yet',
        'The release pushes, and this branch has nowhere to push to.',
        fix('Push branch', () => gitJob(['push', '-u', 'origin', git.branch ?? ''])),
      );
    else if (!c.fetched)
      add(
        'bad',
        'Could not reach the remote',
        'The release pushes at the end, so right now it would fail halfway.',
        fix('Try again', () => recheck(env, p)),
      );
    else if (git.behind)
      add(
        'bad',
        plural(git.behind, 'commit') + ' behind ' + git.upstream,
        'Someone pushed before you, so the push of the release would be rejected. Bring those commits in first.',
        fix('Pull', () => gitJob(['pull', '--ff-only'])),
      );
    if (!c) add('wait', 'Reading CHANGELOG.md…');
    else if (isTest)
      add('ok', 'CHANGELOG not needed', 'The CLI only writes it for stable patch, minor and major versions.');
    else if (c.changelog.state === 'nofile')
      add('bad', 'There is no CHANGELOG.md', nv + ' would go out without notes.');
    else if (c.changelog.state === 'nosection')
      add(
        'bad',
        'CHANGELOG.md has no "## [Unreleased]" heading',
        'Without it the CLI cannot write ' + nv + ' into the file.',
        fix('Open CHANGELOG.md', openLog),
      );
    else if (c.changelog.state === 'empty')
      add(
        'bad',
        'Nothing under Unreleased in CHANGELOG.md',
        'Write what changes in ' + nv + ' first.',
        fix('Open CHANGELOG.md', openLog),
      );
    else
      add(
        'ok',
        'CHANGELOG.md has ' + plural(c.changelog.entries, 'line') + ' under Unreleased',
        'They become the notes of ' + nv + '.',
      );
  }
  const hard = checks.some((x) => x.state === 'hard'),
    soft = checks.filter((x) => x.state === 'bad').length,
    waiting = checks.some((x) => x.state === 'wait');
  const skipKey = p.dir + '@' + p.version,
    skip = r.relSkip === skipKey && !hard;
  const blocked = hard || waiting || (soft > 0 && !skip);
  const relc = rt(env).relc,
    pending = relc && relc[p.dir];
  const CI = {
    ok: () => ic('check', 12),
    bad: () => ic('alert', 14),
    hard: () => ic('alert', 14),
    wait: () => el('span', { class: 'spin' }),
  };
  const checklist = el(
    'div',
    { class: 'checks' },
    el(
      'div',
      { class: 'row', style: 'margin-bottom:6px' },
      el('b', { class: 'white' }, 'Before you release'),
      el(
        'span',
        { class: 'grow small ' + (waiting ? 'mute' : hard || soft ? 'amber' : 'green') },
        waiting
          ? 'checking…'
          : hard || soft
            ? plural(soft + checks.filter((x) => x.state === 'hard').length, 'thing') + ' to fix'
            : 'everything is ready',
      ),
      git && git.ok
        ? el(
            'button',
            {
              class: 'btn sm',
              disabled: !!(pending && pending.loading),
              title: 'Fetches from the remote and reads everything again',
              onclick: () => recheck(env, p),
            },
            ic('refresh', 12),
            'Check again',
          )
        : null,
    ),
    checks.map((x) =>
      el(
        'div',
        { class: 'chk ' + x.state },
        el('span', { class: 'ci', 'aria-hidden': 'true' }, CI[x.state]()),
        el(
          'span',
          { class: 'grow' },
          el('span', { class: 'sr' }, x.state === 'ok' ? 'Ready: ' : x.state === 'wait' ? 'Checking: ' : 'To fix: '),
          el('span', { class: 'lab' }, x.label),
          x.sub ? el('span', { class: 'tiny mute', style: 'display:block;margin-top:1px' }, x.sub) : null,
        ),
        x.fixes,
      ),
    ),
    soft > 0 && !hard && !waiting
      ? el(
          'label',
          { class: 'check', style: 'margin-top:8px' },
          el('input', {
            type: 'checkbox',
            checked: skip,
            onchange: (ev) => {
              if (ev.target instanceof HTMLInputElement) r.relSkip = ev.target.checked ? skipKey : null;
              schedule();
            },
          }),
          el(
            'span',
            { class: 'grow' },
            'Release anyway',
            el(
              'span',
              { class: 'tiny mute', style: 'display:block' },
              'Only for this version. ' + plural(soft, 'check') + ' above did not pass.',
            ),
          ),
        )
      : null,
  );
  const cell = (t: ReleaseType, ch: ReleaseChannel | null, wide?: boolean): HTMLButtonElement => {
    const on = t === type && (t === 'prerelease' || ch === tag);
    return el(
      'button',
      {
        class: 'cell' + (on ? ' on' : '') + (wide ? ' wide' : ''),
        'aria-pressed': on ? 'true' : 'false',
        onclick: () => {
          r.relType = t;
          if (ch) r.relTag = ch;
          schedule();
        },
      },
      bumpVersion(p.version, t, ch || 'stable') || '?',
      wide ? el('span', { class: 'tiny mute', style: 'font-family:var(--sans)' }, ' · same for every channel') : null,
    );
  };
  const label = (name: string, desc: string): HTMLDivElement =>
    el(
      'div',
      { style: 'line-height:16px' },
      el('b', { class: 'white' }, name),
      el('span', { class: 'tiny mute', style: 'display:block' }, desc),
    );
  const head = (name: string, desc: string): HTMLDivElement =>
    el(
      'div',
      { style: 'text-align:center;line-height:16px' },
      el('b', { class: 'white' }, name),
      el('span', { class: 'tiny mute', style: 'display:block' }, desc),
    );
  const num = (n: number, state: string): HTMLSpanElement =>
    el('span', { class: 'n ' + state, 'aria-hidden': 'true' }, state === 'done' ? '✓' : n);
  const released = rec.version === p.version && rec.releasedAt;
  const step1 = el(
    'div',
    { class: 'step' },
    el('div', { class: 'rail' }, num(1, released ? 'done' : 'act'), el('span', { class: 'bar' })),
    el(
      'div',
      { class: 'card' },
      el(
        'div',
        { class: 'row', style: 'margin-bottom:12px;align-items:baseline' },
        el('h2', { class: 'grow white', style: 'font-size:14px' }, 'Choose the new version'),
        el(
          'span',
          { class: 'small mute' },
          'current version ',
          el('code', { class: 'white' }, p.version),
          released ? ' · released ' + ago(rec.releasedAt) : '',
        ),
      ),
      el(
        'div',
        { class: 'rgrid', style: 'margin-bottom:6px' },
        el('span', {}),
        head('stable', 'For everyone'),
        head('beta', 'To try it first'),
        head('hkignore', 'Skipped by auto-updates'),
      ),
      el(
        'div',
        { class: 'col', style: 'gap:6px' },
        (
          [
            ['patch', 'Bug fixes'],
            ['minor', 'New things, nothing breaks'],
            ['major', 'Changes that break things'],
          ] as const
        ).map(([t, d]) =>
          el('div', { class: 'rgrid' }, label(t, d), cell(t, 'stable'), cell(t, 'beta'), cell(t, 'hkignore')),
        ),
        el('div', { class: 'rgrid' }, label('prerelease', 'Next test build'), cell('prerelease', null, true)),
      ),
      checklist,
      el(
        'div',
        { class: 'row', style: 'gap:14px;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)' },
        el(
          'span',
          { class: 'grow' },
          el('code', { class: 'white small' }, 'vtex release ' + type + ' ' + tag),
          el(
            'span',
            { class: 'small mute', style: 'display:block;margin-top:3px' },
            'Updates manifest.json, commits, tags and pushes to git.',
          ),
        ),
        el(
          'button',
          {
            class: 'btn primary act',
            disabled: !ok || !!relJob || blocked,
            title: blocked ? 'Finish the checklist above first' : null,
            onclick: () => doRelease(env, p),
          },
          relJob ? [el('span', { class: 'spin' }), 'Releasing…'] : 'Release ' + nv,
        ),
      ),
    ),
  );
  const published = rec.version === p.version && rec.publishedAt;
  const step2 = el(
    'div',
    { class: 'step' },
    el('div', { class: 'rail' }, num(2, published ? 'done' : ''), el('span', { class: 'bar' })),
    el(
      'div',
      { class: 'card' },
      el(
        'div',
        { class: 'row' },
        el('h2', { class: 'white', style: 'font-size:14px' }, 'Publish'),
        el('span', { class: 'badge' }, p.autoPublish ? 'Automatic' : 'By hand'),
      ),
      el(
        'div',
        { class: 'row', style: 'gap:14px;margin-top:8px;min-height:36px' },
        el(
          'span',
          { class: 'grow small ' + (published ? 'green' : 'soft'), style: 'line-height:18px' },
          pubJob
            ? 'Publishing ' + p.version + '…'
            : published
              ? p.version + ' was published ' + ago(rec.publishedAt) + (p.autoPublish ? ', by the app itself.' : '.')
              : p.autoPublish
                ? 'This app publishes itself right after each release: its post-release script runs vtex publish.'
                : 'This app does not publish on its own. Publish ' + p.version + ' when it is released.',
        ),
        el(
          'button',
          {
            class: 'btn act ' + (p.autoPublish ? '' : 'primary'),
            disabled: !ok || !!pubJob,
            onclick: () => doPublish(env, p),
          },
          pubJob
            ? [el('span', { class: 'spin' }), 'Publishing…']
            : p.autoPublish
              ? 'Publish by hand…'
              : 'Publish ' + p.version + '…',
        ),
      ),
    ),
  );
  const stable = isStableVersion(p.version),
    deployed = rec.deployedVersion === p.version && !rec.undone,
    undone = rec.deployedVersion === p.version && rec.undone;
  let body: Child[];
  const txt = (cls: string, main: Child, sub: Child): HTMLSpanElement =>
    el(
      'span',
      { class: 'grow ' + cls, style: 'font-size:12.5px;line-height:18px' },
      main,
      el('span', { class: 'small mute', style: 'display:block;font-weight:400' }, sub),
    );
  const never = 'LazyVtex never deploys on its own: only when you press this button and confirm.';
  if (!stable)
    body = [
      txt('soft', p.version + ' is a test version, so there is nothing to deploy.', [
        'Install it where you want to try it: ',
        el('code', { class: 'white' }, 'vtex install ' + p.id + '@' + p.version),
      ]),
    ];
  else if (depJob)
    body = [
      txt('white b', 'Deploying ' + p.version + '…', 'Follow it in the Output panel. It may ask you something.'),
      el('span', { class: 'btn act', 'aria-disabled': 'true' }, el('span', { class: 'spin' }), 'Deploying…'),
    ];
  else if (deployed)
    body = [
      txt(
        'green b',
        p.version + ' is the stable version.',
        'Deployed by you' +
          (typeof rec.deployedAt === 'number' ? ' ' + ago(rec.deployedAt) : '') +
          '. Accounts are updating.',
      ),
      el(
        'button',
        {
          class: 'btn danger act',
          disabled: !ok || !!undoJob,
          onclick: () => openModal({ type: 'undo', env, p, version: p.version }),
        },
        undoJob ? 'Undoing…' : 'Undo deploy…',
      ),
    ];
  else if (undone)
    body = [
      txt(
        'amber b',
        'Deploy undone.',
        p.version + ' is deprecated and accounts go back to the previous stable version.',
      ),
      el(
        'button',
        {
          class: 'btn solid act',
          disabled: !ok || !!undoJob,
          onclick: () =>
            runAction(
              env,
              act('Restore ' + p.id + '@' + p.version, () => ['undeprecate', p.id + '@' + p.version, '--yes'], {
                warn: 'Makes ' + p.version + ' the stable version again in every account.',
                runLabel: 'Yes, restore it',
                submit: () => runRestore(env, p, p.version),
              }),
            ),
        },
        'Restore ' + p.version + '…',
      ),
    ];
  else {
    const left = published ? Math.ceil((7 * 60000 - (Date.now() - rec.publishedAt)) / 60000) : 0;
    body = [
      txt(
        published ? 'white b' : 'soft',
        published
          ? p.version + ' is published and waiting for you.'
          : 'Deploys ' + p.version + ', the version in manifest.json. It has to be published first.',
        (left > 0 ? 'VTEX asks for 7 minutes of testing first: ' + left + ' min left. ' : '') + never,
      ),
      el(
        'button',
        {
          class: 'btn primary act',
          disabled: !ok,
          onclick: () => openModal({ type: 'deploy', env, p, force: false, left }),
        },
        ic('lock', 12),
        'Deploy ' + p.version + '…',
      ),
    ];
  }
  const step3 = el(
    'div',
    { class: 'step' },
    el('div', { class: 'rail' }, num(3, deployed ? 'done' : published && stable ? 'act' : '')),
    el(
      'div',
      { class: 'card', style: 'margin-bottom:0' + (published && stable && !deployed ? ';border-color:#6b5010' : '') },
      el(
        'div',
        { class: 'row' },
        el('h2', { class: 'white', style: 'font-size:14px' }, 'Deploy'),
        el('span', { class: 'badge lock' }, ic('lock', 11), 'Manual only'),
      ),
      el('div', { class: 'row', style: 'gap:14px;margin-top:8px;min-height:40px' }, body),
    ),
  );
  return [chips, el('div', {}, step1, step2, step3)];
}
