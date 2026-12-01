import type { ApiCollection, ApiOperation, ApiParam, ApiParamIn } from '../../../app/state.js';
import { isRecord } from '../../../shared/json.js';
import type { FilledPath } from '../types.js';

type Json = Record<string, unknown>;
interface OasServer extends Json {
  readonly url: string;
}
const OAS_METHODS: readonly string[] = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'],
  OAS_DEPTH = 6,
  OAS_PINNED = 'Master Data API - v2';
const isList = (v: unknown): v is readonly unknown[] => Array.isArray(v);
const isParamIn = (v: unknown): v is ApiParamIn => v === 'path' || v === 'query' || v === 'header';
const isServer = (s: unknown): s is OasServer =>
  isRecord(s) && typeof s.url === 'string' && /^https?:\/\//i.test(s.url);
const oasOwn = (o: unknown, k: string): unknown =>
  isRecord(o) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
function oasResolve(spec: unknown, node: unknown, trail: string[]): Json | null {
  let cur = node;
  while (isRecord(cur) && typeof cur.$ref === 'string') {
    const ref = cur.$ref;
    if (!ref.startsWith('#/') || trail.includes(ref)) return null;
    trail.push(ref);
    cur = ref
      .slice(2)
      .split('/')
      .reduce<unknown>((o, k) => oasOwn(o, k.replace(/~1/g, '/').replace(/~0/g, '~')), spec);
  }
  return isRecord(cur) ? cur : null;
}
export function oasExample(schema: unknown, spec: unknown, depth = 0, trail: readonly string[] = []): unknown {
  const path = trail.slice(),
    s = oasResolve(spec, schema, path);
  if (!s) return null;
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (isList(s.enum) && s.enum.length) return s.enum[0];
  if (isList(s.allOf) && s.allOf.length) {
    const out: Json = {};
    let single: unknown = null;
    for (const part of s.allOf.concat(s.properties ? [{ type: 'object', properties: s.properties }] : [])) {
      const v = oasExample(part, spec, depth, path);
      if (isRecord(v) && !Array.isArray(v)) Object.assign(out, v);
      else if (v != null && single == null) single = v;
    }
    return Object.keys(out).length || single == null ? out : single;
  }
  const alt = isList(s.oneOf) && s.oneOf.length ? s.oneOf : isList(s.anyOf) && s.anyOf.length ? s.anyOf : null;
  if (alt) return oasExample(alt[0], spec, depth, path);
  const type = isList(s.type)
    ? s.type.find((t) => t !== 'null')
    : s.type || (s.properties ? 'object' : s.items ? 'array' : null);
  if (type === 'object') {
    const out: Json = {};
    if (depth >= OAS_DEPTH || !isRecord(s.properties)) return out;
    for (const [k, v] of Object.entries(s.properties)) out[k] = oasExample(v, spec, depth + 1, path);
    return out;
  }
  if (type === 'array')
    return depth >= OAS_DEPTH || s.items === undefined ? [] : [oasExample(s.items, spec, depth + 1, path)];
  if (type === 'string') return '';
  if (type === 'integer' || type === 'number') return 0;
  if (type === 'boolean') return false;
  return null;
}
function oasText(v: unknown): string {
  if (v == null) return '';
  const text =
    isList(v) && v.every((x) => x == null || typeof x !== 'object')
      ? v.join(',')
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);
  return /^\{\{.*\}\}$/.test(text.trim()) ? '' : text;
}
function oasParamValue(p: Json, spec: unknown): string {
  if (p.example !== undefined) return oasText(p.example);
  const named = isRecord(p.examples) ? oasResolve(spec, Object.values(p.examples)[0], []) : null;
  if (named && named.value !== undefined) return oasText(named.value);
  const s = oasResolve(spec, p.schema, []);
  return s ? oasText(s.example !== undefined ? s.example : s.default) : '';
}
function oasBody(op: Json, spec: unknown): string | null {
  const rb = oasResolve(spec, op.requestBody, []);
  if (!rb || !isRecord(rb.content)) return null;
  const content = rb.content,
    types = Object.keys(content),
    key = types.find((t) => /json/i.test(t)) || types[0],
    c = key === undefined ? undefined : content[key];
  if (!isRecord(c)) return '';
  let v = c.example;
  if (v === undefined && isRecord(c.examples)) {
    const first = oasResolve(spec, Object.values(c.examples)[0], []);
    if (first && first.value !== undefined) v = first.value;
  }
  if (v === undefined || v === null) v = oasExample(c.schema, spec);
  return v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2);
}
export function oasOperations(spec: unknown): ApiOperation[] {
  const out: ApiOperation[] = [],
    paths = isRecord(spec) && isRecord(spec.paths) ? spec.paths : {};
  for (const [path, raw] of Object.entries(paths)) {
    const item = oasResolve(spec, raw, []);
    if (!item) continue;
    for (const m of OAS_METHODS) {
      const op = oasOwn(item, m);
      if (!isRecord(op)) continue;
      const params: ApiParam[] = [];
      for (const rawParam of [item.parameters, op.parameters].flatMap((l) => (isList(l) ? l : []))) {
        const p = oasResolve(spec, rawParam, []);
        if (!p || typeof p.name !== 'string' || !isParamIn(p.in)) continue;
        const one: ApiParam = {
          name: p.name,
          in: p.in,
          required: p.in === 'path' || !!p.required,
          description: String(p.description || ''),
          value: oasParamValue(p, spec),
        };
        const at = params.findIndex((x) => x.name === one.name && x.in === one.in);
        if (at >= 0) params[at] = one;
        else params.push(one);
      }
      out.push({
        id: m.toUpperCase() + ' ' + path,
        method: m.toUpperCase(),
        path,
        summary: String(op.summary || op.operationId || path),
        description: String(op.description || ''),
        tag: isList(op.tags) && op.tags.length ? String(op.tags[0]) : 'Other',
        params,
        body: oasBody(op, spec),
        deprecated: !!op.deprecated,
      });
    }
  }
  return out;
}
export function oasServer(spec: unknown, account: string | null | undefined): string {
  const acc = account || '',
    name = /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(acc) ? acc.toLowerCase() : '',
    fallback = name ? 'https://' + name + '.vtexcommercestable.com.br' : '';
  const sv = isRecord(spec) && isList(spec.servers) ? spec.servers.find(isServer) : null;
  if (!sv) return fallback;
  const vars = isRecord(sv.variables) ? sv.variables : {};
  return sv.url
    .replace(/\{([^{}]+)\}/g, (all: string, k: string) => {
      const d = oasOwn(oasOwn(vars, k), 'default');
      return /^account(name)?$/i.test(k) && name ? name : d != null ? String(d) : all;
    })
    .replace(/\/+$/, '');
}
export function fillPath(path: string | null | undefined, values: unknown): FilledPath {
  const missing: string[] = [];
  const out = String(path || '').replace(/\{([^{}\/?#]+)\}/g, (all: string, k: string) => {
    const v = oasOwn(values, k);
    if (v == null || String(v).trim() === '') {
      if (!missing.includes(k)) missing.push(k);
      return all;
    }
    return encodeURIComponent(String(v));
  });
  return { path: out, missing };
}
export function oasCollections(list: unknown): ApiCollection[] {
  const out: ApiCollection[] = [];
  for (const f of isList(list) ? list : []) {
    if (!isRecord(f)) continue;
    const name = typeof f.name === 'string' ? f.name : '';
    if (
      !/^[^.\/\\][^\/\\]*\.json$/i.test(name) ||
      (f.type && f.type !== 'file') ||
      /^(package(-lock)?|(.*[-.])?config)\.json$/i.test(name)
    )
      continue;
    out.push({ name, title: name.replace(/\.json$/i, '').replace(/^VTEX - /, ''), size: Number(f.size) || 0 });
  }
  const pin = (c: ApiCollection): number => (c.title === OAS_PINNED ? 0 : 1);
  return out.sort((a, b) => pin(a) - pin(b) || a.title.localeCompare(b.title));
}
