import type {
  MdActionType,
  MdTimeOffset,
  MdTimeUnit,
  MdTrigger,
  MdTriggerAction,
  TriggerForm,
} from '../../../app/state.js';
import { parseJson } from '../../../shared/json.js';
import type { JsonObject, TriggerBuild } from '../types.js';
import { clone, isList, isObj, list, oneOf, pretty } from './json.js';

export const ACTIONS: readonly MdActionType[] = ['http', 'email', 't-email', 'save'],
  UNITS: readonly MdTimeUnit[] = ['addMinutes', 'addHours', 'addDays', 'addMonths', 'addYears'],
  METHODS: readonly string[] = ['POST', 'PUT', 'PATCH', 'GET', 'DELETE'];
const isInt = (v: unknown): v is number => Number.isInteger(v);
export function blankTrigger(taken: readonly (string | undefined)[] = []): MdTrigger {
  let name = 'new-trigger',
    n = 1;
  while (taken.includes(name)) name = 'new-trigger-' + ++n;
  return {
    name,
    active: false,
    condition: '',
    action: {
      type: 'http',
      uri: '',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: { id: '{!id}' },
    },
    retry: { times: 3, delay: { addMinutes: 10 } },
  };
}
export function triggerSummary(t: MdTrigger | null | undefined): string {
  const a: Partial<MdTriggerAction> = (t && t.action) || {};
  if (a.type === 'http') return (a.method || 'POST') + ' ' + (a.uri || '(no address)');
  if (a.type === 'email') return 'Email to ' + ((a.to || []).join(', ') || '(nobody)');
  if (a.type === 't-email')
    return 'Template ' + (a.template || '(none)') + ' to ' + ((a.to || []).join(', ') || '(nobody)');
  if (a.type === 'save') return 'Save a document in ' + (a.dataEntity || '(no entity)');
  return a.type ? 'Action ' + a.type : 'No action';
}
export function triggerErrors(t: unknown, others: readonly unknown[] = []): string[] {
  const e: string[] = [];
  if (!isObj(t)) return ['A trigger is a JSON object'];
  const name = typeof t.name === 'string' ? t.name : '';
  if (!name) e.push('Give the trigger a name');
  else if (name.length > 100) e.push('The name can have at most 100 characters');
  else if (!/^[A-Za-z0-9_-]+$/.test(name))
    e.push('The name can only have letters, numbers, "-" and "_", without spaces');
  else if (others.includes(name)) e.push('Another trigger of this schema is already called ' + name);
  if (typeof t.active !== 'boolean') e.push('"active" must be true or false');
  if (t.condition != null && typeof t.condition !== 'string') e.push('The condition must be text');
  if (typeof t.condition === 'string' && /(^|[?&\s])_where\s*=/.test(t.condition))
    e.push('Write the condition without "_where="');
  const a = t.action;
  if (!isObj(a)) e.push('The trigger needs an action');
  else if (!oneOf(ACTIONS, a.type)) e.push('The action type must be one of ' + ACTIONS.join(', '));
  else if (a.type === 'http') {
    if (!/^https?:\/\/\S+$/.test(String(a.uri || ''))) e.push('The address must start with http:// or https://');
    if (a.headers != null && !isObj(a.headers)) e.push('The headers must be a JSON object');
  } else if (a.type === 'email' || a.type === 't-email') {
    if (!isList(a.to) || !a.to.length) e.push('Add at least one address in "To"');
    if (a.type === 't-email' && !a.template) e.push('Write the name of the Message Center template');
    if (a.type === 'email' && !a.subject) e.push('Write a subject');
    if (a.type === 't-email' && a.body != null && !isObj(a.body)) e.push('The template data must be a JSON object');
  } else if (a.type === 'save') {
    if (!a.dataEntity) e.push('Write the entity where the document is saved');
    if (!isObj(a.json)) e.push('The document to save must be a JSON object');
  }
  const retry = t.retry;
  if (retry != null) {
    if (!isObj(retry) || !isInt(retry.times) || retry.times < 0) e.push('Retries must be a whole number');
    else {
      const delay = retry.delay;
      if (
        delay != null &&
        !(isObj(delay) && Object.keys(delay).every((k) => oneOf(UNITS, k) && Number.isInteger(delay[k])))
      )
        e.push('The wait between retries must be a whole number');
    }
  }
  if (t.runAt != null && !(isObj(t.runAt) && typeof t.runAt.dateTime === 'string' && t.runAt.dateTime))
    e.push('The schedule needs a start: "now" or a field like {!createdIn}');
  if (t.weight != null && !(isInt(t.weight) && t.weight >= 0 && t.weight <= 100))
    e.push('The weight is a whole number from 0 to 100');
  return e;
}
export function triggerForm(t: MdTrigger): TriggerForm {
  const act = t && t.action,
    a: Partial<MdTriggerAction> = isObj(act) ? act : {},
    retry = isObj(t.retry) ? t.retry : null,
    delay: MdTimeOffset = retry && isObj(retry.delay) ? retry.delay : {},
    run = isObj(t.runAt) ? t.runAt : null,
    inc: MdTimeOffset = run && isObj(run.increment) ? run.increment : {};
  const unitOf = (o: MdTimeOffset): MdTimeUnit => UNITS.find((u) => u in o) || 'addMinutes';
  const text = (v: unknown): string => (v == null ? '' : typeof v === 'string' ? v : pretty(v));
  return {
    name: t.name || '',
    active: !!t.active,
    condition: t.condition || '',
    type: oneOf(ACTIONS, a.type) ? a.type : 'http',
    uri: a.uri || '',
    method: a.method || 'POST',
    headers: a.type === 'http' ? text(a.headers) : '',
    body:
      a.type === 'email'
        ? text(a.body)
        : a.type === 'http' || a.type === 't-email'
          ? a.body == null
            ? ''
            : pretty(a.body)
          : '',
    provider: a.provider || 'default',
    subject: a.subject || '',
    to: (a.to || []).join(', '),
    bcc: (a.bcc || []).join(', '),
    replyTo: a.replyTo || '',
    template: a.template || '',
    dataEntity: a.dataEntity || '',
    json: a.type === 'save' && a.json != null ? pretty(a.json) : '',
    retry: !!retry,
    retryTimes: retry ? String(retry.times == null ? 3 : retry.times) : '3',
    retryUnit: unitOf(delay),
    retryAmount: String(delay[unitOf(delay)] == null ? 10 : delay[unitOf(delay)]),
    runAt: !!run,
    runDate: run ? run.dateTime || 'now' : 'now',
    runUnit: unitOf(inc),
    runAmount: String(inc[unitOf(inc)] == null ? 10 : inc[unitOf(inc)]),
    weight: t.weight == null ? '' : String(t.weight),
  };
}
export function triggerFromForm(f: TriggerForm, base: MdTrigger | null | undefined): TriggerBuild {
  const errors: string[] = [],
    t: MdTrigger = isObj(base) ? clone(base) : {},
    cur = t.action,
    same = isObj(cur) && cur.type === f.type;
  const a: MdTriggerAction = same ? cur : { type: f.type };
  const json = (text: string, label: string, fallback: unknown): unknown => {
    if (!String(text || '').trim()) return fallback;
    const r = parseJson(text);
    if (!r.ok) {
      errors.push(label + ' is not valid JSON');
      return fallback;
    }
    return r.value;
  };
  const int = (text: string, label: string): number => {
    const n = Number(String(text).trim());
    if (!Number.isInteger(n) || n < 0) {
      errors.push(label + ' must be a whole number');
      return 0;
    }
    return n;
  };
  const put = (o: JsonObject, k: string, v: unknown): void => {
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete o[k];
    else o[k] = v;
  };
  t.name = String(f.name || '').trim();
  t.active = !!f.active;
  put(t, 'condition', String(f.condition || '').trim());
  if (f.type === 'http') {
    a.uri = String(f.uri || '').trim();
    a.method = f.method || 'POST';
    put(a, 'headers', json(f.headers, 'Headers', undefined));
    put(a, 'body', json(f.body, 'Body', undefined));
  }
  if (f.type === 'email' || f.type === 't-email') {
    put(a, 'provider', String(f.provider || '').trim());
    put(a, 'subject', String(f.subject || '').trim());
    a.to = list(f.to);
    put(a, 'bcc', list(f.bcc));
    put(a, 'replyTo', String(f.replyTo || '').trim());
    if (f.type === 'email') put(a, 'body', String(f.body || ''));
    else {
      a.template = String(f.template || '').trim();
      put(a, 'body', json(f.body, 'Template data', undefined));
    }
  }
  if (f.type === 'save') {
    a.dataEntity = String(f.dataEntity || '').trim();
    a.json = json(f.json, 'Document', {});
  }
  t.action = a;
  if (f.retry)
    t.retry = {
      times: int(f.retryTimes, 'Retries'),
      delay: { [f.retryUnit]: int(f.retryAmount, 'The wait between retries') },
    };
  else delete t.retry;
  if (f.runAt)
    t.runAt = {
      dateTime: String(f.runDate || '').trim(),
      increment: { [f.runUnit]: int(f.runAmount, 'The schedule offset') },
    };
  else delete t.runAt;
  if (String(f.weight || '').trim()) t.weight = int(f.weight, 'The weight');
  else delete t.weight;
  return { value: t, errors };
}
