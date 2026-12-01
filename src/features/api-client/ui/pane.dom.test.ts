import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formModal } from '../../../app/actions.js';
import { setModalRenderer } from '../../../app/modal.js';
import { setRender } from '../../../app/scheduler.js';
import type { ApiOperation, Env } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { setDesktop } from '../../../platform/desktop.js';
import { fakeDesktop } from '../../../platform/fake-desktop.js';
import { bindHost } from '../../../platform/host.js';
import type { HttpRequest, HttpResponse } from '../../../platform/http.js';
import { setHttpTransport } from '../../../platform/http.js';
import { el } from '../../../ui/dom.js';
import { API_PINNED, apiLib } from '../library.js';
import { apiNew, apiPick, apiRestore, apiRow, apiSend, apiState } from '../request.js';
import { paneApi } from './pane.js';

const env: Env = { id: 'qa', name: 'QA', color: '#c7eeff', home: null, folder: null };
const TOKEN = 'fake.jwt.token';
const sent: HttpRequest[] = [];
const answer: HttpResponse = {
  ok: true,
  status: 200,
  statusText: 'OK',
  time: 0.012,
  headers: { 'content-type': 'application/json' },
  body: '{"id":1}',
  error: null,
};
const op = (o: Partial<ApiOperation>): ApiOperation => ({
  id: 'GET /api/x',
  method: 'GET',
  path: '/api/x',
  summary: 'Get x',
  description: '',
  tag: 'Things',
  params: [],
  body: null,
  deprecated: false,
  ...o,
});
const mount = (): HTMLElement => {
  const root = el('div', { id: 'pane' }, paneApi(env));
  document.body.replaceChildren(root, el('div', { id: 'over' }), el('div', { id: 'toast-root' }));
  return root;
};
const find = (sel: string, root: ParentNode = document): HTMLElement => {
  const node = root.querySelector<HTMLElement>(sel);
  if (!node) throw new Error('Nothing matches ' + sel);
  return node;
};
const button = (label: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};
const labels = (sel: string): string[] => [...document.querySelectorAll(sel)].map((n) => n.textContent ?? '');
const write = (method: string, url: string, body = ''): void => {
  const a = apiState(env);
  a.req = { ...a.req, method, url, body, rows: [] };
};

beforeEach(() => {
  sent.length = 0;
  S.home = '/Users/test';
  S.platform = 'darwin';
  S.sep = '/';
  S.config.envs = [env];
  S.config.selected = env.id;
  S.rt = {};
  S.modal = null;
  rt(env).session = { account: 'acme', token: TOKEN };
  bindHost(S, rt);
  setDesktop(fakeDesktop());
  setRender(() => {});
  setModalRenderer(() => {
    const over = document.getElementById('over');
    if (over) over.replaceChildren(S.modal && S.modal.type === 'form' ? formModal(S.modal) : '');
  });
  setHttpTransport((req) => {
    sent.push(req);
    return Promise.resolve(answer);
  });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  apiLib.index = [
    { name: API_PINNED, title: 'Master Data API - v2', size: 2048 },
    { name: 'VTEX - Catalog API.json', title: 'Catalog API', size: 4096 },
  ];
  apiLib.state = 'ready';
  apiLib.error = null;
  apiLib.specs[API_PINNED] = {
    state: 'ready',
    ops: [
      {
        ...op({ id: 'GET /search', path: '/search', summary: 'Search documents', tag: 'Search' }),
        text: 'get /search',
      },
      { ...op({ id: 'POST /docs', method: 'POST', path: '/docs', summary: 'Create', tag: 'Documents' }), text: 'post' },
    ],
    servers: null,
    error: null,
  };
});
afterEach(() => {
  setHttpTransport(null);
  setDesktop(null);
  vi.unstubAllGlobals();
});

