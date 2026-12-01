import { act, runAction } from '../../app/actions.js';
import { schedule } from '../../app/scheduler.js';
import type { Env, MdEdit, MdEditMode, MdEntityState, MdSchema, MdState } from '../../app/state.js';
import { clone, failed, jsonCheck, mdJsonProblem, must, pretty } from './domain/json.js';
import { STARTERS, readSchema } from './domain/schema.js';
import { mdState } from './state.js';

export function mdNewEdit(name: string, schema: MdSchema, isNew: boolean): MdEdit {
  const text = pretty(schema);
  return { name, isNew, mode: 'visual', schema: clone(schema), text, orig: text, err: null, open: {}, drafts: {} };
}
const mdEditText = (ed: MdEdit): string => (ed.mode === 'visual' ? pretty(ed.schema) : ed.text);
export function mdEditMode(ed: MdEdit, mode: MdEditMode): void {
  if (mode === ed.mode) return;
  if (mode === 'json') {
    ed.text = pretty(ed.schema);
    ed.err = null;
    ed.mode = 'json';
  } else {
    const bad = jsonCheck(ed.text);
    if (bad) ed.err = 'Fix the JSON before going back to the visual editor. ' + mdJsonProblem(bad) + '.';
    else {
      const p = readSchema(ed.text);
      if (failed(p)) ed.err = p.error + '.';
      else {
        ed.schema = p.value;
        ed.err = null;
        ed.drafts = {};
        ed.mode = 'visual';
      }
    }
  }
  schedule();
}
export function mdStartCreate(env: Env): void {
  const md = mdState(env);
  if (md.create) return;
  md.create = { entity: '', ed: mdNewEdit('v1', must(STARTERS[0]).schema, true) };
  md.create.ed.starter = 'blank';
  schedule();
}
export function mdLeaveCreate(env: Env, md: MdState, then: () => void): void {
  const c = md.create;
  if (!c) return then();
  const leave = (): void => {
    md.create = null;
    then();
    schedule();
  };
  if (!c.entity.trim() && mdEditText(c.ed) === c.ed.orig) return leave();
  runAction(
    env,
    act('Discard the new entity?', null, {
      warn: 'The entity ' + (c.entity.trim() || 'you were preparing') + ' has not been created.',
      runLabel: 'Discard it',
      submit: leave,
    }),
  );
}
export function mdReadEdit(ed: MdEdit): MdSchema | null {
  const text = mdEditText(ed),
    bad = jsonCheck(text);
  if (bad) {
    ed.err = 'This is not valid JSON. ' + mdJsonProblem(bad) + '.';
    schedule();
    return null;
  }
  const p = readSchema(text);
  if (failed(p)) {
    ed.err = p.error;
    schedule();
    return null;
  }
  if (!/^[A-Za-z0-9._-]+$/.test(ed.name.trim())) {
    ed.err = 'Name the schema with letters, numbers, ".", "-" or "_"';
    schedule();
    return null;
  }
  return p.value;
}
export function mdEditClose(env: Env, es: MdEntityState): void {
  const ed = must(es.edit),
    leave = (): void => {
      es.edit = null;
      schedule();
    };
  if (mdEditText(ed) === ed.orig) return leave();
  runAction(
    env,
    act('Discard the changes to this schema?', null, {
      warn: 'What you changed in ' + (ed.name || 'the new schema') + ' has not been saved to VTEX.',
      runLabel: 'Discard them',
      submit: leave,
    }),
  );
}
