import { act, runAction } from '../../app/actions.js';
import { schedule } from '../../app/scheduler.js';
import type {
  ApiCollection,
  ApiDraft,
  ApiHistoryItem,
  ApiOperation,
  ApiParamIn,
  ApiRow,
  ApiSent,
  ApiState,
  Env,
} from '../../app/state.js';
import { rt } from '../../app/state.js';
import type { HttpResponse } from '../../platform/http.js';
import { httpEnv, tokenHost, vtexRequest } from '../../platform/http.js';
import { errorText } from '../../shared/error.js';
import type { JsonResult } from '../../shared/json.js';
import { parseJson } from '../../shared/json.js';
import { vtexBase } from '../../shared/vtex.js';
import { toast } from '../../ui/toast.js';
import { curlText } from './domain/curl.js';
import { fillPath, oasServer } from './domain/openapi.js';
import { apiLib } from './library.js';
import type { ApiBuilt, ApiRowOptions } from './types.js';

export const API_METHODS: readonly string[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
  API_AUTH: readonly string[] = ['vtexidclientautcookie', 'x-vtex-api-appkey', 'x-vtex-api-apptoken'],
  API_SKIP: readonly string[] = API_AUTH.concat(['host', 'content-length']);
export const API_DOM_LIMIT = 400000,
  API_COLOR_LIMIT = 120000,
  API_HISTORY = 50;
const apiPlaceholders = (url: string): string[] => {
  const out: string[] = [];
  String(url).replace(/\{([^{}\/?#]+)\}/g, (all: string, k: string) => {
    if (!out.includes(k)) out.push(k);
    return all;
  });
  return out;
};
export const apiPathOf = (url: string): string => {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname) + u.search;
  } catch {
    return url;
  }
};
export function apiRow(
  a: ApiState,
  kind: ApiParamIn,
  name: string,
  value: string | null | undefined,
  o: ApiRowOptions = {},
): ApiRow {
  return {
    id: ++a.seq,
    kind,
    name,
    value: value == null ? '' : String(value),
    on: o.on !== false,
    required: !!o.required,
    description: o.description || '',
  };
}
export function apiBlank(env: Env): ApiDraft {
  let base = '';
  try {
    base = vtexBase(rt(env).session.account) + '/api/';
  } catch {
    base = 'https://';
  }
  return { title: 'New request', source: null, method: 'GET', url: base, rows: [], body: '', docs: null };
}
export function apiState(env: Env): ApiState {
  const r = rt(env);
  if (!r.api)
    r.api = {
      view: 'collections',
      filter: '',
      open: {},
      tab: 'query',
      resTab: 'body',
      account: r.session.account,
      req: apiBlank(env),
      res: null,
      sending: false,
      notice: null,
      focusUrl: false,
      history: [],
      seq: 0,
    };
  return r.api;
}
export function apiSyncPath(a: ApiState): boolean {
  const q = a.req,
    names = apiPlaceholders(q.url),
    have = q.rows.filter((r) => r.kind === 'path');
  if (names.length === have.length && names.every((n, i) => have[i]?.name === n)) return false;
  q.rows = names
    .map((n) => have.find((r) => r.name === n) || apiRow(a, 'path', n, '', { required: true }))
    .concat(q.rows.filter((r) => r.kind !== 'path'));
  return true;
}
function apiCopyReq(a: ApiState, q: ApiDraft): ApiDraft {
  return {
    ...q,
    source: q.source ? { ...q.source } : null,
    docs: q.docs ? { ...q.docs } : null,
    rows: q.rows.map((r) => ({ ...r, id: ++a.seq })),
  };
}
export function apiNew(env: Env): void {
  const a = apiState(env);
  a.req = apiBlank(env);
  a.res = null;
  a.notice = null;
  a.tab = 'query';
  a.focusUrl = true;
  schedule();
}
export function apiPick(env: Env, coll: ApiCollection, op: ApiOperation): void {
  const a = apiState(env),
    sp = apiLib.specs[coll.name];
  const rows = op.params
    .filter((p) => !(p.in === 'header' && API_SKIP.includes(p.name.toLowerCase())))
    .map((p) =>
      apiRow(a, p.in, p.name, p.value, {
        on: p.required && !(p.in === 'header' && p.name.toLowerCase() === 'cookie'),
        required: p.required,
        description: p.description,
      }),
    );
  a.req = {
    title: op.summary,
    source: { name: coll.name, title: coll.title, id: op.id },
    method: op.method,
    url: oasServer({ servers: sp ? sp.servers : null }, rt(env).session.account) + op.path,
    rows,
    body: op.body || '',
    docs: {
      summary: op.summary,
      description: op.description,
      line: op.method + ' ' + op.path,
      deprecated: op.deprecated,
      params: op.params
        .filter((p) => p.description)
        .map((p) => ({ name: p.name, where: p.in, description: p.description })),
    },
  };
  apiSyncPath(a);
  a.res = null;
  a.notice = null;
  a.tab = 'query';
  schedule();
}
export function apiRestore(env: Env, h: ApiHistoryItem): void {
  const a = apiState(env);
  a.req = apiCopyReq(a, h.snap);
  a.res = null;
  a.notice = null;
  schedule();
}
export function apiBuild(env: Env, a: ApiState): ApiBuilt {
  const q = a.req,
    on = q.rows.filter((r) => r.on && r.name.trim()),
    values = Object.fromEntries(q.rows.filter((r) => r.kind === 'path').map((r) => [r.name, r.value]));
  const filled = fillPath(q.url.trim(), values);
  const pairs = on
    .filter((r) => r.kind === 'query')
    .map((r) => encodeURIComponent(r.name.trim()) + '=' + encodeURIComponent(r.value))
    .join('&');
  let url = filled.path.replace(/#.*$/, '');
  if (pairs) url += (url.includes('?') ? (/[?&]$/.test(url) ? '' : '&') : '?') + pairs;
  if (!filled.missing.length) {
    try {
      url = new URL(url).href;
    } catch {}
  }
  const account = rt(env).session.account || '',
    vtex = tokenHost(url, account),
    headers: Record<string, string> = {};
  for (const r of on.filter((x) => x.kind === 'header')) {
    const name = r.name.trim(),
      low = name.toLowerCase();
    if (vtex && low === 'vtexidclientautcookie') continue;
    for (const k of Object.keys(headers)) if (k.toLowerCase() === low) delete headers[k];
    headers[low === 'accept' ? 'Accept' : low === 'content-type' ? 'Content-Type' : name] = r.value;
  }
  return {
    method: q.method,
    url,
    headers,
    body: q.method === 'GET' || q.method === 'HEAD' ? '' : q.body,
    missing: filled.missing,
    vtex,
    account,
  };
}
export function apiSend(env: Env): void {
  const a = apiState(env),
    s = rt(env).session;
  if (a.sending) return;
  const b = apiBuild(env, a);
  let problem: string | null = null;
  if (b.missing.length) {
    problem =
      'Fill in ' +
      (b.missing.length === 1 ? 'the path variable ' : 'the path variables ') +
      b.missing.join(', ') +
      ' before sending.';
    a.tab = 'query';
  } else {
    try {
      httpEnv({ method: b.method, url: b.url, headers: b.headers });
    } catch (e) {
      problem = errorText(e) + '.';
    }
  }
  if (problem) {
    a.notice = problem;
    schedule();
    return;
  }
  a.notice = null;
  if (b.method === 'GET' || b.method === 'HEAD') {
    apiRun(env, a, b);
    return;
  }
  const what = a.req.docs && a.req.docs.summary ? a.req.docs.summary + '. ' : '';
  const who = b.vtex
    ? ' with the login of ' + (s.account || 'this environment') + '. It can change or delete data in that account.'
    : '. Your VTEX login is not sent, because this address does not belong to ' +
      (s.account || 'the account of this environment') +
      '.';
  runAction(
    env,
    act(b.method + ' ' + apiPathOf(b.url).replace(/\?.*$/, '') + '?', null, {
      warn: what + 'Sends ' + b.method + ' to ' + b.url + who,
      runLabel: 'Send it',
      submit: () => {
        const now = rt(env).session.account || '';
        if (now !== b.account) {
          toast(
            'This environment changed from ' +
              (b.account || 'no account') +
              ' to ' +
              (now || 'no account') +
              ' while you were confirming. Nothing was sent.',
            true,
          );
          schedule();
          return null;
        }
        return apiRun(env, a, b);
      },
    }),
  );
}
async function apiRun(env: Env, a: ApiState, b: ApiBuilt): Promise<void> {
  if (a.sending) return;
  const snap = apiCopyReq(a, a.req),
    at = Date.now(),
    sent: ApiSent = {
      method: b.method,
      url: b.url,
      headers: b.headers,
      body: b.body,
      vtex: b.vtex,
      account: b.account,
    };
  a.sending = true;
  a.res = null;
  schedule();
  let res: HttpResponse;
  try {
    res = await vtexRequest(env, sent);
  } catch (e) {
    res = { ok: false, status: 0, statusText: '', headers: {}, body: '', time: 0, error: errorText(e) };
  }
  const raw = String(res.body || ''),
    parsed: JsonResult | { readonly ok: false } = /^\s*[[{"]/.test(raw) ? parseJson(raw) : { ok: false };
  a.sending = false;
  if ((rt(env).session.account || '') !== b.account && res.status) {
    toast(
      'The answer to ' +
        b.method +
        ' ' +
        apiPathOf(b.url) +
        ' belongs to ' +
        (b.account || 'another login') +
        ', so it is not shown here.',
      true,
    );
    schedule();
    return;
  }
  a.res = {
    ok: res.ok,
    status: res.status,
    statusText: res.statusText || '',
    headers: res.headers || {},
    error: res.error || null,
    ms: Math.round((res.time || 0) * 1000),
    size: new TextEncoder().encode(raw).length,
    text: parsed.ok ? JSON.stringify(parsed.value, null, 2) : raw,
    json: parsed.ok,
    html: null,
    sent,
  };
  a.resTab = 'body';
  a.history.unshift({
    id: ++a.seq,
    method: b.method,
    url: b.url,
    status: res.status,
    error: res.error || null,
    ms: a.res.ms,
    at,
    snap,
  });
  if (a.history.length > API_HISTORY) a.history.length = API_HISTORY;
  schedule();
}
export function apiCurl(sent: ApiSent): string {
  const has = (name: string): boolean => Object.keys(sent.headers).some((k) => k.toLowerCase() === name),
    headers: Record<string, string> = { ...(has('accept') ? {} : { Accept: 'application/json' }), ...sent.headers };
  if (sent.body && !has('content-type')) headers['Content-Type'] = 'application/json';
  return curlText({ method: sent.method, url: sent.url, headers, body: sent.body, auth: !!sent.vtex });
}
