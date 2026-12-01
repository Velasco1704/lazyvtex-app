import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { el } from './dom.js';
import { bindTooltips, hideTip } from './tooltip.js';

const over = (node: Element): boolean => node.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
const out = (node: Element): boolean => node.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
const tip = (): HTMLElement | null => document.querySelector('.tip');

describe('tooltips', () => {
  let first: HTMLElement, second: HTMLElement;
  beforeAll(bindTooltips);
  let now = Date.UTC(2026, 0, 1);
  beforeEach(() => {
    vi.useFakeTimers();
    now += 60_000;
    vi.setSystemTime(now);
    first = el('button', { 'data-tip': 'First' }, 'a');
    second = el('button', { 'data-tip': 'Second' }, 'b');
    document.body.replaceChildren(first, second);
  });
  afterEach(() => {
    hideTip();
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
  });
  it('wait half a second before the first one shows', () => {
    over(first);
    vi.advanceTimersByTime(499);
    expect(tip()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(tip()?.textContent).toBe('First');
    expect(tip()?.classList.contains('instant')).toBe(false);
  });
  it('show the next one at once, with no animation, when the pointer moves on within 300 ms', () => {
    over(first);
    vi.advanceTimersByTime(500);
    out(first);
    expect(tip()).toBeNull();
    vi.advanceTimersByTime(250);
    over(second);
    expect(tip()?.textContent).toBe('Second');
    expect(tip()?.classList.contains('instant')).toBe(true);
  });
  it('wait again once the pointer has been away for longer', () => {
    over(first);
    vi.advanceTimersByTime(500);
    out(first);
    vi.advanceTimersByTime(301);
    over(second);
    expect(tip()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(tip()?.textContent).toBe('Second');
  });
  it('do not count a tooltip that never showed', () => {
    over(first);
    vi.advanceTimersByTime(100);
    out(first);
    over(second);
    expect(tip()).toBeNull();
  });
});