describe('paneApi', () => {
  it('says the client needs the desktop app', () => {
    setDesktop(null);
    expect(mount().textContent).toContain('The API client is not available here');
  });
  it('asks to log in first', () => {
    rt(env).session = {};
    expect(mount().textContent).toContain('Log in to use the API client');
  });
  it('shows the collections, the request and an empty answer', () => {
    const root = mount();
    const side = find('.apic .apiside', root);
    expect(labels('.apishead .seg button')).toEqual(['Collections', 'History']);
    expect(labels('.apicoll .ell')).toEqual(['Master Data API - v2', 'Catalog API']);
    expect(find('.apicoll', side).getAttribute('aria-expanded')).toBe('true');
    expect(labels('.apitagname')).toEqual(['Search', 'Documents']);
    expect(labels('.apiop .grow')).toEqual(['Search documents', 'Create']);
    const req = find('.apimain .apireq', root);
    expect(find('select[data-fid="api-method"]', req).getAttribute('aria-label')).toBe('Method');
    const url = find('input[data-fid="api-url"]', req);
    expect(url instanceof HTMLInputElement ? url.value : '').toBe('https://acme.vtexcommercestable.com.br/api/');
    expect(find('.apiprev code', req).textContent).toBe('https://acme.vtexcommercestable.com.br/api/');
    expect(labels('.apitabs button')).toEqual(['Query', 'Headers', 'Body']);
    expect(root.querySelector('.apitabs .n')).toBe(null);
    expect(button('Send').disabled).toBe(false);
    expect(find('.apires.idle', root).textContent).toBe('Press Send and the answer shows up here.');
  });
  it('says the login goes only to VTEX hosts', () => {
    apiState(env).tab = 'headers';
    expect(find('.apiauto', mount()).textContent).toContain('added on its own for acme');
    write('GET', 'https://example.com/x');
    apiState(env).tab = 'headers';
    expect(find('.apiauto', mount()).textContent).toContain(
      'Your VTEX login is not sent to example.com, only to VTEX hosts over https.',
    );
  });
  it('fills the request from an operation and shows its docs', () => {
    apiPick(
      env,
      { name: API_PINNED, title: 'Master Data API - v2', size: 2048 },
      op({
        id: 'GET /search',
        path: '/api/{id}',
        summary: 'Get one',
        description: 'Gets one.',
        params: [
          { name: 'id', in: 'path', required: true, description: 'The id.', value: '7' },
          { name: 'X-VTEX-API-AppToken', in: 'header', required: true, description: '', value: 'secret' },
          { name: 'Cookie', in: 'header', required: true, description: '', value: 'c' },
        ],
      }),
    );
    const q = apiState(env).req;
    expect(q.url).toBe('https://acme.vtexcommercestable.com.br/api/{id}');
    expect(q.rows.map((r) => [r.kind, r.name, r.value, r.on])).toEqual([
      ['path', 'id', '7', true],
      ['header', 'Cookie', 'c', false],
    ]);
    const root = mount();
    expect(labels('.apitabs button')).toEqual(['Query 1', 'Headers 0', 'Body', 'Docs']);
    expect(find('.apititle', root).textContent).toContain('Get one');
    expect(find('.apiop.on', root).textContent).toBe('GETSearch documents');
    expect(find('.apiprev code', root).textContent).toBe('https://acme.vtexcommercestable.com.br/api/7');
  });
  it('counts the rows that are sent on the tabs that have rows', () => {
    write('GET', 'https://acme.myvtex.com/api/x');
    const a = apiState(env);
    mount();
    button('Add parameter').click();
    expect(a.req.rows.map((r) => [r.kind, r.name])).toEqual([['query', '']]);
    mount();
    expect(labels('.apitabs button')).toEqual(['Query 0', 'Headers', 'Body']);
    const row = a.req.rows[0];
    if (row) row.name = 'q';
    a.req.rows.push(apiRow(a, 'header', 'X-One', 'a'));
    mount();
    expect(labels('.apitabs button')).toEqual(['Query 1', 'Headers 1', 'Body']);
  });
});

