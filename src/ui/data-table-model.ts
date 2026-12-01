export type CellValue = string | number | boolean | null;
export type ColumnType = 'title' | 'tag' | 'link' | 'number' | 'text';
export type TagTone = 'blue' | 'violet' | 'pink' | 'green' | 'amber' | 'gray';
export interface DataColumn {
  readonly key: string;
  readonly label: string;
  readonly icon?: string;
  readonly width?: number;
  readonly type?: ColumnType;
  readonly editable?: boolean;
  readonly options?: readonly string[];
  readonly format?: (value: number) => string;
  readonly mono?: boolean;
}
export interface DataRow {
  readonly id: string;
  readonly logo?: string;
  readonly values: Readonly<Record<string, CellValue>>;
}
export interface Point {
  readonly r: number;
  readonly c: number;
}
export interface Range {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}
export type SortDir = 'ascending' | 'descending';
export interface Sort {
  readonly key: string;
  readonly dir: SortDir;
}
export type Move = 'up' | 'down' | 'left' | 'right';
export type Parsed = { readonly ok: true; readonly value: CellValue } | { readonly ok: false };
export interface Pasted {
  readonly rows: readonly DataRow[];
  readonly range: Range;
}
export interface History {
  readonly past: readonly (readonly DataRow[])[];
  readonly future: readonly (readonly DataRow[])[];
}
export interface Travel {
  readonly history: History;
  readonly rows: readonly DataRow[];
}
export type CheckState = 'none' | 'some' | 'all';
export interface RangeSummary {
  readonly cells: number;
  readonly sum: number | null;
}

const MINUS = '−';
const HISTORY_LIMIT = 100;
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const TYPED_NUMBER = /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const WEB = /^https?:\/\//i;
const MAIL = /^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/;
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export const typeOf = (col: DataColumn): ColumnType => col.type ?? 'text';
export const canEdit = (col: DataColumn): boolean => col.editable !== false;
const isEmpty = (v: CellValue | undefined): boolean => v === null || v === undefined || v === '';
const valueAt = (row: DataRow | undefined, col: DataColumn | undefined): CellValue =>
  row && col ? (row.values[col.key] ?? null) : null;

export function formatNumber(value: number): string {
  const sign = value < 0 ? MINUS : '',
    text = String(Math.abs(value));
  if (!PLAIN_NUMBER.test(text)) return sign + text;
  const [whole = '', fraction] = text.split('.');
  return sign + whole.replace(/\B(?=(\d{3})+$)/g, ',') + (fraction ? '.' + fraction : '');
}
export const cellText = (value: CellValue): string => (value === null ? '' : String(value));
export function cellShown(col: DataColumn, value: CellValue): string {
  if (typeof value === 'number' && typeOf(col) === 'number') return (col.format ?? formatNumber)(value);
  return cellText(value);
}

export function nextSort(sort: Sort | null, key: string): Sort | null {
  if (!sort || sort.key !== key) return { key, dir: 'ascending' };
  return sort.dir === 'ascending' ? { key, dir: 'descending' } : null;
}
function compare(a: CellValue, b: CellValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(cellText(a), cellText(b));
}
export function sortOrder(rows: readonly DataRow[], columns: readonly DataColumn[], sort: Sort | null): number[] {
  const order = rows.map((_, i) => i),
    col = sort ? columns.find((c) => c.key === sort.key) : undefined;
  if (!sort || !col) return order;
  const turn = sort.dir === 'ascending' ? 1 : -1;
  return order.sort((x, y) => {
    const a = valueAt(rows[x], col),
      b = valueAt(rows[y], col);
    if (isEmpty(a) || isEmpty(b)) return isEmpty(a) === isEmpty(b) ? x - y : isEmpty(a) ? 1 : -1;
    return turn * compare(a, b) || x - y;
  });
}

export const rangeOf = (a: Point, b: Point): Range => ({
  top: Math.min(a.r, b.r),
  left: Math.min(a.c, b.c),
  bottom: Math.max(a.r, b.r),
  right: Math.max(a.c, b.c),
});
export const inRange = (range: Range, r: number, c: number): boolean =>
  r >= range.top && r <= range.bottom && c >= range.left && c <= range.right;
