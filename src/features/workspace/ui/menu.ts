import { ALL, runAction } from '../../../app/actions.js';
import { closeMenu, renderMenu } from '../../../app/menu.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, MenuState, Workspace, WorkspaceMenuState } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { wsKind } from '../../../shared/vtex.js';
import { el, fill } from '../../../ui/dom.js';
import { tracePills } from '../../../ui/glide.js';
import { ic } from '../../../ui/icons.js';
import { kindTag } from '../../../ui/widgets.js';
import { openAccountMenu } from '../../environments/index.js';
import { startJob } from '../../output/index.js';
import { createWorkspaceAction, isFav, wsMatches } from '../service.js';
import { starBtn } from './pane.js';

type MenuEvent = Parameters<typeof openAccountMenu>[0];
const isWsMenu = (m: MenuState | null): m is WorkspaceMenuState => !!m && 'ws' in m;
export function openWorkspaceMenu(ev: MenuEvent, env: Env): void {
  if (!rt(env).session.account) return openAccountMenu(ev, env);
  const target = ev.currentTarget;
  if (!(target instanceof Element)) return;
  const rect = target.getBoundingClientRect();
  const menu: WorkspaceMenuState = {
    x: rect.left,
    y: rect.bottom + 6,
    ws: env,
    q: '',
    i: 0,
    items: [],
    from: target,
  };
  S.menu = menu;
  renderMenu();
  ev.stopPropagation();
}
export function renderWsMenu(root: ParentNode): void {
  const m = S.menu;
  if (!isWsMenu(m)) return;
  const env = m.ws,
    r = rt(env),
    s = r.session,
    acc = s.account,
    MAX = 60;
  const list = el('div', { class: 'wlist', role: 'listbox', 'aria-label': 'Workspaces in ' + acc });
  const use = (w: Workspace | undefined): void => {
    if (!w) return;
    closeMenu();
    if (w.name !== s.workspace) startJob(env, { args: ['workspace', 'use', w.name], refresh: ALL });
  };
  const draw = (): void => {
    const all = wsMatches(env, m.q),
      shown = all.slice(0, MAX),
      favs = m.q.trim() ? 0 : shown.filter((w) => isFav(acc, w.name)).length;
    m.shown = shown;
    m.i = Math.max(0, Math.min(m.i, shown.length - 1));
    const item = (w: Workspace, i: number): HTMLDivElement => {
      const cur = w.name === s.workspace;
      return el(
        'div',
        {
          class: 'mi wsi' + (i === m.i ? ' on' : ''),
          role: 'option',
          'aria-selected': i === m.i ? 'true' : 'false',
          onclick: () => use(w),
        },
        el('span', { class: 'dot ' + (cur ? 'green' : ''), style: cur ? '' : 'background:transparent' }),
        el('span', { class: 'grow ell' + (cur ? ' white b' : '') }, w.name),
        kindTag(wsKind(w)),
        starBtn(acc, w.name, draw),
      );
    };
    fill(
      list,
      !r.workspaces
        ? el('div', { class: 'cap' }, r.wsLoading ? 'Loading workspaces…' : r.wsError || 'No workspaces loaded')
        : null,
      favs ? el('div', { class: 'cap' }, 'Favorites') : null,
      shown.slice(0, favs).map((w, i) => item(w, i)),
      favs && favs < shown.length ? el('div', { class: 'cap' }, 'Everything else') : null,
      shown.slice(favs).map((w, i) => item(w, i + favs)),
      r.workspaces && !all.length ? el('div', { class: 'cap' }, 'No workspace matches “' + m.q.trim() + '”') : null,
      all.length > MAX
        ? el('div', { class: 'cap' }, 'Showing ' + MAX + ' of ' + all.length + ' · keep typing to narrow it down')
        : null,
    );
    const on = list.querySelector('.wsi.on');
    if (m.i === 0) list.scrollTop = 0;
    else if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    tracePills();
  };
  const input = el('input', {
    type: 'search',
    placeholder: 'Find a workspace…',
    'aria-label': 'Find a workspace in ' + acc,
    value: m.q,
    oninput: (ev) => {
      if (ev.target instanceof HTMLInputElement) m.q = ev.target.value;
      m.i = 0;
      draw();
    },
    onkeydown: (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const n = (m.shown || []).length;
        if (n) {
          m.i = (m.i + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n;
          draw();
        }
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        use((m.shown || [])[m.i]);
      }
    },
  });
  const menu = el(
    'div',
    {
      class: 'menu wsmenu',
      style: {
        left: Math.max(8, Math.min(m.x, window.innerWidth - 348)) + 'px',
        top: Math.min(m.y, window.innerHeight - 120) + 'px',
      },
      onclick: (e) => e.stopPropagation(),
    },
    el('label', { class: 'field' }, ic('search', 13), input),
    list,
    el('div', { class: 'sep' }),
    el(
      'button',
      {
        class: 'mi',
        onclick: () => {
          closeMenu();
          runAction(env, createWorkspaceAction());
        },
      },
      el('span', { class: 'grow' }, 'Create workspace…'),
    ),
    el(
      'button',
      {
        class: 'mi',
        onclick: () => {
          closeMenu();
          S.tab = 'workspace';
          schedule();
        },
      },
      el('span', { class: 'grow' }, 'Manage workspaces'),
      el('span', { class: 'tiny mute' }, (r.workspaces || []).length || ''),
    ),
  );
  root.replaceChildren(menu);
  draw();
  input.focus();
}
