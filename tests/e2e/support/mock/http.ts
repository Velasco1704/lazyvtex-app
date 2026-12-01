import { files } from './fs';
import type { ExecOptions, ExecResult, HttpRecord, HttpReply, Json, MdStore } from './types';

const reviews = () =>
  Array.from({ length: 23 }, (_, i) => ({
    id: 'doc-' + String(i + 1).padStart(2, '0'),
    productId: String(100 + (i % 4)),
    author: ['ana', 'luis', 'mar'][i % 3],
    rating: (i % 5) + 1,
    approved: i % 2 === 0,
    createdIn: '2026-11-' + String(27 - (i % 20)).padStart(2, '0') + 'T10:00:00Z',
  }));

const masterData = (): MdStore => ({
  entities: [
    { acronym: 'CL', name: 'Customer', primaryKeyType: 'GUID', allowGetAll: false },
    { acronym: 'RV', name: 'Reviews', primaryKeyType: 'GUID', allowGetAll: true },
    { acronym: 'acme_reviews_review', name: null, primaryKeyType: 'GUID', allowGetAll: false },
  ],
  schemas: {
    CL: [
      {
        name: 'mdv1',
        schema: {
          properties: { email: { type: 'string' }, firstName: { type: 'string' } },
          'v-indexed': ['email'],
        },
      },
    ],
    RV: [
      {
        name: 'mdv1',
        schema: {
          properties: { productId: { type: 'string' }, rating: { type: 'integer' } },
          'v-indexed': ['productId'],
        },
      },
    ],
    acme_reviews_review: [
      {
        name: 'v1',
        schema: {
          $schema: 'http://json-schema.org/schema#',
          title: 'review',
          type: 'object',
          properties: {
            productId: { type: 'string' },
            author: { type: 'string' },
            rating: { type: 'integer', minimum: 1, maximum: 5 },
            approved: { type: 'boolean' },
            origin: { type: 'object', properties: { account: { type: 'string' } } },
          },
          required: ['productId', 'rating'],
          'v-indexed': ['productId', 'approved'],
          'v-default-fields': ['id', 'productId', 'author', 'rating', 'approved'],
          'v-cache': false,
          'v-security': { allowGetAll: false, publicRead: ['productId', 'rating'] },
          'v-triggers': [
            {
              name: 'notify-moderator',
              active: true,
              condition: 'approved=false',
              action: {
                type: 'email',
                provider: 'default',
                subject: 'New review',
                to: ['moderator@acme.com'],
                body: 'Review {!id} for {!productId}',
              },
              retry: { times: 3, delay: { addMinutes: 5 } },
            },
            {
              name: 'sync-erp',
              active: false,
              condition: 'approved=true',
              action: {
                type: 'http',
                uri: 'https://erp.acme.com/reviews',
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: { id: '{!id}' },
              },
            },
          ],
        },
      },
      { name: 'v0', schema: { properties: { productId: { type: 'string' } } } },
    ],
  },
  docs: {
    acme_reviews_review: reviews(),
    CL: [{ id: 'cl-1', email: 'ana@acme.com', firstName: 'Ana' }],
    RV: [],
  },
  indices: { acme_reviews_review: [{ name: 'by-product', multiple: false, fields: 'productId' }] },
});

const reply =
  (): HttpReply =>
  (status, body, extra = {}) => ({
    stdout:
      'HTTP/2 ' +
      status +
      ' \r\n' +
      Object.entries({ 'content-type': 'application/json; charset=utf-8', ...extra })
        .map(([k, v]) => k + ': ' + v)
        .join('\r\n') +
      '\r\n\r\n' +
      (body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)) +
      '\n@@LV ' +
      status +
      ' 0.042\n',
    stderr: '',
    code: 0,
  });

