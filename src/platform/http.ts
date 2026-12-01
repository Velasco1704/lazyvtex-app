import { errorText } from '../shared/error.js';
import { bridge, desktop } from './desktop.js';
import type { HostEnv } from './host.js';
import { host, runtimeOf } from './host.js';
import { P, win } from './paths.js';
import { envVars } from './shell-env.js';

export type HttpHeaders = Readonly<Record<string, string | null | undefined>>;
export interface HttpRequest {
  readonly method?: string;
  readonly url: string;
  readonly headers?: HttpHeaders;
  readonly body?: string | null;
  readonly bodyFile?: string | null;
  readonly timeout?: number | string;
}
export interface VtexRequest extends HttpRequest {
  readonly account?: string;
  readonly auth?: boolean;
}
export interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText?: string;
  readonly time: number;
  readonly headers: Record<string, string>;
  readonly body: string;
  readonly error: string | null;
}
export interface CurlEnv {
  LV_URL: string;
  LV_METHOD: string;
  LV_TIMEOUT: string;
  LV_CONFIG: string;
  LV_BODY_FILE?: string;
  LV_HEAD?: string;
}
export type HttpTransport = (req: HttpRequest) => Promise<HttpResponse>;
export type HttpTransportWrapper = (req: HttpRequest, real: HttpTransport) => Promise<HttpResponse>;
export const HTTP_SCRIPT = [
  'PATH="$PATH:/usr/bin:/bin"',
  'curl -q -g -sS -m "$LV_TIMEOUT" -X "$LV_METHOD" -D - -w \'\\n@@LV %{http_code} %{time_total}\\n\' ${LV_HEAD:+--head} ${LV_BODY_FILE:+--data-binary "@$LV_BODY_FILE"} -K - --url "$LV_URL" <<LVEOF',
  '$LV_CONFIG',
  'LVEOF',
].join('\n');
const ACCOUNT_HOSTS: readonly string[] = [
    'vtexcommercestable.com.br',
    'vtexcommercebeta.com.br',
    'myvtex.com',
    'vtexpayments.com.br',
  ],
  PLATFORM_HOSTS: readonly string[] = [
    'api.vtex.com',
    'sp.vtex.com',
    'app.io.vtex.com',
    'api.vtexcommercestable.com.br',
    'logistics.vtexcommercestable.com.br',
    'prchub.vtexcommercestable.com.br',
    'pcs.vtexcommercestable.com.br',
  ];
