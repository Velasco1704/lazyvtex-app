import { openFile } from '../../../app/providers.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, GitRepoStatus, Project } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { rankFiles } from '../../../shared/fuzzy.js';
import { plural } from '../../../shared/text.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { failed, gitFileList } from '../service.js';
import { openFinder } from './finder.js';
import { fileBadge, fileIcon, fileLabel } from './labels.js';
import { treeView } from './tree-view.js';

export function gitFilesView(env: Env, p: Pick<Project, 'name'>, st: GitRepoStatus): Child[] {
  const r = rt(env),
    all = gitFileList(env, st),
    q = (r.gitFind || '').trim();
  const changed = new Map(st.files.map((f) => [f.path, f]));
  const files = all === undefined || failed(all) ? [] : all;
  const base = q
    ? files
    : [...st.files.filter((f) => f.kind !== 'deleted').map((f) => f.path), ...files.filter((x) => !changed.has(x))];
  const found = rankFiles(base, q, (x) => x, 80),
    shown = found.list;
  const count =
    all === undefined
      ? ''
      : q
        ? found.total.toLocaleString('en-US') + ' of ' + files.length.toLocaleString('en-US')
        : plural(files.length, 'file');
  return [
    el(
      'div',
      { class: 'ffind' },
      el(
        'label',
        { class: 'field big' },
        ic('search', 15),
        el('span', { class: 'sr' }, 'Find a file'),
        el('input', {
          type: 'text',
          placeholder: 'Find a file of ' + p.name + ' by name or folder…',
          value: r.gitFind || '',
          'data-fid': 'gitfind',
          spellcheck: 'false',
          autocomplete: 'off',
          oninput: (ev: Event) => {
            if (ev.target instanceof HTMLInputElement) r.gitFind = ev.target.value;
            schedule();
          },
          onkeydown: (ev: KeyboardEvent) => {
            if (S.modal) return;
            const top = shown[0];
            if (ev.key === 'Enter' && top) {
              ev.preventDefault();
              if (ev.target instanceof HTMLElement) ev.target.blur();
              void openFile(env, st.root, top);
            } else if (ev.key === 'Escape' && r.gitFind) {
              ev.stopPropagation();
              r.gitFind = '';
              schedule();
            }
          },
        }),
        count ? el('span', { class: 'tiny mute nowrap' }, count) : null,
        r.gitFind
          ? el(
              'button',
              {
                class: 'iconbtn xs',
                'aria-label': 'Clear the search',
                title: 'Clear',
                onclick: (ev: MouseEvent) => {
                  ev.preventDefault();
                  r.gitFind = '';
                  schedule();
                },
              },
              ic('close', 12),
            )
          : el(
              'button',
              {
                class: 'kbdbtn',
                title: 'Find a file of any app of this environment, from anywhere',
                onclick: (ev: MouseEvent) => {
                  ev.preventDefault();
                  openFinder();
                },
              },
              el('kbd', {}, S.platform === 'darwin' ? '⌘P' : 'Ctrl P'),
            ),
      ),
      all === undefined
        ? emptyBox(
            el(
              'span',
              { class: 'row', style: 'justify-content:center' },
              el('span', { class: 'spin' }),
              'Listing the files…',
            ),
          )
        : !shown.length
          ? emptyBox(q ? 'No file matches “' + q + '”.' : 'No files here.')
          : !q
            ? treeView(env, p, st, files, changed)
            : el(
                'div',
                { class: 'box' },
                shown.map((x) => {
                  const c = changed.get(x);
                  return el(
                    'button',
                    {
                      class: 'line',
                      style: 'min-height:34px',
                      onclick: (ev: MouseEvent) => void openFile(env, st.root, x, { preview: ev.detail < 2 }),
                    },
                    fileIcon(x.slice(x.lastIndexOf('/') + 1)),
                    el(
                      'code',
                      { class: 'lab ell grow', style: 'font-size:12px;font-weight:400' },
                      fileLabel(x, found.terms),
                    ),
                    c ? fileBadge(c) : el('span', { class: 'topen' }, 'Open'),
                  );
                }),
                found.total > shown.length
                  ? el(
                      'div',
                      { class: 'wcap' },
                      'Showing 80 of ' + found.total.toLocaleString('en-US') + ' · type to narrow it down',
                    )
                  : null,
              ),
    ),
  ];
}
