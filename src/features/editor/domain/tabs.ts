import { baseName } from '../../../shared/path.js';

export interface TabRef {
  readonly id: string;
  readonly full: string;
  readonly preview: boolean;
  readonly dirty: boolean;
}
export interface TabList<T> {
  readonly tabs: readonly T[];
  readonly active: string | null;
}
export interface Placed<T> {
  readonly list: TabList<T>;
  readonly replaced: T | null;
}
export interface TabLabel {
  readonly name: string;
  readonly hint: string;
}
export interface LabelSource {
  readonly id: string;
  readonly root: string;
  readonly path: string;
}

export function findTab<T extends Pick<TabRef, 'full'>>(tabs: readonly T[], full: string): T | null {
  return tabs.find((t) => t.full === full) ?? null;
}
export function placeTab<T extends TabRef>(list: TabList<T>, tab: T): Placed<T> {
  const spare = list.tabs.findIndex((t) => t.preview && !t.dirty);
  if (spare >= 0) {
    const tabs = [...list.tabs];
    const [replaced] = tabs.splice(spare, 1, tab);
    return { list: { tabs, active: tab.id }, replaced: replaced ?? null };
  }
  const at = list.tabs.findIndex((t) => t.id === list.active);
  const tabs = [...list.tabs];
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, tab);
  return { list: { tabs, active: tab.id }, replaced: null };
}
export function closeTabs<T extends Pick<TabRef, 'id'>>(list: TabList<T>, ids: readonly string[]): TabList<T> {
  const gone = new Set(ids);
  const tabs = list.tabs.filter((t) => !gone.has(t.id));
  if (list.active === null || !gone.has(list.active)) return { tabs, active: list.active };
  const at = list.tabs.findIndex((t) => t.id === list.active);
  const after = list.tabs.slice(at + 1).find((t) => !gone.has(t.id));
  const before = list.tabs
    .slice(0, at)
    .reverse()
    .find((t) => !gone.has(t.id));
  return { tabs, active: (after ?? before)?.id ?? null };
}
export function othersOf<T extends Pick<TabRef, 'id'>>(tabs: readonly T[], id: string): string[] {
  return tabs.filter((t) => t.id !== id).map((t) => t.id);
}
export function rightOf<T extends Pick<TabRef, 'id'>>(tabs: readonly T[], id: string): string[] {
  const at = tabs.findIndex((t) => t.id === id);
  return at < 0 ? [] : tabs.slice(at + 1).map((t) => t.id);
}
export function cycleTab<T extends Pick<TabRef, 'id'>>(list: TabList<T>, delta: 1 | -1): string | null {
  const count = list.tabs.length;
  if (!count) return null;
  const at = list.tabs.findIndex((t) => t.id === list.active);
  const next = at < 0 ? 0 : (at + delta + count) % count;
  return list.tabs[next]?.id ?? null;
}
const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export function tabLabels(tabs: readonly LabelSource[]): Map<string, TabLabel> {
  const byName = new Map<string, LabelSource[]>();
  for (const t of tabs) {
    const name = baseName(t.path);
    byName.set(name, [...(byName.get(name) ?? []), t]);
  }
  const labels = new Map<string, TabLabel>();
  for (const [name, group] of byName) {
    const sameFolder = new Set(group.map((t) => folderOf(t.path))).size < group.length;
    for (const t of group) {
      const folder = folderOf(t.path),
        app = baseName(t.root.replace(/[\\/]+$/, '').replace(/\\/g, '/'));
      const hint = group.length < 2 ? '' : sameFolder ? (folder ? app + '/' + folder : app) : folder || app;
      labels.set(t.id, { name, hint });
    }
  }
  return labels;
}
