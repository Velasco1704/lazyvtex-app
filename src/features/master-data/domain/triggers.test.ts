import { describe, expect, it } from 'vitest';
import type { MdTrigger } from '../../../app/state.js';
import {
  ACTIONS,
  METHODS,
  UNITS,
  blankTrigger,
  triggerErrors,
  triggerForm,
  triggerFromForm,
  triggerSummary,
} from './triggers.js';

const fromVtex = <T>(value: unknown): T => value as T;
const http: MdTrigger = {
  name: 'sync-erp',
  active: true,
  condition: 'approved=true',
  action: {
    type: 'http',
    uri: 'https://erp.acme.com/x',
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: { id: '{!id}' },
    custom: 'kept',
  },
  retry: { times: 5, delay: { addHours: 2 } },
  runAt: { dateTime: '{!createdIn}', increment: { addMonths: 6 } },
  weight: 40,
  extra: [1],
};
const email: MdTrigger = {
  name: 'notify',
  active: false,
  action: { type: 'email', provider: 'default', subject: 'Hi', to: ['a@b.co', 'c@d.co'], body: 'Review {!id}' },
};
const tmpl: MdTrigger = {
  name: 't',
  active: true,
  action: {
    type: 't-email',
    template: 'welcome',
    provider: 'default',
    to: ['{!email}'],
    body: { firstName: '{!firstName}' },
  },
};
const save: MdTrigger = { name: 's', active: true, action: { type: 'save', dataEntity: 'LG', json: { id: '{!id}' } } };

