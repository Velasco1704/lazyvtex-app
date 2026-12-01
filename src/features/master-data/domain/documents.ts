import type { MdDocument, MdSchema } from '../../../app/state.js';
import { errorText } from '../../../shared/error.js';
import { parseJson } from '../../../shared/json.js';
import type { CellValue, DataColumn, DataRow, TagTone } from '../../../ui/data-table-model.js';
import type { DocDiff, DocField, DocFieldKind, DocFieldParse, DocParts, ReadResult } from '../types.js';
import { isObj, must, pretty } from './json.js';
import { propType } from './schema.js';

export function readDoc(text: string): ReadResult<MdDocument> {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    return { error: 'This is not valid JSON: ' + errorText(e) };
  }
  return isObj(v) ? { value: v } : { error: 'A document is a JSON object' };
}
export function docDiff(orig: MdDocument | null | undefined, next: MdDocument): DocDiff {
  const patch: MdDocument = {},
    was: MdDocument = orig || {};
  for (const k of Object.keys(next)) if (JSON.stringify(next[k]) !== JSON.stringify(was[k])) patch[k] = next[k];
  return { patch, removed: Object.keys(was).filter((k) => !(k in next)) };
}
export function docSkeleton(schema: MdSchema | null | undefined): MdDocument {
  const s: MdSchema = schema || {},
    req = new Set(s.required || []),
    out: MdDocument = {};
  const zero = (p: unknown): unknown =>
    !isObj(p)
      ? ''
      : 'default' in p
        ? p.default
        : p.type === 'integer' || p.type === 'number'
          ? 0
          : p.type === 'boolean'
            ? false
            : p.type === 'array'
              ? []
              : p.type === 'object'
                ? {}
                : '';
  const props: readonly [string, unknown][] = Object.entries(isObj(s.properties) ? s.properties : {});
  for (const [k, p] of props) if (req.has(k) && p !== false) out[k] = zero(p);
  for (const [k, p] of props) {
    if (Object.keys(out).length >= 8) break;
    if (!(k in out) && p !== false) out[k] = zero(p);
  }
  return out;
}
export function columns(rows: readonly MdDocument[] | null | undefined, max = 7): string[] {
  const seen: string[] = [];
  for (const r of rows || []) for (const k of Object.keys(r || {})) if (!seen.includes(k)) seen.push(k);
  const rest = seen.filter((k) => k !== 'id');
  const head: string[] = seen.includes('id') ? ['id'] : [];
  return head.concat(rest).slice(0, max);
}
export const cell = (v: unknown): string => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export function fieldsFor(schema: MdSchema | null | undefined, typed: string | null | undefined): string {
  const t = String(typed || '').trim();
  if (t) return t;
  const d =
    schema && Array.isArray(schema['v-default-fields'])
      ? schema['v-default-fields'].filter((x) => typeof x === 'string' && x)
      : [];
  return d.length ? ['id', ...d.filter((x) => x !== 'id')].join(',') : '_all';
}
const SYSTEM: readonly string[] = [
  'id',
  'createdIn',
  'createdBy',
  'createdBy_USER',
  'updatedIn',
  'updatedBy',
  'updatedBy_USER',
  'lastInteractionIn',
  'lastInteractionBy',
  'lastInteractionBy_USER',
  'dataEntityId',
  'dataInstanceId',
  'accountId',
  'accountName',
  'followers',
  'tags',
  'auto_filter',
];
const HOLDERS: Readonly<Record<string, string>> = {
  'date-time': '2026-01-31T10:00:00Z',
  date: '2026-01-31',
  email: 'name@store.com',
  uri: 'https://…',
};
export function docFields(schema: MdSchema | null | undefined): DocField[] {
  const s: MdSchema = schema || {},
    req = new Set(Array.isArray(s.required) ? s.required : []),
    out: DocField[] = [];
  for (const [name, p] of Object.entries(isObj(s.properties) ? s.properties : {})) {
    const ok = isObj(p),
      t = ok ? propType(p) : { base: '', nullable: false, custom: true };
    const plain =
      ok && Array.isArray(p.enum) && p.enum.length > 0 && p.enum.every((x) => x === null || typeof x !== 'object');
    const kind: DocFieldKind = t.custom
      ? 'json'
      : plain
        ? 'enum'
        : t.base === 'boolean' || t.base === 'integer' || t.base === 'number'
          ? t.base
          : t.base === 'string'
            ? (p.maxLength ?? 0) > 240
              ? 'long'
              : 'text'
            : 'json';
    const type = !ok
      ? 'any'
      : ((Array.isArray(p.type) ? p.type.join(' | ') : p.type) || (p.$ref ? 'ref' : 'any')) +
        (p.format ? ' · ' + p.format : '');
    out.push({
      name,
      kind,
      base: t.custom ? '' : t.base,
      type,
      required: req.has(name),
      nullable: t.nullable,
      label: ok && typeof p.title === 'string' ? p.title : '',
      description: ok && typeof p.description === 'string' ? p.description : '',
      format: ok && p.format ? p.format : '',
      placeholder: (ok && HOLDERS[String(p.format)]) || '',
      options: plain && p.enum ? p.enum : null,
    });
  }
  return out;
}
export function docFieldText(f: DocField, v: unknown): string {
  return v === undefined || v === null ? '' : f.kind === 'json' ? pretty(v) : String(v);
}
export function docFieldParse(f: DocField, text: string | null | undefined): DocFieldParse {
  const s = String(text == null ? '' : text),
    t = s.trim();
  if (f.kind === 'text' || f.kind === 'long') return s === '' ? { empty: true } : { value: s };
  if (!t) return { empty: true };
  if (f.kind === 'integer') return /^-?\d+$/.test(t) ? { value: Number(t) } : { error: 'A whole number goes here' };
  if (f.kind === 'number')
    return /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)
      ? { value: Number(t) }
      : { error: 'A number goes here, with a dot for decimals' };
  const r = parseJson(t);
  return r.ok ? { value: r.value } : { error: 'This is not valid JSON' };
}
export function docCheck(schema: MdSchema | null | undefined, value: MdDocument | null | undefined): string[] {
  const out: string[] = [],
    v: MdDocument = value || {};
  for (const f of docFields(schema)) {
    const x = v[f.name],
      missing = x === undefined || x === null || x === '';
    if (missing) {
      if (f.required && !(x === null && f.nullable)) out.push(f.name + ' is required');
      continue;
    }
    if ((f.kind === 'text' || f.kind === 'long') && typeof x !== 'string') out.push(f.name + ' must be text');
    else if (f.kind === 'integer' && !Number.isInteger(x)) out.push(f.name + ' must be a whole number');
    else if (f.kind === 'number' && !(typeof x === 'number' && Number.isFinite(x)))
      out.push(f.name + ' must be a number');
    else if (f.kind === 'boolean' && typeof x !== 'boolean') out.push(f.name + ' must be true or false');
    else if (f.kind === 'enum' && !must(f.options).includes(x))
      out.push(f.name + ' must be one of ' + must(f.options).join(', '));
    else if (f.kind === 'json' && f.base === 'array' && !Array.isArray(x)) out.push(f.name + ' must be a list');
    else if (f.kind === 'json' && f.base === 'object' && !isObj(x)) out.push(f.name + ' must be an object');
  }
  return out;
}
export function docStrip(value: MdDocument | null | undefined): MdDocument {
  const out: MdDocument = {};
  for (const [k, v] of Object.entries(value || {})) if (v !== '') out[k] = v;
  return out;
}
export function docParts(schema: MdSchema | null | undefined, doc: MdDocument | null | undefined): DocParts {
  const props = schema && schema.properties,
    known = new Set(Object.keys(isObj(props) ? props : {})),
    system: [string, string][] = [],
    extra: string[] = [];
  for (const [k, v] of Object.entries(doc || {})) {
    if (known.has(k)) continue;
    if (SYSTEM.includes(k)) system.push([k, cell(v)]);
    else extra.push(k);
  }
  return { system, extra };
}
export interface DocGrid {
  readonly columns: DataColumn[];
  readonly rows: DataRow[];
  readonly tones: Record<string, TagTone>;
  readonly opens: string[];
}
const YES_NO: readonly string[] = ['true', 'false'];
const OPTION_TONES: readonly TagTone[] = ['blue', 'violet', 'pink', 'amber', 'green'];
const WEB_OR_MAIL = /^(https?:\/\/\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/i;
const filled = (v: unknown): boolean => v !== null && v !== undefined && v !== '';
function docColumn(key: string, docs: readonly MdDocument[], field: DocField | undefined): DataColumn {
  const base = { key, label: key },
    seen = docs.map((d) => (d || {})[key]).filter(filled),
    every = (test: (v: unknown) => boolean): boolean => seen.length > 0 && seen.every(test);
  if (key === 'id') return { ...base, type: 'title', mono: true };
  if (field?.kind === 'boolean' || every((v) => typeof v === 'boolean'))
    return { ...base, type: 'tag', options: YES_NO };
  if (field?.options) return { ...base, type: 'tag', options: field.options.filter((x) => x !== null).map(String) };
  if (field?.kind === 'integer' || field?.kind === 'number' || every((v) => typeof v === 'number'))
    return { ...base, type: 'number' };
  if (
    field?.format === 'uri' ||
    field?.format === 'email' ||
    every((v) => typeof v === 'string' && WEB_OR_MAIL.test(v))
  )
    return { ...base, type: 'link' };
  return { ...base, type: 'text' };
}
const docValue = (v: unknown): CellValue =>
  v === null || v === undefined
    ? null
    : typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
      ? v
      : JSON.stringify(v);
export function docGrid(
  docs: readonly MdDocument[] | null | undefined,
  schema: MdSchema | null | undefined,
  max = 7,
): DocGrid {
  const list = docs || [],
    fields = docFields(schema),
    cols = columns(list, max).map((key) =>
      docColumn(
        key,
        list,
        fields.find((f) => f.name === key),
      ),
    ),
    tones: Record<string, TagTone> = {},
    opens: string[] = [];
  for (const col of cols) {
    if (col.options === YES_NO) Object.assign(tones, { true: 'green', false: 'gray' });
    else
      (col.options || []).forEach((option, i) => (tones[option] ??= OPTION_TONES[i % OPTION_TONES.length] ?? 'gray'));
  }
  const rows = list.map((doc, i): DataRow => {
    const d = doc || {},
      id = d.id !== null && d.id !== undefined ? String(d.id) : null,
      values: Record<string, CellValue> = {};
    for (const col of cols) values[col.key] = docValue(d[col.key]);
    if (id !== null) opens.push(id);
    return { id: id ?? '#' + (i + 1), values };
  });
  return { columns: cols, rows, tones, opens };
}
