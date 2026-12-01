import { schedule } from '../../../app/scheduler.js';
import type { Env, JsonSchemaProperty, MdEdit, MdSchema, MdSecurity } from '../../../app/state.js';
import { parseJson } from '../../../shared/json.js';
import { copyText } from '../../../ui/clipboard.js';
import type { CodeEditor } from '../../../ui/code-editor.js';
import { mdCode } from '../../../ui/code-editor.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { toast } from '../../../ui/toast.js';
import { isList, isObj, jsonCheck, list, mdJsonProblem, must, pretty } from '../domain/json.js';
import {
  FORMATS,
  PUBLIC,
  TYPES,
  addProp,
  hasFlag,
  isRequired,
  propPath,
  propType,
  readSchema,
  removeProp,
  renameProp,
  schemaRows,
  schemaStats,
  setFlag,
  setPropType,
  setRequired,
} from '../domain/schema.js';
import { mdEditMode } from '../edit.js';
import type { JsonProblem, MdPublicList, PropType } from '../types.js';
import type { MdOption } from './controls.js';
import { mdLabel, mdSelect } from './controls.js';

export interface SchemaEditorOptions {
  readonly back: Child;
  readonly heading: Child;
  readonly saveLabel: Child;
  readonly onSave: () => void;
  readonly onClose: () => void;
  readonly fields: Child;
}
interface DraftOptions {
  readonly mono?: boolean;
  readonly placeholder?: string;
  readonly label?: string;
  readonly late?: boolean;
}
interface MoreFieldOptions {
  readonly show?: (value: unknown) => string;
  readonly set?: (value: string) => void;
  readonly mono?: boolean;
  readonly placeholder?: string;
  readonly hint?: string;
}
type TopKey = 'title' | 'v-cache' | 'v-immediate-indexing';
type SecurityKey = 'allowGetAll' | 'publicJsonSchema' | MdPublicList;
const mdPids = new WeakMap<object, number>();
let mdPidSeq = 0;
const mdPid = (o: object): number => {
  let id = mdPids.get(o);
  if (!id) {
    id = ++mdPidSeq;
    mdPids.set(o, id);
  }
  return id;
};
const mdTri = (
  label: string,
  value: boolean | undefined,
  set: (value: boolean | undefined) => void,
  hint?: string,
): HTMLDivElement =>
  el(
    'div',
    { class: 'mdf' },
    el('span', { class: 'mdl' }, label),
    el(
      'div',
      { class: 'seg mdtri', role: 'group', 'aria-label': label },
      (
        [
          ['Not set', undefined],
          ['Yes', true],
          ['No', false],
        ] as const
      ).map(([text, v]) =>
        el(
          'button',
          {
            class: value === v ? 'on' : '',
            'aria-pressed': value === v ? 'true' : 'false',
            onclick: () => {
              set(v);
              schedule();
            },
          },
          text,
        ),
      ),
    ),
    hint ? el('span', { class: 'tiny mute' }, hint) : null,
  );
