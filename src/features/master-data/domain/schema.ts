import type { JsonSchemaProperty, MdSchema, MdSchemaEntry } from '../../../app/state.js';
import { errorText } from '../../../shared/error.js';
import type {
  Access,
  AccessInfo,
  AccessLevel,
  AccessText,
  MdFlag,
  MdPropBase,
  MdPublicList,
  PropType,
  ReadResult,
  SchemaRow,
  SchemaStats,
  Starter,
} from '../types.js';
import { isObj, must, oneOf } from './json.js';

export function schemaRows(schema: MdSchema | null | undefined): SchemaRow[] {
  const s: MdSchema = schema || {},
    req = new Set(s.required || []),
    idx = new Set(s['v-indexed'] || []),
    shown = new Set(s['v-default-fields'] || []),
    out: SchemaRow[] = [];
  const walk = (props: Record<string, JsonSchemaProperty>, prefix: string, depth: number): void => {
    for (const [k, v] of Object.entries(props || {})) {
      const name = prefix + k,
        type = (v && (Array.isArray(v.type) ? v.type.join(' | ') : v.type)) || (v && v.$ref ? 'ref' : 'any');
      out.push({
        name,
        type: type + (v && v.format ? ' · ' + v.format : ''),
        required: !prefix && req.has(k),
        indexed: idx.has(name),
        shown: shown.has(name),
      });
      if (v && v.type === 'object' && v.properties && depth < 2) walk(v.properties, name + '.', depth + 1);
    }
  };
  walk(isObj(s.properties) ? s.properties : {}, '', 0);
  return out;
}
export function schemaStats(schema: MdSchema | null | undefined): SchemaStats {
  const s: MdSchema = schema || {},
    t = Array.isArray(s['v-triggers']) ? s['v-triggers'] : [];
  return {
    props: Object.keys(isObj(s.properties) ? s.properties : {}).length,
    indexed: (s['v-indexed'] || []).length,
    triggers: t.length,
    active: t.filter((x) => x && x.active).length,
  };
}
export function readSchema(text: string): ReadResult<MdSchema> {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    return { error: 'This is not valid JSON: ' + errorText(e) };
  }
  if (!isObj(v)) return { error: 'A schema is a JSON object' };
  if (!isObj(v.properties)) return { error: 'A schema needs a "properties" object' };
  if (v['v-triggers'] != null && !Array.isArray(v['v-triggers'])) return { error: '"v-triggers" must be a list' };
  return { value: v as MdSchema };
}
export const TYPES: readonly MdPropBase[] = ['string', 'integer', 'number', 'boolean', 'object', 'array'],
  FORMATS: readonly string[] = ['date-time', 'date', 'time', 'email', 'uri', 'hostname', 'ipv4', 'ipv6'],
  FLAGS: readonly MdFlag[] = ['v-indexed', 'v-default-fields'],
  PUBLIC: readonly MdPublicList[] = ['publicRead', 'publicWrite', 'publicFilter'];
export function propType(p: JsonSchemaProperty | null | undefined): PropType {
  const t = p && p.type,
    all = Array.isArray(t) ? t : typeof t === 'string' ? [t] : [],
    real = all.filter((x) => x !== 'null');
  return {
    base: real[0] || '',
    nullable: all.includes('null'),
    custom: real.length !== 1 || !oneOf(TYPES, real[0]),
  };
}
export function setPropType(p: JsonSchemaProperty, base: string, nullable: boolean): void {
  const was = propType(p),
    nullFirst = Array.isArray(p.type) && p.type[0] === 'null';
  p.type = nullable ? (nullFirst ? ['null', base] : [base, 'null']) : base;
  if (base === was.base) return;
  if (base !== 'object') {
    delete p.properties;
    delete p.required;
  }
  if (base !== 'array') delete p.items;
  if (base !== 'string') {
    delete p.format;
    delete p.pattern;
    delete p.minLength;
    delete p.maxLength;
  }
  if (base !== 'integer' && base !== 'number') {
    delete p.minimum;
    delete p.maximum;
  }
  if (base === 'object' && !isObj(p.properties)) p.properties = {};
  if (base === 'array' && !isObj(p.items)) p.items = { type: 'string' };
}
const leaf = (path: readonly string[]): string => path[path.length - 1] ?? '';
const child = (node: JsonSchemaProperty | undefined, k: string): JsonSchemaProperty | undefined =>
  must(must(node).properties)[k];
