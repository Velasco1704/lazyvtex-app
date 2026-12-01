import type { GitFileKind } from '../../../app/state.js';
import type { CompactDir, TreeKids, TreeNode } from '../types.js';

const byName = (a: { readonly name: string }, b: { readonly name: string }): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
const treeCache = new WeakMap<readonly string[], TreeNode>();
export function fileTree(paths: readonly string[]): TreeNode {
  let root = treeCache.get(paths);
  if (root) return root;
  const node = (name: string, path: string): TreeNode => ({
    name,
    path,
    dirs: new Map(),
    files: [],
    count: 0,
    sorted: null,
  });
  root = node('', '');
  for (const p of paths) {
    const parts = p.split('/');
    let n = root;
    n.count++;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i] ?? '';
      let c = n.dirs.get(part);
      if (!c) {
        c = node(part, n.path ? n.path + '/' + part : part);
        n.dirs.set(part, c);
      }
      n = c;
      n.count++;
    }
    n.files.push({ name: parts[parts.length - 1] ?? '', path: p });
  }
  treeCache.set(paths, root);
  return root;
}
export const treeKids = (n: TreeNode): TreeKids =>
  (n.sorted ||= { dirs: [...n.dirs.values()].sort(byName), files: n.files.slice().sort(byName) });
export function compact(d: TreeNode): CompactDir {
  let n = d;
  const label = [d.name];
  while (n.dirs.size === 1 && !n.files.length) {
    const only = n.dirs.values().next().value;
    if (!only) break;
    n = only;
    label.push(n.name);
  }
  return { n, label };
}
export const ancestors = (path: string): string[] => {
  const out: string[] = [],
    parts = path.split('/');
  for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join('/'));
  return out;
};
export const KIND_RANK: Readonly<Record<GitFileKind, number>> = {
  conflict: 5,
  deleted: 4,
  modified: 3,
  renamed: 2,
  added: 1,
  untracked: 1,
};
export const TREE_MAX = 3000;
