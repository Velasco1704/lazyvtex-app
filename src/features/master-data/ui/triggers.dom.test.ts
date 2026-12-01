import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setModalRenderer } from '../../../app/modal.js';
import { setRender } from '../../../app/scheduler.js';
import type { Env, MdEntityState } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { bindHost } from '../../../platform/host.js';
import type { HttpRequest } from '../../../platform/http.js';
import { setHttpTransport } from '../../../platform/http.js';
import { onToast } from '../../../ui/toast.js';
import { failed } from '../domain/json.js';
import { readSchema } from '../domain/schema.js';
import { mdEnt, mdState } from '../state.js';
import { mdTriggersView } from './triggers.js';

const env: Env = { id: 'triggers', name: 'triggers', color: '#c7eeff', home: null, folder: null };
const entity = (): MdEntityState => {
  const md = mdState(env);
  md.e = {};
  const es = mdEnt(md, 'RV');
  es.schemas = [
    {
      name: 'v1',
      schema: {
        properties: {},
        'v-triggers': [
          {
            name: 'sync',
            active: true,
            condition: 'approved=true',
            action: { type: 'http', uri: 'https://erp.acme.com/x', method: 'PUT' },
          },
        ],
      },
    },
  ];
  es.schema = 'v1';
  return es;
};
const odd = (triggers: unknown[]): MdEntityState => {
  const es = entity(),
    read = readSchema(JSON.stringify({ properties: {}, 'v-triggers': triggers }));
  if (failed(read)) throw new Error(read.error);
  es.schemas = [{ name: 'v1', schema: read.value }];
  return es;
};
const toasts: (string | null | undefined)[] = [];
const sent: HttpRequest[] = [];
const show = (es: MdEntityState): void => document.body.replaceChildren(mdTriggersView(env, 'RV', es));
const button = (label: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!(found instanceof HTMLButtonElement)) throw new Error('No button ' + label);
  return found;
};
const sync = { name: 'sync', active: true, action: { type: 'http', uri: 'https://erp.acme.com/x', method: 'PUT' } };
const mail = { name: 'mail', active: false, action: { type: 'email', to: ['moderator@acme.com'], subject: 'New' } };
const rows = (): Element[] => [...document.querySelectorAll('.mdtrow')];
const editing = (es: MdEntityState): MdEntityState['trig'] => es.trig;
const described = (row: Element | undefined): (string | null | undefined)[] => [
  row?.querySelector('code')?.textContent,
  row?.querySelector('.tag')?.textContent,
  row?.querySelector('.tiny.mute.ell')?.textContent,
];
const rowButton = (i: number, text: string): HTMLButtonElement => {
  const found = [...(rows()[i]?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text);
  if (!(found instanceof HTMLButtonElement)) throw new Error('No ' + text + ' in row ' + i);
  return found;
};
const switchOf = (i: number): HTMLInputElement => {
  const found = rows()[i]?.querySelector('input[type="checkbox"]');
  if (!(found instanceof HTMLInputElement)) throw new Error('No switch in row ' + i);
  return found;
};
const saved = async (): Promise<unknown[]> => {
  button('Save triggers…').click();
  const m = S.modal;
  if (!m || m.type !== 'form' || !m.a.submit) throw new Error('No confirmation is open');
  const warn = m.a.warn;
  await m.a.submit([]);
  const put = sent.find((r) => r.method === 'PUT');
  const body: unknown = put ? JSON.parse(String(put.body)) : null;
  return [warn, body];
};
const uncaught = (run: () => void): unknown[] => {
  const seen: unknown[] = [];
  const keep = (ev: ErrorEvent): void => {
    seen.push(ev.error);
    ev.preventDefault();
  };
  window.addEventListener('error', keep);
  try {
    run();
  } finally {
    window.removeEventListener('error', keep);
  }
  return seen;
};

beforeEach(() => {
  setRender(() => {});
  setModalRenderer(() => {});
  toasts.length = 0;
  sent.length = 0;
  S.modal = null;
  S.rt = {};
  S.config.envs = [env];
  S.config.selected = env.id;
  bindHost(S, rt);
  rt(env).session = { account: 'acme', token: 'fake.token.value' };
  onToast((shown) => toasts.push(shown.text));
  setHttpTransport(async (req) => {
    sent.push(req);
    return { ok: false, status: 0, time: 0, headers: {}, body: '', error: 'No network in tests' };
  });
});
afterEach(() => {
  onToast(null);
  setHttpTransport(null);
});

describe('mdTriggersView', () => {
  it('asks for a schema first', () => {
    const es = mdEnt(mdState(env), 'none');
    es.schemas = [];
    show(es);
    expect(document.body.textContent).toBe('Triggers live inside a schema. Create a schema first, in Schemas.');
  });
  it('lists the triggers of the schema with what each one does', () => {
    show(entity());
    const rows = [...document.querySelectorAll('.mdtrow')];
    expect(rows.map((r) => [r.querySelector('code')?.textContent, r.querySelector('.tag')?.textContent])).toEqual([
      ['sync', 'http'],
    ]);
    expect(rows[0]?.querySelector('.tiny.mute.ell')?.textContent).toBe(
      'when approved=true → PUT https://erp.acme.com/x',
    );
    expect(document.querySelector('.mddirty')).toBe(null);
  });
  it('marks the draft as changed when a trigger is switched off, and keeps the schema as it was', () => {
    const es = entity();
    show(es);
    const box = document.querySelector('input[aria-label="Trigger sync active"]');
    if (!(box instanceof HTMLInputElement)) throw new Error('No switch');
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect([es.draft?.dirty, es.draft?.list[0]?.active, es.schemas?.[0]?.schema['v-triggers']?.[0]?.active]).toEqual([
      true,
      false,
      true,
    ]);
    show(es);
    expect(document.querySelector('.mddirty')?.textContent).toContain('Nothing is sent to VTEX until you save.');
  });
  it('lists a string and a number in their place, and Remove takes them out before the triggers are saved', async () => {
    const es = odd([sync, 'x', 7, mail]);
    show(es);
    expect(rows().map(described)).toEqual([
      ['sync', 'http', 'on every change → PUT https://erp.acme.com/x'],
      ['(no name)', 'none', 'on every change → No action'],
      ['(no name)', 'none', 'on every change → No action'],
      ['mail', 'email', 'on every change → Email to moderator@acme.com'],
    ]);
    switchOf(3).checked = true;
    switchOf(3).dispatchEvent(new Event('change'));
    rowButton(3, 'Edit').click();
    expect([es.trig?.i, es.trig?.form.name, es.draft?.list[3]?.active]).toEqual([3, 'mail', true]);
    es.trig = null;
    show(es);
    rowButton(2, 'Remove').click();
    show(es);
    rowButton(1, 'Remove').click();
    show(es);
    expect(rows().map((r) => r.querySelector('code')?.textContent)).toEqual(['sync', 'mail']);
    expect(await saved()).toEqual([
      'PUT /api/dataentities/RV/schemas/v1 on the account acme. Triggers after saving: sync (on), mail (on). The whole schema is sent again, and VTEX may reindex the documents of this entity.',
      { properties: {}, 'v-triggers': [sync, { ...mail, active: true }] },
    ]);
  });
  it('lists a null entry like the other entries that are not objects, and Remove clears it so the triggers can be saved', async () => {
    const es = odd([sync, null, 'x', mail]);
    show(es);
    const all = rows();
    expect([all.length, all[1]?.outerHTML === all[2]?.outerHTML, described(all[1])]).toEqual([
      4,
      true,
      ['(no name)', 'none', 'on every change → No action'],
    ]);
    rowButton(1, 'Remove').click();
    show(es);
    rowButton(1, 'Remove').click();
    show(es);
    expect(await saved()).toEqual([
      'PUT /api/dataentities/RV/schemas/v1 on the account acme. Triggers after saving: sync (on), mail (off). The whole schema is sent again, and VTEX may reindex the documents of this entity.',
      { properties: {}, 'v-triggers': [sync, mail] },
    ]);
  });
  it('opens a null entry in the editor as it opens a text entry, and its switch changes nothing', () => {
    const es = odd([sync, null, 'x']);
    show(es);
    const errors = uncaught(() => {
      switchOf(1).checked = true;
      switchOf(1).dispatchEvent(new Event('change'));
    });
    expect([errors, es.draft?.dirty, es.draft?.list]).toEqual([[], false, [sync, null, 'x']]);
    show(es);
    const opened = (i: number): unknown[] => {
      es.trig = null;
      show(es);
      rowButton(i, 'Edit').click();
      const now = editing(es);
      return [now?.i, now?.form];
    };
    const fromText = opened(2);
    expect(opened(1)).toEqual([1, fromText[1]]);
    expect(fromText).toEqual([2, expect.objectContaining({ name: '', active: false, condition: '', type: 'http' })]);
  });
  it('sends nothing and says why when the triggers are saved while an entry is not an object', () => {
    const es = odd([
      null,
      { name: 'sync', active: true, action: { type: 'http', uri: 'https://erp.acme.com/x', method: 'PUT' } },
    ]);
    show(es);
    const box = document.querySelector('input[aria-label="Trigger sync active"]');
    if (!(box instanceof HTMLInputElement)) throw new Error('No switch');
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    show(es);
    button('Save triggers…').click();
    expect([toasts, S.modal, sent]).toEqual([['A trigger is a JSON object'], null, []]);
  });
  it('opens a new trigger in the form and reports what is missing before adding it', () => {
    const es = entity();
    show(es);
    button('New trigger').click();
    show(es);
    expect(document.querySelector('.mdcard h3')?.textContent).toBe('New trigger');
    const name = document.querySelector('input[data-fid="mdtname"]');
    expect(name instanceof HTMLInputElement ? name.value : null).toBe('new-trigger');
    expect([...document.querySelectorAll('[aria-label="Action type"] button')].map((b) => b.textContent)).toEqual([
      'Call a URL',
      'Send an email',
      'Send a template',
      'Save a document',
    ]);
    button('Add trigger').click();
    show(es);
    expect([...document.querySelectorAll('.mderrs li')].map((x) => x.textContent)).toEqual([
      'The address must start with http:// or https://',
    ]);
    const uri = document.querySelector('input[data-fid="mdturi"]');
    if (!(uri instanceof HTMLInputElement)) throw new Error('No address');
    uri.value = 'https://hooks.acme.com/new';
    uri.dispatchEvent(new Event('input'));
    button('Add trigger').click();
    expect([es.trig, es.draft?.dirty, es.draft?.list.map((t) => t.name)]).toEqual([
      null,
      true,
      ['sync', 'new-trigger'],
    ]);
  });
});
