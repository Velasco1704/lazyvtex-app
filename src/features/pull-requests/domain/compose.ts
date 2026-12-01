export type ComposeAction = 'heading' | 'bold' | 'italic' | 'quote' | 'code' | 'link' | 'bullet' | 'number' | 'task';
export interface Composed {
  readonly text: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
}
export interface Splice {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}
type LineAction = 'heading' | 'quote' | 'bullet' | 'number' | 'task';

const FENCE_OPEN = '```\n';
const FENCE_CLOSE = '\n```';
const ADDRESS = /^https?:\/\/\S+$/;
const ANY_LIST = /^(?:- \[[ xX]\] |- |\d+\. )/;
const MARKED: Readonly<Record<LineAction, RegExp>> = {
  heading: /^#{1,6} /,
  quote: /^> /,
  bullet: /^- (?!\[[ xX]\] )/,
  number: /^\d+\. /,
  task: /^- \[[ xX]\] /,
};
const isList = (action: LineAction): boolean => action === 'bullet' || action === 'number' || action === 'task';
function prefixOf(action: LineAction, row: number): string {
  if (action === 'heading') return '### ';
  if (action === 'quote') return '> ';
  if (action === 'number') return row + 1 + '. ';
  if (action === 'task') return '- [ ] ';
  return '- ';
}
const replaced = (text: string, from: number, to: number, insert: string): string =>
  text.slice(0, from) + insert + text.slice(to);

function unwrapped(text: string, start: number, end: number, mark: string): Composed | null {
  const n = mark.length,
    chosen = text.slice(start, end);
  if (start >= n && text.slice(start - n, start) === mark && text.slice(end, end + n) === mark)
    return {
      text: text.slice(0, start - n) + chosen + text.slice(end + n),
      selectionStart: start - n,
      selectionEnd: end - n,
    };
  if (chosen.length >= 2 * n && chosen.startsWith(mark) && chosen.endsWith(mark)) {
    const inner = chosen.slice(n, chosen.length - n);
    return { text: replaced(text, start, end, inner), selectionStart: start, selectionEnd: start + inner.length };
  }
  return null;
}
function wrap(text: string, start: number, end: number, mark: string): Composed {
  const undone = unwrapped(text, start, end, mark);
  if (undone) return undone;
  const chosen = text.slice(start, end),
    blank = !chosen.trim(),
    from = blank ? end : start + chosen.length - chosen.trimStart().length,
    to = blank ? end : end - (chosen.length - chosen.trimEnd().length);
  return {
    text: text.slice(0, from) + mark + text.slice(from, to) + mark + text.slice(to),
    selectionStart: from + mark.length,
    selectionEnd: to + mark.length,
  };
}
function fence(text: string, start: number, end: number): Composed {
  const chosen = text.slice(start, end),
    n = FENCE_OPEN.length;
  if (start >= n && text.slice(start - n, start) === FENCE_OPEN && text.slice(end, end + n) === FENCE_CLOSE)
    return {
      text: text.slice(0, start - n) + chosen + text.slice(end + n),
      selectionStart: start - n,
      selectionEnd: end - n,
    };
  const head = (start > 0 && text[start - 1] !== '\n' ? '\n' : '') + FENCE_OPEN,
    tail = FENCE_CLOSE + (end < text.length && text[end] !== '\n' ? '\n' : '');
  return {
    text: replaced(text, start, end, head + chosen + tail),
    selectionStart: start + head.length,
    selectionEnd: start + head.length + chosen.length,
  };
}
function link(text: string, start: number, end: number): Composed {
  const chosen = text.slice(start, end);
  if (ADDRESS.test(chosen))
    return {
      text: replaced(text, start, end, '[text](' + chosen + ')'),
      selectionStart: start + 1,
      selectionEnd: start + 5,
    };
  const url = start + chosen.length + 3;
  return { text: replaced(text, start, end, '[' + chosen + '](url)'), selectionStart: url, selectionEnd: url + 3 };
}
function lines(text: string, start: number, end: number, action: LineAction): Composed {
  const from = text.lastIndexOf('\n', start - 1) + 1,
    stop = end > start && text[end - 1] === '\n' ? end - 1 : end,
    found = text.indexOf('\n', Math.max(stop, from)),
    to = found === -1 ? text.length : found;
  const rows = text.slice(from, to).split('\n'),
    marked = MARKED[action],
    undo = rows.every((row) => marked.test(row));
  const next = rows.map((row, n) =>
    undo ? row.replace(marked, '') : prefixOf(action, n) + (isList(action) ? row.replace(ANY_LIST, '') : row),
  );
  const block = next.join('\n'),
    out = replaced(text, from, to, block);
  if (start !== end) return { text: out, selectionStart: from, selectionEnd: from + block.length };
  const caret = Math.max(from, start + (next[0] ?? '').length - (rows[0] ?? '').length);
  return { text: out, selectionStart: caret, selectionEnd: caret };
}
export function compose(text: string, selectionStart: number, selectionEnd: number, action: ComposeAction): Composed {
  const start = Math.max(0, Math.min(selectionStart, selectionEnd, text.length)),
    end = Math.min(text.length, Math.max(selectionStart, selectionEnd, start));
  if (action === 'bold') return wrap(text, start, end, '**');
  if (action === 'italic') return wrap(text, start, end, '_');
  if (action === 'code')
    return text.slice(start, end).includes('\n') ? fence(text, start, end) : wrap(text, start, end, '`');
  if (action === 'link') return link(text, start, end);
  return lines(text, start, end, action);
}
export function spliceOf(before: string, after: string): Splice {
  const most = Math.min(before.length, after.length);
  let head = 0,
    tail = 0;
  while (head < most && before[head] === after[head]) head++;
  while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { from: head, to: before.length - tail, insert: after.slice(head, after.length - tail) };
}
