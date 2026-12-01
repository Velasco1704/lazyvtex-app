import { schedule } from '../../../app/scheduler.js';
import type { Env, MdDocMode, MdDocState, MdEntityState } from '../../../app/state.js';
import { parseJson } from '../../../shared/json.js';
import { copyText } from '../../../ui/clipboard.js';
import { mdCode } from '../../../ui/code-editor.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { mdDeleteDoc, mdDocStart, mdOpenDoc, mdSaveDoc, mdSearch } from '../documents.js';
import { MD_PAGE } from '../domain/api.js';
import { cell, columns, docFields, docSkeleton, fieldsFor, readDoc } from '../domain/documents.js';
import { failed, jsonCheck, mdJsonProblem, must, pretty } from '../domain/json.js';
import { mdSchema } from '../state.js';
import { mdBusy, mdError, mdInput, mdLabel } from './controls.js';
import { mdDocForm } from './doc-form.js';

export function mdDocsView(env: Env, acr: string, es: MdEntityState): HTMLDivElement {
  const sc = mdSchema(es),
    res = es.res,
    q = es.q;
  if (!res && !es.resBusy) mdSearch(env, acr);
  const go = (): Promise<void> => mdSearch(env, acr, 0);
  const bar = el(
    'div',
    { class: 'mdquery' },
    mdLabel(
      'Filter',
      mdInput(
        'mdwhere',
        q.where,
        (v) => {
          q.where = v;
        },
        { mono: true, placeholder: 'approved=true AND rating>3', enter: go },
      ),
    ),
    mdLabel(
      'Fields',
      mdInput(
        'mdfields',
        q.fields,
        (v) => {
          q.fields = v;
        },
        { mono: true, placeholder: fieldsFor(sc && sc.schema, ''), enter: go },
      ),
    ),
    mdLabel(
      'Sort',
      mdInput(
        'mdsort',
        q.sort,
        (v) => {
          q.sort = v;
        },
        { mono: true, placeholder: 'createdIn DESC', enter: go },
      ),
    ),
    el(
      'div',
      { class: 'row', style: 'gap:6px;align-self:flex-end' },
      el(
        'button',
        { class: 'btn primary', disabled: es.resBusy, onclick: go },
        es.resBusy ? el('span', { class: 'spin' }) : ic('search', 13),
        'Search',
      ),
      el(
        'button',
        {
          class: 'btn',
          onclick: () => {
            mdDocStart(es, sc, null, docSkeleton(sc && sc.schema), true);
            schedule();
          },
        },
        ic('plus', 13),
        'New document',
      ),
    ),
  );
  let table: HTMLDivElement | null = null;
  if (res && res.err) table = mdError(res.err, () => mdSearch(env, acr));
  else if (!res) table = mdBusy('Searching…');
  else if (!res.rows.length)
    table = emptyBox(
      q.where.trim()
        ? 'No document matches this filter.'
        : res.total
          ? 'VTEX counts ' +
            res.total +
            ' documents in this entity, but this search returned none' +
            (sc ? ' for the schema ' + sc.name : '') +
            '. Try other fields or another schema.'
          : 'This entity has no documents' + (sc ? ' for the schema ' + sc.name : '') + '.',
    );
  else {
    const cols = columns(res.rows),
      last = res.from + res.rows.length,
      more = res.total == null ? res.rows.length === MD_PAGE : last < res.total;
    table = el(
      'div',
      { class: 'col', style: 'gap:8px' },
      el(
        'div',
        { class: 'mdtablewrap', 'data-scroll': 'mdtable' },
        el(
          'table',
          { class: 'mdtable' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              cols.map((c) => el('th', {}, c)),
            ),
          ),
          el(
            'tbody',
            {},
            res.rows.map((d) => {
              const id = d && d.id != null ? String(d.id) : null,
                on = !!(es.doc && id && es.doc.id === id);
              return el(
                'tr',
                {
                  class: (on ? 'mdon' : '') + (id ? ' mdrow' : ''),
                  tabindex: id ? '0' : null,
                  'aria-selected': on ? 'true' : 'false',
                  onclick: id ? () => mdOpenDoc(env, acr, id) : null,
                  onkeydown: id
                    ? (ev: KeyboardEvent) => {
                        if (ev.key === 'Enter') mdOpenDoc(env, acr, id);
                      }
                    : null,
                },
                cols.map((c) => el('td', { title: cell(d[c]).slice(0, 400) }, cell(d[c]))),
              );
            }),
          ),
        ),
      ),
      el(
        'div',
        { class: 'row tiny mute', style: 'gap:8px' },
        el(
          'span',
          { class: 'grow' },
          res.from +
            1 +
            '–' +
            last +
            (res.total != null ? ' of ' + res.total : '') +
            (res.time ? ' · ' + Math.round(res.time * 1000) + ' ms' : ''),
        ),
        el(
          'button',
          { class: 'btn sm', disabled: q.page === 0 || es.resBusy, onclick: () => mdSearch(env, acr, q.page - 1) },
          ic('left', 12),
          'Previous',
        ),
        el(
          'button',
          { class: 'btn sm', disabled: !more || es.resBusy, onclick: () => mdSearch(env, acr, q.page + 1) },
          'Next',
          ic('right', 12),
        ),
      ),
    );
  }
  return el('div', { class: 'col', style: 'gap:12px' }, bar, table, es.doc ? mdDocView(env, acr, es) : null);
}
const mdDocText = (d: MdDocState): string => (d.mode === 'form' ? pretty(d.value) : d.text);
function mdDocMode(es: MdEntityState, mode: MdDocMode): void {
  const d = must(es.doc);
  if (mode === d.mode) return;
  if (mode === 'json') {
    d.text = pretty(d.value);
    d.err = null;
    d.mode = 'json';
  } else {
    const bad = jsonCheck(d.text);
    if (bad) {
      d.err = 'Fix the JSON before going back to the form. ' + mdJsonProblem(bad) + '.';
      schedule();
      return;
    }
    const p = readDoc(d.text);
    if (failed(p)) {
      d.err = p.error + '.';
      schedule();
      return;
    }
    d.value = p.value;
    d.err = null;
    d.drafts = {};
    d.bad = {};
    d.mode = 'form';
  }
  es.docMode = d.mode;
  schedule();
}
function mdDocView(env: Env, acr: string, es: MdEntityState): HTMLDivElement {
  const d = must(es.doc),
    sc = mdSchema(es),
    ready = !d.busy && (d.isNew || d.orig),
    hasForm = ready && docFields(sc && sc.schema).length > 0;
  const head = el(
    'div',
    { class: 'row', style: 'gap:8px' },
    el('h3', { class: 'grow ell' }, d.isNew ? 'New document' : 'Document ', d.isNew ? null : el('code', {}, d.id)),
    hasForm
      ? el(
          'div',
          { class: 'seg', role: 'group', 'aria-label': 'How to edit the document' },
          (
            [
              ['form', 'Form'],
              ['json', 'JSON'],
            ] as const
          ).map(([id, label]) =>
            el(
              'button',
              {
                class: d.mode === id ? 'on' : '',
                'aria-pressed': d.mode === id ? 'true' : 'false',
                onclick: () => mdDocMode(es, id),
              },
              label,
            ),
          ),
        )
      : null,
    !ready
      ? null
      : el(
          'button',
          { class: 'btn sm', onclick: () => copyText(mdDocText(d), 'Document copied') },
          ic('copy', 12),
          'Copy',
        ),
    d.isNew || !ready
      ? null
      : el('button', { class: 'btn sm danger', onclick: () => mdDeleteDoc(env, acr, d.id) }, ic('trash', 12), 'Delete'),
    el(
      'button',
      {
        class: 'iconbtn xs',
        'aria-label': 'Close the document',
        onclick: () => {
          es.doc = null;
          schedule();
        },
      },
      ic('close', 12),
    ),
  );
  if (d.busy) return el('div', { class: 'mdcard' }, head, mdBusy('Reading the document…'));
  if (!d.isNew && !d.orig)
    return el(
      'div',
      { class: 'mdcard' },
      head,
      mdError(d.err || 'Could not read the document', () => mdOpenDoc(env, acr, d.id)),
    );
  if (d.mode === 'form' && !sc) {
    d.text = pretty(d.value);
    d.mode = 'json';
  }
  let body: Child;
  if (d.mode === 'form') body = mdDocForm(d, sc);
  else {
    const status = el('span', { class: 'small grow', role: 'status' }),
      pos = el('span', { class: 'tiny mute nowrap' }),
      jump = el('button', { class: 'btn sm', style: 'display:none' });
    const format = el(
      'button',
      {
        class: 'btn sm',
        onclick: () => {
          const r = parseJson(d.text);
          if (r.ok) {
            d.text = pretty(r.value);
            schedule();
          }
        },
      },
      'Format',
    );
    let at = 0;
    const code = mdCode(
      'mddoc',
      d.text,
      (t) => {
        d.text = t;
      },
      {
        label: d.isNew ? 'New document as JSON' : 'Document as JSON',
        check: jsonCheck,
        caret: (l, c) => {
          pos.textContent = 'Ln ' + l + ', Col ' + c;
        },
        status: (bad, text) => {
          const p = bad ? null : readDoc(text),
            wrong = bad ? mdJsonProblem(bad) : must(p).error || null;
          status.className = 'small grow ' + (wrong ? 'red' : 'green');
          status.textContent = wrong || 'Valid JSON · ' + Object.keys(must(must(p).value)).length + ' fields';
          format.disabled = !!bad;
          jump.style.display = bad ? '' : 'none';
          if (bad) {
            at = bad.index;
            jump.textContent = 'Go to line ' + bad.line;
          }
        },
      },
    );
    jump.addEventListener('click', () => code.goTo(at));
    body = [code, el('div', { class: 'row', style: 'gap:10px' }, status, jump, pos, format)];
  }
  return el(
    'div',
    { class: 'mdcard mddoc' },
    head,
    !hasForm && !sc
      ? el('p', { class: 'tiny mute' }, 'This entity has no schema, so there is no form: write the document as JSON.')
      : null,
    body,
    d.err ? el('p', { class: 'small red', role: 'alert' }, d.err) : null,
    el(
      'div',
      { class: 'row', style: 'gap:8px' },
      el(
        'span',
        { class: 'tiny mute grow' },
        d.isNew
          ? 'Saved with POST after you confirm' + (sc ? ', checked against the schema ' + sc.name + '.' : '.')
          : 'Only the fields you changed are sent (PATCH), after you confirm.',
      ),
      el(
        'button',
        { class: 'btn primary', onclick: () => mdSaveDoc(env, acr) },
        d.isNew ? 'Create document…' : 'Save changes…',
      ),
    ),
  );
}
