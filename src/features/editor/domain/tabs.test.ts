import { describe, expect, it } from 'vitest';
import type { TabList, TabRef } from './tabs.js';
import { closeTabs, cycleTab, findTab, othersOf, placeTab, rightOf, tabLabels } from './tabs.js';

const tab = (id: string, extra: Partial<TabRef> = {}): TabRef => ({
  id,
  full: '/r/' + id,
  preview: false,
  dirty: false,
  ...extra,
});
const list = (active: string | null, ...tabs: TabRef[]): TabList<TabRef> => ({ tabs, active });
const ids = (l: TabList<TabRef>): string[] => l.tabs.map((t) => t.id);

describe('placeTab', () => {
  it('puts the first tab in the list and selects it', () => {
    const placed = placeTab(list(null), tab('a'));
    expect(ids(placed.list)).toEqual(['a']);
    expect(placed.list.active).toBe('a');
    expect(placed.replaced).toBe(null);
  });
  it('opens a new tab to the right of the selected one', () => {
    const placed = placeTab(list('a', tab('a'), tab('b')), tab('c'));
    expect(ids(placed.list)).toEqual(['a', 'c', 'b']);
    expect(placed.list.active).toBe('c');
  });
  it('gives the place of a preview tab to the next file opened', () => {
    const preview = tab('p', { preview: true });
    const placed = placeTab(list('a', tab('a'), preview, tab('b')), tab('c', { preview: true }));
    expect(ids(placed.list)).toEqual(['a', 'c', 'b']);
    expect(placed.list.active).toBe('c');
    expect(placed.replaced).toBe(preview);
  });
  it('keeps a preview tab that has changes', () => {
    const placed = placeTab(list('p', tab('p', { preview: true, dirty: true })), tab('c', { preview: true }));
    expect(ids(placed.list)).toEqual(['p', 'c']);
    expect(placed.replaced).toBe(null);
  });
});

describe('findTab', () => {
  it('finds the tab of a file by its full path', () => {
    const b = tab('b');
    expect(findTab([tab('a'), b], '/r/b')).toBe(b);
    expect(findTab([tab('a')], '/r/z')).toBe(null);
  });
});

describe('closeTabs', () => {
  it('selects the tab that slides into the place of the closed one', () => {
    const next = closeTabs(list('b', tab('a'), tab('b'), tab('c')), ['b']);
    expect(ids(next)).toEqual(['a', 'c']);
    expect(next.active).toBe('c');
  });
  it('selects the tab on the left when the last one closes', () => {
    expect(closeTabs(list('c', tab('a'), tab('b'), tab('c')), ['c']).active).toBe('b');
  });
  it('keeps the selection when another tab closes', () => {
    expect(closeTabs(list('a', tab('a'), tab('b')), ['b']).active).toBe('a');
  });
  it('selects nothing when every tab closes', () => {
    const next = closeTabs(list('a', tab('a'), tab('b')), ['a', 'b']);
    expect(ids(next)).toEqual([]);
    expect(next.active).toBe(null);
  });
});

describe('othersOf and rightOf', () => {
  const tabs = [tab('a'), tab('b'), tab('c')];
  it('lists every tab but the given one', () => {
    expect(othersOf(tabs, 'b')).toEqual(['a', 'c']);
  });
  it('lists the tabs to the right of the given one', () => {
    expect(rightOf(tabs, 'a')).toEqual(['b', 'c']);
    expect(rightOf(tabs, 'c')).toEqual([]);
    expect(rightOf(tabs, 'missing')).toEqual([]);
  });
});

describe('cycleTab', () => {
  const three = list('b', tab('a'), tab('b'), tab('c'));
  it('goes to the next and the previous tab', () => {
    expect(cycleTab(three, 1)).toBe('c');
    expect(cycleTab(three, -1)).toBe('a');
  });
  it('wraps around at both ends', () => {
    expect(cycleTab({ ...three, active: 'c' }, 1)).toBe('a');
    expect(cycleTab({ ...three, active: 'a' }, -1)).toBe('c');
  });
  it('has nowhere to go with no tabs and starts at the first with no selection', () => {
    expect(cycleTab(list(null), 1)).toBe(null);
    expect(cycleTab({ ...three, active: null }, 1)).toBe('a');
  });
});

describe('tabLabels', () => {
  const file = (id: string, root: string, path: string): { id: string; root: string; path: string } => ({
    id,
    root,
    path,
  });
  it('shows only the name when no other tab has it', () => {
    const labels = tabLabels([file('a', '/w/theme', 'store/header.jsonc'), file('b', '/w/theme', 'manifest.json')]);
    expect(labels.get('a')).toEqual({ name: 'header.jsonc', hint: '' });
    expect(labels.get('b')).toEqual({ name: 'manifest.json', hint: '' });
  });
  it('adds the folder when two tabs have the same name', () => {
    const labels = tabLabels([
      file('a', '/w/theme', 'store/blocks/header.jsonc'),
      file('b', '/w/theme', 'store/blocks/pdp/header.jsonc'),
      file('c', '/w/theme', 'manifest.json'),
    ]);
    expect(labels.get('a')).toEqual({ name: 'header.jsonc', hint: 'store/blocks' });
    expect(labels.get('b')).toEqual({ name: 'header.jsonc', hint: 'store/blocks/pdp' });
    expect(labels.get('c')?.hint).toBe('');
  });
  it('adds the app when the same file of two apps is open', () => {
    const labels = tabLabels([file('a', '/w/theme', 'manifest.json'), file('b', '/w/checkout', 'manifest.json')]);
    expect(labels.get('a')).toEqual({ name: 'manifest.json', hint: 'theme' });
    expect(labels.get('b')).toEqual({ name: 'manifest.json', hint: 'checkout' });
  });
});
