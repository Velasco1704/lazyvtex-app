import { describe, expect, it } from 'vitest';
import { parseBranchLine, parseDescribe, parseDiff, parseLog, parseNumstat, parseStatus } from './parse.js';

describe('parseBranchLine', () => {
  it('reads the branch, upstream and distance', () => {
    expect(parseBranchLine('## feature/x...origin/feature/x [ahead 2, behind 1]')).toStrictEqual({
      branch: 'feature/x',
      upstream: 'origin/feature/x',
      ahead: 2,
      behind: 1,
      gone: false,
    });
    expect(parseBranchLine('## main...origin/main')).toStrictEqual({
      branch: 'main',
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      gone: false,
    });
    expect(parseBranchLine('## local-only')).toStrictEqual({
      branch: 'local-only',
      upstream: null,
      ahead: 0,
      behind: 0,
      gone: false,
    });
  });
  it('flags a gone upstream and a detached HEAD', () => {
    expect(parseBranchLine('## old...origin/old [gone]')?.gone).toBe(true);
    expect(parseBranchLine('## HEAD (no branch)')?.branch).toBe('detached HEAD');
  });
  it('reads a branch without commits and rejects other lines', () => {
    expect(parseBranchLine('## No commits yet on main')?.branch).toBe('main');
    expect(parseBranchLine(' M a.txt')).toBe(null);
    expect(parseBranchLine('')).toBe(null);
    expect(parseBranchLine(undefined)).toBe(null);
  });
});

describe('parseDescribe', () => {
  it('reads the last tag and the commits since it', () => {
    expect(parseDescribe('v2.0.180-3-gabc1234\n')).toStrictEqual({ tag: 'v2.0.180', version: '2.0.180', since: 3 });
    expect(parseDescribe('v1.5.0-beta.0-0-g0a1b2c3')).toStrictEqual({
      tag: 'v1.5.0-beta.0',
      version: '1.5.0-beta.0',
      since: 0,
    });
    expect(parseDescribe('fatal: No names found')).toBe(null);
  });
  it('accepts empty input', () => {
    expect(parseDescribe(null)).toBe(null);
    expect(parseDescribe('')).toBe(null);
  });
});

describe('parseStatus', () => {
  it('classifies each porcelain code and skips the branch line', () => {
    const files = parseStatus(
      [
        '## main...origin/main',
        ' M src/a.ts',
        'M  src/b.ts',
        'A  new.ts',
        ' D gone.ts',
        'D  staged-gone.ts',
        '?? fresh.ts',
        'UU both.ts',
        'AA added-twice.ts',
        'DD deleted-twice.ts',
      ].join('\n'),
    );
    expect(files.map((f) => [f.path, f.kind, f.code, f.xy])).toStrictEqual([
      ['src/a.ts', 'modified', 'M', ' M'],
      ['src/b.ts', 'modified', 'M', 'M '],
      ['new.ts', 'added', 'A', 'A '],
      ['gone.ts', 'deleted', 'D', ' D'],
      ['staged-gone.ts', 'deleted', 'D', 'D '],
      ['fresh.ts', 'untracked', 'U', '??'],
      ['both.ts', 'conflict', '!', 'UU'],
      ['added-twice.ts', 'conflict', '!', 'AA'],
      ['deleted-twice.ts', 'conflict', '!', 'DD'],
    ]);
  });
  it('splits renames and copies and unquotes quoted paths', () => {
    const files = parseStatus('R  "old name.ts" -> "new \\"q\\".ts"\r\nC  a.ts -> b.ts\n');
    expect(files).toStrictEqual([
      { path: 'new "q".ts', orig: 'old name.ts', kind: 'renamed', xy: 'R ', code: 'R' },
      { path: 'b.ts', orig: 'a.ts', kind: 'modified', xy: 'C ', code: 'M' },
    ]);
  });
  it('ignores lines too short to hold a path', () => {
    expect(parseStatus(' M \n\n')).toStrictEqual([]);
    expect(parseStatus(undefined)).toStrictEqual([]);
  });
});

