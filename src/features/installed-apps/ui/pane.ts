import { APPS, F, PROMPT_NOTE, act, actionLine, runAction } from '../../../app/actions.js';
import { schedule } from '../../../app/scheduler.js';
import { loggedIn } from '../../../app/selectors.js';
import type { AppLists, Env, InstalledApp } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { copyText } from '../../../ui/clipboard.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox, section } from '../../../ui/widgets.js';
import { installedActions } from '../actions.js';

export function paneApps(env: Env): HTMLDivElement[] {
  const r = rt(env);
  if (!loggedIn(env)) return [emptyBox('Log in to see the apps of this workspace.')];
  const lists: AppLists = r.apps || { installed: [], edition: [], linked: [] },
    tab = r.appTab,
    q = r.appFilter.trim().toLowerCase();
  const list = lists[tab].filter((a) => !q || a.name.toLowerCase().includes(q));
  const install = act('Install app…', (v) => ['install', (v[0] ?? '').split(/\s+/), v[1]], {
    fields: [F.text('Apps', 'vendor.app@1.x (space separated)'), F.check('Skip route conflict check', '--force')],
    refresh: APPS,
  });
  const bar = el(
    'div',
    { class: 'row', style: 'flex-wrap:wrap' },
    el(
      'div',
      { class: 'seg', role: 'group', 'aria-label': 'Which apps' },
      (
        [
          ['installed', 'Installed'],
          ['edition', 'Edition'],
          ['linked', 'Linked'],
        ] as const
      ).map(([id, label]) =>
        el(
          'button',
          {
            class: tab === id ? 'on' : '',
            'aria-pressed': tab === id ? 'true' : 'false',
            onclick: () => {
              r.appTab = id;
              schedule();
            },
          },
          label + ' ' + lists[id].length,
        ),
      ),
    ),
    el(
      'label',
      { class: 'field grow', style: 'min-width:160px' },
      ic('search', 13),
      el('span', { class: 'sr' }, 'Filter apps'),
      el('input', {
        type: 'search',
        placeholder: 'Filter apps…',
        value: r.appFilter,
        'data-fid': 'appfilter',
        oninput: (ev) => {
          if (ev.target instanceof HTMLInputElement) r.appFilter = ev.target.value;
          schedule();
        },
      }),
    ),
    r.appsLoading ? el('span', { class: 'spin' }) : null,
    el('button', { class: 'btn primary', onclick: () => runAction(env, install) }, 'Install app…'),
  );
  const vendors = new Set(
    [r.session.account, ...(r.projects || []).map((x) => x.vendor)].filter((x): x is string => Boolean(x)),
  );
  const isOwn = (a: InstalledApp): boolean => vendors.has(a.name.split('.')[0] ?? '');
  const ownCount = list.filter(isOwn).length;
  const rows = list.map((a) =>
    el(
      'div',
      { class: 'wrow' + (isOwn(a) ? ' own' : '') },
      el(
        'code',
        { class: 'grow ell', style: 'font-size:12.5px' },
        isOwn(a)
          ? [el('span', { class: 'vend' }, a.name.split('.')[0] + '.'), a.name.slice(a.name.indexOf('.') + 1)]
          : a.name,
      ),
      el('code', { class: 'small mute', style: 'margin-right:8px' }, a.version),
      installedActions(env, tab, a).map((x) =>
        el('button', { class: 'btn sm ' + (x.danger ? 'danger' : 'solid'), onclick: () => runAction(env, x) }, x.label),
      ),
      el(
        'button',
        {
          class: 'btn sm',
          'aria-label': 'Copy ' + a.name + '@' + a.version,
          onclick: () => copyText(a.name + '@' + a.version),
        },
        'Copy',
      ),
    ),
  );
  const hint = {
    installed: 'Apps installed in this workspace.',
    edition: 'Apps that come with the edition of this account.',
    linked: 'Apps linked right now to this workspace.',
  }[tab];
  return [
    bar,
    r.appsError
      ? el('div', { class: 'hint red' }, r.appsError)
      : !r.apps
        ? emptyBox(
            el(
              'span',
              { class: 'row', style: 'justify-content:center' },
              el('span', { class: 'spin' }),
              'Loading apps…',
            ),
          )
        : list.length
          ? el(
              'div',
              {},
              el(
                'p',
                { class: 'small mute', style: 'margin-bottom:8px' },
                hint,
                ownCount
                  ? [
                      ' ',
                      el('span', { class: 'ownkey' }, ownCount + (ownCount === 1 ? ' is yours' : ' are yours')),
                      ' (vendor ' + [...vendors].join(', ') + ').',
                    ]
                  : null,
              ),
              el('div', { class: 'box' }, rows),
            )
          : emptyBox(q ? 'No app matches “' + r.appFilter + '”.' : 'Nothing here. ' + hint),
    section(
      'For every app',
      null,
      null,
      el(
        'div',
        { class: 'box' },
        actionLine(
          env,
          act('Update all apps…', () => ['update'], {
            warn: 'Updates every installed app to its latest minor or patch. ' + PROMPT_NOTE,
            refresh: APPS,
          }),
        ),
        actionLine(
          env,
          act('Unlink all apps…', () => ['unlink', '--all'], {
            warn: 'Unlinks every app linked to the current workspace.',
            refresh: APPS,
          }),
        ),
      ),
    ),
  ];
}
