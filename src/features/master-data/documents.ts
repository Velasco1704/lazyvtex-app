import { schedule } from '../../app/scheduler.js';
import type { Env, MdDocMode, MdDocument, MdEntityState, MdSchemaEntry } from '../../app/state.js';
import { isRecord } from '../../shared/json.js';
import { toast } from '../../ui/toast.js';
import { MD_PAGE, contentRange } from './domain/api.js';
import { docCheck, docDiff, docFields, docStrip, fieldsFor, readDoc } from './domain/documents.js';
import { clone, failed, isList, isObj, jsonCheck, mdJsonProblem, must, pretty } from './domain/json.js';
import { mdCall, mdConfirm } from './service.js';
import { mdEnt, mdSchema, mdSeg, mdState } from './state.js';

export async function mdSearch(env: Env, acr: string, page?: number | null): Promise<void> {
  const md = mdState(env),
    es = mdEnt(md, acr),
    sc = mdSchema(es);
  if (es.resBusy) return;
  if (page != null) es.q.page = Math.max(0, page);
  const from = es.q.page * MD_PAGE;
  es.resBusy = true;
  schedule();
  const r = await mdCall(env, 'GET', '/' + mdSeg(acr) + '/search', {
    query: {
      _schema: sc ? sc.name : '',
      _fields: fieldsFor(sc && sc.schema, es.q.fields),
      _where: es.q.where.trim(),
      _sort: es.q.sort.trim(),
    },
    headers: { 'REST-Range': 'resources=' + from + '-' + (from + MD_PAGE) },
  });
  if (mdState(env) !== md) return;
  es.resBusy = false;
  if (r.ok && isList(r.json)) {
    const range = contentRange(r.headers['rest-content-range']);
    es.res = { rows: r.json as MdDocument[], from, total: range ? range.total : null, time: r.time };
  } else
    es.res = {
      rows: [],
      from,
      total: null,
      err: r.ok ? 'VTEX sent an answer that is not a list of documents' : r.message,
    };
  schedule();
}
export async function mdOpenDoc(env: Env, acr: string, id: string): Promise<void> {
  const md = mdState(env),
    es = mdEnt(md, acr),
    sc = mdSchema(es);
  es.doc = {
    id,
    busy: true,
    text: '',
    orig: null,
    value: {},
    err: null,
    isNew: false,
    mode: 'json',
    drafts: {},
    bad: {},
  };
  schedule();
  const r = await mdCall(env, 'GET', '/' + mdSeg(acr) + '/documents/' + mdSeg(id), {
    query: { _fields: '_all', _schema: sc ? sc.name : '' },
  });
  if (mdState(env) !== md || !es.doc || es.doc.id !== id) return;
  es.doc.busy = false;
  if (r.ok && isObj(r.json)) mdDocStart(es, sc, id, r.json, false);
  else es.doc.err = r.ok ? 'VTEX sent no document for this id' : r.message;
  schedule();
}
export function mdSaveDoc(env: Env, acr: string): void {
  const md = mdState(env),
    es = mdEnt(md, acr),
    d = must(es.doc),
    sc = mdSchema(es);
  if (d.mode === 'form') {
    if (Object.keys(d.bad).length) {
      d.err = 'Fix the fields marked in red first.';
      schedule();
      return;
    }
    const value = d.isNew ? docStrip(d.value) : d.value,
      problems = docCheck(sc && sc.schema, value);
    if (problems.length) {
      d.err = problems.join('. ') + '.';
      schedule();
      return;
    }
    d.text = pretty(value);
  } else {
    const bad = jsonCheck(d.text);
    if (bad) {
      d.err = 'This is not valid JSON. ' + mdJsonProblem(bad) + '.';
      schedule();
      return;
    }
  }
  const p = readDoc(d.text);
  if (failed(p)) {
    d.err = p.error;
    schedule();
    return;
  }
  const query = { _schema: sc ? sc.name : '' };
  if (d.isNew) {
    return mdConfirm(
      env,
      'Create this document in ' + acr + '?',
      'POST',
      '/' + acr + '/documents',
      'A new document is saved' + (sc ? ' with the schema ' + sc.name : '') + '.',
      'Create it',
      async () => {
        const r = await mdCall(env, 'POST', '/' + mdSeg(acr) + '/documents', { query, body: p.value });
        if (!r.ok) {
          d.err = r.message;
          schedule();
          return;
        }
        toast('Document created');
        const id = isRecord(r.json) && (r.json.DocumentId || r.json.Id);
        es.doc = null;
        await mdSearch(env, acr, 0);
        if (id) mdOpenDoc(env, acr, String(id).replace(new RegExp('^' + acr + '-'), ''));
      },
    );
  }
  const diff = docDiff(d.orig, p.value),
    keys = Object.keys(diff.patch);
  if (!keys.length) {
    d.err = diff.removed.length
      ? 'Removing a field does not delete it in Master Data. Set it to null instead.'
      : 'Nothing changed.';
    schedule();
    return;
  }
  mdConfirm(
    env,
    'Save the changes to this document?',
    'PATCH',
    '/' + acr + '/documents/' + d.id,
    'Only the fields you changed are sent: ' +
      keys.join(', ') +
      '.' +
      (diff.removed.length ? ' The fields you removed (' + diff.removed.join(', ') + ') stay as they are.' : ''),
    'Save changes',
    async () => {
      const r = await mdCall(env, 'PATCH', '/' + mdSeg(acr) + '/documents/' + mdSeg(d.id), { query, body: diff.patch });
      if (!r.ok) {
        d.err = r.message;
        schedule();
        return;
      }
      toast('Document saved');
      mdSearch(env, acr);
      mdOpenDoc(env, acr, d.id);
    },
  );
}
export function mdDeleteDoc(env: Env, acr: string, id: string): void {
  const es = mdEnt(mdState(env), acr);
  mdConfirm(
    env,
    'Delete the document ' + id + '?',
    'DELETE',
    '/' + acr + '/documents/' + id,
    'The document is removed from ' + acr + ' and cannot be recovered.',
    'Delete it',
    async () => {
      const r = await mdCall(env, 'DELETE', '/' + mdSeg(acr) + '/documents/' + mdSeg(id));
      if (!r.ok) {
        toast(r.message, true);
        return;
      }
      toast('Document deleted');
      if (es.doc && es.doc.id === id) es.doc = null;
      mdSearch(env, acr);
    },
  );
}
export function mdDocStart(
  es: MdEntityState,
  sc: MdSchemaEntry | null,
  ...[id, value, isNew]: [id: string, value: MdDocument, isNew: false] | [id: null, value: MdDocument, isNew: true]
): void {
  const fields = docFields(sc && sc.schema),
    mode: MdDocMode = fields.length ? es.docMode || 'form' : 'json';
  es.doc = isNew
    ? {
        id,
        isNew,
        busy: false,
        orig: {},
        value: clone(value),
        text: pretty(value),
        err: null,
        mode,
        drafts: {},
        bad: {},
      }
    : {
        id,
        isNew,
        busy: false,
        orig: value,
        value: clone(value),
        text: pretty(value),
        err: null,
        mode,
        drafts: {},
        bad: {},
      };
}
