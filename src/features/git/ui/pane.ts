import { gitSlot } from '../../../app/providers.js';
import { schedule } from '../../../app/scheduler.js';
import { selProject } from '../../../app/selectors.js';
import type { Env, Project } from '../../../app/state.js';
import { S, curEnv, rt } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import { plural } from '../../../shared/text.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { appPicker } from '../../projects/index.js';
import { git, stagePaths } from '../domain/commands.js';
import { gitBusy, gitInfo, gitRun, gitStatus } from '../service.js';
import type { BranchChipOptions } from '../types.js';
import { openBranches } from './branches.js';
import { gitChanges } from './changes.js';
import { gitFilesView } from './files.js';
import { gitHistory } from './history.js';

export function paneGit(env: Env): Child[] {
  const r = rt(env),
    p = selProject(env);
  if (!p)
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'No app yet'),
        el('p', {}, 'Choose a folder with a manifest.json in the Projects tab.'),
      ),
    ];
  const g = gitInfo(env, p),
    st = gitStatus(env, p);
  const changesOf = (x: Project): HTMLSpanElement | null => {
    const gi = x === p ? null : gitInfo(env, x),
      n = x === p && st && st.ok ? st.files.length : gi && gi.ok ? gi.changes : 0;
    return n ? el('span', { class: 'amber', title: plural(n, 'changed file') }, '● ' + n) : null;
  };
  const chips = el(
    'div',
    { class: 'row nowrap', style: 'flex-wrap:wrap' },
    appPicker(env, p, changesOf),
    el('span', { class: 'grow' }),
    g && g.ok ? branchChip(env, p) : null,
  );
  if (st === undefined)
    return [
      chips,
      emptyBox(
        el('span', { class: 'row', style: 'justify-content:center' }, el('span', { class: 'spin' }), 'Reading git…'),
      ),
    ];
  if (!st.ok)
    return [
      chips,
      emptyBox(
        el('p', { class: 'white b' }, p.name + ' is not in a git repository'),
        el('p', {}, 'Run git init in ' + tildify(p.dir, S.home) + ' to see changes and history here.'),
      ),
    ];
  const view = r.gitView || 'changes',
    busy = gitBusy(env, st),
    up = g && g.ok && g.upstream;
  const bar = el(
    'div',
    { class: 'row', style: 'flex-wrap:wrap' },
    el(
      'div',
      { class: 'seg', role: 'group', 'aria-label': 'What to see' },
      (
        [
          ['changes', 'Changes' + (st.files.length ? ' ' + st.files.length : '')],
          ['history', 'History'],
          ['files', 'Files'],
        ] as const
      ).map(([id, label]) =>
        el(
          'button',
          {
            class: view === id ? 'on' : '',
            'aria-pressed': view === id ? 'true' : 'false',
            onclick: () => {
              r.gitView = id;
              schedule();
            },
          },
          label,
        ),
      ),
    ),
    st.root !== p.dir
      ? el(
          'span',
          { class: 'tiny mute ell', title: 'The repository is a parent folder of this app' },
          'repo ',
          el('code', {}, tildify(st.root, S.home)),
        )
      : null,
    el('span', { class: 'grow' }),
    el(
      'button',
      {
        class: 'btn sm',
        disabled: busy,
        title: 'git fetch --tags --prune',
        onclick: () => gitRun(env, st.root, ['fetch', '--tags', '--prune'], { tag: 'fetch' }),
      },
      ic('refresh', 13),
      'Fetch',
    ),
    el(
      'button',
      {
        class: 'btn sm',
        disabled: busy || !up,
        title: up ? 'git pull --ff-only' : 'This branch is not on the remote yet',
        onclick: () => gitRun(env, st.root, ['pull', '--ff-only'], { tag: 'pull' }),
      },
      ic('pull', 13),
      'Pull',
      g && g.ok && g.behind ? el('span', { class: 'amber' }, '↓' + g.behind) : null,
    ),
    el(
      'button',
      {
        class: 'btn sm' + (g && g.ok && (g.ahead || !up) ? ' solid' : ''),
        disabled: busy || !(g && g.ok) || (up && !g?.ahead),
        title: up ? 'git push' : 'git push -u origin ' + (g && g.branch),
        onclick: () =>
          gitRun(env, st.root, up ? ['push'] : ['push', '-u', 'origin', String(g && g.branch)], { tag: 'push' }),
      },
      ic('push', 13),
      'Push',
      g && g.ok && g.ahead ? el('span', { class: 'white' }, '↑' + g.ahead) : null,
    ),
  );
  const reverting = st.reverting
    ? el(
        'div',
        { class: 'banner warn', style: 'margin:0', role: 'status' },
        el(
          'span',
          { class: 'grow' },
          'A revert stopped halfway because of a conflict. Fix the files marked ',
          el('b', {}, '!'),
          ', then continue.',
        ),
        el(
          'button',
          {
            class: 'btn sm solid',
            disabled: busy,
            onclick: () =>
              gitRun(env, st.root, git.stage(stagePaths(st.files)), {
                tag: 'stage',
                onDone: (j) => {
                  if (j.state === 'done') gitRun(env, st.root, git.revertContinue, { tag: 'revert' });
                },
              }),
          },
          'Continue the revert',
        ),
        el(
          'button',
          {
            class: 'btn sm',
            disabled: busy,
            onclick: () => gitRun(env, st.root, git.revertAbort, { tag: 'revert' }),
          },
          'Abort it',
        ),
      )
    : null;
  return [
    chips,
    gitSlot(env, p, 'pane'),
    bar,
    reverting,
    view === 'history'
      ? gitHistory(env, p, st, g)
      : view === 'files'
        ? gitFilesView(env, p, st)
        : gitChanges(env, p, st, g),
  ];
}
export function gitPoll(): void {
  if (S.phase !== 'ready' || S.tab !== 'git' || document.hidden) return;
  try {
    const env = curEnv();
    if (env) paneGit(env);
  } catch (e) {
    console.error(e);
  }
}
export function branchChip(env: Env, p: Project, opts: BranchChipOptions = {}): HTMLElement | null {
  const g = gitInfo(env, p);
  if (!g || !g.ok) return opts.always && g ? el('span', { class: 'small amber' }, 'Not a git repository') : null;
  return el(
    'button',
    {
      class: 'branchbtn' + (opts.big ? ' big' : ''),
      title: 'Switch branch',
      'aria-label': 'Branch ' + g.branch + ', switch branch',
      onclick: (ev: MouseEvent) => {
        ev.stopPropagation();
        openBranches(env, p);
      },
    },
    ic('branch', 12),
    el('span', { class: 'ell' }, g.branch),
    ic('chev', 10),
  );
}