describe('the trigger form', () => {
  it('round trips every action type and keeps every field, known or not', () => {
    expect(triggerErrors(http)).toEqual([]);
    expect(triggerFromForm(triggerForm(http), http), 'form round trip keeps every field, known or not').toEqual({
      value: http,
      errors: [],
    });
    expect(triggerFromForm(triggerForm(email), email)).toEqual({ value: email, errors: [] });
    expect(triggerFromForm(triggerForm(tmpl), tmpl)).toEqual({ value: tmpl, errors: [] });
    expect(triggerFromForm(triggerForm(save), save)).toEqual({ value: save, errors: [] });
  });
  it('drops the fields of the old action when the type changes', () => {
    const f = triggerForm(http);
    f.type = 'email';
    f.to = 'x@y.co';
    f.subject = 'S';
    f.body = 'plain';
    expect(triggerFromForm(f, http).value.action, 'changing the action type drops the fields of the old one').toEqual({
      type: 'email',
      provider: 'default',
      subject: 'S',
      to: ['x@y.co'],
      body: 'plain',
    });
  });
  it('reports the fields it cannot read', () => {
    const broken = triggerForm(http);
    broken.headers = '{nope';
    broken.retryTimes = '-1';
    broken.weight = 'x';
    expect(triggerFromForm(broken, http).errors).toEqual([
      'Headers is not valid JSON',
      'Retries must be a whole number',
      'The weight must be a whole number',
    ]);
  });
  it('fills the defaults of a trigger without retries or schedule', () => {
    const f = triggerForm({ name: 'n', active: false });
    expect(f).toMatchObject({
      type: 'http',
      method: 'POST',
      provider: 'default',
      headers: '',
      body: '',
      retry: false,
      retryTimes: '3',
      retryUnit: 'addMinutes',
      retryAmount: '10',
      runAt: false,
      runDate: 'now',
      runUnit: 'addMinutes',
      runAmount: '10',
      weight: '',
    });
  });
  it('removes the optional parts that the form leaves empty', () => {
    const f = triggerForm(http);
    f.condition = ' ';
    f.retry = false;
    f.runAt = false;
    f.weight = '';
    f.headers = '';
    const out = triggerFromForm(f, http).value;
    expect(['condition' in out, 'retry' in out, 'runAt' in out, 'weight' in out]).toEqual([false, false, false, false]);
    expect(out.action && 'headers' in out.action).toBe(false);
    expect(out.extra).toEqual([1]);
  });
  it('builds a trigger from a form even when the base is not an object', () => {
    const f = triggerForm(blankTrigger());
    expect(triggerFromForm(f, null).value).toEqual({
      name: 'new-trigger',
      active: false,
      action: {
        type: 'http',
        uri: '',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: { id: '{!id}' },
      },
      retry: { times: 3, delay: { addMinutes: 10 } },
    });
  });
});
describe('triggerErrors', () => {
  it('explains every rule a trigger breaks', () => {
    expect(
      triggerErrors({
        name: 'has space',
        active: 'yes',
        condition: '_where=a=b',
        action: { type: 'ftp' },
        weight: 101,
      }),
    ).toEqual([
      'The name can only have letters, numbers, "-" and "_", without spaces',
      '"active" must be true or false',
      'Write the condition without "_where="',
      'The action type must be one of http, email, t-email, save',
      'The weight is a whole number from 0 to 100',
    ]);
    expect(triggerErrors({ name: 'a', active: true, action: { type: 'http', uri: 'ftp://x' } }, ['a'])).toEqual([
      'Another trigger of this schema is already called a',
      'The address must start with http:// or https://',
    ]);
    expect(triggerErrors({ name: 'x'.repeat(101), active: true, action: { type: 'email', to: [] } })).toEqual([
      'The name can have at most 100 characters',
      'Add at least one address in "To"',
      'Write a subject',
    ]);
    expect(triggerErrors({ name: 'a', active: true, action: { type: 'save' } })).toEqual([
      'Write the entity where the document is saved',
      'The document to save must be a JSON object',
    ]);
    expect(triggerErrors({ name: 'a', active: true, action: { type: 't-email', to: ['x'] }, runAt: {} })).toEqual([
      'Write the name of the Message Center template',
      'The schedule needs a start: "now" or a field like {!createdIn}',
    ]);
    expect(triggerErrors([])).toEqual(['A trigger is a JSON object']);
  });
  it('checks the parts the legacy assertions did not reach', () => {
    expect(
      triggerErrors({
        active: true,
        condition: 5,
        action: { type: 'http', uri: 'https://x.co', headers: [] },
        retry: { times: 2, delay: { addWeeks: 1 } },
      }),
    ).toEqual([
      'Give the trigger a name',
      'The condition must be text',
      'The headers must be a JSON object',
      'The wait between retries must be a whole number',
    ]);
    expect(
      triggerErrors({
        name: 'a',
        active: true,
        action: { type: 't-email', to: ['x'], template: 't', body: 'text' },
        retry: { times: -1 },
      }),
    ).toEqual(['The template data must be a JSON object', 'Retries must be a whole number']);
    expect(triggerErrors({ name: 'a', active: false })).toEqual(['The trigger needs an action']);
  });
});
describe('blankTrigger and triggerSummary', () => {
  it('picks a name that is not taken and starts as a valid http call but for its address', () => {
    const blank = blankTrigger(['new-trigger', 'new-trigger-2']);
    expect(blank.name).toBe('new-trigger-3');
    expect(triggerErrors(blank)).toEqual(['The address must start with http:// or https://']);
  });
  it('describes what a trigger does', () => {
    expect([
      triggerSummary(http),
      triggerSummary(email),
      triggerSummary(tmpl),
      triggerSummary(save),
      triggerSummary({}),
    ]).toEqual([
      'PUT https://erp.acme.com/x',
      'Email to a@b.co, c@d.co',
      'Template welcome to {!email}',
      'Save a document in LG',
      'No action',
    ]);
    expect([
      triggerSummary({ action: { type: 'http' } }),
      triggerSummary({ action: { type: 'email' } }),
      triggerSummary(fromVtex<MdTrigger>({ action: { type: 'ftp' } })),
      triggerSummary(null),
    ]).toEqual(['POST (no address)', 'Email to (nobody)', 'Action ftp', 'No action']);
  });
});
describe('lists', () => {
  it('name the actions, methods and time units of the editor', () => {
    expect(ACTIONS).toEqual(['http', 'email', 't-email', 'save']);
    expect(METHODS).toEqual(['POST', 'PUT', 'PATCH', 'GET', 'DELETE']);
    expect(UNITS).toEqual(['addMinutes', 'addHours', 'addDays', 'addMonths', 'addYears']);
  });
});