const within = (n: number, count: number): number => Math.max(0, Math.min(n, count - 1));
export const clampPoint = (p: Point, rowCount: number, colCount: number): Point => ({
  r: within(p.r, rowCount),
  c: within(p.c, colCount),
});
export function step(p: Point, move: Move, rowCount: number, colCount: number, jump: boolean): Point {
  const far = Math.max(rowCount, colCount),
    by = jump ? far : 1;
  const next: Point =
    move === 'up'
      ? { r: p.r - by, c: p.c }
      : move === 'down'
        ? { r: p.r + by, c: p.c }
        : move === 'left'
          ? { r: p.r, c: p.c - by }
          : { r: p.r, c: p.c + by };
  return clampPoint(next, rowCount, colCount);
}
export function tabStep(p: Point, back: boolean, rowCount: number, colCount: number): Point | null {
  const at = p.r * colCount + p.c + (back ? -1 : 1);
  if (at < 0 || at >= rowCount * colCount) return null;
  return { r: Math.floor(at / colCount), c: at % colCount };
}

const quoted = (cell: string): string => (/[\t\n\r"]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell);
export const toTsv = (lines: readonly (readonly string[])[]): string =>
  lines.map((line) => line.map(quoted).join('\t')).join('\n');
const endsCell = (ch: string): boolean => ch === '\t' || ch === '\n' || ch === '\r';
export function fromTsv(text: string): string[][] {
  const out: string[][] = [],
    size = text.length;
  let line: string[] = [],
    i = 0;
  while (i < size || line.length) {
    let cell = '';
    if (text.charAt(i) === '"') {
      i++;
      while (i < size) {
        if (text.charAt(i) !== '"') cell += text.charAt(i++);
        else if (text.charAt(i + 1) === '"') {
          cell += '"';
          i += 2;
        } else {
          i++;
          break;
        }
      }
    }
    const from = i;
    while (i < size && !endsCell(text.charAt(i))) i++;
    line.push(cell + text.slice(from, i));
    if (text.charAt(i) === '\t') {
      i++;
      continue;
    }
    if (text.charAt(i) === '\r' && text.charAt(i + 1) === '\n') i++;
    i++;
    out.push(line);
    line = [];
  }
  return out;
}
export function copyRange(
  rows: readonly DataRow[],
  order: readonly number[],
  columns: readonly DataColumn[],
  range: Range,
): string {
  const lines: string[][] = [];
  for (let r = range.top; r <= range.bottom && r < order.length; r++) {
    const row = rows[order[r] ?? -1];
    lines.push(columns.slice(range.left, range.right + 1).map((col) => cellText(valueAt(row, col))));
  }
  return toTsv(lines);
}

export function parseCell(col: DataColumn, text: string, before: CellValue): Parsed {
  const type = typeOf(col),
    trimmed = text.trim();
  if (type === 'number') {
    if (!trimmed) return { ok: true, value: null };
    const digits = trimmed.replace(/−/g, '-').replace(/[,\s]/g, '');
    return TYPED_NUMBER.test(digits) && Number.isFinite(Number(digits))
      ? { ok: true, value: Number(digits) }
      : { ok: false };
  }
  if (type === 'tag' && col.options) {
    if (!trimmed) return { ok: true, value: null };
    const option = col.options.find((o) => o.toLowerCase() === trimmed.toLowerCase());
    return option === undefined ? { ok: false } : { ok: true, value: option };
  }
  if (text === '') return { ok: true, value: null };
  if (typeof before === 'boolean' && (text === 'true' || text === 'false')) return { ok: true, value: text === 'true' };
  return { ok: true, value: text };
}

interface Draft {
  readonly rows: DataRow[];
  changed: boolean;
}
const draftOf = (rows: readonly DataRow[]): Draft => ({ rows: rows.slice(), changed: false });
function write(draft: Draft, index: number, col: DataColumn, value: CellValue): void {
  const row = draft.rows[index];
  if (!row || valueAt(row, col) === value) return;
  draft.rows[index] = { ...row, values: { ...row.values, [col.key]: value } };
  draft.changed = true;
}
function type(draft: Draft, index: number | undefined, col: DataColumn | undefined, text: string): void {
  if (index === undefined || !col || !canEdit(col)) return;
  const parsed = parseCell(col, text, valueAt(draft.rows[index], col));
  if (parsed.ok) write(draft, index, col, parsed.value);
}
export function setCell(
  rows: readonly DataRow[],
  order: readonly number[],
  columns: readonly DataColumn[],
  at: Point,
  text: string,
): readonly DataRow[] {
  const draft = draftOf(rows);
  type(draft, order[at.r], columns[at.c], text);
  return draft.changed ? draft.rows : rows;
}
export function clearRange(
  rows: readonly DataRow[],
  order: readonly number[],
  columns: readonly DataColumn[],
  range: Range,
): readonly DataRow[] {
  const draft = draftOf(rows);
  for (let r = range.top; r <= range.bottom; r++)
    for (let c = range.left; c <= range.right; c++) type(draft, order[r], columns[c], '');
  return draft.changed ? draft.rows : rows;
}
export function pasteBlock(
  rows: readonly DataRow[],
  order: readonly number[],
  columns: readonly DataColumn[],
  at: Range,
  block: readonly (readonly string[])[],
): Pasted {
  const tall = block.length,
    wide = Math.max(0, ...block.map((line) => line.length));
  if (!tall || !wide) return { rows, range: at };
  const single = tall === 1 && wide === 1,
    range: Range = single
      ? at
      : {
          top: at.top,
          left: at.left,
          bottom: within(at.top + tall - 1, order.length),
          right: within(at.left + wide - 1, columns.length),
        },
    draft = draftOf(rows);
  for (let r = range.top; r <= range.bottom; r++)
    for (let c = range.left; c <= range.right; c++) {
      const text = single ? block[0]?.[0] : block[r - range.top]?.[c - range.left];
      if (text !== undefined) type(draft, order[r], columns[c], text);
    }
  return { rows: draft.changed ? draft.rows : rows, range };
}
export function addRow(rows: readonly DataRow[], columns: readonly DataColumn[], id: string): readonly DataRow[] {
  const values: Record<string, CellValue> = {};
  for (const col of columns) values[col.key] = null;
  return [...rows, { id, values }];
}

export const remember = (history: History, rows: readonly DataRow[]): History => ({
  past: [...history.past, rows].slice(-HISTORY_LIMIT),
  future: [],
});
export function undo(history: History, now: readonly DataRow[]): Travel | null {
  const rows = history.past.at(-1);
  if (!rows) return null;
  return { rows, history: { past: history.past.slice(0, -1), future: [...history.future, now] } };
}
export function redo(history: History, now: readonly DataRow[]): Travel | null {
  const rows = history.future.at(-1);
  if (!rows) return null;
  return { rows, history: { past: [...history.past, now], future: history.future.slice(0, -1) } };
}

export function checkState(ids: readonly string[], checked: ReadonlySet<string>): CheckState {
  const count = ids.filter((id) => checked.has(id)).length;
  return count === 0 ? 'none' : count === ids.length ? 'all' : 'some';
}
export function rangeSummary(
  rows: readonly DataRow[],
  order: readonly number[],
  columns: readonly DataColumn[],
  range: Range,
): RangeSummary {
  let cells = 0,
    numbers = 0,
    sum = 0;
  for (let r = range.top; r <= range.bottom && r < order.length; r++)
    for (let c = range.left; c <= range.right && c < columns.length; c++) {
      const value = valueAt(rows[order[r] ?? -1], columns[c]);
      cells++;
      if (typeof value === 'number') {
        numbers++;
        sum += value;
      }
    }
  return { cells, sum: numbers >= 2 ? sum : null };
}
export function linkHref(value: string): string | null {
  const text = value.trim();
  if (WEB.test(text)) return text;
  if (MAIL.test(text)) return 'mailto:' + text;
  return HOST.test(text) ? 'https://' + text : null;
}
