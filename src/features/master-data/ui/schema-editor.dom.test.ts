import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setRender } from '../../../app/scheduler.js';
import type { Env, MdEdit, MdSchema } from '../../../app/state.js';
import { keepFocus } from '../../../ui/focus.js';
import { mdEditMode, mdNewEdit } from '../edit.js';
import { mdSchemaEditor } from './schema-editor.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const schema = (): MdSchema => ({
  title: 'Reviews',
  properties: {
    email: { type: 'string', 'x-label': 'E' },
    origin: { type: 'object', properties: { account: { type: 'string' } } },
    odd: { $ref: '#/x' },
  },
  required: ['email'],
  'v-indexed': ['origin.account'],
  'v-security': { publicRead: ['email'] },
  'v-triggers': [{ name: 't', active: true }],
  'x-root': 1,
});
const onSave = vi.fn(),
  onClose = vi.fn();
const build = (ed: MdEdit): HTMLDivElement =>
  mdSchemaEditor(env, ed, {
    back: 'Schemas',
    heading: 'Edit',
    saveLabel: 'Save schema…',
    onSave,
    onClose,
    fields: null,
  });
const show = (ed: MdEdit): HTMLDivElement => {
  const node = build(ed);
  document.body.replaceChildren(node);
  return node;
};
const renderLikeChrome = (ed: MdEdit): void =>
  keepFocus(() => {
    const node = build(ed),
      focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.isConnected) focused.dispatchEvent(new FocusEvent('blur'));
    document.body.replaceChildren(node);
  });
const input = (sel: string): HTMLInputElement => {
  const found = document.querySelector(sel);
  if (!(found instanceof HTMLInputElement)) throw new Error('No input ' + sel);
  return found;
};
const type = (el: HTMLInputElement, value: string): void => {
  el.value = value;
  el.dispatchEvent(new Event('input'));
};
const rename = (from: string, to: string): void => {
  const name = input('input[aria-label="Name of ' + from + '"]');
  type(name, to);
  name.dispatchEvent(new FocusEvent('blur'));
};
const tick = (label: string, on: boolean): void => {
  const box = input('input[aria-label="' + label + '"]');
  box.checked = on;
  box.dispatchEvent(new Event('change'));
};
const press = (text: string): void => {
  const found = [...document.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === text || b.textContent === text,
  );
  if (!found) throw new Error('No button ' + text);
  found.dispatchEvent(new MouseEvent('click'));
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
  onSave.mockClear();
  onClose.mockClear();
});

