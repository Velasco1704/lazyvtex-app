import type { EditorPrefs } from '../../features/editor/index.js';
import {
  DEFAULT_PREFS,
  FONT_MAX,
  FONT_MIN,
  editorPrefs,
  refocusEditor,
  resetEditorPrefs,
  samePrefs,
  setEditorPrefs,
} from '../../features/editor/index.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { closeModal, openModal, renderModal } from '../modal.js';
import { schedule } from '../scheduler.js';
import type { ModalOf } from '../state.js';
import { S } from '../state.js';
import { shortcutGroups } from './shortcut-list.js';

type Switch = 'wordWrap' | 'minimap' | 'lineNumbers';
const FONT_STEP = 1;
export function openSettings(): void {
  openModal({ type: 'settings' });
}
function redraw(): void {
  const top = document.querySelector('.setbody')?.scrollTop ?? 0;
  renderModal();
  const body = document.querySelector('.setbody');
  if (body) body.scrollTop = top;
}
function change(next: Partial<EditorPrefs>): void {
  setEditorPrefs(next);
  redraw();
}
function backToTheEditor(): boolean {
  if (S.tab === 'editor') {
    refocusEditor();
    schedule();
  }
  return true;
}
const about = (name: string, hint: string): HTMLSpanElement =>
  el('span', { class: 'grow' }, el('span', { class: 'setname' }, name), el('span', { class: 'sethint' }, hint));
function switchRow(prefs: EditorPrefs, key: Switch, name: string, hint: string): HTMLLabelElement {
  return el(
    'label',
    { class: 'setrow' },
    about(name, hint),
    el('input', {
      type: 'checkbox',
      checked: prefs[key],
      'data-fid': 'set:' + key,
      onchange: (ev: Event) => {
        if (ev.target instanceof HTMLInputElement) change({ [key]: ev.target.checked });
      },
    }),
  );
}
function sizeRow(prefs: EditorPrefs): HTMLDivElement {
  const step = (label: string, fid: string, by: number, icon: string): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': label,
        title: label,
        'data-fid': fid,
        disabled: by < 0 ? prefs.fontSize <= FONT_MIN : prefs.fontSize >= FONT_MAX,
        onclick: () => change({ fontSize: prefs.fontSize + by }),
      },
      ic(icon, 14),
    );
  return el(
    'div',
    { class: 'setrow' },
    about('Text size', 'The size of the code, from ' + FONT_MIN + ' to ' + FONT_MAX + ' px.'),
    step('Smaller text', 'set:smaller', -FONT_STEP, 'minus'),
    el('span', { class: 'setsize', 'aria-live': 'polite' }, prefs.fontSize + ' px'),
    step('Larger text', 'set:larger', FONT_STEP, 'plus'),
  );
}
function shortcutsView(): HTMLElement[] {
  return shortcutGroups(S.platform).map((group) =>
    el(
      'div',
      { class: 'keygroup' },
      el('h4', {}, group.title),
      group.items.map((item) =>
        el(
          'div',
          { class: 'keyrow' },
          el('span', { class: 'keyname grow' }, item.label),
          el(
            'span',
            { class: 'keys' },
            item.keys.map((keys, i) => [i ? el('span', { class: 'keyor' }, 'or') : null, el('kbd', {}, keys)]),
          ),
        ),
      ),
    ),
  );
}
export function settingsModal(m: ModalOf<'settings'>): HTMLDivElement {
  const prefs = editorPrefs();
  m.beforeClose = backToTheEditor;
  return el(
    'div',
    { class: 'dialog settings', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings' },
    el('h2', {}, 'Settings'),
    el(
      'div',
      { class: 'setbody' },
      el(
        'section',
        {},
        el(
          'div',
          { class: 'sethead' },
          el('h3', { class: 'grow' }, 'Editor'),
          el(
            'button',
            {
              class: 'btn sm',
              'data-fid': 'set:defaults',
              disabled: samePrefs(prefs, DEFAULT_PREFS),
              onclick: () => {
                resetEditorPrefs();
                redraw();
              },
            },
            'Restore the defaults',
          ),
        ),
        sizeRow(prefs),
        switchRow(prefs, 'wordWrap', 'Wrap long lines', 'A line that does not fit goes on in the next row.'),
        switchRow(prefs, 'minimap', 'Minimap', 'The small map of the file at the right of the code.'),
        switchRow(prefs, 'lineNumbers', 'Line numbers', 'The number of each line at the left of the code.'),
      ),
      el('section', {}, el('div', { class: 'sethead' }, el('h3', {}, 'Keyboard shortcuts')), shortcutsView()),
    ),
    el(
      'div',
      { class: 'dfoot' },
      el(
        'button',
        {
          class: 'btn solid',
          style: 'height:36px',
          'data-autofocus': '1',
          onclick: () => {
            closeModal();
            backToTheEditor();
          },
        },
        'Close',
      ),
    ),
  );
}
