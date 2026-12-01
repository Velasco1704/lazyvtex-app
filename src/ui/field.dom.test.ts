import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextAreaOptions, TextFieldOptions } from './field.js';
import { textArea, textField } from './field.js';

interface Played {
  readonly node: Element;
  readonly duration: number;
  readonly frames: number;
  currentTime: number;
}
const played: Played[] = [];
let now = 1000;

const drawn = (): Promise<void> => new Promise((done) => setTimeout(done));
const show = (...views: HTMLElement[]): void => document.body.replaceChildren(...views);
const field = (o: Partial<TextFieldOptions> = {}): HTMLDivElement => textField({ fid: 'name', value: '', ...o });
const area = (o: Partial<TextAreaOptions> = {}): HTMLDivElement => textArea({ fid: 'notes', value: '', ...o });
const input = (root: ParentNode = document): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>('input.fld-in');
  if (!found) throw new Error('No input');
  return found;
};
const box = (root: ParentNode = document): HTMLTextAreaElement => {
  const found = root.querySelector<HTMLTextAreaElement>('textarea.fld-in');
  if (!found) throw new Error('No text area');
  return found;
};
const button = (label: string, root: ParentNode = document): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]');
  if (!found) throw new Error('No button ' + label);
  return found;
};
const type = (node: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const describedBy = (node: Element): (string | null | undefined)[] =>
  (node.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);
const nudges = (): Played[] => played.filter((p) => p.node.classList.contains('fld-box'));
const tall = (node: HTMLTextAreaElement, scrollHeight: number): void => {
  Object.defineProperty(node, 'scrollHeight', { configurable: true, value: scrollHeight });
};

beforeEach(() => {
  played.length = 0;
  now += 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
      const one: Played = { node: this, duration: Number(timing.duration), frames: frames.length, currentTime: 0 };
      played.push(one);
      return one;
    },
  });
  document.body.replaceChildren();
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

