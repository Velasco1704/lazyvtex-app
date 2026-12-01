import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setRender } from '../../../app/scheduler.js';
import type { Env, MdState } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { setDesktop } from '../../../platform/desktop.js';
import { fakeDesktop } from '../../../platform/fake-desktop.js';
import { bindHost } from '../../../platform/host.js';
import type { HttpRequest } from '../../../platform/http.js';
import { setHttpTransport } from '../../../platform/http.js';
import { mdDocStart } from '../documents.js';
import { failed } from '../domain/json.js';
import { readSchema } from '../domain/schema.js';
import { mdLoadSchemas } from '../service.js';
import { mdEnt, mdState } from '../state.js';
import { paneMasterData } from './pane.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const sent: HttpRequest[] = [];
const show = (): void => document.body.replaceChildren(...paneMasterData(env));
const all = (sel: string): Element[] => [...document.querySelectorAll(sel)];
const one = (sel: string): Element => {
  const found = document.querySelector(sel);
  if (!found) throw new Error('Nothing matches ' + sel);
  return found;
};
const texts = (sel: string): string[] => all(sel).map((x) => x.textContent || '');
const loaded = (): MdState => {
  const md = mdState(env);
  md.ents = [
    { acronym: 'CL', name: 'Customer', primaryKeyType: 'id', allowGetAll: false },
    { acronym: 'reviews', name: null, primaryKeyType: null, allowGetAll: false },
  ];
  md.scan = { running: false, finished: true, stopped: false };
  mdEnt(md, 'CL').schemas = [];
  const es = mdEnt(md, 'reviews');
  es.schemas = [
    {
      name: 'v1',
      schema: {
        properties: { rating: { type: 'integer' }, text: { type: 'string' } },
        'v-security': { publicWrite: ['rating'] },
      },
    },
  ];
  es.schema = 'v1';
  es.res = { rows: [{ id: '1', rating: 5 }, { rating: 2 }], from: 0, total: 2, time: 0.012 };
  return md;
};

beforeEach(() => {
  sent.length = 0;
  S.rt = {};
  S.platform = 'darwin';
  S.tab = 'masterdata';
  S.config.envs = [env];
  S.config.selected = env.id;
  bindHost(S, rt);
  setDesktop(fakeDesktop());
  setRender(() => {});
  setHttpTransport(async (req) => {
    sent.push(req);
    return { ok: false, status: 0, time: 0, headers: {}, body: '', error: 'No network in tests' };
  });
  rt(env).session = { account: 'acme', token: 'fake.token.value' };
  document.body.replaceChildren();
});
afterEach(() => {
  setHttpTransport(null);
  setDesktop(null);
});

