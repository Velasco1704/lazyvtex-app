import { actionLine, runAction } from '../../../app/actions.js';
import { openMenu } from '../../../app/menu.js';
import { schedule } from '../../../app/scheduler.js';
import { currentWs } from '../../../app/selectors.js';
import type { Env, Workspace, WorkspaceFilter } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { wsKind } from '../../../shared/vtex.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox, kindTag, section } from '../../../ui/widgets.js';
import { tile } from '../../environments/index.js';
import { createWorkspaceAction, isFav, toggleFav, workspaceActions, wsMatches } from '../service.js';

export const starBtn = (
  acc: string | null | undefined,
  name: string,
  after?: (() => void) | null,
): HTMLButtonElement => {
  const on = isFav(acc, name);
  return el(
    'button',
    {
      class: 'star' + (on ? ' on' : ''),
      'aria-pressed': on ? 'true' : 'false',
      'aria-label': on ? 'Remove ' + name + ' from favorites' : 'Add ' + name + ' to favorites',
      title: on ? 'Remove from favorites' : 'Add to favorites',
      onclick: (ev) => {
        ev.stopPropagation();
        toggleFav(acc, name);
        if (after) after();
        schedule();
      },
    },
    ic(on ? 'starf' : 'star', 14),
  );
};
export function paneWorkspace(env: Env): HTMLDivElement[] {
  const r = rt(env),
    s = r.session,
    cur = currentWs(env);
  if (!s.account) return [emptyBox('Log in to see the workspaces of an account.')];
  const others = S.config.envs.filter((e) => e !== env && rt(e).session.account === s.account);
  const all = r.workspaces || [],
    q = r.wsQuery || '',
    flt = r.wsFilter || 'all',
    kindOf = (w: Workspace): WorkspaceFilter => (wsKind(w) === 'dev' ? 'dev' : 'prod');
  const favCount = all.filter((w) => isFav(s.account, w.name)).length;
  const shown = wsMatches(env, q).filter(
    (w) => flt === 'all' || (flt === 'fav' ? isFav(s.account, w.name) : kindOf(w) === flt),
  );
  const row = (w: Workspace): HTMLDivElement => {
    const current = w.name === s.workspace,
      other = others.find((e) => rt(e).session.workspace === w.name);
    return el(
      'div',
      { class: 'wrow' + (current ? ' on' : '') },
      starBtn(s.account, w.name),
      el('span', { class: 'dot ' + (current ? 'green' : ''), style: current ? '' : 'background:transparent' }),
      el('span', { class: 'ell ' + (current ? 'white b' : '') }, w.name),
      kindTag(wsKind(w)),
      w.weight > 0 && w.name !== 'master' ? el('span', { class: 'tiny mute nowrap' }, w.weight + '% of traffic') : null,
      el('span', { class: 'grow' }),
      other
        ? el('span', { class: 'row tiny soft nowrap', style: 'gap:6px' }, tile(other, 'xs'), 'used by ' + other.name)
        : null,
      current
        ? el('span', { class: 'row tiny white b nowrap', style: 'gap:6px' }, tile(env, 'xs'), 'this environment')
        : el(
            'button',
            {
              class: 'btn solid sm',
              onclick: () => {
                const use = workspaceActions(env, w, false)[0];
                if (use) runAction(env, use);
              },
            },
            'Use',
          ),
      el(
        'button',
        {
          class: 'btn sm',
          'aria-label': 'More for ' + w.name,
          onclick: (ev) =>
            openMenu(
              ev,
              workspaceActions(env, w, current).map((a) => ({
                label: a.label,
                red: a.danger,
                onclick: () => runAction(env, a),
              })),
            ),
        },
        ic('dots'),
      ),
    );
  };
  const split = flt === 'all' && !q.trim() && favCount > 0 && favCount < shown.length;
  const rows = split
    ? [
        el('div', { class: 'wcap' }, 'Favorites'),
        shown.slice(0, favCount).map(row),
        el('div', { class: 'wcap' }, 'Everything else'),
        shown.slice(favCount).map(row),
      ]
    : shown.map(row);
  const bar = el(
    'div',
    { class: 'row', style: 'flex-wrap:wrap;margin-bottom:10px' },
    el(
      'div',
      { class: 'seg', role: 'group', 'aria-label': 'Which workspaces' },
      (
        [
          ['all', 'All ' + all.length],
          ['fav', 'Favorites ' + favCount],
          ['dev', 'Dev'],
          ['prod', 'Production'],
        ] as const
      ).map(([id, label]) =>
        el(
          'button',
          {
            class: flt === id ? 'on' : '',
            'aria-pressed': flt === id ? 'true' : 'false',
            onclick: () => {
              r.wsFilter = id;
              schedule();
            },
          },
          label,
        ),
      ),
    ),
    el(
      'label',
      { class: 'field grow', style: 'min-width:180px' },
      ic('search', 13),
      el('span', { class: 'sr' }, 'Find a workspace'),
      el('input', {
        type: 'search',
        placeholder: 'Find a workspace…',
        value: q,
        'data-fid': 'wsfilter',
        oninput: (ev) => {
          if (ev.target instanceof HTMLInputElement) r.wsQuery = ev.target.value;
          schedule();
        },
      }),
    ),
    all.length && shown.length !== all.length
      ? el('span', { class: 'small mute nowrap' }, shown.length + ' of ' + all.length)
      : null,
  );
  const none =
    flt === 'fav' && !favCount
      ? emptyBox(
          el('p', { class: 'white b' }, 'No favorites yet'),
          el(
            'p',
            {},
            'Press the star next to the workspaces you use the most. They go first here and in the selector at the top.',
          ),
        )
      : emptyBox(q.trim() ? 'No workspace matches “' + q.trim() + '”.' : 'No workspaces here.');
  const out: HTMLDivElement[] = [
    section(
      'Workspaces in ' + s.account,
      null,
      [
        r.wsLoading ? el('span', { class: 'spin' }) : null,
        el(
          'button',
          { class: 'btn sm', onclick: () => runAction(env, createWorkspaceAction()) },
          ic('plus', 12),
          'Create workspace…',
        ),
      ],
      el(
        'p',
        { class: 'small mute', style: 'margin:-4px 0 10px' },
        el('b', { class: 'soft' }, 'dev'),
        ' only you see it · ',
        el('b', { class: 'amber' }, 'prod'),
        ' gets real traffic, no linking · ',
        el('b', { class: 'red' }, 'live'),
        ' is master, what shoppers see',
      ),
      r.wsError
        ? el('div', { class: 'hint red' }, r.wsError)
        : !r.workspaces
          ? emptyBox(
              el(
                'span',
                { class: 'row', style: 'justify-content:center' },
                el('span', { class: 'spin' }),
                'Loading workspaces…',
              ),
            )
          : [bar, shown.length ? el('div', { class: 'box' }, rows) : none],
    ),
  ];
  if (cur) {
    const acts = workspaceActions(env, cur, true);
    out.push(
      section(
        'For ' + cur.name,
        null,
        null,
        el(
          'div',
          { class: 'box' },
          acts.filter((a) => !a.danger).map((a) => actionLine(env, a)),
        ),
      ),
    );
    const danger = acts.filter((a) => a.danger);
    if (danger.length)
      out.push(
        el(
          'div',
          { class: 'sec' },
          el(
            'div',
            { class: 'sechead' },
            el(
              'h2',
              { class: 'red' },
              'Danger zone ',
              el('span', { class: 'mute', style: 'font-weight:400' }, '· always asks first'),
            ),
          ),
          el(
            'div',
            { class: 'box danger' },
            danger.map((a) => actionLine(env, a)),
          ),
        ),
      );
  }
  return out;
}
