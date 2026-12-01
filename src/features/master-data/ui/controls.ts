import { schedule } from '../../../app/scheduler.js';
import type { MdEntity, MdState } from '../../../app/state.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { access, accessText } from '../domain/schema.js';
import type { Access } from '../types.js';

export interface MdInputOptions {
  readonly mono?: boolean;
  readonly type?: string;
  readonly placeholder?: string;
  readonly label?: string;
  readonly readonly?: boolean;
  readonly enter?: () => unknown;
}
export type MdOption = string | readonly [value: string, text: string];
export const mdBusy = (text: Child): HTMLDivElement =>
  emptyBox(el('span', { class: 'row', style: 'justify-content:center' }, el('span', { class: 'spin' }), text));
export const mdError = (text: Child, retry?: (() => unknown) | null): HTMLDivElement =>
  el(
    'div',
    { class: 'hint red row', role: 'alert' },
    el('span', { class: 'grow' }, text),
    retry ? el('button', { class: 'btn sm', onclick: retry }, 'Try again') : null,
  );
export const mdLabel = (label: Child, node: Child, hint?: Child): HTMLLabelElement =>
  el(
    'label',
    { class: 'mdf' },
    el('span', { class: 'mdl' }, label),
    node,
    hint ? el('span', { class: 'tiny mute' }, hint) : null,
  );
export function mdInput(
  fid: string,
  value: unknown,
  set: (value: string) => void,
  o: MdInputOptions = {},
): HTMLInputElement {
  const enter = o.enter;
  return el('input', {
    class: 'mdin' + (o.mono ? ' mono' : ''),
    type: o.type || 'text',
    value: value == null ? '' : String(value),
    placeholder: o.placeholder || '',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    'data-fid': fid,
    'aria-label': o.label || null,
    readonly: !!o.readonly,
    oninput: (ev: Event) => {
      if (ev.target instanceof HTMLInputElement) set(ev.target.value);
    },
    onkeydown: enter
      ? (ev: KeyboardEvent) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            enter();
          }
        }
      : undefined,
  });
}
export function mdArea(
  fid: string,
  text: string | null | undefined,
  set: (value: string) => void,
  rows = 10,
  label?: string,
): HTMLTextAreaElement {
  const n = el('textarea', {
    class: 'mdarea',
    rows: String(rows),
    spellcheck: 'false',
    autocapitalize: 'off',
    'data-fid': fid,
    'data-scroll': fid,
    'aria-label': label || null,
    oninput: (ev: Event) => {
      if (ev.target instanceof HTMLTextAreaElement) set(ev.target.value);
    },
  });
  n.value = text || '';
  return n;
}
export function mdSelect(
  fid: string,
  value: string,
  options: readonly MdOption[],
  set: (value: string) => void,
  label?: string,
): HTMLSelectElement {
  return el(
    'select',
    {
      class: 'mdin',
      'data-fid': fid,
      'aria-label': label || null,
      onchange: (ev: Event) => {
        if (ev.target instanceof HTMLSelectElement) set(ev.target.value);
        schedule();
      },
    },
    options.map((o) => {
      const [v, text] = typeof o === 'string' ? [o, o] : o;
      return el('option', { value: v, selected: v === value }, text);
    }),
  );
}
export const mdCheck = (label: Child, on: boolean, set: (on: boolean) => void): HTMLLabelElement =>
  el(
    'label',
    { class: 'mdcheck' },
    el('input', {
      type: 'checkbox',
      checked: !!on,
      onchange: (ev: Event) => {
        if (ev.target instanceof HTMLInputElement) set(ev.target.checked);
        schedule();
      },
    }),
    el('span', {}, label),
  );
export const mdAccess = (md: MdState, ent: MdEntity): Access => {
  const es = md.e[ent.acronym];
  return access(ent, (es && es.schemas) || null);
};
export function mdLock(a: Access, size = 12): HTMLSpanElement {
  const t = accessText(a);
  if (a.level === 'unknown')
    return el('span', { class: 'mdlock unknown', title: t.label + '. ' + t.lines.join(' '), 'aria-label': t.label });
  return el(
    'span',
    {
      class: 'mdlock ' + a.level + (a.legacy && a.level === 'closed' ? ' legacy' : ''),
      title: t.label + '. ' + t.lines.join(' '),
      role: 'img',
      'aria-label': t.label,
    },
    ic(a.level === 'closed' ? 'lock' : 'unlock', size),
  );
}