export function tokenHost(url: string, account?: string | null): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const h = u.hostname.toLowerCase(),
    acc = String(account || '').toLowerCase();
  if (PLATFORM_HOSTS.includes(h)) return true;
  for (const d of ACCOUNT_HOSTS) {
    if (!h.endsWith('.' + d)) continue;
    if (account === undefined) return true;
    const label = h.slice(0, -d.length - 1);
    return !!acc && (label === acc || label.endsWith('--' + acc));
  }
  return false;
}
export function httpEnv(req: HttpRequest): CurlEnv {
  const method = String(req.method || 'GET').toUpperCase();
  if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(method)) throw new Error('Unknown method ' + method);
  let u: URL;
  try {
    u = new URL(req.url);
  } catch {
    throw new Error('That is not a full URL');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only http and https URLs can be requested');
  const esc = (v: string): string =>
    String(v)
      .replace(/[\r\n]+/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
  const lines: string[] = [];
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (v == null || v === '') continue;
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(k)) throw new Error('"' + k + '" is not a valid header name');
    lines.push('header = "' + esc(k + ': ' + v) + '"');
  }
  const env: CurlEnv = {
    LV_URL: u.href,
    LV_METHOD: method,
    LV_TIMEOUT: String(Math.max(1, Math.round(Number(req.timeout) || 40))),
    LV_CONFIG: lines.join('\n'),
  };
  if (req.bodyFile) env.LV_BODY_FILE = req.bodyFile;
  if (method === 'HEAD') env.LV_HEAD = '1';
  return env;
}
export function parseHttp(
  stdout: string | null | undefined,
  stderr: string | null | undefined,
  code: number | null | undefined,
): HttpResponse {
  let text = String(stdout || ''),
    status = 0,
    time = 0;
  const at = text.lastIndexOf('\n@@LV ');
  if (at >= 0) {
    const m = text.slice(at + 6).match(/^(\d{3}) ([\d.,]+)/);
    if (m) {
      status = Number(m[1]);
      time = Number((m[2] ?? '').replace(',', '.')) || 0;
    }
    text = text.slice(0, at);
  }
  const headers: Record<string, string> = {};
  let statusText = '';
  while (/^HTTP\/[\d.]+ \d{3}/.test(text)) {
    const cut = text.indexOf('\r\n\r\n'),
      end = cut < 0 ? text.length : cut;
    const block = text.slice(0, end).split('\r\n');
    text = cut < 0 ? '' : text.slice(cut + 4);
    for (const k of Object.keys(headers)) delete headers[k];
    statusText = (block[0] ?? '').replace(/^HTTP\/[\d.]+ \d{3} ?/, '');
    for (const line of block.slice(1)) {
      const i = line.indexOf(':');
      if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
  }
  const failed = status === 0 || !!code;
  const said = String(stderr || '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => /^curl: \(\d+\)/.test(l));
  const error = failed ? (said ? said.replace(/^curl: \(\d+\) /, '') : 'The request could not be made') : null;
  return {
    ok: !failed && status >= 200 && status < 300,
    status,
    statusText,
    time,
    headers,
    body: /^\s*$/.test(text) ? '' : text,
    error,
  };
}
let httpSeq = 0;
export const canHttp = (): boolean => !!(desktop && desktop.childProcess && desktop.fs) && !win();
async function curlTransport(req: HttpRequest): Promise<HttpResponse> {
  if (!canHttp())
    return { ok: false, status: 0, headers: {}, body: '', time: 0, error: 'Requests need macOS or Linux' };
  const d = bridge();
  let file: string | null = null;
  try {
    if (req.body != null && req.body !== '') {
      const S = host();
      const dir = P(S.tmp || P(S.home, '.lazyvtex'), 'lazyvtex-http');
      await d.fs.mkdir(dir, { recursive: true });
      file = P(dir, 'body-' + Date.now() + '-' + ++httpSeq + '.txt');
      await d.fs.writeFile(file, String(req.body), 'utf8');
    }
    const vars = httpEnv({ ...req, bodyFile: file });
    const r = await d.childProcess.exec(HTTP_SCRIPT, {
      timeout: (Number(vars.LV_TIMEOUT) + 5) * 1000,
      env: { ...(envVars(null) || {}), ...vars },
    });
    return parseHttp(r.stdout, r.stderr, r.code);
  } catch (e) {
    return { ok: false, status: 0, headers: {}, body: '', time: 0, error: errorText(e) };
  } finally {
    if (file && d.fs.rm) d.fs.rm(file).catch(() => {});
  }
}
let httpTransport: HttpTransport = curlTransport;
export function setHttpTransport(fn: HttpTransportWrapper | null | undefined): void {
  httpTransport = fn ? (req) => fn(req, curlTransport) : curlTransport;
}
export async function httpRequest(req: HttpRequest): Promise<HttpResponse> {
  return httpTransport(req);
}
export function vtexRequest(env: HostEnv, req: VtexRequest): Promise<HttpResponse> {
  const s = runtimeOf(env).session,
    headers: Record<string, string | null | undefined> = { Accept: 'application/json', ...(req.headers || {}) };
  if (req.account !== undefined && (s.account || '') !== req.account)
    return Promise.resolve({
      ok: false,
      status: 0,
      statusText: '',
      headers: {},
      body: '',
      time: 0,
      error:
        'This environment changed from ' +
        (req.account || 'no account') +
        ' to ' +
        (s.account || 'no account') +
        ' before the request left. Nothing was sent',
    });
  if (req.body != null && req.body !== '' && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type'))
    headers['Content-Type'] = 'application/json';
  if (req.auth !== false && s.token && tokenHost(req.url, s.account || '')) headers.VtexIdclientAutCookie = s.token;
  return httpRequest({ ...req, headers });
}
