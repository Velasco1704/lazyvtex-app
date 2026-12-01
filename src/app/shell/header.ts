import {
  copyToken,
  openAccountMenu,
  openEnvMenu,
  refreshAll,
  tile,
  tokenOf,
} from '../../features/environments/index.js';
import { openFolderBrowser } from '../../features/projects/index.js';
import { openWorkspaceMenu } from '../../features/workspace/index.js';
import { tildify } from '../../shared/path.js';
import { storeUrl } from '../../shared/vtex.js';
import type { Child } from '../../ui/dom.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { extLink, kindTag } from '../../ui/widgets.js';
import { railed, toggleSide } from '../layout.js';
import type { MenuAnchor } from '../menu.js';
import { openMenu } from '../menu.js';
import { toggleRightPanel } from './right-panel.js';
import { openSettings } from './settings.js';
import { currentKind } from '../selectors.js';
import type { Env, MenuItem } from '../state.js';
import { S, rt } from '../state.js';

const pick = (cap: string, kids: Child, onclick: (ev: MouseEvent) => void): HTMLButtonElement =>
  el(
    'button',
    { class: 'pick', title: cap, onclick },
    el('span', { class: 'cap' }, cap),
    el('span', { class: 'v' }, kids, ic('chev', 10)),
  );
export function headerView(env: Env): Child[] {
  const r = rt(env),
    s = r.session,
    tok = tokenOf(env),
    n = (r.projects || []).length,
    size = S.size,
    roomy = size === 'regular' || size === 'wide';
  const tokCls = { valid: 'green', expiring: 'amber', expired: 'red', unknown: 'mute' }[tok.state];
  const busy = r.wsLoading || r.appsLoading || r.scanning;
  const url = s.account && s.workspace ? storeUrl(s.workspace, s.account) : null;
  const at = (ev: MouseEvent): MenuAnchor => ({ currentTarget: ev.currentTarget, stopPropagation() {} });
  const login = s.account
    ? el(
        'span',
        { class: 'row small nowrap ' + tokCls, style: 'gap:6px;margin:0 6px 0 8px', title: 'Login ' + tok.text },
        el('span', { class: 'dot ' + tokCls }),
        roomy ? 'Login ' + tok.text : tok.text.replace(/^valid /, ''),
      )
    : null;
  const refresh = el(
    'button',
    { class: 'iconbtn', 'aria-label': 'Refresh', title: 'Refresh', onclick: () => refreshAll(env, { projects: true }) },
    busy ? el('span', { class: 'spin' }) : ic('refresh', 15),
  );
  const account = pick('Account', [el('span', { class: 'ell' }, s.account || 'Log in')], (ev) =>
    openAccountMenu(ev, env),
  );
  const workspace = pick(
    'Workspace',
    [el('span', { class: 'ell' }, s.workspace || '—'), kindTag(currentKind(env))],
    (ev) => openWorkspaceMenu(ev, env),
  );
  const folderItem = (): MenuItem => ({
    label: 'Folder: ' + (env.folder ? tildify(env.folder, S.home) : 'choose…'),
    icon: 'folder',
    onclick: () => openFolderBrowser(env),
  });
  const tokenItem: MenuItem | null = s.account
    ? { label: 'Copy token', icon: 'key', onclick: () => copyToken(env) }
    : null;
  const sideToggle = el(
    'button',
    {
      class: 'iconbtn',
      'data-sidetoggle': '1',
      'aria-label': 'Show the list of environments',
      'aria-expanded': S.sideOpen ? 'true' : 'false',
      title: 'Show the environments (' + (S.platform === 'darwin' ? '⌘B' : 'Ctrl B') + ')',
      onclick: (ev) => {
        ev.stopPropagation();
        toggleSide();
      },
    },
    ic('side', 16),
  );
  if (size === 'compact')
    return [
      sideToggle,
      tile(env),
      el('h1', { class: 'ell' }, env.name),
      el(
        'button',
        {
          class: 'pick merged',
          title: 'Account, workspace and folder',
          onclick: (ev) => {
            const a = at(ev);
            openMenu(ev, [
              {
                label: 'Account: ' + (s.account || 'log in'),
                icon: 'user',
                onclick: () => openAccountMenu(a, env),
              },
              {
                label: 'Workspace: ' + (s.workspace || '—'),
                icon: 'layers',
                onclick: () => openWorkspaceMenu(a, env),
              },
              folderItem(),
            ]);
          },
        },
        el(
          'span',
          { class: 'v' },
          el('span', { class: 'ell' }, (s.account || 'Log in') + (s.workspace ? ' / ' + s.workspace : '')),
          kindTag(currentKind(env)),
          ic('chev', 10),
        ),
      ),
      el('span', { class: 'grow' }),
      login,
      url
        ? el(
            'a',
            {
              class: 'iconbtn',
              href: url,
              target: '_blank',
              rel: 'noopener',
              'aria-label': 'Open the store',
              title: 'Open ' + url,
            },
            ic('ext', 15),
          )
        : null,
      el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'More',
          title: 'More',
          onclick: (ev) => {
            const a = at(ev);
            openMenu(ev, [
              url ? { label: 'Open the admin', href: url + '/admin' } : null,
              tokenItem,
              { label: 'Refresh', icon: 'refresh', onclick: () => refreshAll(env, { projects: true }) },
              { sep: true },
              { label: 'Environment options…', icon: 'sliders', onclick: () => openEnvMenu(a, env) },
            ]);
          },
        },
        busy ? el('span', { class: 'spin' }) : ic('dots', 15),
      ),
    ];
  return [
    railed() ? sideToggle : null,
    tile(env),
    el('h1', {}, env.name),
    el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': 'Environment options',
        title: 'Environment options',
        onclick: (ev) => openEnvMenu(ev, env),
      },
      ic('dots', 15),
    ),
    el('span', { class: 'slash', 'aria-hidden': 'true' }, '/'),
    account,
    workspace,
    roomy
      ? pick(
          'Folder',
          [
            el('span', { class: 'mono small ell' }, env.folder ? tildify(env.folder, S.home) : 'Choose…'),
            env.folder && r.projects
              ? el('span', { class: 'tiny mute extra', style: 'font-weight:400' }, n === 1 ? '1 app' : n + ' apps')
              : null,
          ],
          () => openFolderBrowser(env),
        )
      : null,
    login,
    roomy && s.account
      ? el(
          'button',
          {
            class: 'btn sm',
            title: 'Copies the same token that vtex local token prints',
            onclick: () => copyToken(env),
          },
          ic('key', 13),
          'Copy token',
        )
      : null,
    el('span', { class: 'grow' }),
    refresh,
    el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': S.config.rpanel ? 'Hide the side panel' : 'Show the side panel',
        'aria-pressed': S.config.rpanel ? 'true' : 'false',
        title: 'Explorer, source control and history (' + (S.platform === 'darwin' ? '⇧⌘B' : 'Ctrl Shift B') + ')',
        onclick: toggleRightPanel,
      },
      ic('panelr', 15),
    ),
    el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': 'Settings and shortcuts',
        title: 'Settings and shortcuts (' + (S.platform === 'darwin' ? '⌘,' : 'Ctrl ,') + ')',
        onclick: openSettings,
      },
      ic('sliders', 15),
    ),
    url ? [extLink('Store', url), extLink('Admin', url + '/admin')] : null,
    roomy
      ? null
      : el(
          'button',
          {
            class: 'iconbtn',
            'aria-label': 'More',
            title: 'Token and folder',
            onclick: (ev) => openMenu(ev, [tokenItem, folderItem()]),
          },
          ic('dots', 15),
        ),
  ];
}
