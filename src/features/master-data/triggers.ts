import { schedule } from '../../app/scheduler.js';
import type { Env, MdEntityState, MdTrigger, MdTriggerDraft } from '../../app/state.js';
import { parseJson } from '../../shared/json.js';
import { toast } from '../../ui/toast.js';
import { clone, must, pretty } from './domain/json.js';
import { triggerErrors, triggerForm, triggerFromForm } from './domain/triggers.js';
import { mdPutSchema } from './service.js';
import { mdEnt, mdSchema, mdState } from './state.js';

export function mdDraft(es: MdEntityState): MdTriggerDraft | null {
  const sc = mdSchema(es);
  if (!sc) return null;
  if (!es.draft || es.draft.schema !== sc.name) {
    es.draft = {
      schema: sc.name,
      list: clone(Array.isArray(sc.schema['v-triggers']) ? sc.schema['v-triggers'] : []),
      dirty: false,
    };
    es.trig = null;
  }
  return es.draft;
}
export function mdSaveTriggers(env: Env, acr: string): void {
  const es = mdEnt(mdState(env), acr),
    sc = mdSchema(es),
    d = mdDraft(es);
  if (!sc || !d) return;
  const bad = d.list
    .map(
      (t, i) =>
        triggerErrors(
          t,
          d.list.filter((_, n) => n !== i).map((x) => x && x.name),
        )[0],
    )
    .find(Boolean);
  if (bad) {
    toast(bad, true);
    return;
  }
  const next = clone(sc.schema);
  next['v-triggers'] = d.list;
  const after = d.list.length ? d.list.map((t) => t.name + (t.active ? ' (on)' : ' (off)')).join(', ') : 'none';
  mdPutSchema(
    env,
    acr,
    sc.name,
    next,
    'Save the triggers of the schema ' + sc.name + '?',
    'Triggers after saving: ' + after + '.',
    (err) => {
      if (err) {
        toast(err, true);
        return;
      }
      toast('Triggers saved');
      es.draft = null;
      es.trig = null;
    },
  );
}
export function mdApplyTrigger(es: MdEntityState): void {
  const d = mdDraft(es),
    tr = must(es.trig);
  let value: unknown;
  if (tr.raw) {
    const p = parseJson(tr.rawText);
    if (!p.ok) {
      tr.errors = ['This is not valid JSON: ' + p.error];
      schedule();
      return;
    }
    value = p.value;
  } else {
    const b = triggerFromForm(tr.form, tr.base);
    if (b.errors.length) {
      tr.errors = b.errors;
      schedule();
      return;
    }
    value = b.value;
  }
  const draft = must(d);
  const errs = triggerErrors(
    value,
    draft.list.filter((_, n) => n !== tr.i).map((x) => x && x.name),
  );
  if (errs.length) {
    tr.errors = errs;
    schedule();
    return;
  }
  const valid = value as MdTrigger;
  if (tr.i < 0) draft.list.push(valid);
  else draft.list[tr.i] = valid;
  draft.dirty = true;
  es.trig = null;
  schedule();
}
export function mdTriggerMode(es: MdEntityState, raw: boolean): void {
  const tr = must(es.trig);
  if (raw === tr.raw) return;
  if (raw) {
    const b = triggerFromForm(tr.form, tr.base);
    tr.rawText = pretty(b.value);
    tr.errors = [];
    tr.raw = true;
  } else {
    const p = parseJson(tr.rawText);
    if (!p.ok || !p.value || typeof p.value !== 'object' || Array.isArray(p.value)) {
      tr.errors = ['Fix the JSON before going back to the form'];
      schedule();
      return;
    }
    const base = p.value as MdTrigger;
    tr.base = base;
    tr.form = triggerForm(base);
    tr.errors = [];
    tr.raw = false;
  }
  schedule();
}