describe('parseNumstat', () => {
  it('keeps the added and deleted counts and skips binary files', () => {
    expect(parseNumstat('2\t1\treact/Minicart.tsx\n-\t-\timg.png\n10\t0\tdir/with\ttab.md\n')).toStrictEqual({
      'react/Minicart.tsx': [2, 1],
      'dir/with\ttab.md': [10, 0],
    });
    expect(parseNumstat(null)).toStrictEqual({});
  });
});

describe('parseDiff', () => {
  const twoFiles = [
    'diff --git a/a.txt b/a.txt',
    'index 1..2 100644',
    '--- a/a.txt',
    '+++ b/a.txt',
    '@@ -1,3 +1,4 @@ heading',
    ' one',
    '-two',
    '+TWO\r',
    ' three',
    '+four',
    'diff --git a/img.png b/img.png',
    'Binary files a/img.png and b/img.png differ',
    'diff --git a/old.txt b/new.txt',
    'similarity index 100%',
    'rename from old.txt',
    'rename to new.txt',
  ].join('\n');
  it('numbers the lines of each hunk and counts the changes', () => {
    const d = parseDiff(twoFiles);
    expect(d.cut).toBe(false);
    expect(d.files.map((f) => [f.path, f.add, f.del, f.binary, f.lines.length])).toStrictEqual([
      ['a.txt', 2, 1, false, 6],
      ['img.png', 0, 0, true, 0],
      ['new.txt', 0, 0, false, 0],
    ]);
    expect(d.files[0]?.lines).toStrictEqual([
      { t: 'h', s: '@@ -1,3 +1,4 @@ heading' },
      { t: ' ', s: 'one', a: 1, b: 1 },
      { t: '-', s: 'two', a: 2 },
      { t: '+', s: 'TWO', b: 2 },
      { t: ' ', s: 'three', a: 3, b: 3 },
      { t: '+', s: 'four', b: 4 },
    ]);
    expect(d.files.every((f) => !('hunk' in f))).toBe(true);
  });
  it('stops collecting lines at the limit and says so', () => {
    const d = parseDiff(twoFiles, 3);
    expect(d.cut).toBe(true);
    expect(d.files[0]?.lines.map((l) => l.t)).toStrictEqual(['h', ' ', '-']);
    expect([d.files[0]?.add, d.files[0]?.del]).toStrictEqual([2, 1]);
  });
  it('starts a nameless file for a hunk without a header', () => {
    const d = parseDiff('@@ -5 +5 @@\n-a\n+b\n');
    expect(d.files.map((f) => f.path)).toStrictEqual(['']);
    expect(d.files[0]?.lines.slice(1)).toStrictEqual([
      { t: '-', s: 'a', a: 5 },
      { t: '+', s: 'b', b: 5 },
    ]);
  });
});

describe('parseLog', () => {
  it('reads the decorations, merges and subjects with tabs', () => {
    const log = parseLog(
      [
        ['h1', 's1', 'p1', 'Dani Velasco', '2 hours ago', 'HEAD -> feature/x, origin/HEAD, origin/feature/x', 'a\tb'],
        ['h2', 's2', 'p2 p3', 'Ana', '3 days ago', 'tag: v1.0.0, main', 'Merge branch'],
        ['h3', 's3', '', 'Bo', 'now', 'HEAD', 'detached'],
      ]
        .map((p) => p.join('\t'))
        .concat(['too\tshort'])
        .join('\n'),
    );
    expect(log).toStrictEqual([
      {
        hash: 'h1',
        short: 's1',
        merge: false,
        author: 'Dani Velasco',
        when: '2 hours ago',
        tags: [],
        refs: ['feature/x', 'origin/feature/x'],
        head: true,
        subject: 'a\tb',
      },
      {
        hash: 'h2',
        short: 's2',
        merge: true,
        author: 'Ana',
        when: '3 days ago',
        tags: ['v1.0.0'],
        refs: ['main'],
        head: false,
        subject: 'Merge branch',
      },
      {
        hash: 'h3',
        short: 's3',
        merge: false,
        author: 'Bo',
        when: 'now',
        tags: [],
        refs: [],
        head: true,
        subject: 'detached',
      },
    ]);
  });
});
