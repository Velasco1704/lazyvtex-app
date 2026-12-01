import {
  groupEnvs,
  groupOf,
  groupOwner,
  groupPath,
  groupTreeEnvs,
  moveToGroup,
  newGroup,
  openEnvMenuAt,
  openGroupMenuAt,
  openNewEnv,
  selectEnv,
  setGroupFolder,
  subgroups,
  tile,
  tileColor,
  tokenOf,
} from '../../features/environments/index.js';
import { openFolderBrowser } from '../../features/projects/index.js';
import { openSession } from '../../features/terminal/index.js';
import { tildify } from '../../shared/path.js';
import { dvMark } from '../../ui/brand.js';
import { asTwig, branchAttrs } from '../../ui/branch.js';
import type { Attrs, Child } from '../../ui/dom.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { kindTag } from '../../ui/widgets.js';
import { saveConfig } from '../config.js';
import { railed, toggleSide } from '../layout.js';
import { schedule } from '../scheduler.js';
import { agentState, currentKind, linkCount, runningJobs } from '../selectors.js';
import type { Env, Group, MenuItem, SessionKind } from '../state.js';
import { S, curEnv, rt } from '../state.js';
import { appTree, folderNodes } from './app-tree.js';
import { openPalette } from './palette.js';

export interface EnvStatus {
  readonly text: string;
  readonly cls: string;
  readonly login?: boolean;
}
const dragEnv = (env: Env): Attrs => ({
  draggable: 'true',
  ondragstart: (ev) => {
    S.dragging = true;
    const data = ev.dataTransfer;
    if (!data) return;
    data.setData('text/plain', 'lazyvtex-env:' + env.id);
    data.effectAllowed = 'move';
  },
  ondragend: () => {
    S.dragging = false;
    schedule();
  },
});
const dropZone = (id: string | null): Attrs => ({
  ondragover: (ev) => {
    if (S.dragging) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.currentTarget instanceof Element) ev.currentTarget.classList.add('dropto');
    }
  },
  ondragleave: (ev) => {
    const zone = ev.currentTarget,
      to = ev.relatedTarget;
    if (zone instanceof Element && !zone.contains(to instanceof Node ? to : null)) zone.classList.remove('dropto');
  },
  ondrop: (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.currentTarget instanceof Element) ev.currentTarget.classList.remove('dropto');
    const m = /^lazyvtex-env:(.+)$/.exec((ev.dataTransfer && ev.dataTransfer.getData('text/plain')) || ''),
      env = m && S.config.envs.find((e) => e.id === m[1]);
    S.dragging = false;
    if (env) moveToGroup(env, id);
    else schedule();
  },
});
function startInGroup(g: Group, kind: SessionKind): void {
  const env = groupOwner(g);
  if (!env || !g.folder) return;
  if (env !== curEnv()) selectEnv(env);
  openSession(env, kind, { dir: g.folder });
}
function folderItems(g: Group): MenuItem[] {
  const pick = (): void => openFolderBrowser(null, (path) => setGroupFolder(g, path));
  if (!g.folder) return [{ label: 'Choose its folder…', icon: 'folderplus', onclick: pick }];
  const start: MenuItem[] = groupOwner(g)
    ? [
        { label: 'Claude Code here', icon: 'spark', onclick: () => startInGroup(g, 'claude') },
        { label: 'Shell here', icon: 'term', onclick: () => startInGroup(g, 'shell') },
      ]
    : [];
  return [
    { cap: 'Folder · ' + tildify(g.folder, S.home) },
    ...start,
    { label: 'Change its folder…', icon: 'folder', onclick: pick },
    { label: 'Forget its folder', onclick: () => setGroupFolder(g, null) },
  ];
}
export function envStatus(env: Env): EnvStatus {
  const r = rt(env),
    s = r.session,
    links = linkCount(env),
    n = (r.projects || []).length,
    tok = tokenOf(env),
    run = runningJobs(env).length;
  if (!s.account || tok.state === 'expired') return { text: 'Log in', cls: 'amber', login: true };
  if (links) return { text: n > 1 ? 'Linking ' + links + '/' + n : 'Linking', cls: 'green' };
  if (run) return { text: 'Running', cls: 'blue' };
  return { text: 'Stopped', cls: '' };
}
export function sidebarView(): Child {
  if (railed()) return railView();
  const linking = S.config.envs.filter((e) => linkCount(e) > 0).length,
    groups = subgroups(null),
    loose = S.config.envs.filter((e) => !groupOf(e));
  const groupView = (g: Group): HTMLDivElement => {
    const envs = groupEnvs(g),
      inside = subgroups(g),
      all = groupTreeEnvs(g),
      path = groupPath(g),
      links = all.filter((e) => linkCount(e) > 0).length,
      login = all.some((e) => envStatus(e).login),
      open = g.open !== false,
      dir = g.folder || null,
      owner = dir ? groupOwner(g) : null,
      where = dir ? tildify(dir, S.home) : '';
    return el(
      'div',
      { class: 'grp', ...dropZone(g.id) },
      el(
        'div',
        { class: 'grphead', 'data-anchor': '', oncontextmenu: (ev) => openGroupMenuAt(ev, g, folderItems(g)) },
        el(
          'button',
          {
            class: 'grpbtn',
            title: path + ' · right-click for options',
            'aria-expanded': open ? 'true' : 'false',
            onclick: () => {
              g.open = !open;
              saveConfig();
              schedule();
            },
          },
          el('span', { class: 'mute', style: 'display:inline-flex' }, ic(open ? 'chev' : 'right', 12)),
          el('span', { class: 'accent', style: 'display:inline-flex' }, ic('folder', 14)),
          el('span', { class: 'gname grow ell' }, g.name),
          links
            ? el('span', { class: 'tiny green nowrap' }, links + ' linking')
            : login
              ? el('span', { class: 'tiny amber nowrap' }, 'log in')
              : null,
          el('span', { class: 'tiny mute gcount', style: 'min-width:14px;text-align:right' }, all.length),
        ),
        dir
          ? el(
              'button',
              {
                class: 'iconbtn xs',
                disabled: !owner,
                'aria-label': 'Start Claude Code in ' + where,
                title: owner
                  ? 'Start Claude Code in ' + where + ', with the VTEX login of ' + owner.name
                  : 'Add an environment to ' + g.name + ' first: a terminal uses the login of one',
                onclick: () => startInGroup(g, 'claude'),
              },
              ic('spark', 13),
            )
          : null,
        el(
          'button',
          {
            class: 'iconbtn xs',
            'aria-label': 'Add an environment to ' + path,
            title: 'Add an environment to ' + path,
            onclick: () => openNewEnv({ group: g.id }),
          },
          ic('plus', 13),
        ),
      ),
      open
        ? el(
            'div',
            {
              class: 'grpbody branch',
              role: 'group',
              'aria-label': g.name,
              ...branchAttrs('grp:' + g.id, GROUP_TRUNK),
            },
            dir && owner
              ? el(
                  'div',
                  { class: 'gfolder twigs', role: 'group', 'aria-label': 'Sessions in ' + where },
                  folderNodes(owner, all, dir),
                )
              : null,
            inside.map((sub) => asTwig(groupView(sub), 'g:' + sub.id, holdsCurrent(sub))),
            envs.map((e) => envBlock(e, true)),
            inside.length || envs.length
              ? null
              : el('p', { class: 'tiny mute', style: 'padding:6px 10px' }, 'Drag an environment here.'),
          )
        : el('div', { 'data-shut': 'grp:' + g.id }),
    );
  };
  return [
    el(
      'div',
      { class: 'brand' },
      dvMark(14),
      el('span', { class: 'vline', 'aria-hidden': 'true' }),
      el('span', {}, 'LazyVtex'),
    ),
    el(
      'div',
      { class: 'srow' },
      el(
        'button',
        { class: 'sbtn', title: 'Search any action', onclick: () => openPalette() },
        ic('search', 15),
        el('span', { class: 'grow' }, 'Search'),
        el('kbd', {}, S.platform === 'darwin' ? '⌘K' : 'Ctrl K'),
      ),
      el(
        'button',
        { class: 'iconbtn', 'aria-label': 'New environment', title: 'New environment', onclick: () => openNewEnv() },
        ic('compose', 15),
      ),
      el(
        'button',
        {
          class: 'iconbtn',
          'data-sidetoggle': '1',
          'aria-label': 'Collapse the list of environments',
          title: 'Collapse to a strip (' + (S.platform === 'darwin' ? '⌘B' : 'Ctrl B') + ')',
          onclick: (ev) => {
            ev.stopPropagation();
            toggleSide();
          },
        },
        ic('side', 15),
      ),
    ),
    el(
      'div',
      { class: 'shead' },
      el('span', { class: 'grow' }, 'Environments'),
      linking ? el('span', { class: 'green' }, linking + ' linking') : null,
      el(
        'button',
        { class: 'iconbtn xs', 'aria-label': 'Add a group', title: 'New group', onclick: () => newGroup() },
        ic('folderplus', 13),
      ),
      el(
        'button',
        {
          class: 'iconbtn xs',
          'aria-label': 'Add an environment',
          title: 'New environment',
          onclick: () => openNewEnv(),
        },
        ic('plus', 13),
      ),
    ),
    el(
      'nav',
      { class: 'envs', 'aria-label': 'Environments' },
      groups.map(groupView),
      el(
        'div',
        { class: 'loose', ...dropZone(null) },
        groups.length && loose.length ? el('div', { class: 'grpcap' }, 'Not in a group') : null,
        loose.map((e) => envBlock(e)),
      ),
    ),
    el(
      'div',
      { class: 'sfoot' },
      el(
        'p',
        { class: 'sidefoot' },
        groups.length
          ? 'Drag one onto a group to move it.'
          : 'Each environment has its own login, workspace and folder.',
      ),
      el(
        'div',
        { class: 'row', style: 'gap:2px' },
        el('button', { class: 'newenv', onclick: () => openNewEnv() }, ic('plus', 13), 'New environment'),
        el('button', { class: 'newenv', onclick: () => newGroup() }, ic('folder', 13), 'New group'),
      ),
    ),
  ];
}
const GROUP_TRUNK = 14;
const holdsCurrent = (g: Group): boolean => {
  const env = curEnv();
  return !!env && groupTreeEnvs(g).includes(env);
};
function envBlock(env: Env, grouped = false): HTMLElement | HTMLElement[] {
  const item = grouped ? asTwig(envItem(env), 'e:' + env.id, env === curEnv()) : envItem(env);
  return env === curEnv() ? [item, appTree(env)] : item;
}
function envItem(env: Env): HTMLButtonElement {
  const s = rt(env).session,
    st = envStatus(env),
    on = env === curEnv(),
    agent = agentState(env);
  return el(
    'button',
    {
      class: 'env' + (on ? ' on' : ''),
      'aria-current': on ? 'true' : null,
      title: (s.account ? 'Account ' + s.account : 'Not logged in') + ' · right-click for options',
      onclick: () => {
        S.sideOpen = false;
        selectEnv(env);
      },
      oncontextmenu: (ev) => openEnvMenuAt(ev, env),
      ...dragEnv(env),
    },
    el(
      'span',
      { class: 'row', style: 'gap:7px', 'data-anchor': '' },
      tile(env, 'xs'),
      el('span', { class: 'name grow ell' }, env.name),
      st.cls ? el('span', { class: 'dot ' + st.cls }) : null,
      el('span', { class: 'tiny nowrap ' + (st.cls || 'mute') }, st.text),
    ),
    el(
      'span',
      { class: 'row tiny mute nowrap', style: 'gap:6px;padding-left:23px' },
      ic('branch', 12),
      el('span', { class: 'mono ell' }, s.workspace || 'no workspace'),
      kindTag(currentKind(env)),
    ),
    agent
      ? el(
          'span',
          { class: 'row tiny nowrap ' + (agent === 'needs' ? 'amber' : 'accent'), style: 'gap:6px;padding-left:23px' },
          ic('spark', 12),
          agent === 'needs' ? 'Claude needs you' : 'Claude is working',
        )
      : null,
  );
}
function railView(): Child[] {
  const item = (env: Env): HTMLButtonElement => {
    const st = envStatus(env),
      agent = agentState(env),
      on = env === curEnv(),
      mark = agent === 'needs' ? 'amber' : st.cls;
    return el(
      'button',
      {
        class: 'rtile' + (on ? ' on' : ''),
        style: { background: tileColor(env) },
        'aria-label': env.name + ', ' + st.text,
        'aria-current': on ? 'true' : null,
        'data-tip':
          env.name +
          ' · ' +
          (agent === 'needs' ? 'Claude needs you' : agent === 'working' ? 'Claude is working' : st.text),
        onclick: () => selectEnv(env),
        oncontextmenu: (ev) => openEnvMenuAt(ev, env),
      },
      (env.name[0] || '?').toUpperCase(),
      mark ? el('span', { class: 'rdot ' + mark }) : null,
    );
  };
  const sep = (): HTMLSpanElement => el('span', { class: 'rsep', 'aria-hidden': 'true' }),
    out: HTMLElement[] = [];
  for (const g of subgroups(null)) {
    const envs = groupTreeEnvs(g);
    if (!envs.length) continue;
    if (out.length) out.push(sep());
    if (g.open === false)
      out.push(
        el(
          'button',
          {
            class: 'rfolder',
            'aria-label': g.name + ', ' + envs.length + ' environments',
            'data-tip': g.name + ' · ' + envs.length + ' environments',
            oncontextmenu: (ev) => openGroupMenuAt(ev, g, folderItems(g)),
            onclick: () => {
              g.open = true;
              saveConfig();
              schedule();
            },
          },
          ic('folder', 15),
        ),
      );
    else out.push(...envs.map(item));
  }
  const loose = S.config.envs.filter((e) => !groupOf(e));
  if (loose.length && out.length) out.push(sep());
  out.push(...loose.map(item));
  return [
    out,
    el('span', { class: 'grow' }),
    el(
      'button',
      {
        class: 'rfolder dashed',
        'aria-label': 'New environment',
        'data-tip': 'New environment',
        onclick: () => openNewEnv(),
      },
      ic('plus', 14),
    ),
  ];
}
