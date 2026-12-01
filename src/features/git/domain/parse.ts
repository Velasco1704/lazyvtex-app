import type { DiffLine, GitCommit, GitFileChange, GitFileKind, GitNumstat, ParsedDiff } from '../../../app/state.js';
import type { BranchHead, DescribedTag } from '../types.js';

interface DiffFileDraft {
  readonly path: string;
  readonly lines: DiffLine[];
  binary: boolean;
  add: number;
  del: number;
  hunk?: boolean;
}
export function parseBranchLine(line: string | null | undefined): BranchHead | null {
  if (!line || !line.startsWith('## ')) return null;
  let rest = line.slice(3);
  if (rest.startsWith('No commits yet on ')) rest = rest.slice(18);
  if (rest.startsWith('HEAD (no branch)'))
    return { branch: 'detached HEAD', upstream: null, ahead: 0, behind: 0, gone: false };
  const cut = rest.indexOf('...');
  if (cut === -1) return { branch: rest.trim(), upstream: null, ahead: 0, behind: 0, gone: false };
  const tail = rest.slice(cut + 3),
    a = /ahead (\d+)/.exec(tail),
    b = /behind (\d+)/.exec(tail);
  return {
    branch: rest.slice(0, cut),
    upstream: tail.split(' ')[0] ?? '',
    ahead: a ? Number(a[1]) : 0,
    behind: b ? Number(b[1]) : 0,
    gone: /\[gone\]/.test(tail),
  };
}
export function parseDescribe(text: string | null | undefined): DescribedTag | null {
  const m = /^(.*)-(\d+)-g[0-9a-f]+$/.exec(String(text || '').trim());
  if (!m) return null;
  const tag = m[1] ?? '';
  return { tag, version: tag.replace(/^v/, ''), since: Number(m[2]) };
}
export function parseStatus(text: string | null | undefined): GitFileChange[] {
  const out: GitFileChange[] = [],
    unq = (s: string): string =>
      s.length > 1 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\(["\\])/g, '$1') : s;
  for (const raw of String(text || '').split(/\r?\n/)) {
    if (raw.length < 4 || raw.startsWith('##')) continue;
    const x = raw.charAt(0),
      y = raw.charAt(1);
    let path = raw.slice(3),
      orig: string | null = null;
    if ((x === 'R' || x === 'C' || y === 'R') && path.includes(' -> ')) {
      const i = path.indexOf(' -> ');
      orig = unq(path.slice(0, i));
      path = path.slice(i + 4);
    }
    path = unq(path);
    const conflict = x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D');
    const kind: GitFileKind = conflict
      ? 'conflict'
      : x === '?'
        ? 'untracked'
        : x === 'R' || y === 'R'
          ? 'renamed'
          : x === 'A'
            ? 'added'
            : x === 'D' || y === 'D'
              ? 'deleted'
              : 'modified';
    out.push({
      path,
      orig,
      kind,
      xy: x + y,
      code: ({ conflict: '!', untracked: 'U', renamed: 'R', added: 'A', deleted: 'D', modified: 'M' } as const)[kind],
    });
  }
  return out;
}
export function parseNumstat(text: string | null | undefined): GitNumstat {
  const out: GitNumstat = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
    if (m && m[1] !== '-') out[m[3] ?? ''] = [Number(m[1]), Number(m[2])];
  }
  return out;
}
export function parseDiff(text: string | null | undefined, max = 1500): ParsedDiff {
  const files: DiffFileDraft[] = [];
  let f: DiffFileDraft | null = null,
    a = 0,
    b = 0,
    n = 0,
    cut = false;
  const start = (path: string): DiffFileDraft => {
    const next: DiffFileDraft = { path, lines: [], binary: false, add: 0, del: 0, hunk: false };
    files.push(next);
    return next;
  };
  const push = (target: DiffFileDraft, l: DiffLine): void => {
    if (n < max) target.lines.push(l);
    else cut = true;
    n++;
  };
  for (const line of String(text || '').split('\n')) {
    if (line.startsWith('diff --git ')) {
      const m = / b\/(.*)$/.exec(line.replace(/\r$/, ''));
      f = start(m ? (m[1] ?? '') : '');
      continue;
    }
    if (line.startsWith('@@')) {
      const cur = f || (f = start(''));
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if (m) {
        a = Number(m[1]);
        b = Number(m[2]);
      }
      cur.hunk = true;
      push(cur, { t: 'h', s: line.replace(/\r$/, '') });
      continue;
    }
    if (!f) continue;
    if (!f.hunk) {
      if (line.startsWith('Binary files') || line.startsWith('GIT binary patch')) f.binary = true;
      continue;
    }
    const c = line[0],
      s = line.slice(1).replace(/\r$/, '');
    if (c === '+') {
      f.add++;
      push(f, { t: '+', s, b: b++ });
    } else if (c === '-') {
      f.del++;
      push(f, { t: '-', s, a: a++ });
    } else if (c === ' ') push(f, { t: ' ', s, a: a++, b: b++ });
  }
  for (const x of files) delete x.hunk;
  return { files, cut };
}
export function parseLog(text: string | null | undefined): GitCommit[] {
  const out: GitCommit[] = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const p = line.split('\t');
    if (p.length < 7) continue;
    const deco = (p[5] ?? '')
        .split(', ')
        .map((x) => x.trim())
        .filter(Boolean),
      tags: string[] = [],
      refs: string[] = [];
    let head = false;
    for (const d of deco) {
      if (d.startsWith('tag: ')) tags.push(d.slice(5));
      else if (d.startsWith('HEAD -> ')) {
        head = true;
        refs.push(d.slice(8));
      } else if (d === 'HEAD') head = true;
      else if (!d.endsWith('/HEAD')) refs.push(d);
    }
    out.push({
      hash: p[0] ?? '',
      short: p[1] ?? '',
      merge: (p[2] ?? '').trim().split(' ').filter(Boolean).length > 1,
      author: p[3] ?? '',
      when: p[4] ?? '',
      tags,
      refs,
      head,
      subject: p.slice(6).join('\t'),
    });
  }
  return out;
}
