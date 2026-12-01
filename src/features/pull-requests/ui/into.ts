import type { ModalOf } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';
import { textField } from '../../../ui/field.js';
import { ic } from '../../../ui/icons.js';
import { chooseBase, closeBases, filterBases, openBases, pointBase, shownBases } from '../service.js';

const LIST_ID = 'prd-bases';
const optionId = (n: number): string => 'prd-base-' + n;

function filterKeys(m: ModalOf<'pullRequest'>, shown: readonly string[]): (ev: KeyboardEvent) => void {
  return (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      pointBase(m, ev.key === 'ArrowDown' ? 1 : -1);
      queueMicrotask(() => document.getElementById(optionId(m.pointed))?.scrollIntoView?.({ block: 'nearest' }));
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const name = shown[m.pointed];
      if (name !== undefined) chooseBase(m, name);
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      closeBases(m);
    }
  };
}
function row(m: ModalOf<'pullRequest'>, name: string, n: number): HTMLLIElement {
  const chosen = name === m.base;
  return el(
    'li',
    {
      id: optionId(n),
      role: 'option',
      class: n === m.pointed ? 'on' : '',
      'aria-selected': String(chosen),
      title: name,
      onmousedown: (ev: MouseEvent) => ev.preventDefault(),
      onclick: () => chooseBase(m, name),
    },
    el('span', { class: 'prd-tick' }, chosen ? ic('check', 13) : null),
    el('span', { class: 'ell' }, name),
    name === m.defaultBase ? el('span', { class: 'prd-default' }, 'default') : null,
  );
}
function popover(m: ModalOf<'pullRequest'>): HTMLDivElement {
  const shown = shownBases(m),
    loading = m.branches === null,
    pointed = shown.length ? optionId(Math.min(m.pointed, shown.length - 1)) : null;
  return el(
    'div',
    { class: 'prd-pop', role: 'dialog', 'aria-label': 'Choose the branch it goes into' },
    textField({
      fid: 'pr:base-q',
      name: 'Filter branches',
      value: m.query,
      placeholder: 'Filter branches',
      icon: 'search',
      size: 'sm',
      class: 'prd-filter',
      attrs: {
        spellcheck: 'false',
        autocapitalize: 'off',
        autocomplete: 'off',
        role: 'combobox',
        'aria-expanded': 'true',
        'aria-controls': LIST_ID,
        'aria-activedescendant': pointed,
      },
      oninput: (value) => filterBases(m, value),
      onkeydown: filterKeys(m, shown),
    }),
    loading
      ? el('p', { class: 'prd-pop-note', role: 'status' }, el('span', { class: 'spin' }), 'Reading the branches…')
      : shown.length
        ? el(
            'ul',
            { class: 'prd-bases', id: LIST_ID, role: 'listbox', 'aria-label': 'Branches of origin' },
            shown.map((name, n) => row(m, name, n)),
          )
        : el(
            'p',
            { class: 'prd-pop-note', role: 'status' },
            m.branches && m.branches.length ? 'No branch matches' : 'This clone knows no branch of origin',
          ),
  );
}
export function intoPicker(m: ModalOf<'pullRequest'>, problem: string | null): HTMLDivElement {
  return el(
    'div',
    {
      class: 'fld prd-into',
      'data-size': 'md',
      'data-invalid': problem ? '1' : null,
      'data-open': m.picking ? '1' : null,
    },
    el('div', { class: 'fld-head' }, el('label', { class: 'fld-label', for: 'fld-pr-base' }, 'Into')),
    el(
      'div',
      { class: 'prd-anchor' },
      el(
        'button',
        {
          type: 'button',
          id: 'fld-pr-base',
          class: 'prd-pick',
          'data-fid': 'pr:base',
          'aria-haspopup': 'listbox',
          'aria-expanded': String(m.picking),
          'aria-invalid': problem ? 'true' : null,
          'aria-describedby': problem ? 'fld-pr-base-msg' : null,
          title: m.base || null,
          onclick: () => (m.picking ? closeBases(m) : openBases(m)),
          onkeydown: (ev: KeyboardEvent) => {
            if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
            ev.preventDefault();
            openBases(m);
          },
        },
        ic('branch', 12),
        el(
          'span',
          { class: 'ell grow' + (m.base ? '' : ' prd-placeholder') },
          m.base || (m.loading ? 'Reading the default branch…' : 'Choose a branch'),
        ),
        ic('chev', 13),
      ),
      m.picking ? popover(m) : null,
    ),
    problem
      ? el(
          'div',
          { class: 'fld-foot' },
          el('p', { class: 'fld-msg', id: 'fld-pr-base-msg', 'aria-live': 'polite' }, problem),
        )
      : null,
  );
}