describe('textField', () => {
  it('ties the label and the hint to an input that carries what the caller gave it', () => {
    const typed: string[] = [],
      keys: string[] = [];
    const root = field({
      label: 'Name',
      hint: 'Shown in the sidebar.',
      value: 'checkout',
      placeholder: 'for example: checkout',
      attrs: { spellcheck: 'false' },
      oninput: (value) => typed.push(value),
      onkeydown: (ev) => keys.push(ev.key),
    });
    show(root);
    const node = input();
    expect(root.classList.contains('fld')).toBe(true);
    expect([node.dataset.fid, node.value, node.placeholder, node.type, node.getAttribute('spellcheck')]).toEqual([
      'name',
      'checkout',
      'for example: checkout',
      'text',
      'false',
    ]);
    const label = root.querySelector('label');
    expect([label?.textContent, label?.htmlFor]).toEqual(['Name', node.id]);
    expect(node.id).not.toBe('');
    expect(describedBy(node)).toEqual(['Shown in the sidebar.']);
    expect(node.hasAttribute('aria-invalid')).toBe(false);
    expect(node.hasAttribute('aria-label')).toBe(false);
    type(node, 'checkout 2');
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect([typed, keys]).toEqual([['checkout 2'], ['Enter']]);
  });
  it('names a field without a label from its name, or else from its placeholder', () => {
    show(
      field({ name: 'Account name', placeholder: 'account name' }),
      field({ fid: 'other', placeholder: 'workspace' }),
    );
    expect([...document.querySelectorAll('input')].map((n) => n.getAttribute('aria-label'))).toEqual([
      'Account name',
      'workspace',
    ]);
    expect(document.querySelector('label')).toBeNull();
  });
  it('marks the label of a field that may stay empty', () => {
    show(field({ label: 'Workspace', optional: true }));
    expect(document.querySelector('.fld-head')?.textContent).toBe('WorkspaceOptional');
    expect(document.querySelector('label')?.textContent).toBe('Workspace');
  });
  it('shows an error where the hint was, and marks the field invalid', () => {
    show(field({ label: 'Name', hint: 'Lowercase.' }));
    const before = document.querySelector('.fld')?.querySelectorAll('*').length,
      messageId = document.querySelector('.fld-msg')?.id;
    show(field({ label: 'Name', hint: 'Lowercase.', error: 'Only lowercase letters.' }));
    const root = document.querySelector('.fld'),
      node = input();
    expect(root?.hasAttribute('data-invalid')).toBe(true);
    expect(node.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(node)).toEqual(['Only lowercase letters.']);
    expect(document.querySelector('.fld-msg')?.id).toBe(messageId);
    expect(document.querySelector('.fld-msg')?.getAttribute('aria-live')).toBe('polite');
    expect(root?.querySelectorAll('*').length).toBe(before);
    expect(root?.textContent).not.toContain('Lowercase.');
  });
  it('keeps an empty line under a steady field, so an error that comes later moves nothing', () => {
    show(field({ label: 'Name', steady: true }));
    expect(document.querySelector('.fld-foot .fld-msg')?.textContent).toBe('');
    expect(input().hasAttribute('aria-describedby')).toBe(false);
    show(field({ label: 'Name' }));
    expect(document.querySelector('.fld-foot')).toBeNull();
  });
  it('comes in three sizes, the middle one unless told', () => {
    show(field(), field({ fid: 'b', size: 'sm' }), field({ fid: 'c', size: 'lg' }));
    expect([...document.querySelectorAll<HTMLElement>('.fld')].map((n) => n.dataset.size)).toEqual(['md', 'sm', 'lg']);
  });
  it('draws a leading icon that readers skip, and gives the caret to the input when the frame is pressed', () => {
    show(field({ icon: 'search', class: 'grow', style: 'min-width:160px', mono: true, inputClass: 't' }));
    const root = document.querySelector<HTMLElement>('.fld'),
      icon = root?.querySelector('.fld-box > .fld-icon');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.querySelector('svg')).not.toBeNull();
    expect(icon?.nextElementSibling).toBe(input());
    expect([root?.className, root?.style.minWidth, input().className]).toEqual(['fld grow', '160px', 'fld-in mono t']);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    icon?.dispatchEvent(press);
    expect([press.defaultPrevented, document.activeElement]).toEqual([true, input()]);
  });
  it('marks the field the dialog focuses first', () => {
    show(field({ autofocus: true }), field({ fid: 'b' }));
    expect([...document.querySelectorAll('input')].map((n) => n.getAttribute('data-autofocus'))).toEqual(['1', null]);
  });
  it('empties a clearable field from its button and tells the caller, keeping the caret in it', () => {
    const typed: string[] = [];
    show(field({ value: 'feat', clearable: true, oninput: (value) => typed.push(value) }));
    const root = document.querySelector('.fld'),
      clear = button('Clear');
    expect([clear.tabIndex, clear.type, root?.hasAttribute('data-empty')]).toEqual([-1, 'button', false]);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    clear.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    clear.click();
    expect([input().value, typed, document.activeElement, root?.hasAttribute('data-empty')]).toEqual([
      '',
      [''],
      input(),
      true,
    ]);
    type(input(), 'x');
    expect(root?.hasAttribute('data-empty')).toBe(false);
  });
  it('empties a clearable field with Esc, and leaves Esc alone when there is nothing to empty', () => {
    const typed: string[] = [];
    show(field({ value: 'feat', clearable: true, oninput: (value) => typed.push(value) }));
    const first = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input().dispatchEvent(first);
    expect([input().value, typed, first.defaultPrevented]).toEqual(['', [''], true]);
    const second = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input().dispatchEvent(second);
    expect([typed, second.defaultPrevented]).toEqual([[''], false]);
  });
  it('has no button to empty a field that cannot be edited', () => {
    show(
      field({ value: 'a', clearable: true, readOnly: true }),
      field({ fid: 'b', value: 'a', clearable: true, disabled: true }),
      field({ fid: 'c', value: 'a' }),
    );
    expect(document.querySelectorAll('button').length).toBe(0);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input().dispatchEvent(esc);
    expect([input().value, esc.defaultPrevented]).toEqual(['a', false]);
  });
  it('shows a password and hides it again, keeping the caret where it was', () => {
    show(field({ fid: 'secret', label: 'Password', type: 'password', value: 'hunter22' }));
    const node = input(),
      reveal = button('Show password');
    expect([node.type, reveal.getAttribute('aria-pressed'), reveal.type]).toEqual(['password', 'false', 'button']);
    const eye = reveal.querySelector('svg')?.innerHTML;
    expect(eye).toContain('<circle');
    node.focus();
    node.setSelectionRange(2, 5);
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    reveal.dispatchEvent(press);
    reveal.click();
    expect(press.defaultPrevented).toBe(true);
    expect([node.type, node.value, node.selectionStart, node.selectionEnd, document.activeElement]).toEqual([
      'text',
      'hunter22',
      2,
      5,
      node,
    ]);
    const hide = button('Hide password');
    expect([hide, hide.getAttribute('aria-pressed')]).toEqual([reveal, 'true']);
    expect(hide.querySelector('svg')?.innerHTML).not.toBe(eye);
    expect(hide.querySelector('svg')?.innerHTML).toContain('<path');
    hide.click();
    expect([node.type, node.selectionStart, node.selectionEnd, reveal.getAttribute('aria-label')]).toEqual([
      'password',
      2,
      5,
      'Show password',
    ]);
  });
  it('keeps a shown password shown when the view is built again, and hides it in a view that starts over', () => {
    const view = (): HTMLDivElement => field({ fid: 'secret', type: 'password', value: 'hunter22' });
    show(view());
    button('Show password').click();
    show(view());
    expect([input().type, button('Hide password').getAttribute('aria-pressed')]).toEqual(['text', 'true']);
    show();
    show(view());
    expect([input().type, button('Show password').getAttribute('aria-pressed')]).toEqual(['password', 'false']);
    expect(input().hasAttribute('value')).toBe(false);
  });
  it('has no button to show the password of a disabled field', () => {
    show(field({ type: 'password', value: 'x', disabled: true }));
    expect(document.querySelector('button')).toBeNull();
  });
  it('counts the characters against the limit as the user types, and says when it is full or over', () => {
    show(field({ label: 'Name', hint: 'Short.', value: 'abc', counter: true, maxLength: 5 }));
    const node = input(),
      count = (): (string | boolean | null | undefined)[] => {
        const n = document.querySelector('.fld-count');
        return [n?.textContent, n?.hasAttribute('data-full'), n?.hasAttribute('data-over')];
      };
    expect([node.maxLength, describedBy(node)]).toEqual([5, ['Short.', '3/5']]);
    expect(count()).toEqual(['3/5', false, false]);
    type(node, 'abcde');
    expect(count()).toEqual(['5/5', true, false]);
    show(field({ value: 'abcdefg', counter: true, maxLength: 5 }));
    expect(count()).toEqual(['7/5', false, true]);
    expect(describedBy(input())).toEqual(['7/5']);
    show(field({ value: 'abc', counter: true }));
    expect(document.querySelector('.fld-count')).toBeNull();
  });
  it('looks read-only or disabled, and the input says so too', () => {
    show(field({ value: 'a', readOnly: true }), field({ fid: 'b', value: 'b', disabled: true }));
    const [ro, off] = [...document.querySelectorAll<HTMLElement>('.fld')];
    expect([ro?.hasAttribute('data-readonly'), ro?.hasAttribute('data-disabled')]).toEqual([true, false]);
    expect([off?.hasAttribute('data-readonly'), off?.hasAttribute('data-disabled')]).toEqual([false, true]);
    expect([...document.querySelectorAll('input')].map((n) => [n.readOnly, n.disabled])).toEqual([
      [true, false],
      [false, true],
    ]);
  });
  it('nudges the frame once when an error appears or changes, never when a view is only built again', async () => {
    const view = (error?: string): HTMLDivElement => field({ label: 'Name', hint: 'Lowercase.', error });
    show(view());
    await drawn();
    expect(played).toEqual([]);
    show(view('Only lowercase letters.'));
    await drawn();
    expect(nudges().map((p) => [p.duration, p.currentTime])).toEqual([[320, 0]]);
    expect(played.filter((p) => p.node.classList.contains('fld-msg')).map((p) => p.duration)).toEqual([260]);
    played.length = 0;
    now += 400;
    show(view('Only lowercase letters.'));
    show(view('Only lowercase letters.'));
    await drawn();
    expect(played).toEqual([]);
    show(view('No spaces.'));
    await drawn();
    expect(nudges().length).toBe(1);
  });
  it('goes on with the nudge from where it was when a view is built again in the middle', async () => {
    const view = (): HTMLDivElement => field({ error: 'No spaces.', steady: true });
    show(field({ steady: true }));
    show(view());
    await drawn();
    played.length = 0;
    now += 120;
    show(view());
    await drawn();
    expect(nudges().map((p) => [p.node.isConnected, p.currentTime])).toEqual([[true, 120]]);
  });
  it('does not nudge a field that is first drawn with its error, nor one that only loses it', async () => {
    show(field({ error: 'No spaces.' }));
    await drawn();
    expect(played).toEqual([]);
    show(field());
    await drawn();
    expect(nudges()).toEqual([]);
  });
  it('holds its transitions while it is new, so a view built again does not fade its edge back in', async () => {
    const root = field();
    show(root);
    expect(root.hasAttribute('data-fresh')).toBe(true);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(root.hasAttribute('data-fresh')).toBe(false);
  });
});