describe('mdSchemaEditor, visual', () => {
  it('draws one row per property, nested ones by path, with their flags', () => {
    const ed = mdNewEdit('v1', schema(), false);
    const node = show(ed);
    expect(node.className).toBe('mdeditor visual');
    expect([...node.querySelectorAll('.mdprow[data-prop]')].map((x) => x.getAttribute('data-prop'))).toEqual([
      'email',
      'origin',
      'origin.account',
      'odd',
    ]);
    expect(input('input[aria-label="Required: email"]').checked).toBe(true);
    expect(input('input[aria-label="Indexed: origin.account"]').checked).toBe(true);
    expect(document.querySelector('.mdprow[data-prop="odd"] .ell')?.textContent).toBe('ref');
    expect(input('input[aria-label="publicRead"]').value).toBe('email');
    expect(document.querySelector('.mdeditor p.small.mute')?.textContent).toBe(
      'This schema has 1 trigger. They are kept as they are; edit them in Triggers.',
    );
  });
  it('changes the schema from the checkboxes and keeps what it does not know', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const box = input('input[aria-label="Indexed: email"]');
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    const req = input('input[aria-label="Required: email"]');
    req.checked = false;
    req.dispatchEvent(new Event('change'));
    expect([ed.schema['v-indexed'], ed.schema.required, ed.schema['x-root'], ed.schema.properties?.email]).toEqual([
      ['origin.account', 'email'],
      [],
      1,
      { type: 'string', 'x-label': 'E' },
    ]);
  });
  it('renames a property only when its name field loses the focus while it is still on the page', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const name = input('input[aria-label="Name of email"]');
    type(name, 'mail');
    expect(Object.keys(ed.schema.properties ?? {})).toEqual(['email', 'origin', 'odd']);
    name.dispatchEvent(new FocusEvent('blur'));
    expect([Object.keys(ed.schema.properties ?? {}), ed.schema.required, ed.schema['v-security']]).toEqual([
      ['mail', 'origin', 'odd'],
      ['mail'],
      { publicRead: ['mail'] },
    ]);
    expect(ed.drafts).toEqual({});
  });
  it('acts on a renamed object and its nested rows when they are clicked before the next render', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const errors = uncaught(() => {
      rename('origin', 'place');
      tick('Required: origin.account', true);
      tick('Indexed: origin.account', false);
      press('Add a property inside origin');
    });
    expect(errors).toEqual([]);
    expect([ed.schema.properties?.place, ed.schema['v-indexed']]).toEqual([
      {
        type: 'object',
        properties: { account: { type: 'string' }, newField: { type: 'string' } },
        required: ['account'],
      },
      [],
    ]);
  });
  it('acts on a renamed property when its row is clicked before the next render', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const errors = uncaught(() => {
      rename('email', 'mail');
      tick('Default field: email', true);
      tick('Indexed: email', true);
    });
    expect(errors).toEqual([]);
    expect([ed.schema['v-default-fields'], ed.schema['v-indexed']]).toEqual([['mail'], ['origin.account', 'mail']]);
    press('Remove email');
    expect([
      Object.keys(ed.schema.properties ?? {}),
      ed.schema.required,
      ed.schema['v-default-fields'],
      ed.schema['v-indexed'],
      ed.schema['v-security'],
    ]).toEqual([['origin', 'odd'], [], [], ['origin.account'], { publicRead: [] }]);
  });
  it('does not rename from a field that left the page', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const name = input('input[aria-label="Name of email"]');
    type(name, 'mail');
    name.remove();
    name.dispatchEvent(new FocusEvent('blur'));
    expect(Object.keys(ed.schema.properties ?? {})).toEqual(['email', 'origin', 'odd']);
    expect(Object.keys(ed.drafts)).toHaveLength(1);
  });
  it('keeps a half-typed property name in its field when a render runs while the field has the focus', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const name = input('input[aria-label="Name of email"]');
    name.focus();
    type(name, 'ma');
    renderLikeChrome(ed);
    expect([Object.keys(ed.schema.properties ?? {}), ed.schema.required]).toEqual([
      ['email', 'origin', 'odd'],
      ['email'],
    ]);
    const again = input('input[aria-label="Name of email"]');
    expect([again === name, again.value, document.activeElement === again]).toEqual([false, 'ma', true]);
  });
  it('still renames on Enter in the field a render put back', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const name = input('input[aria-label="Name of email"]');
    name.focus();
    type(name, 'mail');
    renderLikeChrome(ed);
    input('input[aria-label="Name of email"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect([Object.keys(ed.schema.properties ?? {}), ed.schema.required, ed.drafts]).toEqual([
      ['mail', 'origin', 'odd'],
      ['mail'],
      {},
    ]);
  });
  it('still writes the title as it is typed when a render runs while it has the focus', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const title = input('input[data-fid="mdstitle"]');
    title.focus();
    type(title, 'Product');
    renderLikeChrome(ed);
    const again = input('input[data-fid="mdstitle"]');
    expect([ed.schema.title, again.value, document.activeElement === again]).toEqual(['Product', 'Product', true]);
  });
  it('writes the title right away and drops it when emptied', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const title = input('input[data-fid="mdstitle"]');
    type(title, 'Product reviews');
    expect(ed.schema.title).toBe('Product reviews');
    type(title, '');
    expect('title' in ed.schema).toBe(false);
  });
  it('keeps a public list it already had as an empty list when it is emptied', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    type(input('input[aria-label="publicRead"]'), '');
    expect(ed.schema['v-security']).toEqual({ publicRead: [] });
    const tri = [...document.querySelectorAll('[aria-label="Anyone can list documents (allowGetAll)"] button')];
    expect(tri.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Not set', 'true'],
      ['Yes', 'false'],
      ['No', 'false'],
    ]);
  });
  it('calls back for save and close', () => {
    const ed = mdNewEdit('v1', schema(), false);
    show(ed);
    const buttons = [...document.querySelectorAll('.mdeditor > .row button')];
    buttons.find((b) => b.textContent === 'Save schema…')?.dispatchEvent(new MouseEvent('click'));
    document.querySelector('button[aria-label="Close the editor"]')?.dispatchEvent(new MouseEvent('click'));
    expect([onSave.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1]);
  });
});
describe('mdSchemaEditor, JSON', () => {
  it('shows the schema as JSON with a status line', () => {
    const ed = mdNewEdit('v1', schema(), false);
    mdEditMode(ed, 'json');
    const node = show(ed);
    expect(node.className).toBe('mdeditor json');
    const area = document.querySelector('textarea[data-fid="mdschemajson"]');
    expect(area instanceof HTMLTextAreaElement ? JSON.parse(area.value) : null).toEqual(schema());
    expect(document.querySelector('.mdeditor [role="status"]')?.textContent).toBe('Valid schema · 3 properties');
  });
  it('points at the broken line and refuses to go back to the visual editor', () => {
    const ed = mdNewEdit('v1', schema(), false);
    mdEditMode(ed, 'json');
    ed.text = '{\n  "properties": {,\n}';
    show(ed);
    expect(document.querySelector('.mdeditor [role="status"]')?.textContent).toBe(
      'Line 2, column 18: A property name in double quotes goes here',
    );
    mdEditMode(ed, 'visual');
    expect([ed.mode, ed.err]).toEqual([
      'json',
      'Fix the JSON before going back to the visual editor. Line 2, column 18: A property name in double quotes goes here.',
    ]);
  });
});
