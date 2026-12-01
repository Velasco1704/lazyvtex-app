import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../../app/modal.js';
import { setRender } from '../../app/scheduler.js';
import type { Env, MdEntity } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { bindHost } from '../../platform/host.js';
import type { HttpRequest, HttpResponse } from '../../platform/http.js';
import { setHttpTransport } from '../../platform/http.js';
import { onToast } from '../../ui/toast.js';
import { mdDocStart, mdSaveDoc } from './documents.js';
import { mdCall, mdConfirm, mdLoadEntities, mdScan } from './service.js';
import { mdEnt, mdState } from './state.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const sent: HttpRequest[] = [];
const toasts: (string | null | undefined)[] = [];
let reply: (req: HttpRequest) => Promise<HttpResponse>;
const answer = (status: number, body = '', more: Partial<HttpResponse> = {}): HttpResponse => ({
  ok: status >= 200 && status < 300,
  status,
  time: 0.01,
  headers: {},
  body,
  error: null,
  ...more,
});
const pending = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
const confirmNow = (): unknown => {
  const m = S.modal;
  if (!m || m.type !== 'form' || !m.a.submit) throw new Error('No confirmation is open');
  return m.a.submit([]);
};
const entity = (acronym: string): MdEntity => ({ acronym, name: null, primaryKeyType: null, allowGetAll: false });

beforeEach(() => {
  sent.length = 0;
  toasts.length = 0;
  S.rt = {};
  S.modal = null;
  S.tab = 'masterdata';
  S.config.envs = [env];
  S.config.selected = env.id;
  bindHost(S, rt);
  rt(env).session = { account: 'acme', token: 'fake.token.value' };
  setRender(() => {});
  setModalRenderer(() => {});
  onToast((shown) => toasts.push(shown.text));
  reply = async () => answer(200, '[]');
  setHttpTransport(async (req) => {
    sent.push(req);
    return reply(req);
  });
});
afterEach(() => {
  setHttpTransport(null);
  onToast(null);
});