const ownerOf = (schema: JsonSchemaProperty, path: readonly string[]): JsonSchemaProperty | undefined =>
  path.slice(0, -1).reduce<JsonSchemaProperty | undefined>((node, k) => child(node, k), schema);
function eachList(schema: MdSchema, fn: (l: string[]) => string[]): void {
  for (const k of FLAGS) {
    const l = schema[k];
    if (Array.isArray(l)) schema[k] = fn(l);
  }
  const sec = schema['v-security'];
  if (isObj(sec))
    for (const k of PUBLIC) {
      const l = sec[k];
      if (Array.isArray(l)) sec[k] = fn(l);
    }
}
export function propPath(node: JsonSchemaProperty, target: JsonSchemaProperty): string[] | null {
  for (const [k, v] of Object.entries(isObj(node.properties) ? node.properties : {})) {
    if (v === target) return [k];
    const inner = isObj(v) ? propPath(v, target) : null;
    if (inner) return [k, ...inner];
  }
  return null;
}
export function renameProp(schema: MdSchema, path: readonly string[], name: string): string | null {
  const owner = ownerOf(schema, path),
    old = leaf(path);
  if (name === old) return null;
  if (!name) return 'A property needs a name';
  if (/[.\s]/.test(name)) return 'A property name cannot have spaces or dots';
  const node = must(owner),
    props = must(node.properties);
  if (Object.prototype.hasOwnProperty.call(props, name)) return 'There is already a property called ' + name;
  const next: Record<string, JsonSchemaProperty> = {};
  for (const [k, v] of Object.entries(props)) next[k === old ? name : k] = v;
  node.properties = next;
  if (Array.isArray(node.required)) node.required = node.required.map((x) => (x === old ? name : x));
  const from = path.join('.'),
    to = path.slice(0, -1).concat(name).join('.');
  eachList(schema, (l) =>
    l.map((x) => (x === from ? to : typeof x === 'string' && x.startsWith(from + '.') ? to + x.slice(from.length) : x)),
  );
  return null;
}
export function removeProp(schema: MdSchema, path: readonly string[]): void {
  const owner = ownerOf(schema, path),
    old = leaf(path),
    from = path.join('.');
  const node = must(owner);
  delete must(node.properties)[old];
  if (Array.isArray(node.required)) node.required = node.required.filter((x) => x !== old);
  eachList(schema, (l) => l.filter((x) => x !== from && !(typeof x === 'string' && x.startsWith(from + '.'))));
}
export function addProp(schema: JsonSchemaProperty, path: readonly string[]): string {
  const node = must(path.reduce<JsonSchemaProperty | undefined>((n, k) => child(n, k), schema));
  if (!isObj(node.properties)) node.properties = {};
  const props = node.properties;
  let name = 'newField',
    n = 1;
  while (Object.prototype.hasOwnProperty.call(props, name)) name = 'newField' + ++n;
  props[name] = { type: 'string' };
  return name;
}
export const hasFlag = (schema: MdSchema, key: MdFlag, path: readonly string[]): boolean => {
  const l = schema[key];
  return Array.isArray(l) && l.includes(path.join('.'));
};
export function setFlag(schema: MdSchema, key: MdFlag, path: readonly string[], on: boolean): void {
  const cur = schema[key],
    name = path.join('.'),
    had = Array.isArray(cur),
    list = had ? cur.filter((x) => x !== name) : [];
  if (on) list.push(name);
  if (on || had) schema[key] = list;
}
export const isRequired = (schema: JsonSchemaProperty, path: readonly string[]): boolean => {
  const o = must(ownerOf(schema, path));
  return Array.isArray(o.required) && o.required.includes(leaf(path));
};
export function setRequired(schema: JsonSchemaProperty, path: readonly string[], on: boolean): void {
  const o = must(ownerOf(schema, path)),
    name = leaf(path),
    cur = o.required,
    had = Array.isArray(cur),
    list = had ? cur.filter((x) => x !== name) : [];
  if (on) list.push(name);
  if (on || had) o.required = list;
}
export const STARTERS: readonly Starter[] = [
  {
    id: 'blank',
    label: 'Blank',
    schema: {
      properties: { name: { type: 'string' } },
      required: [],
      'v-indexed': [],
      'v-default-fields': ['id', 'name'],
      'v-cache': true,
      'v-security': { allowGetAll: false },
    },
  },
  {
    id: 'form',
    label: 'Contact form',
    schema: {
      title: 'Contact form',
      properties: {
        name: { type: 'string', title: 'Name' },
        email: { type: 'string', format: 'email', title: 'Email' },
        phone: { type: ['string', 'null'], title: 'Phone' },
        message: { type: 'string', title: 'Message', maxLength: 2000 },
        answered: { type: 'boolean', title: 'Answered', default: false },
      },
      required: ['name', 'email', 'message'],
      'v-indexed': ['email', 'answered'],
      'v-default-fields': ['id', 'name', 'email', 'answered'],
      'v-cache': false,
      'v-security': { allowGetAll: false },
    },
  },
  {
    id: 'reviews',
    label: 'Product reviews',
    schema: {
      title: 'Product reviews',
      properties: {
        productId: { type: 'string', title: 'Product' },
        author: { type: 'string', title: 'Author' },
        rating: { type: 'integer', title: 'Rating', minimum: 1, maximum: 5 },
        title: { type: 'string', title: 'Title', maxLength: 200 },
        text: { type: 'string', title: 'Review', maxLength: 5000 },
        approved: { type: 'boolean', title: 'Approved', default: false },
      },
      required: ['productId', 'rating', 'text'],
      'v-indexed': ['productId', 'approved', 'rating'],
      'v-default-fields': ['id', 'productId', 'author', 'rating', 'approved'],
      'v-cache': false,
      'v-security': { allowGetAll: false },
    },
  },
];
export function entityNameError(name: string | null | undefined, existing: readonly string[] = []): string | null {
  const n = String(name || '').trim();
  if (!n) return 'Give the entity a name';
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(n)) return 'Start the name with a letter and use only letters, numbers and "_"';
  const hit = existing.find((x) => String(x).toLowerCase() === n.toLowerCase());
  return hit ? 'This account already has an entity called ' + hit : null;
}
export function access(ent: AccessInfo | null | undefined, schemas: MdSchemaEntry[] | null | undefined): Access {
  const loaded = Array.isArray(schemas),
    out: Omit<Access, 'level'> = {
      write: [],
      read: [],
      filter: [],
      listAll: !!(ent && ent.allowGetAll),
      checked: loaded,
      legacy: !!(ent && ent.name),
    };
  for (const s of loaded ? schemas : []) {
    const sec = s && isObj(s.schema) ? s.schema['v-security'] : null;
    if (!isObj(sec)) continue;
    if (sec.allowGetAll === true) out.listAll = true;
    for (const [k, to] of [
      ['publicWrite', 'write'],
      ['publicRead', 'read'],
      ['publicFilter', 'filter'],
    ] as const) {
      const l = sec[k];
      for (const f of Array.isArray(l) ? l : [])
        if (typeof f === 'string' && f && !out[to].includes(f)) out[to].push(f);
    }
  }
  const level: AccessLevel = out.write.length
    ? 'write'
    : out.listAll || out.read.length || out.filter.length
      ? 'read'
      : loaded
        ? 'closed'
        : 'unknown';
  return Object.assign(out, { level });
}
export function accessText(a: Access): AccessText {
  if (a.level === 'unknown') return { label: 'Not checked yet', lines: ['Its schemas have not been read yet.'] };
  if (a.level === 'closed')
    return {
      label: 'Closed',
      lines: a.legacy
        ? [
            'Nothing public shows up here.',
            'Fields made public in the old Master Data v1 admin cannot be read through this API, so check there too.',
          ]
        : ['Every request needs a login.'],
    };
  const lines: string[] = [];
  if (a.write.length)
    lines.push('Without a login anyone can create or change documents, writing: ' + a.write.join(', ') + '.');
  if (a.listAll) lines.push('Without a login anyone can list every document.');
  if (a.read.length) lines.push('Without a login anyone can read: ' + a.read.join(', ') + '.');
  if (a.filter.length) lines.push('Without a login anyone can filter by: ' + a.filter.join(', ') + '.');
  return { label: a.level === 'write' ? 'Open to write' : 'Open to read', lines };
}