describe('textArea', () => {
  it('has the frame of a text field around a text area that starts at its least number of rows', () => {
    const typed: string[] = [];
    const root = area({
      label: 'Message',
      hint: 'The first line is the title.',
      value: 'Fix the minicart',
      placeholder: 'What did you change?',
      minRows: 2,
      inputClass: 'msg',
      oninput: (value) => typed.push(value),
    });
    show(root);
    const node = box();
    expect([node.dataset.fid, node.value, node.placeholder, node.rows, node.className]).toEqual([
      'notes',
      'Fix the minicart',
      'What did you change?',
      2,
      'fld-in msg',
    ]);
    expect(root.querySelector('label')?.htmlFor).toBe(node.id);
    expect(describedBy(node)).toEqual(['The first line is the title.']);
    expect(root.querySelector('.fld-box')?.classList.contains('fld-area')).toBe(true);
    type(node, 'Fix it');
    expect(typed).toEqual(['Fix it']);
    show(area({ error: 'Write a message.' }));
    expect([box().getAttribute('aria-invalid'), describedBy(box())]).toEqual(['true', ['Write a message.']]);
    expect(box().rows).toBe(3);
  });
  it('grows with its text once it is in the document, between its least and its most rows', async () => {
    const root = area({ minRows: 2, maxRows: 4, attrs: { style: 'line-height:20px;padding:8px 0' } }),
      node = box(root);
    tall(node, 76);
    expect(node.style.height).toBe('');
    show(root);
    await drawn();
    expect([node.style.height, node.style.overflowY]).toEqual(['76px', 'hidden']);
    tall(node, 30);
    type(node, 'a');
    expect([node.style.height, node.style.overflowY]).toEqual(['56px', 'hidden']);
    tall(node, 300);
    type(node, 'a\n'.repeat(14));
    expect([node.style.height, node.style.overflowY]).toEqual(['96px', 'auto']);
  });
  it('starts a view built again at the height it had, so the text under the caret does not jump', async () => {
    const view = (): HTMLDivElement => area({ minRows: 2, maxRows: 6, attrs: { style: 'line-height:20px' } });
    const first = view();
    tall(box(first), 100);
    show(first);
    await drawn();
    const again = view();
    expect(box(again).style.height).toBe('100px');
    show();
    expect(box(view()).style.height).toBe('');
  });
  it('keeps how far its text was scrolled when the view is built again', async () => {
    const view = (): HTMLDivElement => area({ minRows: 2, maxRows: 3, attrs: { style: 'line-height:20px' } });
    const first = view();
    tall(box(first), 400);
    show(first);
    await drawn();
    box().scrollTop = 140;
    const again = view();
    tall(box(again), 400);
    show(again);
    expect(box().scrollTop).toBe(0);
    await drawn();
    expect([box(), box().scrollTop]).toEqual([box(again), 140]);
  });
  it('counts with grouped digits, and comes in a mono variant for code and JSON', () => {
    show(area({ value: 'x'.repeat(1200), counter: true, maxLength: 2000, mono: true }));
    expect(document.querySelector('.fld-count')?.textContent).toBe('1,200/2,000');
    expect([box().maxLength, box().className, describedBy(box())]).toEqual([2000, 'fld-in mono', ['1,200/2,000']]);
    type(box(), 'x'.repeat(2000));
    expect(document.querySelector('.fld-count')?.hasAttribute('data-full')).toBe(true);
  });
  it('looks read-only or disabled, and nudges on a new error like a text field', async () => {
    show(area({ readOnly: true }), area({ fid: 'b', disabled: true }));
    expect([...document.querySelectorAll('textarea')].map((n) => [n.readOnly, n.disabled])).toEqual([
      [true, false],
      [false, true],
    ]);
    show(area({ fid: 'c', steady: true }));
    show(area({ fid: 'c', steady: true, error: 'Not valid JSON.' }));
    await drawn();
    expect(nudges().map((p) => p.duration)).toEqual([320]);
  });
});
