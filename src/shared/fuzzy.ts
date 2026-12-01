export interface RankedFiles<T> {
  readonly list: T[];
  readonly total: number;
  readonly terms: string[];
}
export type MarkedPart = [text: string, hit: boolean];
const subseq = (text: string, word: string): boolean => {
  let i = 0;
  for (const ch of text) if (ch === word[i] && ++i === word.length) return true;
  return word.length === 0;
};
const lowerOf = (ch: string | undefined): string => {
  if (ch === undefined) throw new TypeError("Cannot read properties of undefined (reading 'toLowerCase')");
  return ch.toLowerCase();
};
const originOf = (path: string, low: string, index: number): number => {
  if (low.length === path.length) return index;
  let from = 0,
    to = 0;
  for (const ch of path) {
    to += ch.toLowerCase().length;
    if (to > index) return from;
    from += ch.length;
  }
  return from;
};
export function fileScore(path: string, terms: readonly string[]): number {
  const low = path.toLowerCase(),
    cut = low.lastIndexOf('/') + 1,
    name = low.slice(cut);
  let score = 0;
  for (const t of terms) {
    const at = name.indexOf(t);
    if (at === 0) score += 100;
    else if (at > 0) {
      const prev = path[originOf(path, low, cut + at - 1)],
        ch = path[originOf(path, low, cut + at)];
      score += /[^A-Za-z0-9]/.test(String(prev)) || (ch !== lowerOf(ch) && prev === lowerOf(prev)) ? 80 : 60;
    } else if (low.includes(t)) score += 30;
    else if (subseq(name, t)) score += 15;
    else if (subseq(low, t)) score += 5;
    else return -1;
  }
  return score - Math.min(path.length, 400) / 400;
}
export function rankFiles(
  items: readonly string[],
  query?: string | null,
  key?: (item: string) => string,
  limit?: number,
  boost?: ((item: string) => boolean) | null,
): RankedFiles<string>;
export function rankFiles<T>(
  items: readonly T[],
  query: string | null | undefined,
  key: (item: T) => string,
  limit?: number,
  boost?: ((item: T) => boolean) | null,
): RankedFiles<T>;
export function rankFiles<T>(
  items: readonly T[],
  query: string | null | undefined,
  key?: (item: T) => string,
  limit = 60,
  boost: ((item: T) => boolean) | null = null,
): RankedFiles<T> {
  const keyOf = (item: T): string => (key ? key(item) : String(item));
  const terms = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return { list: items.slice(0, limit), total: items.length, terms };
  const hits: [number, T][] = [];
  for (const it of items) {
    const s = fileScore(keyOf(it), terms);
    if (s >= 0) hits.push([boost && boost(it) ? s + 2 : s, it]);
  }
  hits.sort((a, b) => b[0] - a[0]);
  return { list: hits.slice(0, limit).map((h) => h[1]), total: hits.length, terms };
}
export function markTerms(text: string, terms: readonly string[] | null | undefined): MarkedPart[] {
  const low = text.toLowerCase(),
    on = new Array<boolean>(text.length).fill(false);
  for (const t of terms || []) {
    const at = t ? low.indexOf(t) : -1;
    if (at >= 0) for (let i = at; i < at + t.length; i++) on[i] = true;
  }
  const out: MarkedPart[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1],
      hit = on[i] ?? false;
    if (last && last[1] === hit) last[0] += text.charAt(i);
    else out.push([text.charAt(i), hit]);
  }
  return out;
}
