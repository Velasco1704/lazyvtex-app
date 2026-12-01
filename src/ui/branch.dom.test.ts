import { beforeEach, describe, expect, it } from 'vitest';
import { asTwig, branchAttrs, branchPaths, traceBranches, traceMarker } from './branch.js';
import { el } from './dom.js';

const SHAPE = { trunk: 10, radius: 8, end: 19 };

describe('branchPaths', () => {
  it('draws one trunk down to the last child and a rounded elbow to each one', () => {
    expect(branchPaths([12, 38], null, SHAPE)).toEqual({
      base: 'M10 0V30M10 4Q10 12 18 12H19M10 30Q10 38 18 38H19',
      reach: '',
    });
  });
  it('traces the way from the top of the trunk to the chosen child', () => {
    expect(branchPaths([12, 38, 64], 1, SHAPE).reach).toBe('M10 0V30Q10 38 18 38H19');
  });
  it('keeps the elbow inside the trunk when the first child sits close to the top', () => {
    expect(branchPaths([5], 0, SHAPE)).toEqual({ base: 'M10 0V0M10 0Q10 5 18 5H19', reach: 'M10 0V0Q10 5 18 5H19' });
  });
  it('draws nothing without children', () => {
    expect(branchPaths([], null, SHAPE)).toEqual({ base: '', reach: '' });
  });
});
describe('branchAttrs and asTwig', () => {
  it('give the branch its id, trunk and the room for the lines', () => {
    expect(branchAttrs('apps:main', 10)).toEqual({
      'data-branch': 'apps:main',
      'data-trunk': '10',
      style: 'padding-left:22px',
    });
  });
  it('mark a child of the trunk, and the chosen one', () => {
    const plain = asTwig(el('button', {}), 'a'),
      chosen = asTwig(el('button', {}), 'b', true);
    expect([plain.getAttribute('data-twig'), plain.hasAttribute('data-reach')]).toEqual(['a', false]);
    expect([chosen.getAttribute('data-twig'), chosen.hasAttribute('data-reach')]).toEqual(['b', true]);
  });
});
describe('traceBranches', () => {
  let root: HTMLElement;
  const tree = (reach: string | null): HTMLElement =>
    el(
      'div',
      { class: 'branch', ...branchAttrs('apps:main', 10) },
      asTwig(el('button', {}, 'one'), 'one', reach === 'one'),
      el(
        'div',
        { class: 'twigs' },
        asTwig(el('div', {}, el('button', { 'data-anchor': '' }, 'two')), 'two', reach === 'two'),
      ),
      el('p', {}, 'not a child of the trunk'),
    );
  beforeEach(() => {
    root = el('div', {});
    document.body.replaceChildren(root);
  });
  it('adds the lines of every branch after its children, out of the way of the pointer and of readers', () => {
    root.append(tree('two'));
    traceBranches(root);
    const svg = root.querySelector('.branch > svg.bsvg');
    expect(svg).not.toBeNull();
    expect(svg).toBe(root.querySelector('.branch')?.lastElementChild);
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.querySelectorAll('path.base').length).toBe(1);
    expect(svg?.querySelector('path.base')?.getAttribute('d')?.match(/Q/g)?.length).toBe(2);
    expect(svg?.querySelectorAll('path.reach').length).toBe(1);
    expect(svg?.querySelector('path.reach')?.getAttribute('d')).toMatch(/^M10 0V.*H19$/);
  });
  it('draws no accent line when nothing is chosen, and no lines in a branch without children', () => {
    root.append(tree(null), el('div', { class: 'branch', ...branchAttrs('empty', 10) }, el('p', {}, 'nothing')));
    traceBranches(root);
    expect(root.querySelectorAll('path.reach').length).toBe(0);
    expect(root.querySelectorAll('svg.bsvg').length).toBe(1);
  });
  it('draws the lines once, however many times it runs', () => {
    root.append(tree('one'));
    traceBranches(root);
    traceBranches(root);
    expect(root.querySelectorAll('svg.bsvg').length).toBe(1);
  });
});
describe('traceMarker', () => {
  it('puts one mark next to the current entry and none when there is no current entry', () => {
    const nav = el('nav', {}, el('button', { class: 'env' }, 'a'), el('button', { class: 'env on' }, 'b'));
    document.body.replaceChildren(nav);
    traceMarker(nav, '.env.on');
    traceMarker(nav, '.env.on');
    expect(nav.querySelectorAll('.bmark').length).toBe(1);
    expect(nav.querySelector('.bmark')?.getAttribute('aria-hidden')).toBe('true');
    nav.querySelector('.env.on')?.classList.remove('on');
    traceMarker(nav, '.env.on');
    expect(nav.querySelectorAll('.bmark').length).toBe(0);
  });
});