describe('paneMasterData', () => {
  it('explains what it needs before it shows anything', () => {
    setDesktop(null);
    show();
    expect(texts('.empty')).toEqual(['Master Data needs macOS or Linux, with the desktop app able to run commands.']);
    setDesktop(fakeDesktop());
    rt(env).session = {};
    show();
    expect(texts('.empty')).toEqual(['Log in to an account to work with its Master Data.']);
    expect(sent).toEqual([]);
  });
  it('lists the entities with a padlock that says who can use them', () => {
    loaded();
    show();
    expect(one('.md > .mdside').nextElementSibling?.getAttribute('data-scroll')).toBe('mdmain');
    expect(one('.mdside .mdcap').textContent).toBe('acme');
    const list = one('.mdlist');
    expect([list.getAttribute('role'), list.getAttribute('aria-label')]).toEqual(['listbox', 'Data entities']);
    const ents = all('.mdlist .mdent');
    expect(ents.map((x) => [x.getAttribute('data-access'), x.getAttribute('aria-selected'), x.textContent])).toEqual([
      ['closed', 'false', 'CustomerCL'],
      ['write', 'false', 'reviewsv2'],
    ]);
    expect(all('.mdent .mdlock').map((x) => [x.className, x.getAttribute('aria-label')])).toEqual([
      ['mdlock closed legacy', 'Closed'],
      ['mdlock write', 'Open to write'],
    ]);
    expect(one('.mdopenbtn').textContent).toBe('1');
    expect(all('.mdside p[role="status"]')).toEqual([]);
    expect(one('.mdmain .empty b').textContent).toBe('2 data entities in acme');
    expect(sent).toEqual([]);
  });
  it('says how far the access check is while schemas are still unread', () => {
    const md = loaded();
    const cl = md.e.CL;
    if (cl) cl.schemas = null;
    show();
    expect(texts('.mdside p[role="status"]')).toEqual(['Checking who can use each entity: 1 of 2']);
  });
  it('shows only the open entities when asked, and picks one on click', () => {
    const md = loaded();
    md.onlyOpen = true;
    show();
    expect(all('.mdent').map((x) => x.getAttribute('data-access'))).toEqual(['write']);
    expect(one('.mdopenbtn').getAttribute('aria-pressed')).toBe('true');
    md.onlyOpen = false;
    show();
    const first = all('.mdent')[0];
    if (!(first instanceof HTMLButtonElement)) throw new Error('No entity button');
    first.click();
    expect(md.sel).toBe('CL');
  });
  it('shows an entity with its access, its sections and its documents', () => {
    const md = loaded();
    md.sel = 'reviews';
    show();
    expect(one('.mdent.on').getAttribute('aria-selected')).toBe('true');
    expect(one('.mdhead h2').textContent).toBe('reviews');
    expect(one('.mdhead .mdaccess').className).toBe('mdaccess write');
    expect(one('.mdhead .mdaccess').textContent).toBe('Open to write');
    expect(all('.mdtabs [role="tab"]').map((x) => [x.textContent, x.getAttribute('aria-selected')])).toEqual([
      ['Documents2', 'true'],
      ['Schemas1', 'false'],
      ['Triggers', 'false'],
      ['Indices', 'false'],
    ]);
    expect(all('.mdquery input').map((x) => [x.getAttribute('data-fid'), x.getAttribute('placeholder')])).toEqual([
      ['mdwhere', 'approved=true AND rating>3'],
      ['mdfields', '_all'],
      ['mdsort', 'createdIn DESC'],
    ]);
    expect(texts('.mdtable thead th')).toEqual(['id', 'rating']);
    expect(all('.mdtable tbody tr').map((x) => [x.className, x.getAttribute('tabindex'), x.textContent])).toEqual([
      [' mdrow', '0', '15'],
      ['', null, '2'],
    ]);
    expect(one('.mdtablewrap + .row .grow').textContent).toBe('1–2 of 2 · 12 ms');
    expect(sent).toEqual([]);
  });
  it('offers the next page only when there is one, and asks for the next fifteen documents', async () => {
    const md = loaded();
    md.sel = 'reviews';
    const es = mdEnt(md, 'reviews');
    const docs = (n: number, from = 0): { id: string }[] =>
      Array.from({ length: n }, (_, i) => ({ id: 'doc-' + (from + i + 1) }));
    const next = (): HTMLButtonElement => {
      const found = all('.mdtablewrap + .row button').find((b) => b.textContent === 'Next');
      if (!(found instanceof HTMLButtonElement)) throw new Error('No Next button');
      return found;
    };
    const pages: [string | null, boolean][] = [];
    for (const res of [
      { rows: docs(15), from: 0, total: null },
      { rows: docs(14), from: 0, total: null },
      { rows: docs(15), from: 0, total: 16 },
      { rows: docs(1, 15), from: 15, total: 16 },
      { rows: docs(15), from: 0, total: 15 },
    ]) {
      es.res = res;
      show();
      pages.push([one('.mdtablewrap + .row .grow').textContent, next().disabled]);
    }
    expect(pages).toEqual([
      ['1–15', false],
      ['1–14', true],
      ['1–15 of 16', false],
      ['16–16 of 16', true],
      ['1–15 of 15', true],
    ]);
    es.res = { rows: docs(15), from: 0, total: 23 };
    show();
    next().click();
    expect(es.q.page).toBe(1);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect([sent[0]?.method, sent[0]?.url.split('?')[0], sent[0]?.headers?.['REST-Range']]).toEqual([
      'GET',
      'https://acme.vtexcommercestable.com.br/api/dataentities/reviews/search',
      'resources=15-30',
    ]);
  });
  it('shows an open document as JSON with the PATCH note and the save button', () => {
    const md = loaded();
    md.sel = 'reviews';
    const es = mdEnt(md, 'reviews');
    mdDocStart(es, es.schemas?.[0] ?? null, '1', { id: '1', rating: 5 }, false);
    if (es.doc) es.doc.mode = 'json';
    show();
    expect(one('.mddoc h3').textContent).toBe('Document 1');
    expect(texts('.mddoc .seg button')).toEqual(['Form', 'JSON']);
    expect(one('.mddoc .seg button.on').textContent).toBe('JSON');
    const area = one('textarea[data-fid="mddoc"]');
    expect(area instanceof HTMLTextAreaElement ? JSON.parse(area.value) : null).toEqual({ id: '1', rating: 5 });
    expect(one('.mddoc [role="status"]').textContent).toBe('Valid JSON · 2 fields');
    expect(texts('.mddoc .btn.primary')).toEqual(['Save changes…']);
    expect(texts('.mddoc .tiny.mute.grow')).toEqual([
      'Only the fields you changed are sent (PATCH), after you confirm.',
    ]);
  });
  it('shows an open document as JSON, as for an entity with no schema, when its schemas come back empty', async () => {
    const md = loaded();
    md.sel = 'reviews';
    const es = mdEnt(md, 'reviews');
    mdDocStart(es, es.schemas?.[0] ?? null, '1', { id: '1', rating: 5 }, false);
    show();
    const rating = one('.mddrow[data-field="rating"] input');
    if (!(rating instanceof HTMLInputElement)) throw new Error('No rating field');
    rating.value = '4';
    rating.dispatchEvent(new Event('input'));
    setHttpTransport(async (req) => {
      sent.push(req);
      return { ok: true, status: 200, time: 0, headers: {}, body: '[]', error: null };
    });
    await mdLoadSchemas(env, 'reviews');
    expect([es.schemas, es.doc?.mode]).toEqual([[], 'form']);
    show();
    expect(texts('.mddoc > p.tiny.mute')).toEqual([
      'This entity has no schema, so there is no form: write the document as JSON.',
    ]);
    expect([all('.mddoc .seg button').length, all('.mddoc .mddrow').length, es.doc?.mode]).toEqual([0, 0, 'json']);
    const area = one('textarea[data-fid="mddoc"]');
    expect(area instanceof HTMLTextAreaElement ? JSON.parse(area.value) : null).toEqual({ id: '1', rating: 4 });
  });
  it('keeps the form of an open document when its schemas come back with fields', async () => {
    const md = loaded();
    md.sel = 'reviews';
    const es = mdEnt(md, 'reviews');
    mdDocStart(es, es.schemas?.[0] ?? null, '1', { id: '1', rating: 5 }, false);
    setHttpTransport(async (req) => {
      sent.push(req);
      return {
        ok: true,
        status: 200,
        time: 0,
        headers: {},
        body: '[{"name":"v1","schema":{"properties":{"rating":{"type":"integer"}}}}]',
        error: null,
      };
    });
    await mdLoadSchemas(env, 'reviews');
    show();
    expect([texts('.mddoc .seg button'), all('.mddoc .mddrow').map((x) => x.getAttribute('data-field'))]).toEqual([
      ['Form', 'JSON'],
      ['rating'],
    ]);
    expect([es.doc?.mode, all('textarea[data-fid="mddoc"]').length]).toEqual(['form', 0]);
  });
  it('starts a new document from a schema whose property is a JSON primitive', () => {
    const md = loaded();
    md.sel = 'reviews';
    const es = mdEnt(md, 'reviews'),
      read = readSchema('{"properties":{"flag":true,"gone":false,"rating":{"type":"integer"}}}');
    if (failed(read)) throw new Error(read.error);
    es.schemas = [{ name: 'v1', schema: read.value }];
    show();
    const start = all('.mdquery button').find((b) => b.textContent === 'New document');
    if (!(start instanceof HTMLButtonElement)) throw new Error('No New document button');
    start.click();
    show();
    expect([es.doc?.isNew, es.doc?.mode, es.doc?.value]).toEqual([true, 'form', { flag: '', rating: 0 }]);
    expect(all('.mddoc .mddrow').map((x) => x.getAttribute('data-field'))).toEqual(['flag', 'gone', 'rating']);
  });
  it('shows the welcome text with the error when the entities could not be read', () => {
    const md = mdState(env);
    md.err = 'Not found (404)';
    show();
    expect(texts('.mdmain .empty')).toEqual(['Could not read the entities of acme.']);
    expect(texts('.mdside .hint.red .grow')).toEqual(['Not found (404)']);
  });
});
