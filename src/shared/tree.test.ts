import { describe, expect, it } from 'vitest';
import { ancestors, descendants, looseParents } from './tree.js';

interface Item {
  readonly id: string;
  parent?: string | null;
}
const item = (id: string, parent?: string | null): Item => (parent === undefined ? { id } : { id, parent });
const ids = (list: readonly Item[]): string[] => list.map((x) => x.id);

describe('ancestors', () => {
  const tree = [item('globex'), item('col', 'globex'), item('cl', 'globex'), item('qa', 'col'), item('alone')];
  it('lists the parents of an item, nearest first', () => {
    expect(ids(ancestors(tree, item('qa', 'col')))).toEqual(['col', 'globex']);
    expect(ids(ancestors(tree, item('col', 'globex')))).toEqual(['globex']);
    expect(ancestors(tree, item('alone'))).toEqual([]);
  });
  it('stops at a parent that is missing or already seen', () => {
    expect(ancestors(tree, item('x', 'gone'))).toEqual([]);
    const loop = [item('a', 'b'), item('b', 'a')];
    expect(ids(ancestors(loop, item('a', 'b')))).toEqual(['b']);
  });
});
describe('descendants', () => {
  const tree = [item('globex'), item('col', 'globex'), item('cl', 'globex'), item('qa', 'col'), item('alone')];
  it('lists everything below an item, at any depth', () => {
    expect(ids(descendants(tree, item('globex'))).sort()).toEqual(['cl', 'col', 'qa']);
    expect(ids(descendants(tree, item('col', 'globex')))).toEqual(['qa']);
    expect(descendants(tree, item('alone'))).toEqual([]);
  });
  it('ends on a loop', () => {
    const loop = [item('a', 'b'), item('b', 'a')];
    expect(ids(descendants(loop, item('a', 'b')))).toEqual(['b']);
  });
});
describe('looseParents', () => {
  it('names the items whose parent is missing, is themselves or closes a loop', () => {
    const list = [item('globex'), item('col', 'globex'), item('lost', 'gone'), item('self', 'self')];
    expect(ids(looseParents(list))).toEqual(['lost', 'self']);
    const loop = [item('a', 'b'), item('b', 'c'), item('c', 'a'), item('d', 'a')];
    expect(ids(looseParents(loop))).toEqual(['a', 'b', 'c']);
  });
  it('names nothing in a valid tree', () => {
    expect(looseParents([item('globex'), item('col', 'globex'), item('qa', 'col')])).toEqual([]);
  });
});
