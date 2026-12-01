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
import { accountsSection } from '../../features/pull-requests/index.js';
import type { GhosttyReport, TerminalLook } from '../../features/terminal/index.js';
import {
  DEFAULT_LOOK,
  TERM_SIZE_MAX,
  TERM_SIZE_MIN,
  ghosttyHint,
  ghosttyLook,
  inherits,
  resetTerminalLook,
  sameLook,
  setTerminalLook,
  terminalFonts,
  terminalLook,
} from '../../features/terminal/index.js';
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
      class: 'switch',
      role: 'switch',
      checked: prefs[key],
      'data-fid': 'set:' + key,
      onchange: (ev: Event) => {
        if (ev.target instanceof HTMLInputElement) change({ [key]: ev.target.checked });
      },
    }),
  );
}
interface SizeRow {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly hint: string;
  readonly what: string;
  readonly fid: string;
  readonly set: (value: number) => void;
  readonly locked?: string;
}
function sizeRow(row: SizeRow): HTMLDivElement {
  const step = (label: string, fid: string, by: number, icon: string): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': label,
        title: label,
        'data-fid': fid,
        disabled: !!row.locked || (by < 0 ? row.value <= row.min : row.value >= row.max),
        onclick: () => row.set(row.value + by),
      },
      ic(icon, 14),
    );
  return el(
    'div',
    { class: 'setrow' },
    about('Text size', row.locked ?? row.hint + ', from ' + row.min + ' to ' + row.max + ' px.'),
    step('Smaller ' + row.what, row.fid + 'smaller', -FONT_STEP, 'minus'),
    el('span', { class: 'setsize', 'aria-live': 'polite' }, row.value + ' px'),
    step('Larger ' + row.what, row.fid + 'larger', FONT_STEP, 'plus'),
  );
}
const editorSize = (prefs: EditorPrefs): HTMLDivElement =>
  sizeRow({
    value: prefs.fontSize,
    min: FONT_MIN,
    max: FONT_MAX,
    hint: 'The size of the code',
    what: 'text',
    fid: 'set:',
    set: (fontSize) => change({ fontSize }),
  });
function changeLook(next: Partial<TerminalLook>): void {
  setTerminalLook(next);
  redraw();
}
const FROM_GHOSTTY = 'Comes from your Ghostty configuration while its look is on.';
function redrawSettings(): void {
  if (S.modal && S.modal.type === 'settings') redraw();
}
function ghosttyRow(look: TerminalLook, found: GhosttyReport): HTMLLabelElement {
  return el(
    'label',
    { class: 'setrow' },
    about('Use the look of my Ghostty', ghosttyHint(look, found)),
    el('input', {
      type: 'checkbox',
      class: 'switch',
      role: 'switch',
      checked: inherits(look, found),
      disabled: !found.found,
      'data-fid': 'set:term-ghostty',
      onchange: (ev: Event) => {
        if (ev.target instanceof HTMLInputElement) changeLook({ inherit: ev.target.checked });
      },
    }),
  );
}
function fontOptions(look: TerminalLook, found: GhosttyReport, locked: boolean): HTMLOptionElement[] {
  if (locked) return [el('option', { value: found.font, selected: true }, found.font || 'Default')];
  return [
    el('option', { value: '', selected: !look.font }, 'Default'),
    ...terminalFonts(redrawSettings).map((name) => el('option', { value: name, selected: name === look.font }, name)),
  ];
}
function fontRow(look: TerminalLook, found: GhosttyReport, locked: boolean): HTMLDivElement {
  return el(
    'div',
    { class: 'setrow' },
    about(
      'Font',
      locked ? FROM_GHOSTTY : 'The typeface of every terminal. Default is the one the terminal ships with.',
    ),
    el(
      'select',
      {
        class: 'setselect',
        'aria-label': 'Terminal font',
        'data-fid': 'set:term-font',
        disabled: locked,
        onchange: (ev: Event) => {
          if (ev.target instanceof HTMLSelectElement) changeLook({ font: ev.target.value });
        },
      },
      fontOptions(look, found, locked),
    ),
  );
}
function terminalSection(): HTMLElement {
  const look = terminalLook();
  const found = ghosttyLook(redrawSettings);
  const locked = inherits(look, found);
  return el(
    'section',
    {},
    el(
      'div',
      { class: 'sethead' },
      el('h3', { class: 'grow' }, 'Terminal'),
      el(
        'button',
        {
          class: 'btn sm',
          'data-fid': 'set:term-defaults',
          disabled: sameLook(look, DEFAULT_LOOK),
          onclick: () => {
            resetTerminalLook();
            redraw();
          },
        },
        'Restore the defaults',
      ),
    ),
    ghosttyRow(look, found),
    fontRow(look, found, locked),
    sizeRow({
      value: locked && found.fontSize ? found.fontSize : look.fontSize,
      min: TERM_SIZE_MIN,
      max: TERM_SIZE_MAX,
      hint: 'The size of the text in every terminal',
      what: 'terminal text',
      fid: 'set:term-',
      set: (fontSize) => changeLook({ fontSize }),
      ...(locked ? { locked: FROM_GHOSTTY } : {}),
    }),
    el(
      'label',
      { class: 'setrow' },
      about(
        'Thicker text',
        locked ? FROM_GHOSTTY : 'Draws the letters a little bolder, easier to read on a dark background.',
      ),
      el('input', {
        type: 'checkbox',
        class: 'switch',
        role: 'switch',
        checked: look.thicker,
        disabled: locked,
        'data-fid': 'set:term-thicker',
        onchange: (ev: Event) => {
          if (ev.target instanceof HTMLInputElement) changeLook({ thicker: ev.target.checked });
        },
      }),
    ),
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
        editorSize(prefs),
        switchRow(prefs, 'wordWrap', 'Wrap long lines', 'A line that does not fit goes on in the next row.'),
        switchRow(prefs, 'minimap', 'Minimap', 'The small map of the file at the right of the code.'),
        switchRow(prefs, 'lineNumbers', 'Line numbers', 'The number of each line at the left of the code.'),
      ),
      terminalSection(),
      accountsSection(),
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