const record = (cmd: string, e: Record<string, string | undefined>): HttpRecord => {
  const u = new URL(e.LV_URL as string),
    headers: Record<string, string> = {};
  for (const l of String(e.LV_CONFIG || '').split('\n')) {
    const m = l.match(/^header = "([^:]+): (.*)"$/);
    if (m) headers[m[1].toLowerCase()] = m[2].replace(/\\(["\\])/g, '$1');
  }
  return {
    method: e.LV_METHOD as string,
    url: e.LV_URL as string,
    host: u.hostname,
    path: decodeURIComponent(u.pathname),
    query: Object.fromEntries(u.searchParams),
    headers,
    body: (e.LV_BODY_FILE ? files.get(e.LV_BODY_FILE) : null) as string | null,
    cmd,
  };
};

function masterDataApi(req: HttpRecord, out: HttpReply, md: MdStore): ExecResult {
  const u = new URL(req.url),
    headers = req.headers;
  if (!/vtexcommercestable\.com\.br$/.test(u.hostname)) return out(404, { error: 'unknown host in the mock' });
  if (!headers.vtexidclientautcookie) return out(403, '');
  if (u.hostname.split('.')[0] !== 'acme') return out(401, { Message: 'Not authorized for this account' });
  const seg = req.path
      .replace(/^\/api\/dataentities\/?/, '')
      .split('/')
      .filter(Boolean),
    [ent, kind, id] = seg,
    json = () => JSON.parse(String(req.body || 'null')),
    M = req.method;
  if (!req.path.startsWith('/api/dataentities')) return out(404, { Message: 'Not found' });
  if (!ent) return M === 'GET' ? out(200, md.entities) : out(405, '');
  if (!md.entities.some((x) => x.acronym === ent)) {
    if (!((kind === 'schemas' && M === 'PUT' && id) || (kind === 'documents' && M === 'POST' && !id)))
      return out(404, { Message: 'Data entity ' + ent + ' not found' });
    md.entities.push({ acronym: ent, name: null, primaryKeyType: 'GUID', allowGetAll: false });
  }
  const schemas = (md.schemas[ent] ||= []),
    docs = (md.docs[ent] ||= []),
    idx = (md.indices[ent] ||= []);
  if (kind === 'schemas') {
    const at = schemas.findIndex((x) => x.name === id);
    if (M === 'GET') return id ? (at < 0 ? out(200, '') : out(200, schemas[at].schema)) : out(200, schemas);
    if (M === 'PUT') {
      let sc: Json | null;
      try {
        sc = json();
      } catch {
        return out(400, { Message: 'Invalid JSON' });
      }
      if (!sc || typeof sc !== 'object' || !sc.properties) return out(400, { Message: 'A schema needs properties' });
      if (at < 0) schemas.push({ name: id, schema: sc });
      else schemas[at].schema = sc;
      return out(at < 0 ? 201 : 204, '');
    }
    if (M === 'DELETE') {
      if (at < 0) return out(404, { Message: 'Schema not found' });
      schemas.splice(at, 1);
      return out(204, '');
    }
  }
  if (kind === 'indices') {
    if (M === 'GET') return id ? out(200, idx.find((x) => x.name === id) || '') : out(200, idx);
    if (M === 'PUT') {
      const v = json();
      idx.push(v);
      return out(201, '');
    }
    if (M === 'DELETE') {
      md.indices[ent] = idx.filter((x) => x.name !== id);
      return out(204, '');
    }
  }
  if (kind === 'search' && M === 'GET') {
    const m = (headers['rest-range'] || 'resources=0-15').match(/(\d+)-(\d+)/) as RegExpMatchArray,
      from = Number(m[1]),
      to = Number(m[2]);
    let list = docs;
    const w = req.query._where;
    if (w) {
      const c = w.match(/^(\w+)=(.+)$/);
      if (!c) return out(400, { Message: 'Invalid filter: ' + w });
      list = list.filter((d) => String(d[c[1]]) === c[2]);
    }
    const fields = (req.query._fields || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      all = !fields.length || fields.includes('_all');
    const page = list.slice(from, to).map((d) => (all ? d : Object.fromEntries(fields.map((f) => [f, d[f]]))));
    return out(200, page, { 'rest-content-range': 'resources ' + from + '-' + to + '/' + list.length });
  }
  if (kind === 'documents') {
    const at = docs.findIndex((d) => d.id === id);
    if (M === 'GET') return at < 0 ? out(404, '') : out(200, docs[at]);
    if (M === 'POST' && !id) {
      const v = json(),
        nid = 'new-' + (docs.length + 1);
      docs.unshift({ id: nid, ...v });
      return out(201, { Id: ent + '-' + nid, Href: 'http://x/' + nid, DocumentId: nid });
    }
    if (M === 'PATCH' && id) {
      if (at < 0) return out(404, '');
      Object.assign(docs[at], json());
      return out(204, '');
    }
    if (M === 'PUT' && id) {
      const v = { ...json(), id };
      if (at < 0) docs.unshift(v);
      else docs[at] = v;
      return out(204, '');
    }
    if (M === 'DELETE' && id) {
      if (at < 0) return out(404, '');
      docs.splice(at, 1);
      return out(204, '');
    }
  }
  return out(404, { Message: 'Not found in the mock' });
}

export function httpExec(cmd: string, o?: ExecOptions): ExecResult | null {
  if (!(o && o.env && o.env.LV_URL)) return null;
  const req = record(cmd, o.env),
    out = reply();
  (window.__http ||= []).push(req);
  if (window.__offline)
    return { stdout: '\n@@LV 000 0.000\n', stderr: 'curl: (6) Could not resolve host: ' + req.host, code: 6 };
  for (const route of window.__httpRoutes || []) {
    const r = route(req, out);
    if (r) return r;
  }
  const md = (window.__md ||= masterData());
  return masterDataApi(req, out, md);
}
