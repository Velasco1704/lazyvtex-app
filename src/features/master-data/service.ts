import { act, runAction } from '../../app/actions.js';
import { schedule } from '../../app/scheduler.js';
import type { Env, MdEntity, MdIndex, MdSchema } from '../../app/state.js';
import { S, curEnv, rt } from '../../app/state.js';
import { vtexRequest } from '../../platform/http.js';
import { messageOf } from '../../shared/error.js';
import type { JsonResult } from '../../shared/json.js';
import { isRecord, parseJson } from '../../shared/json.js';
import { toast } from '../../ui/toast.js';
import { mdUrl } from './domain/api.js';
import { isList, list, must } from './domain/json.js';
import { entityNameError, schemaStats } from './domain/schema.js';
import { mdReadEdit } from './edit.js';
import { mdEnt, mdSeg, mdState } from './state.js';
import type { JsonObject, MdCallOptions, MdResponse } from './types.js';

const isEntity = (x: unknown): x is MdEntity => isRecord(x) && typeof x.acronym === 'string' && !!x.acronym;
const isNamed = (x: unknown): x is JsonObject & { readonly name: string } => isRecord(x) && typeof x.name === 'string';
function mdProblem(r: Pick<MdResponse, 'json' | 'status'>): string {
  const j = r.json,
    said = isRecord(j)
      ? j.Message ||
        j.message ||
        j.error ||
        (isList(j.errors)
          ? j.errors.map((x) => (isRecord(x) && (x.Message || x.message)) || JSON.stringify(x)).join('; ')
          : '')
      : '';
  const base =
    r.status === 401 || r.status === 403
      ? 'VTEX refused this login (' + r.status + '). Log in again, or check that your user can use Master Data'
      : r.status === 404
        ? 'Not found (404)'
        : r.status === 429
          ? 'Too many requests (429). Wait a moment and try again'
          : 'VTEX answered ' + r.status;
  return said ? base + ': ' + (typeof said === 'string' ? said : JSON.stringify(said)) : base;
}
export async function mdCall(env: Env, method: string, path: string, o: MdCallOptions = {}): Promise<MdResponse> {
  let url: string;
  try {
    url = mdUrl(rt(env).session.account, path, o.query);
  } catch (e) {
    return { ok: false, status: 0, headers: {}, body: '', json: null, message: messageOf(e) ?? '' };
  }
  const r = await vtexRequest(env, {
    method,
    url,
    headers: o.headers,
    body: o.body == null ? null : typeof o.body === 'string' ? o.body : JSON.stringify(o.body),
  });
  const j: JsonResult = r.body ? parseJson(r.body) : { ok: true, value: null };
  const withJson = Object.assign(r, { json: j.ok ? j.value : null });
  return Object.assign(withJson, { message: withJson.ok ? '' : withJson.error || mdProblem(withJson) });
}
export function mdConfirm(
  env: Env,
  title: string,
  method: string,
  path: string,
  detail: string,
  yes: string,
  run: () => unknown,
): void {
  const account = rt(env).session.account || '';
  runAction(
    env,
    act(title, null, {
      warn: method + ' /api/dataentities' + path + ' on the account ' + account + '. ' + detail,
      runLabel: yes,
      submit: () => {
        const now = rt(env).session.account || '';
        if (now !== account) {
          toast(
            'This environment changed from ' +
              account +
              ' to ' +
              (now || 'no account') +
              ' while you were confirming. Nothing was sent.',
            true,
          );
          return null;
        }
        return run();
      },
    }),
  );
}
export async function mdLoadEntities(env: Env, force?: boolean): Promise<void> {
  const md = mdState(env);
  if (md.busy || (md.ents && !force)) return;
  md.busy = true;
  md.err = null;
  schedule();
  const r = await mdCall(env, 'GET', '');
  if (mdState(env) !== md) return;
  md.busy = false;
  if (r.ok && isList(r.json)) {
    const ents = r.json.filter(isEntity);
    md.ents = ents;
    for (const a of md.added)
      if (!ents.some((x) => x.acronym === a))
        ents.push({ acronym: a, name: null, primaryKeyType: null, allowGetAll: false });
    if (force) {
      for (const es of Object.values(md.e))
        if (!es.edit && !(es.draft && es.draft.dirty) && !es.busy) {
          es.schemas = null;
          es.err = null;
        }
    }
    if (!md.scan.running) md.scan = { running: false, finished: false, stopped: false };
  } else md.err = r.message || 'VTEX sent an answer that is not a list of entities';
  schedule();
}
export async function mdLoadSchemas(env: Env, acr: string): Promise<void> {
  const md = mdState(env),
    es = mdEnt(md, acr);
  if (es.busy) return;
  es.busy = true;
  es.err = null;
  schedule();
  const r = await mdCall(env, 'GET', '/' + mdSeg(acr) + '/schemas');
  if (mdState(env) !== md) return;
  es.busy = false;
  if (r.ok && isList(r.json)) {
    const schemas = r.json
      .filter(isNamed)
      .map((x) => ({ name: x.name, schema: isRecord(x.schema) ? (x.schema as MdSchema) : {} }));
    es.schemas = schemas;
    if (!schemas.some((x) => x.name === es.schema)) es.schema = schemas.length ? must(schemas[0]).name : null;
    if (!es.draft || !es.draft.dirty) es.draft = null;
  } else if (r.ok) {
    es.schemas = [];
    es.schema = null;
  } else es.err = r.message;
  schedule();
}
export function mdPutSchema(
  env: Env,
  acr: string,
  name: string,
  schema: MdSchema,
  title: string,
  detail: string,
  done: (err: string | null) => void,
  tail = ' The whole schema is sent again, and VTEX may reindex the documents of this entity.',
): void {
  mdConfirm(
    env,
    title,
    'PUT',
    '/' + acr + '/schemas/' + name,
    detail + tail,
    tail ? 'Save it' : 'Create it',
    async () => {
      const r = await mdCall(env, 'PUT', '/' + mdSeg(acr) + '/schemas/' + mdSeg(name), { body: schema });
      if (!r.ok) {
        done(r.message);
        schedule();
        return;
      }
      done(null);
      await mdLoadSchemas(env, acr);
    },
  );
}
export function mdSaveSchema(env: Env, acr: string): void {
  const es = mdEnt(mdState(env), acr),
    ed = must(es.edit),
    name = ed.name.trim();
  const value = mdReadEdit(ed);
  if (!value) return;
  if (ed.isNew && (es.schemas || []).some((x) => x.name === name)) {
    ed.err = 'This entity already has a schema called ' + name;
    schedule();
    return;
  }
  const n = schemaStats(value);
  mdPutSchema(
    env,
    acr,
    name,
    value,
    (ed.isNew ? 'Create' : 'Save') + ' the schema ' + name + '?',
    'It has ' + n.props + ' properties, ' + n.indexed + ' indexed and ' + n.triggers + ' triggers.',
    (err) => {
      if (err) {
        ed.err = err;
        return;
      }
      toast('Schema ' + name + ' saved');
      es.edit = null;
      es.schema = name;
      es.draft = null;
      es.trig = null;
    },
  );
}
export function mdDeleteSchema(env: Env, acr: string, name: string): void {
  const es = mdEnt(mdState(env), acr);
  mdConfirm(
    env,
    'Delete the schema ' + name + '?',
    'DELETE',
    '/' + acr + '/schemas/' + name,
    'Its triggers and indexed fields go with it. The documents stay, but apps that ask for this schema stop working.',
    'Delete it',
    async () => {
      const r = await mdCall(env, 'DELETE', '/' + mdSeg(acr) + '/schemas/' + mdSeg(name));
      if (!r.ok) {
        toast(r.message, true);
        return;
      }
      toast('Schema ' + name + ' deleted');
      if (es.edit && es.edit.name === name) es.edit = null;
      es.draft = null;
      es.trig = null;
      mdLoadSchemas(env, acr);
    },
  );
}
export async function mdLoadIndices(env: Env, acr: string): Promise<void> {
  const md = mdState(env),
    es = mdEnt(md, acr);
  if (es.idxBusy) return;
  es.idxBusy = true;
  es.idxErr = null;
  schedule();
  const r = await mdCall(env, 'GET', '/' + mdSeg(acr) + '/indices');
  if (mdState(env) !== md) return;
  es.idxBusy = false;
  if (r.ok) es.idx = isList(r.json) ? (r.json as MdIndex[]) : [];
  else es.idxErr = r.message;
  schedule();
}
export function mdCreateIndex(env: Env, acr: string): void {
  const es = mdEnt(mdState(env), acr),
    f = es.idxForm,
    name = f.name.trim(),
    fields = list(f.fields).join(',');
  if (!name || !fields) {
    toast('Write a name and at least one field', true);
    return;
  }
  mdConfirm(
    env,
    'Create the index ' + name + '?',
    'PUT',
    '/' + acr + '/indices',
    'Fields: ' +
      fields +
      (f.multiple ? ', several documents may share the same value.' : ', the value must be unique across documents.'),
    'Create it',
    async () => {
      const r = await mdCall(env, 'PUT', '/' + mdSeg(acr) + '/indices', {
        body: { name, multiple: !!f.multiple, fields },
      });
      if (!r.ok) {
        toast(r.message, true);
        return;
      }
      toast('Index ' + name + ' created');
      es.idxForm = { name: '', fields: '', multiple: false };
      mdLoadIndices(env, acr);
    },
  );
}
export function mdDeleteIndex(env: Env, acr: string, name: string): void {
  mdConfirm(
    env,
    'Delete the index ' + name + '?',
    'DELETE',
    '/' + acr + '/indices/' + name,
    'Searches that rely on it get slower, and a unique index stops rejecting repeated values.',
    'Delete it',
    async () => {
      const r = await mdCall(env, 'DELETE', '/' + mdSeg(acr) + '/indices/' + mdSeg(name));
      if (!r.ok) {
        toast(r.message, true);
        return;
      }
      toast('Index ' + name + ' deleted');
      mdLoadIndices(env, acr);
    },
  );
}
export async function mdScan(env: Env): Promise<void> {
  const md = mdState(env),
    sc = md.scan;
  if (!md.ents || sc.running || sc.finished || sc.stopped) return;
  sc.running = true;
  const next = (): MdEntity | undefined =>
    must(md.ents).find((x) => {
      const es = md.e[x.acronym];
      return !es || (!es.schemas && !es.err && !es.busy);
    });
  const worker = async (): Promise<boolean> => {
    for (;;) {
      if (sc.stopped || mdState(env) !== md || S.tab !== 'masterdata' || curEnv() !== env) return false;
      const ent = next();
      if (!ent) return true;
      await mdLoadSchemas(env, ent.acronym);
      const es = md.e[ent.acronym];
      if (es && es.err && /\b429\b/.test(es.err)) {
        sc.stopped = true;
        es.err = null;
        return false;
      }
    }
  };
  const done = await Promise.all([worker(), worker()]);
  if (mdState(env) !== md) return;
  sc.running = false;
  sc.finished = done.every(Boolean) && !next();
  schedule();
}
export function mdCreateEntity(env: Env): void {
  const md = mdState(env),
    c = must(md.create),
    ed = c.ed,
    entity = c.entity.trim(),
    name = ed.name.trim();
  const wrong = entityNameError(
    entity,
    (md.ents || []).map((x) => x.acronym),
  );
  if (wrong) {
    ed.err = wrong;
    schedule();
    return;
  }
  const value = mdReadEdit(ed);
  if (!value) return;
  const n = schemaStats(value);
  mdPutSchema(
    env,
    entity,
    name,
    value,
    'Create the entity ' + entity + '?',
    'This creates the data entity ' +
      entity +
      ' with its first schema ' +
      name +
      ': ' +
      n.props +
      ' properties, ' +
      n.indexed +
      ' indexed. An entity cannot be renamed or removed from here afterwards.',
    (err) => {
      if (err) {
        ed.err = err;
        return;
      }
      toast('Entity ' + entity + ' created');
      md.create = null;
      md.added.push(entity);
      md.sel = entity;
      md.view = 'schemas';
      md.filter = '';
      if (md.ents && !md.ents.some((x) => x.acronym === entity))
        md.ents.push({ acronym: entity, name: null, primaryKeyType: null, allowGetAll: false });
      mdLoadEntities(env, true);
    },
    '',
  );
}
