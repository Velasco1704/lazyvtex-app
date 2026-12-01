export type MdSpan =
  | { readonly t: 'text'; readonly text: string }
  | { readonly t: 'code'; readonly text: string }
  | { readonly t: 'br' }
  | { readonly t: 'link'; readonly href: string; readonly kids: MdSpan[] }
  | { readonly t: 'img'; readonly src: string; readonly alt: string }
  | { readonly t: 'b'; readonly kids: MdSpan[] }
  | { readonly t: 'i'; readonly kids: MdSpan[] }
  | { readonly t: 's'; readonly kids: MdSpan[] };
export type MdQuoteKind = 'note' | 'info' | 'tip' | 'important' | 'warn' | 'danger';
export type MdAlign = 'left' | 'center' | 'right' | null;
export interface MdListItem {
  readonly task: boolean | null;
  readonly blocks: MdBlock[];
}
export type MdBlock =
  | { readonly t: 'code'; readonly lang: string; readonly text: string }
  | { readonly t: 'h'; readonly level: number; readonly text: string }
  | { readonly t: 'hr' }
  | { readonly t: 'table'; readonly head: string[]; readonly align: MdAlign[]; readonly rows: string[][] }
  | { readonly t: 'quote'; readonly kind: MdQuoteKind; readonly alert: string | null; readonly blocks: MdBlock[] }
  | { readonly t: 'ul'; readonly tight: boolean; readonly items: MdListItem[] }
  | { readonly t: 'ol'; readonly start: number; readonly tight: boolean; readonly items: MdListItem[] }
  | { readonly t: 'p'; readonly text: string };
export type MdRefs = ReadonlyMap<string, string>;
export interface MdDocument {
  readonly blocks: MdBlock[];
  readonly refs: MdRefs;
}

const MAX_BLOCK_DEPTH = 24,
  MAX_INLINE_DEPTH = 24,
  MAX_LINK_PART = 2048,
  MAX_LABEL = 999;
const NO_REFS: MdRefs = new Map();
const PUNCT = /[!-/:-@[-`{-~]/;
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
  times: '×',
  divide: '÷',
  deg: '°',
  plusmn: '±',
  para: '¶',
  sect: '§',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  le: '≤',
  ge: '≥',
  ne: '≠',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  iexcl: '¡',
  iquest: '¿',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
  uuml: 'ü',
  ccedil: 'ç',
  zwj: '‍',
  zwnj: '‌',
};
const ALERTS: Readonly<Record<string, readonly [kind: MdQuoteKind, label: string]>> = {
  note: ['info', 'Note'],
  tip: ['tip', 'Tip'],
  important: ['important', 'Important'],
  warning: ['warn', 'Warning'],
  caution: ['danger', 'Caution'],
};

export const mdSafeLink = (href: string | null | undefined): boolean => /^https?:\/\/[^\s]+$/i.test(String(href || ''));
export const mdLabel = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();

const isSpace = (c: string): boolean => c === '' || /\s/.test(c);
const isPunct = (c: string): boolean => c !== '' && (PUNCT.test(c) || /\p{P}|\p{S}/u.test(c));

function entity(name: string): string | null {
  if (name.startsWith('#')) {
    const hex = /^#[xX]([0-9a-fA-F]{1,6})$/.exec(name),
      dec = /^#([0-9]{1,7})$/.exec(name);
    const code = hex ? parseInt(hex[1] ?? '', 16) : dec ? parseInt(dec[1] ?? '', 10) : NaN;
    if (Number.isNaN(code)) return null;
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '�' : String.fromCodePoint(code);
  }
  return ENTITIES[name] ?? null;
}

interface Marks {
  readonly brackets: ReadonlyMap<number, number>;
  readonly ticks: ReadonlyMap<number, readonly number[]>;
  readonly closers: ReadonlyMap<string, readonly number[]>;
}
interface Scan {
  readonly src: string;
  readonly refs: MdRefs;
  readonly depth: number;
  readonly marks: Marks;
  readonly clear: { until: number };
}

function firstAtOrAfter(list: readonly number[], at: number): number {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((list[mid] ?? 0) < at) lo = mid + 1;
    else hi = mid;
  }
  return list[lo] ?? -1;
}

function tickRuns(src: string): Map<number, number[]> {
  const ticks = new Map<number, number[]>();
  for (let i = 0; i < src.length; i++) {
    if (src[i] !== '`') continue;
    const n = runLength(src, i, '`'),
      list = ticks.get(n) ?? [];
    list.push(i);
    ticks.set(n, list);
    i += n - 1;
  }
  return ticks;
}
function codeEnd(src: string, ticks: ReadonlyMap<number, readonly number[]>, at: number): number {
  const n = runLength(src, at, '`'),
    next = firstAtOrAfter(ticks.get(n) ?? [], at + n);
  return next < 0 ? -1 : next + n;
}
const fitsCloser = (c: string, run: number, want: number): boolean =>
  c === '~' ? run === want : want === 3 ? run >= 3 : want === 2 ? run === 2 || run >= 3 : run === 1;

