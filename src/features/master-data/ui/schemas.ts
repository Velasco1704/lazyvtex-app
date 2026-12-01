import { schedule } from '../../../app/scheduler.js';
import type { Env, MdEdit, MdEntityState, MdSchema, MdState } from '../../../app/state.js';
import { copyText } from '../../../ui/clipboard.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { clone, must, pretty } from '../domain/json.js';
import { STARTERS, schemaRows, schemaStats } from '../domain/schema.js';
import { mdEditClose, mdLeaveCreate, mdNewEdit } from '../edit.js';
import { mdCreateEntity, mdDeleteSchema, mdSaveSchema } from '../service.js';
import { mdSchema } from '../state.js';
import type { Starter } from '../types.js';
import { mdInput, mdLabel } from './controls.js';
import { mdSchemaEditor } from './schema-editor.js';

export function mdSchemasView(env: Env, acr: string, es: MdEntityState): HTMLDivElement {
  const sc = mdSchema(es),
    ed = es.edit;
  if (ed)
    return mdSchemaEditor(env, ed, {
      back: 'Schemas',
      heading: ed.isNew ? 'New schema' : ['Edit the schema ', el('code', {}, ed.name)],
      saveLabel: ed.isNew ? 'Create schema…' : 'Save schema…',
      onSave: () => mdSaveSchema(env, acr),
      onClose: () => mdEditClose(env, es),
      fields: ed.isNew
        ? [
            mdLabel(
              'Name',
              mdInput(
                'mdschemaname',
                ed.name,
                (v) => {
                  ed.name = v;
                },
                { mono: true, placeholder: 'v2' },
              ),
              'Apps ask for a schema by this name.',
            ),
            mdStarters(
              ed,
              must(es.schemas)
                .slice(0, 4)
                .map((x) => ({ id: 'copy:' + x.name, label: 'Copy of ' + x.name, schema: x.schema })),
            ),
          ]
        : null,
    });
  const open = (name: string, schema: MdSchema, isNew: boolean): void => {
    es.edit = mdNewEdit(name, schema, isNew);
    if (isNew) es.edit.starter = 'blank';
    schedule();
  };
  const blank = must(STARTERS[0]).schema;
  const schemas = must(es.schemas);
  const list = el(
    'div',
    { class: 'box' },
    schemas.map((x) => {
      const n = schemaStats(x.schema),
        on = sc && x.name === sc.name;
      return el(
        'div',
        { class: 'wrow mdsrow' + (on ? ' on' : '') },
        el(
          'button',
          {
            class: 'mdpick grow',
            'aria-pressed': on ? 'true' : 'false',
            onclick: () => {
              es.schema = x.name;
              es.res = null;
              es.doc = null;
              es.edit = null;
              es.trig = null;
              if (es.draft && !es.draft.dirty) es.draft = null;
              schedule();
            },
          },
          el('code', { class: 'white' }, x.name),
          el(
            'span',
            { class: 'tiny mute' },
            n.props +
              ' properties · ' +
              n.indexed +
              ' indexed · ' +
              n.triggers +
              (n.triggers === 1 ? ' trigger' : ' triggers'),
          ),
        ),
        el(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              es.schema = x.name;
              open(x.name, x.schema, false);
            },
          },
          ic('pen', 12),
          'Edit',
        ),
        el(
          'button',
          {
            class: 'btn sm',
            'aria-label': 'Copy the schema ' + x.name,
            onclick: () => copyText(pretty(x.schema), 'Schema copied'),
          },
          ic('copy', 12),
          'Copy',
        ),
        el(
          'button',
          {
            class: 'btn sm danger',
            'aria-label': 'Delete the schema ' + x.name,
            onclick: () => mdDeleteSchema(env, acr, x.name),
          },
          ic('trash', 12),
          'Delete',
        ),
      );
    }),
  );
  const top = el(
    'div',
    { class: 'row', style: 'gap:8px' },
    el(
      'span',
      { class: 'small mute grow' },
      schemas.length +
        ' of 60 schemas' +
        (schemas.length >= 50 ? '. Delete the ones no app uses before reaching the limit.' : ''),
    ),
    el('button', { class: 'btn', onclick: () => open('', blank, true) }, ic('plus', 13), 'New schema'),
  );
  if (!schemas.length)
    return el(
      'div',
      { class: 'col', style: 'gap:12px' },
      top,
      emptyBox('This entity has no schema yet. Its documents are stored without validation or indexed fields.'),
    );
  const rows = sc ? schemaRows(sc.schema) : [],
    s: MdSchema = sc ? sc.schema : {},
    sec = s['v-security'];
  const flagList: [string, unknown][] = [
    ['title', s.title],
    ['v-cache', s['v-cache']],
    ['v-immediate-indexing', s['v-immediate-indexing']],
    ['allowGetAll', sec && sec.allowGetAll],
    ['publicRead', sec && Array.isArray(sec.publicRead) ? sec.publicRead.join(', ') || 'none' : undefined],
    ['publicWrite', sec && Array.isArray(sec.publicWrite) ? sec.publicWrite.join(', ') || 'none' : undefined],
    ['publicFilter', sec && Array.isArray(sec.publicFilter) ? sec.publicFilter.join(', ') || 'none' : undefined],
  ];
  const flags = flagList.filter(([, v]) => v !== undefined && v !== null && v !== '');
  const detail = sc
    ? el(
        'div',
        { class: 'col', style: 'gap:10px' },
        el('h3', {}, 'Properties of ', el('code', {}, sc.name)),
        flags.length
          ? el(
              'div',
              { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
              flags.map(([k, v]) => el('span', { class: 'mdflag' }, k + ' ', el('b', {}, String(v)))),
            )
          : null,
        rows.length
          ? el(
              'div',
              { class: 'mdtablewrap' },
              el(
                'table',
                { class: 'mdtable' },
                el(
                  'thead',
                  {},
                  el(
                    'tr',
                    {},
                    ['Property', 'Type', 'Required', 'Indexed', 'Default field'].map((h) => el('th', {}, h)),
                  ),
                ),
                el(
                  'tbody',
                  {},
                  rows.map((r) =>
                    el(
                      'tr',
                      {},
                      el('td', {}, el('code', {}, r.name)),
                      el('td', {}, r.type),
                      el('td', {}, r.required ? 'yes' : ''),
                      el('td', {}, r.indexed ? 'yes' : ''),
                      el('td', {}, r.shown ? 'yes' : ''),
                    ),
                  ),
                ),
              ),
            )
          : el('p', { class: 'small mute' }, 'This schema declares no properties.'),
      )
    : null;
  return el('div', { class: 'col', style: 'gap:12px' }, top, list, detail);
}
function mdStarters(ed: MdEdit, extra: readonly Starter[] | null): HTMLDivElement {
  const all = STARTERS.concat(extra || []);
  return el(
    'div',
    { class: 'mdf' },
    el('span', { class: 'mdl' }, 'Start from'),
    el(
      'div',
      { class: 'row', style: 'gap:6px;flex-wrap:wrap', role: 'group', 'aria-label': 'Start from' },
      all.map((s) =>
        el(
          'button',
          {
            class: 'chipbtn' + (ed.starter === s.id ? ' on' : ''),
            'aria-pressed': ed.starter === s.id ? 'true' : 'false',
            onclick: () => {
              ed.schema = clone(s.schema);
              ed.text = pretty(s.schema);
              ed.orig = ed.text;
              ed.starter = s.id;
              ed.err = null;
              ed.drafts = {};
              ed.open = {};
              schedule();
            },
          },
          s.label,
        ),
      ),
    ),
    el('span', { class: 'tiny mute' }, 'Picking one replaces the fields below.'),
  );
}
export function mdCreateView(env: Env, md: MdState): HTMLDivElement {
  const c = must(md.create),
    ed = c.ed;
  return mdSchemaEditor(env, ed, {
    back: 'Cancel',
    heading: 'New entity',
    saveLabel: 'Create entity…',
    onSave: () => mdCreateEntity(env),
    onClose: () => mdLeaveCreate(env, md, () => {}),
    fields: [
      el(
        'div',
        { class: 'hint' },
        'In Master Data v2 an entity starts to exist when its first schema is saved. Name it, describe its fields and create it. You can add more schemas later, in Schemas.',
      ),
      el(
        'div',
        { class: 'mdgrid' },
        mdLabel(
          'Entity name',
          mdInput(
            'mdentname',
            c.entity,
            (v) => {
              c.entity = v;
            },
            { mono: true, placeholder: 'for example: store_reviews' },
          ),
          'Letters, numbers and "_", starting with a letter.',
        ),
        mdLabel(
          'Name of its first schema',
          mdInput(
            'mdschemaname',
            ed.name,
            (v) => {
              ed.name = v;
            },
            { mono: true, placeholder: 'v1' },
          ),
          'Apps ask for a schema by this name.',
        ),
      ),
      mdStarters(ed, []),
    ],
  });
}