describe('mdCall', () => {
  it('reads the JSON answer and leaves no message when it worked', async () => {
    reply = async () => answer(200, '[{"acronym":"RV"}]');
    const r = await mdCall(env, 'GET', '/RV/schemas', { query: { _where: 'a=b', _fields: '' } });
    expect([r.ok, r.json, r.message]).toEqual([true, [{ acronym: 'RV' }], '']);
    expect(sent[0]?.url).toBe('https://acme.vtexcommercestable.com.br/api/dataentities/RV/schemas?_where=a%3Db');
    expect(sent[0]?.method).toBe('GET');
    expect(sent[0]?.body).toBe(null);
  });
  it('sends an object body as JSON and a text body as it is', async () => {
    await mdCall(env, 'PUT', '/RV/indices', { body: { name: 'x' } });
    await mdCall(env, 'POST', '/RV/documents', { body: '{"a":1}' });
    expect(sent.map((r) => r.body)).toEqual(['{"name":"x"}', '{"a":1}']);
  });
  it('explains in words why VTEX refused', async () => {
    const said: string[] = [];
    for (const [status, body] of [
      [403, '{"Message":"no access"}'],
      [401, ''],
      [404, ''],
      [429, '{"errors":[{"message":"slow"},{"code":1}]}'],
      [500, '{"error":{"x":1}}'],
      [400, 'not json'],
    ] as const) {
      reply = async () => answer(status, body);
      said.push((await mdCall(env, 'GET', '')).message);
    }
    expect(said).toEqual([
      'VTEX refused this login (403). Log in again, or check that your user can use Master Data: no access',
      'VTEX refused this login (401). Log in again, or check that your user can use Master Data',
      'Not found (404)',
      'Too many requests (429). Wait a moment and try again: slow; {"code":1}',
      'VTEX answered 500: {"x":1}',
      'VTEX answered 400',
    ]);
  });
  it('passes the transport error through', async () => {
    reply = async () => answer(0, '', { ok: false, error: 'Could not resolve host: x' });
    expect((await mdCall(env, 'GET', '')).message).toBe('Could not resolve host: x');
  });
  it('sends nothing when the environment is not logged in', async () => {
    rt(env).session = {};
    const r = await mdCall(env, 'GET', '');
    expect([r.ok, r.status, r.message]).toEqual([false, 0, 'This environment is not logged in to an account']);
    expect(sent).toEqual([]);
  });
});
describe('mdConfirm', () => {
  it('sends nothing until the confirmation, and says the method, the path and the account', () => {
    const run = vi.fn();
    mdConfirm(env, 'Delete it?', 'DELETE', '/RV/documents/1', 'Gone for good.', 'Delete it', run);
    const m = S.modal;
    expect(m && m.type === 'form' ? [m.a.warn, m.a.runLabel, m.a.label] : null).toEqual([
      'DELETE /api/dataentities/RV/documents/1 on the account acme. Gone for good.',
      'Delete it',
      'Delete it?',
    ]);
    expect(run).not.toHaveBeenCalled();
    confirmNow();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('drops a confirmed write when the login changed while confirming', () => {
    const run = vi.fn();
    mdConfirm(env, 'Save?', 'PATCH', '/RV/documents/1', 'Only a.', 'Save changes', run);
    rt(env).session = { account: 'storebeta', token: 'other.fake.token' };
    expect(confirmNow()).toBe(null);
    expect(run).not.toHaveBeenCalled();
    expect(toasts).toEqual([
      'This environment changed from acme to storebeta while you were confirming. Nothing was sent.',
    ]);
    rt(env).session = {};
    mdConfirm(env, 'Save?', 'PATCH', '/RV/documents/1', 'Only a.', 'Save changes', run);
    rt(env).session = { account: 'acme', token: 'fake.token.value' };
    confirmNow();
    expect(toasts[1]).toBe('This environment changed from  to acme while you were confirming. Nothing was sent.');
    expect(run).not.toHaveBeenCalled();
  });
});
describe('mdSaveDoc', () => {
  it('sends only the changed fields with PATCH after the confirmation', async () => {
    const md = mdState(env),
      es = mdEnt(md, 'RV');
    es.schemas = [{ name: 'v1', schema: { properties: { a: { type: 'integer' }, b: { type: 'string' } } } }];
    es.schema = 'v1';
    mdDocStart(es, es.schemas[0] ?? null, '7', { id: '7', a: 1, b: 'x' }, false);
    const d = es.doc;
    if (!d) throw new Error('No document');
    d.mode = 'json';
    d.text = JSON.stringify({ id: '7', a: 2, b: 'x' });
    mdSaveDoc(env, 'RV');
    const m = S.modal;
    expect(m && m.type === 'form' ? m.a.warn : null).toBe(
      'PATCH /api/dataentities/RV/documents/7 on the account acme. Only the fields you changed are sent: a.',
    );
    expect(sent).toEqual([]);
    reply = async (req) => answer(200, req.method === 'PATCH' ? '' : '[]');
    await confirmNow();
    expect(sent[0]?.method).toBe('PATCH');
    expect(sent[0]?.url).toBe('https://acme.vtexcommercestable.com.br/api/dataentities/RV/documents/7?_schema=v1');
    expect(sent[0]?.body).toBe('{"a":2}');
    expect(toasts).toContain('Document saved');
    await pending();
  });
  it('says when nothing changed and sends nothing', () => {
    const es = mdEnt(mdState(env), 'RV');
    mdDocStart(es, null, '7', { id: '7', a: 1 }, false);
    mdSaveDoc(env, 'RV');
    expect([es.doc && es.doc.err, S.modal, sent.length]).toEqual(['Nothing changed.', null, 0]);
  });
});
describe('mdLoadEntities', () => {
  it('keeps the entities that have an acronym and adds the ones created here', async () => {
    reply = async () => answer(200, '[{"acronym":"CL","name":"Customer"},{"name":"no acronym"},null,{"acronym":""}]');
    const md = mdState(env);
    md.added.push('reviews');
    await mdLoadEntities(env);
    expect(md.ents).toEqual([
      { acronym: 'CL', name: 'Customer' },
      { acronym: 'reviews', name: null, primaryKeyType: null, allowGetAll: false },
    ]);
    expect([md.busy, md.err]).toEqual([false, null]);
  });
  it('says when the answer is not a list', async () => {
    reply = async () => answer(200, '{}');
    await mdLoadEntities(env);
    expect(mdState(env).err).toBe('VTEX sent an answer that is not a list of entities');
  });
});
describe('mdScan', () => {
  const paths = (): string[] => sent.map((x) => x.url.replace(/^.*dataentities/, ''));
  const scanReply = (fail?: string): { peak: number } => {
    let open = 0;
    const seen = { peak: 0 };
    reply = async (req) => {
      open++;
      seen.peak = Math.max(seen.peak, open);
      await pending();
      open--;
      return fail && req.url.includes('/' + fail + '/') ? answer(429, '') : answer(200, '[{"name":"v1","schema":{}}]');
    };
    return seen;
  };
  it('reads the schemas two at a time until every entity is checked', async () => {
    const seen = scanReply();
    const md = mdState(env);
    md.ents = ['A', 'B', 'C', 'D', 'E'].map(entity);
    await mdScan(env);
    expect(paths()).toEqual(['/A/schemas', '/B/schemas', '/C/schemas', '/D/schemas', '/E/schemas']);
    expect(seen.peak).toBe(2);
    expect(md.scan).toEqual({ running: false, finished: true, stopped: false });
  });
  it('stops when VTEX answers 429 and clears that error, and no reader starts another read after it', async () => {
    scanReply('B');
    const md = mdState(env);
    md.ents = ['A', 'B', 'C', 'D', 'E', 'F'].map(entity);
    await mdScan(env);
    expect(paths()).toEqual(['/A/schemas', '/B/schemas', '/C/schemas']);
    expect(md.scan).toEqual({ running: false, finished: false, stopped: true });
    expect(md.e.B && [md.e.B.err, md.e.B.schemas]).toEqual([null, null]);
  });
  it('lets no reader go on after a 429, even when VTEX would answer the next read', async () => {
    let refused = false;
    reply = async (req) => {
      await pending();
      if (!refused && req.url.includes('/B/')) {
        refused = true;
        return answer(429, '');
      }
      return answer(200, '[{"name":"v1","schema":{}}]');
    };
    const md = mdState(env);
    md.ents = ['A', 'B', 'C', 'D', 'E', 'F'].map(entity);
    await mdScan(env);
    expect(paths()).toEqual(['/A/schemas', '/B/schemas', '/C/schemas']);
    expect(md.scan).toEqual({ running: false, finished: false, stopped: true });
  });
  it('reads nothing while another tab is showing', async () => {
    S.tab = 'projects';
    const md = mdState(env);
    md.ents = ['A', 'B'].map(entity);
    await mdScan(env);
    expect(sent).toEqual([]);
    expect(md.scan).toEqual({ running: false, finished: false, stopped: false });
  });
});