describe('apiSend', () => {
  it('sends a GET at once, with the login only to the account host, and shows the answer', async () => {
    write('GET', 'https://acme.myvtex.com/api/x');
    apiSend(env);
    expect(S.modal).toBe(null);
    await vi.waitFor(() => expect(apiState(env).res).not.toBe(null));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.method).toBe('GET');
    expect(sent[0]?.headers?.VtexIdclientAutCookie).toBe(TOKEN);
    const a = apiState(env);
    expect(a.res?.text).toBe('{\n  "id": 1\n}');
    expect(a.res?.ms).toBe(12);
    expect(a.history.map((h) => [h.method, h.url, h.status])).toEqual([['GET', 'https://acme.myvtex.com/api/x', 200]]);
    expect(JSON.stringify(a.res)).not.toContain(TOKEN);
    expect(JSON.stringify(a.history)).not.toContain(TOKEN);
    const root = mount();
    expect(find('.apistatus', root).textContent).toBe('200 OK');
    expect(find('.apistatus', root).className).toContain('green');
    expect(button('Copy as cURL')).toBeTruthy();
  });
  it('asks before a write and sends it with the login of the account shown', async () => {
    write('POST', 'https://acme.myvtex.com/api/x', '{"a":1}');
    mount();
    apiSend(env);
    expect(sent).toHaveLength(0);
    const dialog = find('#over [role="dialog"]');
    expect(dialog.getAttribute('aria-label')).toBe('POST /api/x?');
    expect(dialog.textContent).toContain(
      'Sends POST to https://acme.myvtex.com/api/x with the login of acme. It can change or delete data in that account.',
    );
    button('Send it').click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.method).toBe('POST');
    expect(sent[0]?.body).toBe('{"a":1}');
    expect(sent[0]?.headers?.VtexIdclientAutCookie).toBe(TOKEN);
  });
  it('sends nothing when the login changed while confirming', () => {
    write('DELETE', 'https://acme.myvtex.com/api/x');
    mount();
    apiSend(env);
    rt(env).session = { account: 'other', token: 'other.fake.token' };
    button('Send it').click();
    expect(sent).toHaveLength(0);
    expect(find('#toast-root').textContent).toBe(
      'This environment changed from acme to other while you were confirming. Nothing was sent.',
    );
  });
  it('asks before a write to another host and sends it without the login', async () => {
    write('PUT', 'https://example.com/api/x', '{}');
    mount();
    apiSend(env);
    expect(find('#over [role="dialog"]').textContent).toContain(
      'Sends PUT to https://example.com/api/x. Your VTEX login is not sent, because this address does not belong to acme.',
    );
    button('Send it').click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.headers?.VtexIdclientAutCookie).toBe(undefined);
  });
  it('asks for the missing path variables and sends nothing', () => {
    write('GET', 'https://acme.myvtex.com/api/{id}');
    apiState(env).req.rows = [];
    apiSend(env);
    expect(apiState(env).notice).toBe('Fill in the path variable id before sending.');
    expect(sent).toHaveLength(0);
    expect(find('.apinotice', mount()).textContent).toBe('Fill in the path variable id before sending.');
  });
  describe('New request', () => {
    const urlInput = (): HTMLInputElement => {
      const n = find('input[data-fid="api-url"]');
      if (!(n instanceof HTMLInputElement)) throw new Error('The URL is not an input');
      return n;
    };
    const base = 'https://acme.vtexcommercestable.com.br/api/';
    it('draws the blank request and puts the caret after the base, even when it was already blank', async () => {
      const root = mount();
      document.body.append(root);
      apiNew(env);
      mount();
      await Promise.resolve();
      expect(document.activeElement).toBe(urlInput());
      expect([urlInput().value, urlInput().selectionStart, urlInput().selectionEnd]).toEqual([
        base,
        base.length,
        base.length,
      ]);
      expect(find('.apititle .white').textContent).toBe('New request');
      expect(labels('.apirow[data-name]')).toEqual([]);
      (document.activeElement as HTMLElement).blur();
      apiNew(env);
      mount();
      await Promise.resolve();
      expect(document.activeElement).toBe(urlInput());
    });
    it('clears the rows, the body and the answer of the request that was open', async () => {
      apiPick(
        env,
        { name: API_PINNED, title: 'Master Data API - v2', size: 1 },
        op({ method: 'POST', body: '{"a":1}' }),
      );
      apiNew(env);
      mount();
      await Promise.resolve();
      const a = apiState(env);
      expect([a.req.method, a.req.url, a.req.rows.length, a.req.body, a.req.source, a.res]).toEqual([
        'GET',
        base,
        0,
        '',
        null,
        null,
      ]);
      expect(find('select[data-fid="api-method"]') instanceof HTMLSelectElement).toBe(true);
    });
    it('moves the focus once: a render after it leaves the focus alone', async () => {
      apiNew(env);
      mount();
      await Promise.resolve();
      expect(apiState(env).focusUrl).toBe(false);
      (document.activeElement as HTMLElement).blur();
      mount();
      await Promise.resolve();
      expect(document.activeElement).not.toBe(urlInput());
    });
    it('keeps what picking an operation and restoring from history did', async () => {
      const a = apiState(env);
      apiPick(env, { name: API_PINNED, title: 'Master Data API - v2', size: 1 }, op({ method: 'POST', path: '/docs' }));
      const snap = { ...a.req };
      expect([a.req.method, a.req.url, a.focusUrl]).toEqual(['POST', base.replace('/api/', '') + '/docs', false]);
      apiRestore(env, {
        id: 1,
        method: 'POST',
        url: snap.url,
        status: 200,
        error: null,
        ms: 1,
        at: 1,
        snap,
      });
      mount();
      await Promise.resolve();
      expect(a.focusUrl).toBe(false);
      expect(document.activeElement).not.toBe(urlInput());
    });
  });
});
