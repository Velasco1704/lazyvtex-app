import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiState, Env } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { apiBlank, apiBuild, apiCurl, apiPathOf, apiRow, apiState, apiSyncPath } from './request.js';

const env: Env = { id: 'qa', name: 'QA', color: '#c7eeff', home: null, folder: null };
const TOKEN = 'fake.jwt.token';
const draft = (a: ApiState, method: string, url: string, body = ''): void => {
  a.req = { ...a.req, method, url, body, rows: [] };
};

beforeEach(() => {
  S.rt = {};
  rt(env).session = { account: 'acme', token: TOKEN };
});

describe('apiPathOf', () => {
  it('shows the decoded path and the query of a URL', () => {
    expect(apiPathOf('https://acme.myvtex.com/api/a%20b?x=1')).toBe('/api/a b?x=1');
  });
  it('shows text that is not a URL as it is', () => {
    expect(apiPathOf('not a url')).toBe('not a url');
  });
});

describe('apiBlank', () => {
  it('starts a request on the API of the account', () => {
    expect(apiBlank(env).url).toBe('https://acme.vtexcommercestable.com.br/api/');
  });
  it('starts with https:// when the environment is not logged in', () => {
    rt(env).session = {};
    expect(apiBlank(env)).toEqual({
      title: 'New request',
      source: null,
      method: 'GET',
      url: 'https://',
      rows: [],
      body: '',
      docs: null,
    });
  });
});

describe('apiRow and apiSyncPath', () => {
  it('numbers rows and turns them on unless asked not to', () => {
    const a = apiState(env);
    const one = apiRow(a, 'query', 'q', null);
    const two = apiRow(a, 'header', 'X', 'v', { on: false, required: true, description: 'd' });
    expect(one).toEqual({ id: 1, kind: 'query', name: 'q', value: '', on: true, required: false, description: '' });
    expect(two).toEqual({ id: 2, kind: 'header', name: 'X', value: 'v', on: false, required: true, description: 'd' });
  });
  it('keeps one path row per variable of the URL, in order, and keeps what was typed', () => {
    const a = apiState(env);
    draft(a, 'GET', 'https://acme.myvtex.com/{b}/{a}/{b}');
    a.req.rows.push(apiRow(a, 'query', 'keep', '1'));
    expect(apiSyncPath(a)).toBe(true);
    expect(a.req.rows.map((r) => [r.kind, r.name, r.required])).toEqual([
      ['path', 'b', true],
      ['path', 'a', true],
      ['query', 'keep', false],
    ]);
    const typed = a.req.rows[0];
    if (typed) typed.value = 'x';
    expect(apiSyncPath(a)).toBe(false);
    a.req.url = 'https://acme.myvtex.com/{a}/{b}';
    expect(apiSyncPath(a)).toBe(true);
    expect(a.req.rows.map((r) => r.name)).toEqual(['a', 'b', 'keep']);
    expect(a.req.rows[1]).toBe(typed);
  });
});

