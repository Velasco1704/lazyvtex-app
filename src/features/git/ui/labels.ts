import type { GitCommit, GitFileChange } from '../../../app/state.js';
import { markTerms } from '../../../shared/fuzzy.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { fileType } from '../domain/file-types.js';

type RefBadge = readonly [kind: string, text: string];
export const fileBadge = (f: Pick<GitFileChange, 'kind' | 'code'>): HTMLSpanElement =>
  el(
    'span',
    {
      class: 'fcode k' + f.kind,
      title: {
        modified: 'Modified',
        added: 'New file, staged',
        untracked: 'New file',
        deleted: 'Deleted',
        renamed: 'Renamed',
        conflict: 'Conflict: fix it by hand',
      }[f.kind],
    },
    f.code,
  );
export const pathLabel = (path: string): (HTMLSpanElement | null)[] => {
  const i = path.lastIndexOf('/');
  return [
    i < 0 ? null : el('span', { class: 'mute' }, path.slice(0, i + 1)),
    el('span', { class: 'white' }, path.slice(i + 1)),
  ];
};
export function commitRefs(
  c: Pick<GitCommit, 'head' | 'tags' | 'refs'>,
  branch: string | null | undefined,
): HTMLSpanElement | null {
  const all: RefBadge[] = [
    ...(c.head ? [['cur', 'you are here'] as const] : []),
    ...c.tags.map((t): RefBadge => ['tagb', t]),
    ...c.refs.filter((x) => !c.head || x !== branch).map((x): RefBadge => ['', x]),
  ];
  if (!all.length) return null;
  const shown = all.slice(0, 2),
    rest = all.length - shown.length;
  return el(
    'span',
    { class: 'crefs', title: all.map((x) => x[1]).join(' · ') },
    shown.map(([k, t]) => el('span', { class: 'badge ' + k }, el('span', { class: 'ell' }, t))),
    rest > 0 ? el('span', { class: 'badge more' }, '+' + rest) : null,
  );
}
export const marked = (text: string, terms: readonly string[]): (string | HTMLElement)[] =>
  markTerms(text, terms).map(([s, on]) => (on ? el('b', { class: 'hit' }, s) : s));
export const fileLabel = (path: string, terms: readonly string[]): Child[] => {
  const i = path.lastIndexOf('/');
  return [
    i < 0 ? null : el('span', { class: 'mute' }, path.slice(0, i + 1)),
    el('span', { class: 'white' }, marked(path.slice(i + 1), terms)),
  ];
};
export function fileIcon(name: string): HTMLSpanElement {
  const t = fileType(name);
  return el(
    'span',
    { class: 'ficon' + (t.label ? '' : ' plain'), style: '--c:' + t.color, 'aria-hidden': 'true' },
    t.label || ic('file', 13),
  );
}