function markText(src: string): Marks {
  const brackets = new Map<number, number>(),
    closers = new Map<string, number[]>(),
    open: number[] = [],
    ticks = tickRuns(src);
  for (let i = 0; i < src.length; i++) {
    const c = src[i] ?? '';
    if (c === '\\') i++;
    else if (c === '`') {
      const end = codeEnd(src, ticks, i);
      i = (end < 0 ? i + runLength(src, i, '`') : end) - 1;
    } else if (c === '[') open.push(i);
    else if (c === ']') {
      const from = open.pop();
      if (from != null) brackets.set(from, i);
    } else if (c === '*' || c === '_' || c === '~') {
      const run = runAt(src, i);
      if (run.close)
        for (const want of c === '~' ? [1, 2] : [1, 2, 3])
          if (fitsCloser(c, run.n, want)) {
            const list = closers.get(c + want) ?? [];
            list.push(i);
            closers.set(c + want, list);
          }
      i += run.n - 1;
    }
  }
  return { brackets, ticks, closers };
}

const refOf = (scan: Scan, label: string): string | null =>
  scan.refs.size && label.length <= MAX_LABEL ? (scan.refs.get(mdLabel(label)) ?? null) : null;

function runLength(src: string, at: number, c: string): number {
  let n = 0;
  while (src[at + n] === c) n++;
  return n;
}

function codeSpanAt(scan: Scan, at: number): { readonly text: string; readonly end: number } | null {
  const src = scan.src,
    n = runLength(src, at, '`'),
    end = codeEnd(src, scan.marks.ticks, at);
  if (end < 0) return null;
  let text = src.slice(at + n, end - n).replace(/\n/g, ' ');
  if (text.length > 1 && text.startsWith(' ') && text.endsWith(' ') && text.trim()) text = text.slice(1, -1);
  return { text, end };
}

