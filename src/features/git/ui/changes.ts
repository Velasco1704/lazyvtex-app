import { openFile } from '../../../app/providers.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, GitFileChange, GitGlance, GitRepoStatus, Project } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { plural } from '../../../shared/text.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { commitFiles, discardFile, fileDiff, gitBusy } from '../service.js';
import { diffView } from './diff.js';
import { fileBadge, pathLabel } from './labels.js';

export function gitChanges(
  env: Env,
  p: Pick<Project, 'name'>,
  st: GitRepoStatus,
  g: GitGlance | null | undefined,
): Child[] {
  const r = rt(env),
    files = st.files,
    busy = gitBusy(env, st);
  const first = files[0];
  if (!first)
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'Nothing to commit'),
        el(
          'p',
          {},
          'Every file of ' +
            p.name +
            ' is the same as in the last commit.' +
            (g && g.ok && g.ahead ? ' ' + plural(g.ahead, 'commit') + ' still to push.' : ''),
        ),
      ),
    ];
  const offs = (r.gitOff ||= {}),
    off = (offs[st.root] ||= {}),
    picked = files.filter((f) => !off[f.path]),
    conflicts = files.filter((f) => f.kind === 'conflict').length;
  const sels = (r.gitSel ||= {});
  const sel = files.find((f) => f.path === sels[st.root]) || first,
    msgs = (r.gitMsg ||= {}),
    msg = msgs[st.root] || '';
  const select = (f: GitFileChange): void => {
    sels[st.root] = f.path;
    schedule();
  };
  const rows = files.map((f) => {
    const n = st.num[f.path],
      on = f === sel;
    return el(
      'div',
      { class: 'frow' + (on ? ' on' : '') },
      el('input', {
        type: 'checkbox',
        checked: !off[f.path],
        'aria-label': 'Include ' + f.path + ' in the commit',
        onchange: (ev: Event) => {
          if (ev.target instanceof HTMLInputElement) {
            if (ev.target.checked) delete off[f.path];
            else off[f.path] = true;
          }
          schedule();
        },
      }),
      el(
        'button',
        {
          class: 'fname',
          'aria-pressed': on ? 'true' : 'false',
          title: f.orig ? f.orig + ' → ' + f.path : f.path,
          onclick: () => select(f),
        },
        fileBadge(f),
        el('span', { class: 'ell' }, pathLabel(f.path)),
      ),
      n
        ? el(
            'span',
            { class: 'tiny nowrap' },
            el('span', { class: 'green' }, '+' + n[0]),
            ' ',
            el('span', { class: 'red' }, '−' + n[1]),
          )
        : null,
      el(
        'span',
        { class: 'acts' },
        f.kind !== 'deleted'
          ? el(
              'button',
              {
                class: 'iconbtn',
                style: 'width:26px;height:26px',
                title: 'Edit this file',
                'aria-label': 'Edit ' + f.path,
                onclick: () => void openFile(env, st.root, f.path),
              },
              ic('pen', 13),
            )
          : null,
        el(
          'button',
          {
            class: 'iconbtn',
            style: 'width:26px;height:26px',
            title: 'Discard these changes',
            'aria-label': 'Discard changes to ' + f.path,
            disabled: busy,
            onclick: () => discardFile(env, st, f),
          },
          ic('undo', 13),
        ),
      ),
    );
  });
  const allOn = picked.length === files.length;
  const left = el(
    'div',
    { class: 'gleft col', style: 'gap:10px' },
    el(
      'div',
      { class: 'box' },
      el(
        'div',
        { class: 'row', style: 'padding:6px 8px 4px 10px' },
        el(
          'span',
          { class: 'grow small mute' },
          plural(files.length, 'changed file') +
            (picked.length !== files.length ? ' · ' + picked.length + ' picked' : ''),
        ),
        el(
          'button',
          {
            class: 'btn sm',
            style: 'height:24px;border-color:transparent;color:var(--mute)',
            onclick: () => {
              offs[st.root] = allOn ? Object.fromEntries(files.map((f) => [f.path, true])) : {};
              schedule();
            },
          },
          allOn ? 'Pick none' : 'Pick all',
        ),
      ),
      rows,
    ),
    el(
      'div',
      { class: 'card', style: 'padding:12px' },
      el(
        'label',
        {},
        el('span', { class: 'sr' }, 'Commit message'),
        el(
          'textarea',
          {
            class: 'msg',
            rows: '2',
            placeholder: 'What did you change? The first line is the title.',
            'data-fid': 'commitmsg',
            spellcheck: 'true',
            oninput: (ev: Event) => {
              if (!(ev.target instanceof HTMLTextAreaElement)) return;
              const was = !!msg.trim(),
                now = !!ev.target.value.trim();
              msgs[st.root] = ev.target.value;
              if (was !== now) schedule();
            },
            onkeydown: (ev: KeyboardEvent) => {
              if (
                (ev.metaKey || ev.ctrlKey) &&
                ev.key === 'Enter' &&
                (msgs[st.root] || '').trim() &&
                picked.length &&
                !busy &&
                !conflicts
              ) {
                ev.preventDefault();
                commitFiles(env, p, st, picked, (msgs[st.root] || '').trim());
              }
            },
          },
          msg,
        ),
      ),
      el(
        'div',
        { class: 'row', style: 'margin-top:10px' },
        el(
          'span',
          { class: 'grow tiny mute' },
          conflicts
            ? el('span', { class: 'red' }, 'Fix the ' + plural(conflicts, 'conflict') + ' first.')
            : !picked.length
              ? 'Pick at least one file.'
              : !msg.trim()
                ? 'Write a message to commit.'
                : 'Only the picked files go in. Nothing is pushed.',
        ),
        el(
          'button',
          {
            class: 'btn primary',
            disabled: !picked.length || !msg.trim() || busy || conflicts > 0,
            onclick: () => commitFiles(env, p, st, picked, msg.trim()),
          },
          busy ? [el('span', { class: 'spin' }), 'Working…'] : 'Commit ' + plural(picked.length, 'file'),
        ),
      ),
    ),
  );
  const n = st.num[sel.path];
  const right = el(
    'div',
    { class: 'gright diff' },
    el(
      'div',
      { class: 'dhead' },
      fileBadge(sel),
      el(
        'code',
        { class: 'grow ell' },
        sel.orig ? [el('span', { class: 'mute' }, sel.orig + ' → ')] : null,
        pathLabel(sel.path),
      ),
      n
        ? el(
            'span',
            { class: 'small nowrap' },
            el('span', { class: 'green' }, '+' + n[0]),
            ' ',
            el('span', { class: 'red' }, '−' + n[1]),
          )
        : null,
      sel.kind !== 'deleted'
        ? el(
            'button',
            { class: 'btn sm', onclick: () => void openFile(env, st.root, sel.path) },
            ic('pen', 12),
            'Edit file',
          )
        : null,
    ),
    diffView(fileDiff(env, st, sel), sel.kind === 'deleted' ? 'The file was deleted.' : null),
  );
  return [el('div', { class: 'gcols' }, left, right)];
}
