import { gitFilesView, gitStatus, rpanelGit, rpanelHistory } from '../../features/git/index.js';
import type { Child } from '../../ui/dom.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { saveConfig } from '../config.js';
import { schedule } from '../scheduler.js';
import { selProject } from '../selectors.js';
import type { Env } from '../state.js';
import { S } from '../state.js';

const RP_TABS = [
  ['files', 'Explorer', 'file'],
  ['git', 'Source control', 'branch'],
  ['history', 'History', 'history'],
] as const;
export function toggleRightPanel(): void {
  S.config.rpanel = S.config.rpanel ? null : 'git';
  saveConfig();
  schedule();
}
export function rpanelView(env: Env): Child[] {
  const tab = S.config.rpanel,
    p = selProject(env),
    label = (RP_TABS.find((x) => x[0] === tab) || RP_TABS[1])[1];
  const head = el(
    'div',
    { class: 'rphead', role: 'tablist', 'aria-label': 'Side panel' },
    RP_TABS.map(([id, name, icon]) =>
      el(
        'button',
        {
          class: 'rptab' + (tab === id ? ' on' : ''),
          role: 'tab',
          'aria-selected': tab === id ? 'true' : 'false',
          'aria-label': name,
          'data-tip': name,
          onclick: () => {
            S.config.rpanel = id;
            saveConfig();
            schedule();
          },
        },
        ic(icon, 15),
      ),
    ),
    el('span', { class: 'grow' }),
    el(
      'button',
      {
        class: 'iconbtn xs',
        'aria-label': 'Hide the side panel',
        'data-tip': 'Hide the side panel',
        onclick: () => {
          S.config.rpanel = null;
          saveConfig();
          schedule();
        },
      },
      ic('close', 12),
    ),
  );
  const title = el(
    'div',
    { class: 'rptitle' },
    el('span', {}, label),
    p ? el('span', { class: 'mono ell' }, p.name) : null,
  );
  if (!p) return [head, title, el('p', { class: 'tiny mute rpbody' }, 'Choose a folder with apps first.')];
  const st = gitStatus(env, p);
  const body =
    st === undefined
      ? el('p', { class: 'row tiny mute' }, el('span', { class: 'spin' }), 'Reading git…')
      : !st.ok
        ? el('p', { class: 'tiny mute' }, p.name + ' is not in a git repository.')
        : tab === 'files'
          ? gitFilesView(env, p, st)
          : tab === 'history'
            ? rpanelHistory(env, p, st)
            : rpanelGit(env, p, st);
  return [head, title, el('div', { class: 'rpbody', 'data-scroll': 'rpanel' }, body)];
}
