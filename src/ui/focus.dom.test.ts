import { describe, expect, it } from 'vitest';
import { el } from './dom.js';
import { keepFocus } from './focus.js';

describe('keepFocus', () => {
  it('restores focus and caret on the element with the same data-fid after a re-render', () => {
    const root = el('div');
    document.body.replaceChildren(root);
    const first = el('input', { 'data-fid': 'name', value: 'hello world' });
    root.append(first);
    first.focus();
    first.setSelectionRange(2, 5);
    let second: HTMLInputElement | null = null;
    keepFocus(() => {
      second = el('input', { 'data-fid': 'name', value: 'hello world' });
      root.replaceChildren(second);
    });
    expect(second).not.toBe(null);
    expect(document.activeElement).toBe(second);
    const now = document.activeElement;
    expect(now instanceof HTMLInputElement ? [now.selectionStart, now.selectionEnd] : null).toEqual([2, 5]);
  });
  it('does nothing when the focused element has no data-fid', () => {
    const plain = el('input');
    document.body.replaceChildren(plain);
    plain.focus();
    keepFocus(() => document.body.replaceChildren(el('input', { 'data-fid': 'other' })));
    expect(document.activeElement).toBe(document.body);
  });
});
