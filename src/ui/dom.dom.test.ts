import { describe, expect, it, vi } from 'vitest';
import { el, entering, fill } from './dom.js';

describe('el', () => {
  it('sets classes, attributes and style objects and skips null or false values', () => {
    const n = el('div', { class: 'a b', id: 'x', title: null, hidden: false, 'data-n': 3, style: { color: 'red' } });
    expect(n.className).toBe('a b');
    expect(n.id).toBe('x');
    expect(n.hasAttribute('title')).toBe(false);
    expect(n.hidden).toBe(false);
    expect(n.getAttribute('data-n')).toBe('3');
    expect(n.style.color).toBe('red');
  });
  it('keeps a style string as an attribute', () => {
    expect(el('span', { style: 'display:inline-flex' }).getAttribute('style')).toBe('display:inline-flex');
  });
  it('adds on* functions as listeners', () => {
    const click = vi.fn();
    const n = el('button', { onclick: click });
    n.click();
    expect(click).toHaveBeenCalledTimes(1);
    expect(n.hasAttribute('onclick')).toBe(false);
  });
  it('skips an event attribute that is null', () => {
    const n = el('button', { onclick: null, onkeydown: null });
    expect(() => n.click()).not.toThrow();
    expect(n.hasAttribute('onclick')).toBe(false);
    expect(n.hasAttribute('onkeydown')).toBe(false);
  });
  it('sets true booleans as properties when the element has them and as empty attributes otherwise', () => {
    const box = el('input', { type: 'checkbox', checked: true, autofocusish: true });
    expect(box.checked).toBe(true);
    expect(box.getAttribute('autofocusish')).toBe('');
  });
  it('flattens nested children, skips null, false and empty strings, and keeps 0', () => {
    const inner = el('b', {}, 'bold');
    const n = el('p', null, 'a', [null, ['b', false, [inner]], ''], 0, undefined);
    expect(n.childNodes.length).toBe(4);
    expect(n.textContent).toBe('abbold0');
    expect(n.childNodes[2]).toBe(inner);
  });
});
describe('fill', () => {
  it('replaces the children with the flattened, non-empty list', () => {
    const host = el('div', {}, 'old');
    fill(host, [el('i', {}, 'x'), null, ['y', false]], '', 2);
    expect(host.innerHTML).toBe('<i>x</i>y2');
    fill(host);
    expect(host.childNodes.length).toBe(0);
  });
  it('leaves the children alone when they are already the very same nodes, so a kept element never loses its focus', () => {
    const kept = el('input', { type: 'text' }),
      host = el('div', {}, kept);
    document.body.append(host);
    kept.focus();
    const replace = vi.spyOn(host, 'replaceChildren');
    fill(host, kept);
    expect(replace).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(kept);
    fill(host, kept, el('i'));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(host.childNodes.length).toBe(2);
    fill(host, 'text');
    fill(host, 'text');
    expect(replace).toHaveBeenCalledTimes(3);
    host.remove();
  });
});
describe('entering', () => {
  it('marks the first child as entering only when the root was empty before the draw', () => {
    const root = el('div');
    entering(root, () => root.replaceChildren(el('i')));
    expect(root.firstElementChild?.className).toBe('enter');
    entering(root, () => root.replaceChildren(el('i')));
    expect(root.firstElementChild?.className).toBe('');
  });
  it('does nothing when the draw leaves the root empty', () => {
    const root = el('div');
    entering(root, () => root.replaceChildren());
    expect(root.childNodes.length).toBe(0);
  });
});