const mdLatest = new WeakMap<MdEdit, Map<string, HTMLInputElement>>();
function mdDraftIn(
  ed: MdEdit,
  fid: string,
  shown: unknown,
  commit: (value: string) => void,
  o: DraftOptions = {},
): HTMLInputElement {
  const input = el('input', {
    class: 'mdin' + (o.mono ? ' mono' : ''),
    type: 'text',
    value: fid in ed.drafts ? ed.drafts[fid] : shown == null ? '' : String(shown),
    placeholder: o.placeholder || '',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    'data-fid': fid,
    'aria-label': o.label || null,
    oninput: (ev: Event) => {
      if (!(ev.target instanceof HTMLInputElement)) return;
      ed.drafts[fid] = ev.target.value;
      if (!o.late) commit(ev.target.value);
    },
    onblur: (ev: FocusEvent) => {
      const t = ev.target;
      if (!(t instanceof HTMLInputElement) || !t.isConnected || !(fid in ed.drafts)) return;
      if (o.late && mdLatest.get(ed)?.get(fid) !== t) return;
      delete ed.drafts[fid];
      if (o.late) commit(t.value);
      schedule();
    },
    onkeydown: (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (ev.target instanceof HTMLInputElement) ev.target.blur();
      }
    },
  });
  if (o.late) {
    const latest = mdLatest.get(ed) ?? new Map<string, HTMLInputElement>();
    latest.set(fid, input);
    mdLatest.set(ed, latest);
  }
  return input;
}
function mdPropMore(
  ed: MdEdit,
  p: JsonSchemaProperty,
  id: number,
  t: PropType,
  key: string,
  depth: number,
): HTMLDivElement {
  const kw = (k: string, v?: unknown): void => {
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete p[k];
    else p[k] = v;
  };
  const num =
    (k: string) =>
    (v: string): void => {
      const s = v.trim();
      if (!s) return kw(k);
      const n = Number(s);
      if (Number.isFinite(n)) kw(k, n);
    };
  const loose = (v: string): unknown => {
    const s = String(v).trim();
    if (!s) return undefined;
    const r = parseJson(s);
    return r.ok ? r.value : s;
  };
  const show = (v: unknown): string => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));
  const f = (label: string, k: string, o: MoreFieldOptions = {}): HTMLLabelElement =>
    mdLabel(
      label,
      mdDraftIn(ed, 'mdp' + id + k, o.show ? o.show(p[k]) : p[k], o.set || ((v) => kw(k, v)), {
        label: label + ' of ' + key,
        mono: o.mono,
        placeholder: o.placeholder,
      }),
      o.hint,
    );
  const items = isObj(p.items) ? p.items : null,
    text = t.base === 'string',
    number = t.base === 'integer' || t.base === 'number';
  return el(
    'div',
    { class: 'mdpmore', style: { marginLeft: depth * 18 + 'px' } },
    el('div', { class: 'mdgrid' }, f('Title', 'title'), f('Description', 'description')),
    el(
      'div',
      { class: 'mdgrid' },
      text
        ? mdLabel(
            'Format',
            mdSelect(
              'mdp' + id + 'format',
              p.format || '',
              [
                ['', 'none'],
                ...FORMATS.map((x): MdOption => [x, x]),
                ...(p.format && !FORMATS.includes(p.format) ? [[p.format, p.format] as const] : []),
              ],
              (v) => kw('format', v),
              'Format of ' + key,
            ),
          )
        : null,
      text ? f('Longest text', 'maxLength', { set: num('maxLength'), placeholder: 'no limit' }) : null,
      text ? f('Pattern', 'pattern', { mono: true, placeholder: 'regular expression' }) : null,
      number ? f('Minimum', 'minimum', { set: num('minimum'), placeholder: 'none' }) : null,
      number ? f('Maximum', 'maximum', { set: num('maximum'), placeholder: 'none' }) : null,
      t.base === 'array'
        ? mdLabel(
            'Each item is',
            mdSelect(
              'mdp' + id + 'items',
              items ? propType(items).base : '',
              [['', 'anything'], ...TYPES.map((x): MdOption => [x, x])],
              (v) => {
                if (!v) delete p.items;
                else setPropType(items || (p.items = {}), v, false);
              },
              'Item type of ' + key,
            ),
          )
        : null,
      t.base === 'object' || t.custom
        ? null
        : f('Allowed values', 'enum', {
            show: (v) => (isList(v) ? v.map(show).join(', ') : ''),
            set: (v) =>
              kw(
                'enum',
                list(v).map((x) => (text ? x : loose(x))),
              ),
            placeholder: 'any',
            hint: 'Separate them with commas.',
          }),
      t.base === 'object' || t.base === 'array' || t.custom
        ? null
        : f('Default value', 'default', { show, set: (v) => kw('default', text ? v : loose(v)), placeholder: 'none' }),
    ),
  );
}
function mdPropRows(ed: MdEdit, node: JsonSchemaProperty, path: readonly string[], depth: number): HTMLDivElement[] {
  const sc = ed.schema,
    out: HTMLDivElement[] = [];
  for (const [name, p] of Object.entries(isObj(node.properties) ? node.properties : {})) {
    const full = path.concat(name),
      key = full.join('.'),
      pad = { paddingLeft: depth * 18 + 'px' };
    if (!isObj(p)) {
      out.push(
        el(
          'div',
          { class: 'mdprow', role: 'row' },
          el('code', { style: pad }, name),
          el(
            'span',
            { class: 'tiny mute', style: 'grid-column:2 / -1' },
            'This one is not a JSON object. Edit it in JSON.',
          ),
        ),
      );
      continue;
    }
    const id = mdPid(p),
      t = propType(p),
      open = !!ed.open[id];
    const here = (run: (now: readonly string[]) => void): void => {
      const now = propPath(sc, p);
      if (now) run(now);
    };
    const box = (label: string, on: boolean, set: (on: boolean) => void): HTMLLabelElement =>
      el(
        'label',
        { class: 'mdpc', title: label },
        el('input', {
          type: 'checkbox',
          checked: !!on,
          'aria-label': label + ': ' + key,
          onchange: (ev: Event) => {
            if (ev.target instanceof HTMLInputElement) set(ev.target.checked);
            schedule();
          },
        }),
      );
    out.push(
      el(
        'div',
        { class: 'mdprow' + (open ? ' on' : ''), role: 'row', 'data-prop': key },
        el(
          'div',
          { style: { ...pad, minWidth: '0' } },
          mdDraftIn(
            ed,
            'mdp' + id + 'name',
            name,
            (v) =>
              here((now) => {
                const err = renameProp(sc, now, v.trim());
                if (err) toast(err, true);
              }),
            { mono: true, late: true, label: 'Name of ' + key },
          ),
        ),
        t.custom
          ? el(
              'span',
              { class: 'tiny mute ell', title: 'Edit this type in JSON' },
              must(schemaRows({ properties: { x: p } })[0]).type,
            )
          : mdSelect('mdp' + id + 'type', t.base, TYPES, (v) => setPropType(p, v, t.nullable), 'Type of ' + key),
        t.custom ? el('span', {}) : box('Can be null', t.nullable, (v) => setPropType(p, t.base, v)),
        box('Required', isRequired(sc, full), (v) => here((now) => setRequired(sc, now, v))),
        box('Indexed', hasFlag(sc, 'v-indexed', full), (v) => here((now) => setFlag(sc, 'v-indexed', now, v))),
        depth
          ? el('span', {})
          : box('Default field', hasFlag(sc, 'v-default-fields', full), (v) =>
              here((now) => setFlag(sc, 'v-default-fields', now, v)),
            ),
        el(
          'button',
          {
            class: 'iconbtn xs',
            'aria-expanded': open ? 'true' : 'false',
            'aria-label': 'More about ' + key,
            'data-tip': 'Title, description, format and limits',
            onclick: () => {
              ed.open[id] = !open;
              schedule();
            },
          },
          ic(open ? 'chev' : 'dots', 13),
        ),
        el(
          'button',
          {
            class: 'iconbtn xs',
            'aria-label': 'Remove ' + key,
            'data-tip': 'Remove this property',
            onclick: () => {
              here((now) => removeProp(sc, now));
              schedule();
            },
          },
          ic('trash', 12),
        ),
      ),
    );
    if (open) out.push(mdPropMore(ed, p, id, t, key, depth));
    if (!t.custom && t.base === 'object' && depth < 3) {
      out.push(...mdPropRows(ed, p, full, depth + 1));
      out.push(
        el(
          'div',
          { class: 'mdpadd', style: { paddingLeft: 10 + (depth + 1) * 18 + 'px' } },
          el(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                here((now) => addProp(sc, now));
                schedule();
              },
            },
            ic('plus', 12),
            'Add a property inside ' + name,
          ),
        ),
      );
    }
  }
  return out;
}
function mdSchemaVisual(ed: MdEdit): Child[] {
  const sc = ed.schema,
    sec = isObj(sc['v-security']) ? sc['v-security'] : null,
    n = schemaStats(sc);
  const setTop = <K extends TopKey>(k: K, v: MdSchema[K]): void => {
    if (v === undefined || v === '') delete sc[k];
    else sc[k] = v;
  };
  const setSec = <K extends SecurityKey>(k: K, v: MdSecurity[K]): void => {
    const s = isObj(sc['v-security']) ? sc['v-security'] : (sc['v-security'] = {});
    if (v === undefined || (Array.isArray(v) && !v.length && !(k in s))) delete s[k];
    else s[k] = v;
    if (!Object.keys(s).length) delete sc['v-security'];
  };
  const rows = mdPropRows(ed, sc, [], 0);
  const head = el(
    'div',
    { class: 'mdprow mdphead', role: 'row' },
    ['Property', 'Type', 'Null', 'Required', 'Indexed', 'Default', '', ''].map((h) =>
      el('span', { role: 'columnheader' }, h),
    ),
  );
  const names: Readonly<Record<MdPublicList, string>> = {
    publicRead: 'Fields anyone can read',
    publicWrite: 'Fields anyone can write',
    publicFilter: 'Fields anyone can filter by',
  };
  return [
    el(
      'div',
      { class: 'mdgrid' },
      mdLabel(
        'Title',
        mdDraftIn(ed, 'mdstitle', sc.title, (v) => setTop('title', v), { placeholder: 'optional' }),
      ),
      mdTri('Cache documents (v-cache)', sc['v-cache'], (v) => setTop('v-cache', v), 'Not set works as yes.'),
      mdTri('Index right away (v-immediate-indexing)', sc['v-immediate-indexing'], (v) =>
        setTop('v-immediate-indexing', v),
      ),
    ),
    el(
      'div',
      { class: 'col', style: 'gap:6px' },
      el(
        'div',
        { class: 'row', style: 'gap:8px' },
        el('h3', { class: 'grow' }, 'Properties', el('span', { class: 'mdn' }, n.props)),
        el('span', { class: 'tiny mute' }, 'Default = shown when a search asks for no fields'),
        el(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              addProp(sc, []);
              schedule();
            },
          },
          ic('plus', 12),
          'Add property',
        ),
      ),
      el(
        'div',
        { class: 'mdprops', role: 'table', 'aria-label': 'Properties' },
        head,
        rows.length ? rows : el('p', { class: 'small mute', style: 'padding:10px' }, 'No properties yet.'),
      ),
    ),
    el(
      'div',
      { class: 'col', style: 'gap:8px' },
      el('h3', {}, 'Public access (v-security)'),
      el(
        'div',
        { class: 'mdgrid' },
        mdTri('Anyone can list documents (allowGetAll)', sec ? sec.allowGetAll : undefined, (v) =>
          setSec('allowGetAll', v),
        ),
        mdTri('Publish this schema (publicJsonSchema)', sec ? sec.publicJsonSchema : undefined, (v) =>
          setSec('publicJsonSchema', v),
        ),
      ),
      el(
        'div',
        { class: 'mdgrid' },
        PUBLIC.map((k) => {
          const l = sec ? sec[k] : undefined;
          return mdLabel(
            names[k],
            mdDraftIn(ed, 'mdsec' + k, Array.isArray(l) ? l.join(', ') : '', (v) => setSec(k, list(v)), {
              mono: true,
              placeholder: 'none',
              label: k,
            }),
          );
        }),
      ),
      el(
        'p',
        { class: 'tiny mute' },
        'These fields can be read, written or filtered without a login. Never list personal data here.',
      ),
    ),
    n.triggers
      ? el(
          'p',
          { class: 'small mute' },
          'This schema has ' +
            n.triggers +
            (n.triggers === 1 ? ' trigger' : ' triggers') +
            '. They are kept as they are; edit them in Triggers.',
        )
      : null,
  ];
}
export function mdSchemaEditor(env: Env, ed: MdEdit, o: SchemaEditorOptions): HTMLDivElement {
  const status = el('span', { class: 'small grow', role: 'status' }),
    pos = el('span', { class: 'tiny mute nowrap' });
  const format = el(
    'button',
    {
      class: 'btn sm',
      onclick: () => {
        const r = parseJson(ed.text);
        if (r.ok) {
          ed.text = pretty(r.value);
          schedule();
        }
      },
    },
    'Format',
  );
  const jump = el('button', { class: 'btn sm', style: 'display:none' });
  let code: CodeEditor | null = null,
    at = 0;
  jump.addEventListener('click', () => {
    if (code) code.goTo(at);
  });
  const say = (bad: JsonProblem | null | undefined, text: string): void => {
    const p = bad ? null : readSchema(text),
      wrong = bad ? mdJsonProblem(bad) : must(p).error || null;
    status.className = 'small grow ' + (wrong ? 'red' : 'green');
    status.textContent = wrong || 'Valid schema · ' + schemaStats(must(p).value).props + ' properties';
    format.disabled = !!bad;
    jump.style.display = bad ? '' : 'none';
    if (bad) {
      at = bad.index;
      jump.textContent = 'Go to line ' + bad.line;
    }
  };
  if (ed.mode === 'json')
    code = mdCode(
      'mdschemajson',
      ed.text,
      (v) => {
        ed.text = v;
      },
      {
        label: 'Schema as JSON',
        check: jsonCheck,
        status: say,
        caret: (l, c) => {
          pos.textContent = 'Ln ' + l + ', Col ' + c;
        },
      },
    );
  const body =
    ed.mode === 'json'
      ? [
          code,
          el(
            'div',
            { class: 'row', style: 'gap:10px' },
            status,
            jump,
            pos,
            format,
            el(
              'button',
              { class: 'btn sm', onclick: () => copyText(ed.text, 'Schema copied') },
              ic('copy', 12),
              'Copy',
            ),
          ),
        ]
      : el('div', { class: 'col', style: 'gap:18px' }, mdSchemaVisual(ed));
  return el(
    'div',
    { class: 'mdeditor ' + ed.mode },
    el(
      'div',
      { class: 'row', style: 'gap:10px;flex-wrap:wrap' },
      el('button', { class: 'btn sm', 'aria-label': 'Close the editor', onclick: o.onClose }, ic('left', 12), o.back),
      el('h3', { class: 'grow' }, o.heading),
      el(
        'div',
        { class: 'seg', role: 'group', 'aria-label': 'How to edit' },
        (
          [
            ['visual', 'Visual'],
            ['json', 'JSON'],
          ] as const
        ).map(([id, label]) =>
          el(
            'button',
            {
              class: ed.mode === id ? 'on' : '',
              'aria-pressed': ed.mode === id ? 'true' : 'false',
              onclick: () => mdEditMode(ed, id),
            },
            label,
          ),
        ),
      ),
      el('button', { class: 'btn primary', onclick: o.onSave }, o.saveLabel),
    ),
    o.fields || null,
    ed.err ? el('p', { class: 'small red', role: 'alert' }, ed.err) : null,
    body,
  );
}