function destination(scan: Scan, at: number): { readonly href: string; readonly end: number } | null {
  const src = scan.src;
  if (src[at] === '<') {
    const close = src.indexOf('>', at + 1);
    if (close < 0 || close - at > MAX_LINK_PART) return null;
    const href = src.slice(at + 1, close);
    return /[\n<]/.test(href) ? null : { href: unescape(href), end: close + 1 };
  }
  if (at < scan.clear.until) return null;
  let i = at,
    depth = 0,
    firstClose = -1;
  const stop = Math.min(src.length, at + MAX_LINK_PART);
  while (i < stop) {
    const c = src[i] ?? '';
    if (c === '\\' && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (isSpace(c) || /[\x00-\x1f]/.test(c)) break;
    if (c === '(') depth++;
    else if (c === ')') {
      if (firstClose < 0) firstClose = i;
      if (depth === 0) break;
      depth--;
    }
    i++;
  }
  if (i === stop && stop < src.length) {
    if (firstClose < 0) scan.clear.until = stop;
    return null;
  }
  if (depth !== 0) return null;
  const balanced = unescape(src.slice(at, i));
  if (firstClose >= 0 && firstClose < i && !mdSafeLink(balanced))
    return { href: unescape(src.slice(at, firstClose)), end: firstClose };
  return { href: balanced, end: i };
}

function inlineLink(scan: Scan, at: number): { readonly href: string; readonly end: number } | null {
  const src = scan.src;
  let i = at;
  while (src[i] === ' ' || src[i] === '\n') i++;
  if (src[i] === ')') return { href: '', end: i + 1 };
  const dest = destination(scan, i);
  if (!dest) return null;
  i = dest.end;
  const gap = i;
  while (src[i] === ' ' || src[i] === '\n') i++;
  const q = src[i];
  if (i > gap && (q === '"' || q === "'" || q === '(')) {
    const close = q === '(' ? ')' : q;
    const stop = Math.min(src.length, i + MAX_LINK_PART);
    let j = i + 1;
    while (j < stop && src[j] !== close) j += src[j] === '\\' ? 2 : 1;
    if (j >= stop) return null;
    i = j + 1;
    while (src[i] === ' ' || src[i] === '\n') i++;
  }
  return src[i] === ')' ? { href: dest.href, end: i + 1 } : null;
}

const unescape = (s: string): string => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');

function plainText(spans: readonly MdSpan[]): string {
  return spans
    .map((s) =>
      s.t === 'text' || s.t === 'code'
        ? s.text
        : s.t === 'img'
          ? s.alt
          : s.t === 'br'
            ? ' '
            : 'kids' in s
              ? plainText(s.kids)
              : '',
    )
    .join('');
}

function bareUrl(
  src: string,
  at: number,
  to: number,
): { readonly href: string; readonly shown: string; readonly end: number } | null {
  const head = /^(?:https?:\/\/|www\.)[^\s<]+/i.exec(src.slice(at, Math.min(to, at + 4096)));
  if (!head) return null;
  let shown = head[0];
  for (;;) {
    const trimmed = shown.replace(/[?!.,:;*_~'"]+$/, '');
    if (trimmed.endsWith(')') && (trimmed.match(/\(/g) ?? []).length < (trimmed.match(/\)/g) ?? []).length) {
      shown = trimmed.slice(0, -1);
      continue;
    }
    shown = trimmed;
    break;
  }
  if (/^www\.$/i.test(shown) || /^https?:\/\/$/i.test(shown)) return null;
  const href = /^www\./i.test(shown) ? 'http://' + shown : shown;
  return { href, shown, end: at + shown.length };
}

interface Run {
  readonly c: string;
  readonly n: number;
  readonly open: boolean;
  readonly close: boolean;
}
function runAt(src: string, at: number): Run {
  const c = src[at] ?? '',
    n = runLength(src, at, c),
    before = at > 0 ? (src[at - 1] ?? '') : '',
    after = src[at + n] ?? '';
  const left = !isSpace(after) && (!isPunct(after) || isSpace(before) || isPunct(before)),
    right = !isSpace(before) && (!isPunct(before) || isSpace(after) || isPunct(after));
  if (c === '_') return { c, n, open: left && (!right || isPunct(before)), close: right && (!left || isPunct(after)) };
  return { c, n, open: left, close: right };
}

const findCloser = (scan: Scan, from: number, c: string, want: number): number =>
  firstAtOrAfter(scan.marks.closers.get(c + want) ?? [], from);

function parseInline(scan: Scan, from: number, to: number): MdSpan[] {
  const src = scan.src,
    out: MdSpan[] = [];
  let buf = '',
    spaces = 0;
  const text = (t: string): void => {
    if (spaces) buf += ' '.repeat(spaces);
    spaces = 0;
    buf += t;
  };
  const flush = (): void => {
    text('');
    if (buf) out.push({ t: 'text', text: buf });
    buf = '';
  };
  const push = (span: MdSpan): void => {
    flush();
    out.push(span);
  };
  const sub = (a: number, b: number): MdSpan[] =>
    scan.depth >= MAX_INLINE_DEPTH
      ? [{ t: 'text', text: src.slice(a, b) }]
      : parseInline({ ...scan, depth: scan.depth + 1 }, a, b);
  let i = from;
  while (i < to) {
    const c = src[i] ?? '',
      prev = i > 0 ? (src[i - 1] ?? '') : '';
    if (c === '\\') {
      const next = src[i + 1] ?? '';
      if (next === '\n' && i + 1 < to) {
        spaces = 0;
        push({ t: 'br' });
        i += 2;
        while (src[i] === ' ') i++;
        continue;
      }
      if (i + 1 < to && /[!-/:-@[-`{-~]/.test(next)) {
        text(next);
        i += 2;
        continue;
      }
      text(c);
      i++;
      continue;
    }
    if (c === '\n') {
      const hard = spaces >= 2;
      spaces = 0;
      if (hard) push({ t: 'br' });
      else text(' ');
      i++;
      while (src[i] === ' ') i++;
      continue;
    }
    if (c === '`') {
      const code = codeSpanAt(scan, i);
      if (code && code.end <= to) {
        push({ t: 'code', text: code.text });
        i = code.end;
      } else {
        const n = runLength(src, i, '`');
        text(src.slice(i, i + n));
        i += n;
      }
      continue;
    }
    if (c === '&') {
      const m = /^&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/.exec(src.slice(i, i + 40));
      const decoded = m ? entity(m[1] ?? '') : null;
      if (m && decoded != null && i + m[0].length <= to) {
        text(decoded);
        i += m[0].length;
        continue;
      }
      text(c);
      i++;
      continue;
    }
    if (c === '<') {
      const rest = src.slice(i, Math.min(to, i + 4096));
      const br = /^<br\s*\/?>/i.exec(rest);
      if (br) {
        push({ t: 'br' });
        i += br[0].length;
        continue;
      }
      const auto = /^<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^<>\s\x00-\x1f]*)>/.exec(rest);
      if (auto) {
        const href = auto[1] ?? '';
        push({ t: 'link', href, kids: [{ t: 'text', text: href }] });
        i += auto[0].length;
        continue;
      }
      text(c);
      i++;
      continue;
    }
    if (c === '[' || (c === '!' && src[i + 1] === '[')) {
      const image = c === '!',
        open = image ? i + 1 : i,
        close = scan.marks.brackets.get(open);
      if (close != null && close < to) {
        const label = src.slice(open + 1, close);
        let href: string | null = null,
          end = close + 1;
        if (src[close + 1] === '(') {
          const link = inlineLink(scan, close + 2);
          if (link && link.end <= to) {
            href = link.href;
            end = link.end;
          }
        }
        if (href == null && src[close + 1] === '[') {
          const window = src.slice(close + 2, Math.min(to, close + 2 + 1000)),
            refClose = window.includes(']') ? close + 2 + window.indexOf(']') : -1;
          if (refClose >= 0) {
            const ref = src.slice(close + 2, refClose);
            const found = refOf(scan, ref || label);
            if (found != null) {
              href = found;
              end = refClose + 1;
            }
          }
        }
        if (href == null && src[close + 1] !== '(' && src[close + 1] !== '[') {
          const found = refOf(scan, label);
          if (found != null) href = found;
        }
        if (href == null && src[close + 1] === '[' && src[close + 2] === ']') {
          const found = refOf(scan, label);
          if (found != null) {
            href = found;
            end = close + 3;
          }
        }
        if (href != null) {
          const kids = sub(open + 1, close);
          push(image ? { t: 'img', src: href, alt: plainText(kids) } : { t: 'link', href, kids });
          i = end;
          continue;
        }
      }
      text(c);
      i++;
      continue;
    }
    if (c === '*' || c === '_' || c === '~') {
      const run = runAt(src, i);
      if (run.open && (c !== '~' || run.n <= 2)) {
        const want = c === '~' ? run.n : Math.min(run.n, 3);
        const closer = findCloser(scan, i + want, c, want);
        if (closer >= 0 && closer < to && closer > i + want) {
          const kids = sub(i + want, closer);
          const span: MdSpan =
            c === '~'
              ? { t: 's', kids }
              : want === 3
                ? { t: 'b', kids: [{ t: 'i', kids }] }
                : want === 2
                  ? { t: 'b', kids }
                  : { t: 'i', kids };
          text(src.slice(i, i + run.n - want));
          push(span);
          i = closer + want;
          continue;
        }
      }
      text(src.slice(i, i + run.n));
      i += run.n;
      continue;
    }
    if ((c === 'h' || c === 'H' || c === 'w' || c === 'W') && (isSpace(prev) || /[(*_~]/.test(prev))) {
      const url = bareUrl(src, i, to);
      if (url) {
        push({ t: 'link', href: url.href, kids: [{ t: 'text', text: url.shown }] });
        i = url.end;
        continue;
      }
    }
    if (c === ' ') spaces++;
    else text(c);
    i++;
  }
  flush();
  return out;
}

export function mdInline(src: string | null | undefined, refs: MdRefs = NO_REFS): MdSpan[] {
  const text = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
  return parseInline({ src: text, refs, depth: 0, marks: markText(text), clear: { until: -1 } }, 0, text.length);
}

const expandTabs = (line: string): string =>
  line.replace(/^[ \t]+/, (lead) => {
    let col = 0;
    for (const ch of lead) col = ch === '\t' ? col + 4 - (col % 4) : col + 1;
    return ' '.repeat(col);
  });
const indentOf = (line: string): number => line.length - line.trimStart().length;
const blank = (line: string): boolean => !line.trim();
const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const QUOTE = /^ {0,3}>/;
const LIST = /^( {0,3})([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*)|)$/;
const isRule = (l: string): boolean => /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(l);
const isFence = (l: string): boolean => {
  const m = FENCE.exec(l);
  return !!m && !((m[2] ?? '').startsWith('`') && (m[3] ?? '').includes('`'));
};
const DEF =
  /^ {0,3}\[(?!\^)((?:[^\]\\]|\\.){1,999})\]:[ \t]*(?:<([^>\n]*)>|(\S+))(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;

function splitCells(line: string): string[] {
  let l = line.trim();
  if (l.startsWith('|')) l = l.slice(1);
  if (l.endsWith('|') && !l.endsWith('\\|')) l = l.slice(0, -1);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '\\' && l[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (c === '|') {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}
const isDelimRow = (l: string): boolean =>
  /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/.test(l) && (l.includes('|') || /-/.test(l));
function alignOf(cell: string): MdAlign {
  const left = cell.startsWith(':'),
    right = cell.endsWith(':');
  return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
}

interface ListStart {
  readonly bullet: string;
  readonly ordered: boolean;
  readonly start: number;
  readonly width: number;
  readonly content: string;
}
function listStart(line: string): ListStart | null {
  if (isRule(line)) return null;
  const m = LIST.exec(line);
  if (!m) return null;
  const indent = (m[1] ?? '').length,
    marker = m[2] ?? '',
    gap = m[3] ?? '',
    content = m[4] ?? '';
  const ordered = /\d/.test(marker);
  const width = indent + marker.length + (!content ? 1 : gap.length > 4 ? 1 : gap.length);
  return {
    bullet: ordered ? marker.slice(-1) : marker,
    ordered,
    start: ordered ? parseInt(marker, 10) : 1,
    width,
    content: gap.length > 4 ? ' '.repeat(gap.length - 1) + content : content,
  };
}

function interruptsParagraph(line: string): boolean {
  if (isFence(line) || ATX.test(line) || QUOTE.test(line) || isRule(line)) return true;
  const item = listStart(line);
  return !!item && !!item.content.trim() && (!item.ordered || item.start === 1);
}

function tableAt(lines: readonly string[], i: number): boolean {
  const head = lines[i] ?? '',
    sep = lines[i + 1];
  if (sep == null || !head.includes('|') || !isDelimRow(sep)) return false;
  return splitCells(head).length === splitCells(sep).length;
}

function parseBlocks(lines: readonly string[], depth: number): MdBlock[] {
  const out: MdBlock[] = [];
  if (depth > MAX_BLOCK_DEPTH) {
    const text = lines
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n');
    return text ? [{ t: 'p', text }] : [];
  }
  const at = (n: number): string => lines[n] ?? '';
  let i = 0;
  while (i < lines.length) {
    const l = at(i);
    let m: RegExpExecArray | null;
    if (blank(l)) {
      i++;
      continue;
    }
    if (isFence(l) && (m = FENCE.exec(l))) {
      const indent = (m[1] ?? '').length,
        fence = m[2] ?? '',
        lang = ((m[3] ?? '').trim().split(/\s+/)[0] ?? '').toLowerCase(),
        close = new RegExp('^ {0,3}' + (fence[0] === '`' ? '`' : '~') + '{' + fence.length + ',}[ \\t]*$'),
        buf: string[] = [];
      i++;
      while (i < lines.length && !close.test(at(i))) buf.push(at(i++).replace(new RegExp('^ {0,' + indent + '}'), ''));
      i++;
      out.push({ t: 'code', lang: unescape(lang), text: buf.join('\n') });
      continue;
    }
    if (indentOf(l) >= 4) {
      const buf: string[] = [];
      while (i < lines.length && (blank(at(i)) || indentOf(at(i)) >= 4)) buf.push(at(i++).slice(4));
      while (buf.length && blank(buf[buf.length - 1] ?? '')) buf.pop();
      out.push({ t: 'code', lang: '', text: buf.join('\n') });
      continue;
    }
    if ((m = ATX.exec(l))) {
      const text = (m[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim();
      out.push({ t: 'h', level: (m[1] ?? '').length, text });
      i++;
      continue;
    }
    if (isRule(l)) {
      out.push({ t: 'hr' });
      i++;
      continue;
    }
    if (tableAt(lines, i)) {
      const head = splitCells(l),
        align = splitCells(at(i + 1)).map(alignOf),
        rows: string[][] = [];
      i += 2;
      while (i < lines.length && !blank(at(i)) && !interruptsParagraph(at(i))) {
        const cells = splitCells(at(i++));
        rows.push(head.map((_, n) => cells[n] ?? ''));
      }
      out.push({ t: 'table', head, align, rows });
      continue;
    }
    if (QUOTE.test(l)) {
      const buf: string[] = [];
      let lazy = false;
      while (i < lines.length) {
        const cur = at(i);
        if (QUOTE.test(cur)) {
          const body = cur.replace(/^ {0,3}> ?/, '');
          buf.push(body);
          lazy = !blank(body) && !isFence(body.trimStart());
          i++;
        } else if (lazy && !blank(cur) && !interruptsParagraph(cur)) {
          buf.push(cur);
          i++;
        } else break;
      }
      out.push(quoteBlock(buf, depth));
      continue;
    }
    const item = listStart(l);
    if (item) {
      out.push(listBlock(lines, i, item, depth, (end) => (i = end)));
      continue;
    }
    const buf = [l.trimStart()];
    i++;
    let heading = 0;
    while (i < lines.length && !blank(at(i))) {
      const cur = at(i);
      if (/^ {0,3}=+[ \t]*$/.test(cur)) heading = 1;
      else if (/^ {0,3}-+[ \t]*$/.test(cur)) heading = 2;
      if (heading) {
        i++;
        break;
      }
      if (interruptsParagraph(cur) || tableAt(lines, i)) break;
      buf.push(cur.trimStart());
      i++;
    }
    const text = buf.join('\n').trimEnd();
    out.push(heading ? { t: 'h', level: heading, text: text.replace(/[ \t]+$/gm, '') } : { t: 'p', text });
  }
  return out;
}

function quoteBlock(lines: string[], depth: number): MdBlock {
  const first = lines.findIndex((x) => !blank(x));
  const alert = first >= 0 ? /^[ \t]*\[!([A-Za-z]+)\][ \t]*$/.exec(lines[first] ?? '') : null;
  const named = alert ? ALERTS[(alert[1] ?? '').toLowerCase()] : undefined;
  if (named)
    return { t: 'quote', kind: named[0], alert: named[1], blocks: parseBlocks(lines.slice(first + 1), depth + 1) };
  let body = lines.join('\n'),
    kind: MdQuoteKind = 'note';
  const k = /^\s*(ℹ|❗|⚠|🚧|📘|✅|👍|❌|🚫)️?\s*/u.exec(body);
  if (k) {
    const mark = k[1] ?? '';
    kind = /❗|❌|🚫/u.test(mark) ? 'danger' : /⚠|🚧/u.test(mark) ? 'warn' : 'info';
    body = body.slice(k[0].length);
  }
  return { t: 'quote', kind, alert: null, blocks: parseBlocks(body.split('\n'), depth + 1) };
}

function taskOf(lines: string[]): boolean | null {
  const first = lines[0] ?? '';
  const m = /^\[([ xX])\](?:[ \t]+|$)/.exec(first);
  if (!m || !first.slice(m[0].length).trim()) return null;
  lines[0] = first.slice(m[0].length);
  return m[1] !== ' ';
}

function listBlock(
  lines: readonly string[],
  from: number,
  first: ListStart,
  depth: number,
  done: (end: number) => void,
): MdBlock {
  const at = (n: number): string => lines[n] ?? '';
  const items: MdListItem[] = [];
  let i = from,
    loose = false,
    cur: ListStart | null = first;
  while (cur) {
    const body = [cur.content],
      width = cur.width;
    i++;
    let lastBlank = false,
      sawBlank = false;
    while (i < lines.length) {
      const l = at(i);
      if (blank(l)) {
        body.push('');
        lastBlank = true;
        i++;
        continue;
      }
      if (indentOf(l) >= width) {
        if (lastBlank) sawBlank = true;
        body.push(l.slice(width));
        lastBlank = false;
        i++;
        continue;
      }
      if (!lastBlank && !listStart(l) && !interruptsParagraph(l) && !blank(body[body.length - 1] ?? '')) {
        body.push(l.trimStart());
        i++;
        continue;
      }
      break;
    }
    while (body.length > 1 && blank(body[body.length - 1] ?? '')) body.pop();
    if (sawBlank && hasBlankBetweenBlocks(body)) loose = true;
    const task = taskOf(body);
    items.push({ task, blocks: parseBlocks(body, depth + 1) });
    const next = i < lines.length ? listStart(at(i)) : null;
    if (next && next.ordered === first.ordered && next.bullet === first.bullet) {
      if (lastBlank) loose = true;
      cur = next;
    } else {
      cur = null;
      if (lastBlank) {
        while (i > from && blank(at(i - 1))) i--;
      }
    }
  }
  done(i);
  return first.ordered ? { t: 'ol', start: first.start, tight: !loose, items } : { t: 'ul', tight: !loose, items };
}

function hasBlankBetweenBlocks(body: readonly string[]): boolean {
  let fenced = false;
  for (let n = 0; n < body.length; n++) {
    const l = body[n] ?? '';
    if (isFence(l)) fenced = !fenced;
    if (!fenced && blank(l) && n > 0 && n < body.length - 1 && indentOf(body[n + 1] ?? '') < 4) return true;
  }
  return false;
}

function takeRefs(lines: readonly string[]): { readonly lines: string[]; readonly refs: Map<string, string> } {
  const refs = new Map<string, string>(),
    kept: string[] = [];
  let fence: string | null = null,
    canStart = true;
  for (const line of lines) {
    const f = FENCE.exec(line);
    if (fence) {
      if (new RegExp('^ {0,3}' + (fence === '`' ? '`' : '~') + '{3,}[ \\t]*$').test(line)) fence = null;
      kept.push(line);
      continue;
    }
    if (f && isFence(line)) {
      fence = (f[2] ?? '`').charAt(0);
      kept.push(line);
      canStart = true;
      continue;
    }
    const d = canStart ? DEF.exec(line) : null;
    if (d) {
      const label = mdLabel(d[1] ?? '');
      if (label && !refs.has(label)) refs.set(label, unescape(d[2] ?? d[3] ?? ''));
      continue;
    }
    kept.push(line);
    canStart = blank(line) || ATX.test(line) || isRule(line);
  }
  return { lines: kept, refs };
}

export function mdDocument(src: string | null | undefined): MdDocument {
  const raw = String(src == null ? '' : src)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(expandTabs);
  const { lines, refs } = takeRefs(raw);
  return { blocks: parseBlocks(lines, 0), refs };
}
export const mdBlocks = (src: string | null | undefined): MdBlock[] => mdDocument(src).blocks;
