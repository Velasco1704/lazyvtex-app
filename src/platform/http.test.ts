import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HostSession, HostState } from './host.js';
import { bindHost } from './host.js';
import type { HttpRequest } from './http.js';
import { HTTP_SCRIPT, httpEnv, parseHttp, setHttpTransport, tokenHost, vtexRequest } from './http.js';

describe('httpEnv', () => {
  it('turns a request into curl variables, headers escaped on one line each', () => {
    expect(
      httpEnv({
        method: 'get',
        url: 'https://acme.vtexcommercestable.com.br/api/dataentities/RV/search?_where=a%3Db',
        headers: {
          Accept: 'application/json',
          VtexIdclientAutCookie: 'tok.en',
          'X-Note': 'say "hi" \\ there\nnext',
          Empty: '',
        },
        bodyFile: '/tmp/b.txt',
      }),
    ).toEqual({
      LV_URL: 'https://acme.vtexcommercestable.com.br/api/dataentities/RV/search?_where=a%3Db',
      LV_METHOD: 'GET',
      LV_TIMEOUT: '40',
      LV_CONFIG:
        'header = "Accept: application/json"\nheader = "VtexIdclientAutCookie: tok.en"\nheader = "X-Note: say \\"hi\\" \\\\ there next"',
      LV_BODY_FILE: '/tmp/b.txt',
    });
  });
  it('rejects unknown methods, non-http URLs and bad header names', () => {
    expect(() => httpEnv({ method: 'TRACE', url: 'https://a.vtex.com' })).toThrow(/Unknown method/);
    expect(() => httpEnv({ url: 'file:///etc/passwd' })).toThrow(/Only http and https/);
    expect(() => httpEnv({ url: 'https://a.vtex.com', headers: { 'Bad Name': 'x' } })).toThrow(
      /not a valid header name/,
    );
  });
  it('marks HEAD requests and falls back to the default timeout', () => {
    expect(httpEnv({ method: 'head', url: 'https://a.vtex.com' }).LV_HEAD).toBe('1');
    expect(httpEnv({ url: 'https://a.vtex.com', timeout: 'soon' }).LV_TIMEOUT).toBe('40');
  });
});
describe('HTTP_SCRIPT', () => {
  it('sends the headers to curl on stdin, never as an argument', () => {
    expect(!HTTP_SCRIPT.includes('tok') && /-K - --url "\$LV_URL" <<LVEOF\n\$LV_CONFIG\nLVEOF$/.test(HTTP_SCRIPT)).toBe(
      true,
    );
    expect(HTTP_SCRIPT).toMatch(/\$\{LV_HEAD:\+--head\}/);
  });
  it('runs under /bin/sh with -q -g first and keeps the token out of argv', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-http-')),
      home = path.join(dir, 'home');
    try {
      fs.mkdirSync(home);
      fs.writeFileSync(path.join(home, '.curlrc'), '-L\n');
      fs.writeFileSync(
        path.join(dir, 'curl'),
        '#!/bin/sh\nfor a in "$@"; do printf \'%s\\n\' "$a" >> "$LV_PROBE/argv"; done\ncat > "$LV_PROBE/stdin"\nprintf \'HTTP/2 204 \\r\\nx-probe: yes\\r\\n\\r\\n\\n@@LV 204 0.010\\n\'\n',
        { mode: 0o755 },
      );
      fs.writeFileSync(path.join(dir, 'body.txt'), '{"a":1}');
      const env = httpEnv({
        method: 'DELETE',
        url: 'https://acme.vtexcommercestable.com.br/api/dataentities/CL/documents/x?ids=[1-5]&fq={a,b}',
        headers: { VtexIdclientAutCookie: 'secret.token.value', 'X-Try': 'a"\nurl = "https://evil.example' },
        bodyFile: path.join(dir, 'body.txt'),
      });
      const r = spawnSync('/bin/sh', ['-c', HTTP_SCRIPT], {
        env: { PATH: dir + ':/usr/bin:/bin', HOME: home, LV_PROBE: dir, ...env },
        encoding: 'utf8',
      });
      const argv = fs.readFileSync(path.join(dir, 'argv'), 'utf8').split('\n').filter(Boolean),
        stdin = fs.readFileSync(path.join(dir, 'stdin'), 'utf8');
      expect(argv.slice(0, 2)).toEqual(['-q', '-g']);
      expect(!argv.includes('-L') && !argv.includes('--location')).toBe(true);
      expect(argv.join(' ')).not.toContain('secret.token.value');
      expect(argv[argv.length - 1]).toBe(
        'https://acme.vtexcommercestable.com.br/api/dataentities/CL/documents/x?ids=[1-5]&fq={a,b}',
      );
      expect(argv.includes('@' + path.join(dir, 'body.txt')) && argv.includes('DELETE')).toBe(true);
      expect(stdin).toBe(
        'header = "VtexIdclientAutCookie: secret.token.value"\nheader = "X-Try: a\\" url = \\"https://evil.example"\n',
      );
      expect([parseHttp(r.stdout, r.stderr, r.status).status, r.status]).toEqual([204, 0]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
describe('tokenHost', () => {
  it('sends the login only to hosts of its own account', () => {
    expect(
      [
        'https://acme.vtexcommercestable.com.br/a',
        'https://dev--acme.myvtex.com/a',
        'https://acme.vtexpayments.com.br/a',
        'https://api.vtex.com/acme/x',
        'https://other.vtexcommercestable.com.br/a',
        'https://dev--other.myvtex.com/a',
        'https://notacme.myvtex.com/a',
        'https://x.acme.myvtex.com/a',
        'https://acme.evil.com/a',
      ].map((u) => tokenHost(u, 'Acme')),
    ).toEqual([true, true, true, true, false, false, false, false, false]);
    expect(tokenHost('https://acme.myvtex.com/a', '')).toBe(false);
  });
  it('accepts only the platform hosts the API documents name', () => {
    expect(
      [
        'https://status.vtex.com/',
        'https://community.vtex.com/',
        'https://vtex.com/',
        'https://api.vtexcommercestable.com.br/api/x',
        'https://sp.vtex.com/event-api',
      ].map((u) => tokenHost(u, 'acme')),
    ).toEqual([false, false, false, true, true]);
  });
  it('without an account accepts any account host over https only', () => {
    expect([
      tokenHost('https://acme.vtexcommercestable.com.br/a'),
      tokenHost('https://api.vtex.com/x'),
      tokenHost('https://acme.myvtex.com'),
      tokenHost('http://acme.myvtex.com'),
      tokenHost('https://evil.com/vtex.com'),
      tokenHost('https://vtex.com.evil.io/'),
      tokenHost('https://user@acme.myvtex.com/'),
      tokenHost('nope'),
    ]).toEqual([true, true, true, false, false, false, false, false]);
  });
});
describe('vtexRequest', () => {
  const fakeHost: HostState = {
    home: '/Users/me',
    sep: '/',
    platform: 'darwin',
    tmp: '/tmp',
    baseEnv: null,
    gitconfig: false,
    vtex: '/usr/local/bin/vtex',
    vtexError: null,
    config: { bin: 'vtex' },
    can: { notify: false },
  };
  const env = { id: 'e1', home: null };
  const url = 'https://acme.vtexcommercestable.com.br/api/dataentities/RV/documents';
  const sent: HttpRequest[] = [];
  let session: HostSession = {};
  beforeEach(() => {
    sent.length = 0;
    session = {};
    bindHost(fakeHost, () => ({ session }));
    setHttpTransport(async (req) => {
      sent.push(req);
      return { ok: true, status: 201, headers: {}, body: '', time: 0.01, error: null };
    });
  });
  afterEach(() => {
    setHttpTransport(null);
  });
  it('sends nothing when the request is bound to another account than the one logged in', async () => {
    session = { account: 'storebeta', token: 'tok-fake' };
    const r = await vtexRequest(env, { method: 'POST', url, body: '{"rating":5}', account: 'acme' });
    expect(sent).toStrictEqual([]);
    expect(r).toStrictEqual({
      ok: false,
      status: 0,
      statusText: '',
      headers: {},
      body: '',
      time: 0,
      error: 'This environment changed from acme to storebeta before the request left. Nothing was sent',
    });
  });
  it('says no account on the side that has none, and still sends nothing', async () => {
    const loggedOut = await vtexRequest(env, { method: 'DELETE', url: url + '/x', account: 'acme' });
    session = { account: 'acme', token: 'tok-fake' };
    const loggedIn = await vtexRequest(env, { method: 'PATCH', url: url + '/x', body: '{}', account: '' });
    expect(sent).toStrictEqual([]);
    expect([loggedOut.error, loggedIn.error]).toStrictEqual([
      'This environment changed from acme to no account before the request left. Nothing was sent',
      'This environment changed from no account to acme before the request left. Nothing was sent',
    ]);
  });
  it('sends a request bound to the account that is logged in, with its token', async () => {
    session = { account: 'acme', token: 'tok-fake' };
    const r = await vtexRequest(env, { method: 'POST', url, body: '{"rating":5}', account: 'acme' });
    expect(sent).toStrictEqual([
      {
        method: 'POST',
        url,
        body: '{"rating":5}',
        account: 'acme',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', VtexIdclientAutCookie: 'tok-fake' },
      },
    ]);
    expect([r.ok, r.status]).toStrictEqual([true, 201]);
  });
  it('sends a request that names no account, and one bound to no login while nobody is logged in', async () => {
    session = { account: 'storebeta', token: 'tok-fake' };
    await vtexRequest(env, { url: 'https://storebeta.vtexcommercestable.com.br/api/x' });
    session = {};
    await vtexRequest(env, { url, account: '' });
    expect(sent.map((req) => [req.url, req.headers?.VtexIdclientAutCookie])).toStrictEqual([
      ['https://storebeta.vtexcommercestable.com.br/api/x', 'tok-fake'],
      [url, undefined],
    ]);
  });
});
describe('parseHttp', () => {
  it('skips interim responses and keeps the last status, headers and body', () => {
    const ok = parseHttp(
      'HTTP/1.1 100 Continue\r\n\r\nHTTP/2 200 \r\nContent-Type: application/json\r\nREST-Content-Range: resources 0-2/342\r\n\r\n[{"a":"x\\n@@LV"}]\n@@LV 200 0,352\n',
      '',
      0,
    );
    expect(ok).toEqual({
      ok: true,
      status: 200,
      statusText: '',
      time: 0.352,
      headers: { 'content-type': 'application/json', 'rest-content-range': 'resources 0-2/342' },
      body: '[{"a":"x\\n@@LV"}]',
      error: null,
    });
  });
  it('reports a refusal and a failed connection', () => {
    const denied = parseHttp('HTTP/2 403 \r\nx: y\r\n\r\n\n@@LV 403 0.1\n', '', 0);
    expect([denied.ok, denied.status, denied.body, denied.error]).toEqual([false, 403, '', null]);
    const down = parseHttp('\n@@LV 000 0.000\n', 'curl: (6) Could not resolve host: x\nmore text', 6);
    expect([down.ok, down.status, down.error]).toEqual([false, 0, 'Could not resolve host: x']);
  });
});
