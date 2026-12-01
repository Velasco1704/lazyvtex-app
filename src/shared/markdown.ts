export type MdSpan =
  | { readonly t: 'text'; readonly text: string }
  | { readonly t: 'code'; readonly text: string }
  | { readonly t: 'link'; readonly href: string; readonly kids: MdSpan[] }
  | { readonly t: 'b'; readonly kids: MdSpan[] }
  | { readonly t: 'i'; readonly kids: MdSpan[] };
export type MdQuoteKind = 'note' | 'info' | 'warn' | 'danger';
export type MdBlock =
  | { readonly t: 'code'; readonly text: string }
  | { readonly t: 'h'; readonly level: number; readonly text: string }
  | { readonly t: 'hr' }
  | { readonly t: 'table'; readonly head: string[]; readonly rows: string[][] }
  | { readonly t: 'quote'; readonly kind: MdQuoteKind; readonly blocks: MdBlock[] }
  | { readonly t: 'ul' | 'ol'; readonly items: string[] }
  | { readonly t: 'p'; readonly text: string };
export function mdInline(src: string | null | undefined): MdSpan[] {
  const text = String(src == null ? '' : src)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1'),
    out: MdSpan[] = [];
  const re =
    /`([^`]+)`|\[((?:[^\]\\]|\\.)+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*((?:[^*]|\*(?!\*))+)\*\*|(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])|<(https?:\/\/[^>\s]+)>|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;
  let last = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'text', text: text.slice(last, m.index) });
    if (m[1] != null) out.push({ t: 'code', text: m[1] });
    else if (m[2] != null) out.push({ t: 'link', href: m[3] ?? '', kids: mdInline(m[2]) });
    else if (m[4] != null) out.push({ t: 'b', kids: mdInline(m[4]) });
    else if (m[5] != null) out.push({ t: 'i', kids: mdInline(m[5]) });
    else {
      const href = m[6] || m[7] || '';
      out.push({ t: 'link', href, kids: [{ t: 'text', text: href }] });
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ t: 'text', text: text.slice(last) });
  return out;
}
export const mdSafeLink = (href: string | null | undefined): boolean => /^https?:\/\/[^\s]+$/i.test(String(href || ''));
export function mdBlocks(src: string | null | undefined): MdBlock[] {
  const lines = String(src == null ? '' : src)
      .replace(/\r/g, '')
      .split('\n'),
    out: MdBlock[] = [];
  const at = (n: number): string => lines[n] ?? '';
  const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/,
    fence = /^\s*```/;
  const isSep = (l: string): boolean => /-{2,}/.test(l) && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = (l: string): string[] =>
    l
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
  const tableAt = (n: number): boolean => at(n).includes('|') && n + 1 < lines.length && isSep(at(n + 1));
  const rule = (l: string): boolean => /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l);
  let i = 0;
  while (i < lines.length) {
    const l = at(i);
    let m: RegExpExecArray | null;
    if (!l.trim()) {
      i++;
      continue;
    }
    if (fence.test(l)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !fence.test(at(i))) buf.push(at(i++));
      i++;
      out.push({ t: 'code', text: buf.join('\n') });
      continue;
    }
    if ((m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l))) {
      out.push({ t: 'h', level: (m[1] ?? '').length, text: m[2] ?? '' });
      i++;
      continue;
    }
    if (rule(l)) {
      out.push({ t: 'hr' });
      i++;
      continue;
    }
    if (tableAt(i)) {
      const head = cells(l),
        rows: string[][] = [];
      i += 2;
      while (i < lines.length && at(i).trim() && at(i).includes('|')) rows.push(cells(at(i++)));
      out.push({ t: 'table', head, rows });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(at(i))) buf.push(at(i++).replace(/^\s*>\s?/, ''));
      let body = buf.join('\n'),
        kind: MdQuoteKind = 'note';
      const k = /^\s*(ℹ|❗|⚠|🚧|📘|✅|👍|❌|🚫)️?\s*/u.exec(body);
      if (k) {
        const mark = k[1] ?? '';
        kind = /❗|❌|🚫/u.test(mark) ? 'danger' : /⚠|🚧/u.test(mark) ? 'warn' : 'info';
        body = body.slice(k[0].length);
      }
      out.push({ t: 'quote', kind, blocks: mdBlocks(body) });
      continue;
    }
    if ((m = listRe.exec(l))) {
      const ordered = /\d/.test(m[2] ?? ''),
        items: string[] = [];
      while (i < lines.length) {
        const mm = listRe.exec(at(i));
        if (mm && /\d/.test(mm[2] ?? '') === ordered && !rule(at(i))) {
          items.push((mm[3] ?? '').trim());
          i++;
        } else if (items.length && at(i).trim() && /^\s{2,}/.test(at(i)) && !mm) {
          items[items.length - 1] += ' ' + at(i).trim();
          i++;
        } else break;
      }
      out.push({ t: ordered ? 'ol' : 'ul', items });
      continue;
    }
    const buf = [l.trim()];
    i++;
    while (
      i < lines.length &&
      at(i).trim() &&
      !fence.test(at(i)) &&
      !/^\s{0,3}#{1,6}\s/.test(at(i)) &&
      !/^\s*>/.test(at(i)) &&
      !listRe.test(at(i)) &&
      !rule(at(i)) &&
      !tableAt(i)
    )
      buf.push(at(i++).trim());
    out.push({ t: 'p', text: buf.join(' ') });
  }
  return out;
}
