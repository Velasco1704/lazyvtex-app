import { schedule } from '../../../app/scheduler.js';
import type { MdDocState, MdSchemaEntry } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';
import { docFieldParse, docFieldText, docFields, docParts } from '../domain/documents.js';
import { must } from '../domain/json.js';
import type { DocField, DocParts } from '../types.js';
import type { MdOption } from './controls.js';
import { mdArea, mdSelect } from './controls.js';

export function mdDocForm(d: MdDocState, sc: MdSchemaEntry | null): HTMLDivElement {
  const fields = docFields(must(sc).schema),
    v = d.value,
    parts: DocParts = d.isNew ? { system: [], extra: [] } : docParts(must(sc).schema, d.orig);
  const put = (f: DocField, val: unknown): void => {
    if (val === undefined) delete v[f.name];
    else v[f.name] = val;
  };
  const row = (f: DocField): HTMLDivElement => {
    const fid = 'mdd:' + f.name,
      has = f.name in v,
      cur = v[f.name],
      isNull = has && cur === null,
      label = f.label || f.name;
    const err = el('span', { class: 'mdferr', role: 'alert' }, d.bad[fid] || '');
    const take = (text: string): void => {
      const r = docFieldParse(f, text);
      if (r.error) d.bad[fid] = r.error;
      else {
        delete d.bad[fid];
        put(f, r.empty ? undefined : r.value);
      }
      err.textContent = d.bad[fid] || '';
    };
    const shown = fid in d.drafts ? d.drafts[fid] : isNull ? '' : docFieldText(f, cur);
    let input: HTMLElement;
    if (f.kind === 'boolean')
      input = el(
        'div',
        { class: 'seg mdtri', role: 'group', 'aria-label': label },
        (
          [
            ['True', true],
            ['False', false],
            ['Not set', undefined],
          ] as const
        ).map(([text, val]) => {
          const on = val === undefined ? !has || isNull : cur === val;
          return el(
            'button',
            {
              class: on ? 'on' : '',
              'aria-pressed': on ? 'true' : 'false',
              onclick: () => {
                put(f, val);
                schedule();
              },
            },
            text,
          );
        }),
      );
    else if (f.kind === 'enum') {
      const choices: MdOption[] = [
        ['', 'not set'],
        ...must(f.options).map((o): MdOption => [JSON.stringify(o), String(o)]),
      ];
      input = mdSelect(
        fid,
        has && !isNull ? JSON.stringify(cur) : '',
        choices,
        (s) => put(f, s === '' ? undefined : JSON.parse(s)),
        label,
      );
    } else if (f.kind === 'json' || f.kind === 'long')
      input = mdArea(
        fid,
        shown,
        (t) => {
          d.drafts[fid] = t;
          take(t);
        },
        f.kind === 'long' ? 4 : 3,
        label,
      );
    else
      input = el('input', {
        class: 'mdin' + (f.kind === 'text' ? '' : ' mono'),
        type: 'text',
        value: shown,
        placeholder: isNull ? 'null' : f.placeholder,
        spellcheck: 'false',
        autocapitalize: 'off',
        autocomplete: 'off',
        'data-fid': fid,
        'aria-label': label,
        oninput: (ev: Event) => {
          if (!(ev.target instanceof HTMLInputElement)) return;
          d.drafts[fid] = ev.target.value;
          take(ev.target.value);
        },
        onblur: (ev: FocusEvent) => {
          if (ev.target instanceof HTMLInputElement && ev.target.isConnected && !d.bad[fid]) delete d.drafts[fid];
        },
      });
    const clear = (): void => {
      delete d.drafts[fid];
      delete d.bad[fid];
    };
    return el(
      'div',
      { class: 'mddrow', 'data-field': f.name },
      el(
        'div',
        { class: 'col', style: 'gap:2px;min-width:0' },
        el(
          'span',
          { class: 'row', style: 'gap:6px;min-width:0' },
          el('code', { class: 'white ell' }, f.name),
          f.required ? el('span', { class: 'mdreq' }, 'required') : null,
        ),
        el(
          'span',
          { class: 'tiny mute ell', title: f.type },
          (f.label && f.label !== f.name ? f.label + ' · ' : '') + f.type,
        ),
      ),
      el(
        'div',
        { class: 'col', style: 'gap:4px;min-width:0' },
        input,
        f.kind === 'json'
          ? el(
              'span',
              { class: 'tiny mute' },
              f.base === 'array'
                ? 'A JSON list, for example ["a", "b"]'
                : f.base === 'object'
                  ? 'A JSON object, for example {"key": "value"}'
                  : 'Any JSON value',
            )
          : null,
        f.description ? el('span', { class: 'tiny mute' }, f.description) : null,
        err,
      ),
      el(
        'div',
        { class: 'row', style: 'gap:4px' },
        f.format === 'date-time'
          ? el(
              'button',
              {
                class: 'chipbtn',
                title: 'Fill in the current date and time',
                onclick: () => {
                  clear();
                  put(f, new Date().toISOString());
                  schedule();
                },
              },
              'now',
            )
          : null,
        !d.isNew || f.nullable
          ? el(
              'button',
              {
                class: 'chipbtn' + (isNull ? ' on' : ''),
                'aria-pressed': isNull ? 'true' : 'false',
                'aria-label': 'Send null for ' + f.name,
                title: 'Send null, which empties this field',
                onclick: () => {
                  clear();
                  put(f, isNull ? undefined : null);
                  schedule();
                },
              },
              'null',
            )
          : null,
      ),
    );
  };
  return el(
    'div',
    { class: 'mddocform' },
    fields.map(row),
    parts.system.length
      ? el(
          'div',
          { class: 'mdsys' },
          parts.system.map(([k, val]) =>
            el(
              'span',
              { class: 'mdflag', title: k + ': ' + val },
              k + ' ',
              el('b', {}, val.length > 36 ? val.slice(0, 36) + '…' : val),
            ),
          ),
        )
      : null,
    parts.extra.length
      ? el(
          'p',
          { class: 'tiny mute', style: 'margin:8px 0 0' },
          (parts.extra.length === 1 ? 'One field is' : parts.extra.length + ' fields are') +
            ' not in this schema (' +
            parts.extra.join(', ') +
            '). Edit them in JSON.',
        )
      : null,
  );
}
