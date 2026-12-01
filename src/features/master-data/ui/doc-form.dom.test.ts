import { beforeEach, describe, expect, it } from 'vitest';
import { setRender } from '../../../app/scheduler.js';
import type { MdDocState, MdSchemaEntry } from '../../../app/state.js';
import { mdDocStart } from '../documents.js';
import { mdEnt, mdState } from '../state.js';
import { mdDocForm } from './doc-form.js';

const sc: MdSchemaEntry = {
  name: 'v1',
  schema: {
    properties: {
      email: { type: 'string', title: 'Email', format: 'email' },
      rating: { type: 'integer' },
      size: { type: 'string', enum: ['S', 'M'] },
      done: { type: 'boolean' },
      when: { type: 'string', format: 'date-time' },
      note: { type: ['string', 'null'] },
    },
    required: ['email'],
  },
};
const open = (value: Record<string, unknown>, isNew: boolean): MdDocState => {
  const es = mdEnt(mdState({ id: 'form-' + String(isNew) }), 'RV');
  if (isNew) mdDocStart(es, sc, null, value, true);
  else mdDocStart(es, sc, '1', value, false);
  if (!es.doc) throw new Error('No document');
  return es.doc;
};
const show = (d: MdDocState): HTMLDivElement => {
  const node = mdDocForm(d, sc);
  document.body.replaceChildren(node);
  return node;
};
const row = (name: string): Element => {
  const found = document.querySelector('.mddrow[data-field="' + name + '"]');
  if (!found) throw new Error('No row ' + name);
  return found;
};
const field = (name: string): HTMLInputElement => {
  const found = row(name).querySelector('input');
  if (!(found instanceof HTMLInputElement)) throw new Error('No input for ' + name);
  return found;
};

beforeEach(() => setRender(() => {}));

describe('mdDocForm', () => {
  it('draws one row per property with the input its type needs', () => {
    const d = open({ id: '1', email: 'a@b.co', rating: 4, createdIn: '2026-01-01', zip: 9 }, false);
    const node = show(d);
    expect([...node.querySelectorAll('.mddrow')].map((x) => x.getAttribute('data-field'))).toEqual([
      'email',
      'rating',
      'size',
      'done',
      'when',
      'note',
    ]);
    expect([field('email').value, field('email').getAttribute('aria-label'), field('rating').value]).toEqual([
      'a@b.co',
      'Email',
      '4',
    ]);
    expect(row('email').querySelector('.mdreq')?.textContent).toBe('required');
    expect([...row('size').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['not set', 'S', 'M']);
    expect(
      [...row('done').querySelectorAll('.mdtri button')].map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
    ).toEqual([
      ['True', 'false'],
      ['False', 'false'],
      ['Not set', 'true'],
    ]);
    expect([...row('when').querySelectorAll('.chipbtn')].map((b) => b.textContent)).toEqual(['now', 'null']);
    expect([...node.querySelectorAll('.mdsys .mdflag')].map((x) => x.textContent)).toEqual([
      'id 1',
      'createdIn 2026-01-01',
    ]);
    expect(node.querySelector('p.tiny.mute')?.textContent).toBe(
      'One field is not in this schema (zip). Edit them in JSON.',
    );
  });
  it('keeps what is typed and marks what cannot be read', () => {
    const d = open({ id: '1', email: 'a@b.co', rating: 4 }, false);
    show(d);
    const rating = field('rating');
    rating.value = 'x';
    rating.dispatchEvent(new Event('input'));
    expect([d.bad['mdd:rating'], row('rating').querySelector('.mdferr')?.textContent, d.value.rating]).toEqual([
      'A whole number goes here',
      'A whole number goes here',
      4,
    ]);
    rating.value = '5';
    rating.dispatchEvent(new Event('input'));
    expect([d.bad['mdd:rating'], d.value.rating]).toEqual([undefined, 5]);
    rating.value = '';
    rating.dispatchEvent(new Event('input'));
    expect('rating' in d.value).toBe(false);
  });
  it('sends null with the null chip, and offers it on a new document only when the field can be null', () => {
    const d = open({ id: '1', email: 'a@b.co' }, false);
    show(d);
    row('email').querySelector('button[aria-label="Send null for email"]')?.dispatchEvent(new MouseEvent('click'));
    expect(d.value.email).toBe(null);
    const fresh = open({ email: '' }, true);
    show(fresh);
    expect([
      row('email').querySelector('button[aria-label="Send null for email"]'),
      !!row('note').querySelector('button[aria-label="Send null for note"]'),
    ]).toEqual([null, true]);
  });
  it('sets a boolean and an allowed value from their controls', () => {
    const d = open({ id: '1' }, false);
    show(d);
    row('done').querySelector('button')?.dispatchEvent(new MouseEvent('click'));
    const select = row('size').querySelector('select');
    if (!select) throw new Error('No select');
    select.value = '"M"';
    select.dispatchEvent(new Event('change'));
    expect([d.value.done, d.value.size]).toEqual([true, 'M']);
  });
});
