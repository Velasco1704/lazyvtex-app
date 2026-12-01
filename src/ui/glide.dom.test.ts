import { beforeEach, describe, expect, it } from 'vitest';
import { el } from './dom.js';
import { glideHover, tracePills } from './glide.js';

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
function place<T extends HTMLElement>(node: T, box: Box): T {
  for (const [name, value] of [
    ['offsetLeft', box.left],
    ['offsetTop', box.top],
    ['offsetWidth', box.width],
    ['offsetHeight', box.height],
  ] as const)
    Object.defineProperty(node, name, { configurable: true, value });
  return node;
}
const boxOf = (node: Element | null | undefined): string[] => {
  const s = node instanceof HTMLElement ? node.style : null;
  return s ? [s.left, s.top, s.width, s.height] : [];
};

describe('tracePills', () => {
  let seg: HTMLElement;
  beforeEach(() => {
    seg = el(
      'div',
      { class: 'seg', role: 'group', 'aria-label': 'What to see' },
      place(el('button', {}, 'Changes'), { left: 3, top: 3, width: 70, height: 24 }),
      place(el('button', { class: 'on' }, 'History'), { left: 75, top: 3, width: 64, height: 24 }),
    );
    document.body.replaceChildren(seg);
  });
  it('puts one pill under the chosen option, out of the way of readers and the pointer', () => {
    tracePills();
    tracePills();
    const pills = seg.querySelectorAll(':scope > .gpill');
    expect(pills.length).toBe(1);
    expect(boxOf(pills[0])).toEqual(['75px', '3px', '64px', '24px']);
    expect(pills[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(seg.lastElementChild).toBe(pills[0]);
    expect(seg.classList.contains('glides')).toBe(true);
  });
  it('follows the choice', () => {
    tracePills();
    seg.querySelector('.on')?.classList.remove('on');
    seg.firstElementChild?.classList.add('on');
    tracePills();
    expect(boxOf(seg.querySelector(':scope > .gpill'))).toEqual(['3px', '3px', '70px', '24px']);
  });
  it('draws no pill without a choice, nor for a control that has no size yet', () => {
    seg.querySelector('.on')?.classList.remove('on');
    tracePills();
    expect(seg.querySelector('.gpill')).toBeNull();
    expect(seg.classList.contains('glides')).toBe(false);
    const hidden = el('div', { class: 'seg', 'aria-label': 'Hidden' }, el('button', { class: 'on' }, 'A'));
    document.body.replaceChildren(hidden);
    tracePills();
    expect(hidden.querySelector('.gpill')).toBeNull();
  });
});
describe('loaders', () => {
  it('keep their place in the loop when a render builds them again', () => {
    const spin = el('span', { class: 'spin' }),
      text = el('span', { class: 'snode mute' }, spin, 'Reading…');
    document.body.replaceChildren(text);
    tracePills();
    expect(spin.style.animationDelay).toMatch(/^-\d+(\.\d+)?ms$/);
    expect(text.style.animationDelay).toMatch(/^-\d+(\.\d+)?ms$/);
    expect(Math.abs(parseFloat(spin.style.animationDelay))).toBeLessThan(750);
    expect(Math.abs(parseFloat(text.style.animationDelay))).toBeLessThan(2000);
  });
});
describe('glideHover', () => {
  it('moves one highlight to the row under the pointer or with the focus, and hides it when the pointer leaves', () => {
    const first = place(el('button', { class: 'mi' }, 'One'), { left: 5, top: 5, width: 200, height: 32 }),
      second = place(el('button', { class: 'mi' }, 'Two'), { left: 5, top: 37, width: 200, height: 32 }),
      menu = el('div', { class: 'menu' }, el('div', { class: 'cap' }, 'Title'), first, second);
    document.body.replaceChildren(menu);
    glideHover(menu, '.mi');
    const light = menu.querySelector<HTMLElement>(':scope > .ghi');
    expect(light?.getAttribute('aria-hidden')).toBe('true');
    expect(menu.classList.contains('glides')).toBe(true);
    expect(light?.classList.contains('show')).toBe(false);
    second.dispatchEvent(new Event('pointermove', { bubbles: true }));
    expect(light?.classList.contains('show')).toBe(true);
    expect(boxOf(light)).toEqual(['5px', '', '200px', '32px']);
    expect(light?.style.translate).toBe('0px 37px');
    first.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(light?.style.translate).toBe('0px 5px');
    menu.dispatchEvent(new Event('pointerleave'));
    expect(light?.classList.contains('show')).toBe(false);
    expect(menu.querySelectorAll('.ghi').length).toBe(1);
  });
  it('tints the highlight on a danger row, and hides it on a disabled row and when the menu itself has the focus', () => {
    const plain = place(el('button', { class: 'mi' }, 'Rename'), { left: 5, top: 5, width: 200, height: 32 }),
      off = place(el('button', { class: 'mi', 'aria-disabled': 'true' }, 'Move'), {
        left: 5,
        top: 37,
        width: 200,
        height: 32,
      }),
      danger = place(el('button', { class: 'mi red' }, 'Remove'), { left: 5, top: 69, width: 200, height: 32 }),
      menu = el('div', { class: 'menu', tabindex: '-1' }, plain, off, danger);
    document.body.replaceChildren(menu);
    glideHover(menu, '.mi');
    const light = menu.querySelector<HTMLElement>(':scope > .ghi');
    danger.focus();
    expect(light?.classList.contains('show')).toBe(true);
    expect(light?.classList.contains('danger')).toBe(true);
    expect(light?.style.translate).toBe('0px 69px');
    plain.focus();
    expect(light?.classList.contains('danger')).toBe(false);
    off.dispatchEvent(new Event('pointermove', { bubbles: true }));
    expect(light?.classList.contains('show')).toBe(false);
    plain.dispatchEvent(new Event('pointermove', { bubbles: true }));
    expect(light?.classList.contains('show')).toBe(true);
    menu.focus();
    expect(light?.classList.contains('show')).toBe(false);
  });
  it('does not follow a row that only slid under a resting pointer', () => {
    const first = place(el('button', { class: 'mi' }, 'One'), { left: 5, top: 5, width: 200, height: 32 }),
      second = place(el('button', { class: 'mi' }, 'Two'), { left: 5, top: 37, width: 200, height: 32 }),
      menu = el('div', { class: 'menu' }, first, second);
    document.body.replaceChildren(menu);
    glideHover(menu, '.mi');
    const light = menu.querySelector<HTMLElement>(':scope > .ghi');
    first.focus();
    second.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(light?.style.translate).toBe('0px 5px');
  });
});