describe('apiBuild', () => {
  it('fills the path, adds the query and binds the request to the account shown', () => {
    const a = apiState(env);
    draft(a, 'GET', 'https://acme.vtexcommercestable.com.br/api/dataentities/{entity}/search?x=1#frag', '{"a":1}');
    apiSyncPath(a);
    const path = a.req.rows[0];
    if (path) path.value = 'RV';
    a.req.rows.push(apiRow(a, 'query', '_where', 'a=b'), apiRow(a, 'query', 'off', '1', { on: false }));
    expect(apiBuild(env, a)).toEqual({
      method: 'GET',
      url: 'https://acme.vtexcommercestable.com.br/api/dataentities/RV/search?x=1&_where=a%3Db',
      headers: {},
      body: '',
      missing: [],
      vtex: true,
      account: 'acme',
    });
  });
  it('lists the path variables still missing', () => {
    const a = apiState(env);
    draft(a, 'POST', 'https://acme.myvtex.com/{id}', '{}');
    apiSyncPath(a);
    expect(apiBuild(env, a).missing).toEqual(['id']);
  });
  it('fills path variables named __proto__, constructor or toString like any other', () => {
    for (const name of ['__proto__', 'constructor', 'toString']) {
      const a = apiState(env);
      draft(a, 'GET', 'https://acme.myvtex.com/api/{' + name + '}/x');
      apiSyncPath(a);
      expect(apiBuild(env, a).missing).toEqual([name]);
      const row = a.req.rows[0];
      if (row) row.value = 'v 1';
      expect(apiBuild(env, a)).toEqual({
        method: 'GET',
        url: 'https://acme.myvtex.com/api/v%201/x',
        headers: {},
        body: '',
        missing: [],
        vtex: true,
        account: 'acme',
      });
    }
  });
  it('leaves a variable named like a property of every object missing when no row fills it', () => {
    const a = apiState(env);
    draft(a, 'GET', 'https://acme.myvtex.com/api/{__proto__}/{constructor}/{toString}');
    expect(apiBuild(env, a).missing).toEqual(['__proto__', 'constructor', 'toString']);
  });
  it('drops a login header typed by hand when the login goes on its own, and keeps one header per name', () => {
    const a = apiState(env);
    draft(a, 'POST', 'https://acme.myvtex.com/api/x', '{}');
    a.req.rows.push(
      apiRow(a, 'header', 'VtexIdclientAutCookie', 'typed.by.hand'),
      apiRow(a, 'header', 'content-type', 'text/plain'),
      apiRow(a, 'header', 'X-One', 'a'),
      apiRow(a, 'header', 'x-one', 'b'),
    );
    const b = apiBuild(env, a);
    expect(b.vtex).toBe(true);
    expect(b.headers).toEqual({ 'Content-Type': 'text/plain', 'x-one': 'b' });
    expect(b.body).toBe('{}');
  });
  it('does not mark a host of another account or outside VTEX for the login', () => {
    const a = apiState(env);
    for (const url of [
      'https://other.vtexcommercestable.com.br/api/x',
      'https://example.com/api/x',
      'http://acme.vtexcommercestable.com.br/api/x',
    ]) {
      draft(a, 'GET', url);
      expect(apiBuild(env, a).vtex).toBe(false);
    }
    draft(a, 'GET', 'https://example.com/api/x');
    a.req.rows.push(apiRow(a, 'header', 'VtexIdclientAutCookie', 'typed.by.hand'));
    expect(apiBuild(env, a).headers).toEqual({ VtexIdclientAutCookie: 'typed.by.hand' });
  });
  it('sends no body with GET or HEAD', () => {
    const a = apiState(env);
    draft(a, 'HEAD', 'https://acme.myvtex.com/x', '{"a":1}');
    expect(apiBuild(env, a).body).toBe('');
  });
});

describe('apiCurl', () => {
  it('never contains the token, only a placeholder for the login', () => {
    const text = apiCurl({
      method: 'POST',
      url: 'https://acme.myvtex.com/api/x',
      headers: { VtexIdclientAutCookie: TOKEN },
      body: '{"a":1}',
      vtex: true,
      account: 'acme',
    });
    expect(text).not.toContain(TOKEN);
    expect(text).toBe(
      [
        "curl -X POST 'https://acme.myvtex.com/api/x'",
        "-H 'Accept: application/json'",
        "-H 'Content-Type: application/json'",
        '-H "VtexIdclientAutCookie: $VTEX_TOKEN"',
        '--data-raw \'{"a":1}\'',
      ].join(' \\\n  '),
    );
  });
  it('keeps the Accept and Content-Type that were sent and adds no login for another host', () => {
    expect(
      apiCurl({
        method: 'PUT',
        url: 'https://example.com/x',
        headers: { accept: 'text/plain', 'content-type': 'text/csv' },
        body: 'a,b',
        vtex: false,
        account: 'acme',
      }),
    ).toBe(
      [
        "curl -X PUT 'https://example.com/x'",
        "-H 'accept: text/plain'",
        "-H 'content-type: text/csv'",
        "--data-raw 'a,b'",
      ].join(' \\\n  '),
    );
  });
});
