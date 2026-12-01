import { describe, expect, it } from 'vitest';
import { KIND_RANK, ancestors, compact, fileTree, treeKids } from './tree.js';

describe('fileTree', () => {
  const paths = ['src/a/b/c.ts', 'src/a/b/d.ts', 'src/Z.ts', 'src/file10.ts', 'src/file2.ts', 'README.md'];
  it('counts the files under each folder', () => {
    const root = fileTree(paths);
    expect(root.count).toBe(6);
    const src = root.dirs.get('src');
    expect(src?.count).toBe(5);
    expect(src?.path).toBe('src');
    expect(src?.dirs.get('a')?.dirs.get('b')?.path).toBe('src/a/b');
    expect(root.files).toStrictEqual([{ name: 'README.md', path: 'README.md' }]);
  });
  it('keeps one tree per list', () => {
    expect(fileTree(paths)).toBe(fileTree(paths));
    expect(fileTree([...paths])).not.toBe(fileTree(paths));
  });
  it('sorts folders and files by name, ignoring case and reading numbers', () => {
    const src = fileTree(paths).dirs.get('src');
    if (!src) throw new Error('no src');
    const kids = treeKids(src);
    expect(kids.dirs.map((d) => d.name)).toStrictEqual(['a']);
    expect(kids.files.map((f) => f.name)).toStrictEqual(['file2.ts', 'file10.ts', 'Z.ts']);
    expect(treeKids(src)).toBe(kids);
  });
  it('compacts a chain of single folders', () => {
    const a = fileTree(paths).dirs.get('src')?.dirs.get('a');
    if (!a) throw new Error('no a');
    const { n, label } = compact(a);
    expect(label).toStrictEqual(['a', 'b']);
    expect(n.path).toBe('src/a/b');
  });
});

describe('ancestors', () => {
  it('lists every parent folder of a path', () => {
    expect(ancestors('src/a/b/c.ts')).toStrictEqual(['src', 'src/a', 'src/a/b']);
    expect(ancestors('top.ts')).toStrictEqual([]);
  });
});

describe('KIND_RANK', () => {
  it('ranks a conflict above every other change', () => {
    const ranks = Object.values(KIND_RANK);
    expect(Math.max(...ranks)).toBe(KIND_RANK.conflict);
    expect(KIND_RANK.deleted).toBeGreaterThan(KIND_RANK.modified);
  });
});
