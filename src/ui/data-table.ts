import { copyText, readClipboard } from './clipboard.js';
import type {
  CellValue,
  DataColumn,
  DataRow,
  History,
  Move,
  Point,
  Sort,
  TagTone,
  Travel,
} from './data-table-model.js';
import {
  addRow,
  canEdit,
  cellShown,
  cellText,
  checkState,
  clampPoint,
  clearRange,
  copyRange,
  formatNumber,
  fromTsv,
  inRange,
  linkHref,
  nextSort,
  pasteBlock,
  rangeOf,
  rangeSummary,
  redo,
  remember,
  setCell,
  sortOrder,
  step,
  tabStep,
  typeOf,
  undo,
} from './data-table-model.js';
import type { Child } from './dom.js';
import { el } from './dom.js';
import { ic } from './icons.js';
import { clock } from './motion.js';

export type { CellValue, ColumnType, DataColumn, DataRow, TagTone } from './data-table-model.js';

export interface DataTableOptions {
  readonly id: string;
  readonly title: string;
  readonly icon?: string;
  readonly columns: readonly DataColumn[];
  readonly rows: readonly DataRow[];
  readonly tagTones?: Readonly<Record<string, TagTone>>;
  readonly editable?: boolean;
  readonly className?: string;
  readonly current?: string | null;
  readonly onRowsChange?: (rows: readonly DataRow[]) => void;
  readonly onSelectionChange?: (ids: string[]) => void;
  readonly onOpen?: (id: string) => void;
}
interface Editing {
  readonly at: Point;
  readonly picks: boolean;
  draft: string;
  pick: number;
  whole: boolean;
  fresh: boolean;
}
interface Opened {
  readonly id: string;
  readonly at: number;
}
interface TableState {
  seed: string;
  rows: readonly DataRow[];
  sort: Sort | null;
  readonly checked: Set<string>;
  active: Point;
  anchor: Point;
  head: Point;
  edit: Editing | null;
  history: History;
  left: number;
  top: number;
  drag: boolean;
  moved: boolean;
  lastCheck: number | null;
  opened: Opened | null;
  made: number;
  mount: Mount | null;
}
interface Mount {
  readonly o: DataTableOptions;
  readonly st: TableState;
  readonly root: HTMLDivElement;
  readonly scroll: HTMLDivElement;
  readonly table: HTMLTableElement;
  readonly body: HTMLTableSectionElement;
  readonly heads: readonly HTMLTableCellElement[];
  readonly all: HTMLInputElement;
  readonly note: HTMLSpanElement;
  readonly picker: HTMLDivElement;
  order: number[];
  cells: HTMLTableCellElement[][];
  trs: HTMLTableRowElement[];
  checks: HTMLInputElement[];
  drawing: boolean;
}

const CHECK_WIDTH = 36;
const WIDTHS = { title: 220, tag: 130, link: 220, number: 110, text: 180 } as const;
const MOVES: Readonly<Record<string, Move>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const EDGES = ['dt-et', 'dt-er', 'dt-eb', 'dt-el'] as const;
const REOPEN_MS = 700;
const TITLE_FROM = 24;
const NO_HISTORY: History = { past: [], future: [] };
const ORIGIN: Point = { r: 0, c: 0 };
const tables = new Map<string, TableState>();

export function resetDataTables(): void {
  tables.clear();
}

const isEditable = (m: Mount): boolean => m.o.editable !== false;
const fidOf = (o: DataTableOptions, part: string): string => 'dt:' + o.id + ':' + part;
const same = (a: Point, b: Point): boolean => a.r === b.r && a.c === b.c;
const rowAt = (m: Mount, r: number): DataRow | undefined => m.st.rows[m.order[r] ?? -1];
const valueOf = (row: DataRow | undefined, col: DataColumn | undefined): CellValue =>
  row && col ? (row.values[col.key] ?? null) : null;
const picksOf = (col: DataColumn | undefined): readonly string[] | null =>
  col && typeOf(col) === 'tag' && col.options && col.options.length ? col.options : null;
const widthOf = (col: DataColumn): number => col.width ?? WIDTHS[typeOf(col)];
const elementOf = (target: EventTarget | null): Element | null => (target instanceof Element ? target : null);

function fit(st: TableState, colCount: number): void {
  const rowCount = st.rows.length;
  st.active = clampPoint(st.active, rowCount, colCount);
  st.anchor = clampPoint(st.anchor, rowCount, colCount);
  st.head = clampPoint(st.head, rowCount, colCount);
  if (st.edit && (st.edit.at.r >= rowCount || st.edit.at.c >= colCount)) st.edit = null;
}
function stateOf(o: DataTableOptions): TableState {
  const seed = JSON.stringify(o.rows),
    known = tables.get(o.id);
  const st: TableState = known ?? {
    seed,
    rows: o.rows,
    sort: null,
    checked: new Set(),
    active: ORIGIN,
    anchor: ORIGIN,
    head: ORIGIN,
    edit: null,
    history: NO_HISTORY,
    left: 0,
    top: 0,
    drag: false,
    moved: false,
    lastCheck: null,
    opened: null,
    made: 0,
    mount: null,
  };
  if (!known) tables.set(o.id, st);
  else if (st.seed !== seed) {
    st.seed = seed;
    if (JSON.stringify(st.rows) !== seed) {
      st.rows = o.rows;
      st.history = NO_HISTORY;
      st.edit = null;
      st.lastCheck = null;
    }
  }
  if (st.mount && st.mount.root.isConnected) {
    st.left = st.mount.scroll.scrollLeft;
    st.top = st.mount.scroll.scrollTop;
  }
  const ids = new Set(st.rows.map((row) => row.id));
  for (const id of [...st.checked]) if (!ids.has(id)) st.checked.delete(id);
  fit(st, o.columns.length);
  return st;
}
function select(st: TableState, at: Point): void {
  st.active = at;
  st.anchor = at;
  st.head = at;
}

function headCell(o: DataTableOptions, col: DataColumn, c: number): HTMLTableCellElement {
  return el(
    'th',
    {
      class: 'dt-head dt-t-' + typeOf(col) + (c === 0 ? ' dt-c0' : ''),
      role: 'columnheader',
      'aria-colindex': c + 2,
      'aria-sort': 'none',
    },
    el(
      'button',
      { class: 'dt-sort', type: 'button', 'data-key': col.key, 'data-fid': fidOf(o, 'sort:' + col.key) },
      col.icon ? el('span', { class: 'dt-colicon' }, ic(col.icon, 12)) : null,
      el('span', { class: 'dt-label' }, col.label),
      el('span', { class: 'dt-arrow' }, ic('up', 11)),
    ),
  );
}
function toolButton(o: DataTableOptions, act: string, icon: string, label: string, tip: string): HTMLButtonElement {
  return el(
    'button',
    {
      class: 'dt-tool',
      type: 'button',
      'data-act': act,
      'aria-label': label,
      'data-tip': tip,
      'data-fid': fidOf(o, 'tool:' + act),
    },
    ic(icon, 13),
  );
}
function toolsOf(o: DataTableOptions): HTMLButtonElement[] {
  const copy = toolButton(o, 'copy', 'copy', 'Copy the selected cells', 'Copy');
  if (o.editable === false) return [copy];
  return [
    toolButton(o, 'undo', 'undo', 'Undo', 'Undo'),
    toolButton(o, 'redo', 'redo', 'Redo', 'Redo'),
    toolButton(o, 'cut', 'cut', 'Cut the selected cells', 'Cut'),
    copy,
    toolButton(o, 'paste', 'paste', 'Paste', 'Paste'),
    toolButton(o, 'clear', 'eraser', 'Clear the selected cells', 'Clear'),
  ];
}
function build(o: DataTableOptions, st: TableState): Mount {
  const cols = o.columns,
    wide = CHECK_WIDTH + cols.reduce((sum, col) => sum + widthOf(col), 0);
  const all = el('input', { type: 'checkbox', 'aria-label': 'Select all rows', 'data-fid': fidOf(o, 'all') }),
    heads = cols.map((col, c) => headCell(o, col, c)),
    body = el('tbody', {}),
    note = el('span', { class: 'dt-note', 'aria-live': 'polite' }),
    picker = el('div', { class: 'dt-pickhost' });
  const table = el(
    'table',
    {
      class: 'dt-grid',
      role: 'grid',
      'aria-label': o.title,
      'aria-multiselectable': 'true',
      'aria-readonly': o.editable === false ? 'true' : null,
      'aria-colcount': cols.length + 1,
      style: 'min-width:' + wide + 'px',
    },
    el(
      'colgroup',
      {},
      el('col', { style: 'width:' + CHECK_WIDTH + 'px' }),
      cols.map((col, c) => el('col', { style: c === cols.length - 1 ? null : 'width:' + widthOf(col) + 'px' })),
    ),
    el(
      'thead',
      {},
      el(
        'tr',
        { role: 'row', 'aria-rowindex': 1 },
        el('th', { class: 'dt-check', role: 'columnheader', 'aria-colindex': 1 }, all),
        heads,
      ),
    ),
    body,
  );
  const scroll = el('div', { class: 'dt-scroll', 'data-scroll': 'dt:' + o.id }, table);
  const root = el(
    'div',
    { class: 'dt' + (o.className ? ' ' + o.className : ''), 'data-dt': o.id },
    el(
      'div',
      { class: 'dt-top' },
      o.icon ? el('span', { class: 'dt-icon' }, ic(o.icon, 14)) : null,
      el('h3', { class: 'dt-title' }, o.title),
      note,
      el('div', { class: 'dt-tools', role: 'toolbar', 'aria-label': o.title + ' actions' }, toolsOf(o)),
    ),
    el(
      'div',
      { class: 'dt-card' },
      scroll,
      o.editable === false
        ? null
        : el(
            'div',
            { class: 'dt-foot' },
            el('button', { class: 'dt-add', type: 'button', 'data-fid': fidOf(o, 'add') }, ic('plus', 12), 'Add row'),
          ),
    ),
    picker,
  );
  return {
    o,
    st,
    root,
    scroll,
    table,
    body,
    heads,
    all,
    note,
    picker,
    order: [],
    cells: [],
    trs: [],
    checks: [],
    drawing: false,
  };
}

function content(o: DataTableOptions, col: DataColumn, row: DataRow, shown: string): Child {
  const type = typeOf(col);
  if (type === 'tag')
    return shown ? el('span', { class: 'dt-tag', 'data-tone': o.tagTones?.[shown] ?? 'gray' }, shown) : null;
  const text = el('span', { class: 'dt-v' }, shown);
  if (type === 'title' && row.logo)
    return [el('img', { class: 'dt-logo', src: row.logo, alt: '', loading: 'lazy', draggable: 'false' }), text];
  if (type !== 'link') return text;
  const href = linkHref(shown);
  return [
    text,
    href
      ? el(
          'a',
          {
            class: 'dt-open',
            href,
            target: '_blank',
            rel: 'noopener',
            tabindex: '-1',
            'aria-label': 'Open ' + shown,
            'data-tip': 'Open',
          },
          ic('ext', 11),
        )
      : null,
  ];
}
function cellNode(m: Mount, row: DataRow, col: DataColumn, r: number, c: number): HTMLTableCellElement {
  const edit = m.st.edit,
    typing = !!edit && !edit.picks && same(edit.at, { r, c }),
    shown = cellShown(col, valueOf(row, col));
  return el(
    'td',
    {
      class:
        'dt-cell dt-t-' +
        typeOf(col) +
        (c === 0 ? ' dt-c0' : '') +
        (col.mono ? ' dt-mono' : '') +
        (edit && same(edit.at, { r, c }) ? ' dt-editing' : '') +
        (typing ? ' dt-typing' : ''),
      role: 'gridcell',
      'aria-colindex': c + 2,
      'aria-readonly': isEditable(m) && !canEdit(col) ? 'true' : null,
      'data-r': r,
      'data-c': c,
      tabindex: '-1',
      title: shown.length > TITLE_FROM ? shown.slice(0, 400) : null,
    },
    el('div', { class: 'dt-in' }, content(m.o, col, row, shown)),
    typing && edit
      ? el('input', {
          class: 'dt-input',
          type: 'text',
          value: edit.draft,
          'data-fid': fidOf(m.o, 'edit'),
          'aria-label': 'Edit ' + col.label,
          spellcheck: 'false',
          autocomplete: 'off',
        })
      : null,
  );
}
function drawPicker(m: Mount): void {
  const edit = m.st.edit,
    col = edit ? m.o.columns[edit.at.c] : undefined,
    options = edit && edit.picks ? picksOf(col) : null;
  if (!edit || !col || !options) {
    m.picker.replaceChildren();
    return;
  }
  m.picker.replaceChildren(
    el(
      'div',
      {
        class: 'dt-pick' + (edit.fresh ? ' enter' : ''),
        role: 'listbox',
        tabindex: '0',
        'aria-label': col.label,
        'data-fid': fidOf(m.o, 'edit'),
      },
      options.map((option, i) =>
        el(
          'div',
          { class: 'dt-opt', role: 'option', 'aria-selected': String(i === edit.pick), 'data-i': i },
          el('span', { class: 'dt-tag', 'data-tone': m.o.tagTones?.[option] ?? 'gray' }, option),
        ),
      ),
    ),
  );
  edit.fresh = false;
}
function placePicker(m: Mount): void {
  const edit = m.st.edit,
    list = m.picker.firstElementChild,
    td = edit ? m.cells[edit.at.r]?.[edit.at.c] : undefined;
  if (!(list instanceof HTMLElement) || !td) return;
  const cell = td.getBoundingClientRect(),
    frame = m.root.getBoundingClientRect(),
    below = cell.bottom + list.offsetHeight + 12 <= window.innerHeight;
  list.style.minWidth = cell.width + 'px';
  list.style.left = cell.left - frame.left + 'px';
  list.style.top = (below ? cell.bottom + 4 : cell.top - list.offsetHeight - 4) - frame.top + 'px';
}
function drawBody(m: Mount): void {
  const st = m.st,
    cols = m.o.columns;
  m.order = sortOrder(st.rows, cols, st.sort);
  fit(st, cols.length);
  m.cells = [];
  m.trs = [];
  m.checks = [];
  m.order.forEach((_, r) => {
    const row = rowAt(m, r);
    if (!row) return;
    const check = el('input', {
        type: 'checkbox',
        class: 'dt-box',
        tabindex: '-1',
        'aria-label': 'Select row ' + (cellText(valueOf(row, cols[0])) || row.id),
        'data-r': r,
        'data-fid': fidOf(m.o, 'check:' + row.id),
      }),
      line = cols.map((col, c) => cellNode(m, row, col, r, c));
    m.checks.push(check);
    m.cells.push(line);
    m.trs.push(
      el(
        'tr',
        {
          class: 'dt-row',
          role: 'row',
          'aria-rowindex': r + 2,
          'aria-current': m.o.current != null && m.o.current === row.id ? 'true' : null,
          'data-id': row.id,
        },
        el('td', { class: 'dt-check', role: 'gridcell', 'aria-colindex': 1 }, check),
        line,
      ),
    );
  });
  m.table.setAttribute('aria-rowcount', String(m.trs.length + 1));
  m.drawing = true;
  m.body.replaceChildren(
    ...(m.trs.length
      ? m.trs
      : [
          el(
            'tr',
            { class: 'dt-none', role: 'row', 'aria-rowindex': 2 },
            el('td', { role: 'gridcell', colspan: cols.length + 1 }, 'No rows'),
          ),
        ]),
  );
  drawPicker(m);
  m.drawing = false;
  placePicker(m);
}

function noteText(m: Mount): string {
  const st = m.st,
    count = st.rows.length,
    parts = [count + (count === 1 ? ' row' : ' rows')],
    summary = rangeSummary(st.rows, m.order, m.o.columns, rangeOf(st.anchor, st.head));
  if (st.checked.size) parts.push(st.checked.size + ' checked');
  if (summary.cells > 1) parts.push(summary.cells + ' cells');
  if (summary.sum !== null) parts.push('Sum ' + formatNumber(Math.round(summary.sum * 1e6) / 1e6));
  return parts.join(' · ');
}
function paintHead(m: Mount): void {
  const sort = m.st.sort;
  m.heads.forEach((th, c) =>
    th.setAttribute('aria-sort', sort && sort.key === m.o.columns[c]?.key ? sort.dir : 'none'),
  );
}
function paintTools(m: Mount): void {
  for (const button of m.root.querySelectorAll<HTMLButtonElement>('.dt-tool')) {
    if (button.dataset.act === 'undo') button.disabled = !m.st.history.past.length;
    if (button.dataset.act === 'redo') button.disabled = !m.st.history.future.length;
  }
}
function paint(m: Mount): void {
  const st = m.st,
    range = rangeOf(st.anchor, st.head),
    many = range.top !== range.bottom || range.left !== range.right,
    fid = fidOf(m.o, 'cell');
  m.cells.forEach((line, r) => {
    line.forEach((td, c) => {
      const chosen = inRange(range, r, c),
        active = same(st.active, { r, c }),
        typing = td.classList.contains('dt-editing'),
        sides = [r === range.top, c === range.right, r === range.bottom, c === range.left];
      td.setAttribute('aria-selected', String(chosen));
      td.classList.toggle('dt-act', active);
      EDGES.forEach((name, i) => td.classList.toggle(name, many && chosen && !!sides[i]));
      td.tabIndex = active && !typing ? 0 : -1;
      if (active && !typing) td.dataset.fid = fid;
      else delete td.dataset.fid;
    });
    const picked = st.checked.has(rowAt(m, r)?.id ?? ''),
      check = m.checks[r];
    m.trs[r]?.classList.toggle('dt-picked', picked);
    if (check) check.checked = picked;
  });
  const state = checkState(
    st.rows.map((row) => row.id),
    st.checked,
  );
  m.all.checked = state === 'all';
  m.all.indeterminate = state === 'some';
  if (state === 'some') m.all.setAttribute('aria-checked', 'mixed');
  else m.all.removeAttribute('aria-checked');
  m.note.textContent = noteText(m);
  paintTools(m);
}
function shade(m: Mount): void {
  m.scroll.classList.toggle('dt-shifted', m.scroll.scrollLeft > 0);
  m.scroll.classList.toggle('dt-dropped', m.scroll.scrollTop > 0);
}
function reveal(m: Mount, at: Point): void {
  const td = m.cells[at.r]?.[at.c],
    first = m.cells[at.r]?.[0],
    box = m.scroll;
  if (!td || !first) return;
  const view = box.getBoundingClientRect(),
    cell = td.getBoundingClientRect(),
    stuck = getComputedStyle(first).position === 'sticky',
    pinned = CHECK_WIDTH + (stuck ? first.offsetWidth : 0),
    above = cell.top - view.top - (m.heads[0]?.offsetHeight ?? 0),
    below = cell.bottom - view.top - box.clientHeight,
    before = cell.left - view.left - pinned,
    after = cell.right - view.left - box.clientWidth;
  if (above < 0) box.scrollTop += above;
  else if (below > 0) box.scrollTop += below;
  if (!(stuck && at.c === 0)) {
    if (before < 0) box.scrollLeft += before;
    else if (after > 0) box.scrollLeft += after;
  }
  if (typeof td.scrollIntoView === 'function') td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function focusActive(m: Mount): void {
  const st = m.st,
    edit = st.edit;
  if (!edit) {
    m.cells[st.active.r]?.[st.active.c]?.focus({ preventScroll: true });
    return;
  }
  const editor = m.root.querySelector<HTMLElement>('.dt-input, .dt-pick');
  if (!editor) return;
  editor.focus({ preventScroll: true });
  if (editor instanceof HTMLInputElement) {
    if (edit.whole) editor.select();
    else editor.setSelectionRange(editor.value.length, editor.value.length);
  }
  edit.whole = false;
}
function redraw(m: Mount, grab: boolean): void {
  const inside = m.body.contains(document.activeElement) || m.picker.contains(document.activeElement);
  drawBody(m);
  paint(m);
  if (grab || inside) focusActive(m);
}
function settle(m: Mount): void {
  if (m.st.mount !== m || !m.root.isConnected) return;
  m.scroll.scrollLeft = m.st.left;
  m.scroll.scrollTop = m.st.top;
  shade(m);
  placePicker(m);
}

function apply(m: Mount, rows: readonly DataRow[]): void {
  const st = m.st;
  if (rows === st.rows) return;
  st.history = remember(st.history, st.rows);
  st.rows = rows;
  m.o.onRowsChange?.(rows);
}
function travel(m: Mount, to: Travel | null): void {
  if (!to) return;
  m.st.history = to.history;
  m.st.rows = to.rows;
  m.st.edit = null;
  m.o.onRowsChange?.(to.rows);
  redraw(m, false);
}
function startEdit(m: Mount, typed: string | null, whole: boolean): boolean {
  const st = m.st,
    col = m.o.columns[st.active.c],
    row = rowAt(m, st.active.r);
  if (!isEditable(m) || !col || !row || !canEdit(col)) return false;
  const now = cellText(valueOf(row, col)),
    options = picksOf(col);
  select(st, st.active);
  st.edit = {
    at: st.active,
    picks: !!options,
    draft: options ? now : (typed ?? now),
    pick: Math.max(0, options ? options.indexOf(now) : 0),
    whole: typed === null && whole,
    fresh: true,
  };
  redraw(m, true);
  reveal(m, st.active);
  return true;
}
function endEdit(m: Mount, save: boolean, move: Move | null, grab: boolean): void {
  const st = m.st,
    edit = st.edit;
  if (!edit) return;
  st.edit = null;
  if (save) apply(m, setCell(st.rows, m.order, m.o.columns, edit.at, edit.draft));
  if (move) select(st, step(edit.at, move, m.order.length, m.o.columns.length, false));
  redraw(m, grab);
  if (grab) reveal(m, st.active);
}
function choose(m: Mount, index: number, move: Move | null): void {
  const edit = m.st.edit,
    option = edit ? picksOf(m.o.columns[edit.at.c])?.[index] : undefined;
  if (!edit || option === undefined) return;
  edit.draft = option;
  endEdit(m, true, move, true);
}
function copyNow(m: Mount): void {
  const st = m.st,
    range = rangeOf(st.anchor, st.head),
    cells = rangeSummary(st.rows, m.order, m.o.columns, range).cells;
  if (!cells) return;
  copyText(copyRange(st.rows, m.order, m.o.columns, range), cells === 1 ? 'Cell copied' : cells + ' cells copied');
}
function clearNow(m: Mount): void {
  apply(m, clearRange(m.st.rows, m.order, m.o.columns, rangeOf(m.st.anchor, m.st.head)));
  redraw(m, false);
}
function pasteNow(m: Mount, text: string): void {
  const st = m.st,
    block = fromTsv(text);
  if (!block.length || !m.order.length) return;
  const pasted = pasteBlock(st.rows, m.order, m.o.columns, rangeOf(st.anchor, st.head), block);
  apply(m, pasted.rows);
  st.anchor = { r: pasted.range.top, c: pasted.range.left };
  st.head = { r: pasted.range.bottom, c: pasted.range.right };
  st.active = st.anchor;
  redraw(m, false);
}
function addNow(m: Mount): void {
  const st = m.st;
  let id = 'row-' + ++st.made;
  while (st.rows.some((row) => row.id === id)) id = 'row-' + ++st.made;
  st.edit = null;
  apply(m, addRow(st.rows, m.o.columns, id));
  drawBody(m);
  select(st, {
    r: Math.max(
      0,
      m.trs.findIndex((tr) => tr.dataset.id === id),
    ),
    c: 0,
  });
  paint(m);
  focusActive(m);
  reveal(m, st.active);
}
function act(m: Mount, name: string | undefined): void {
  if (name === 'copy') copyNow(m);
  if (!isEditable(m)) return;
  if (name === 'undo') travel(m, undo(m.st.history, m.st.rows));
  if (name === 'redo') travel(m, redo(m.st.history, m.st.rows));
  if (name === 'clear') clearNow(m);
  if (name === 'cut') {
    copyNow(m);
    clearNow(m);
  }
  if (name === 'paste') void readClipboard().then((text) => pasteNow(m.st.mount ?? m, text));
}
function sortBy(m: Mount, key: string | undefined): void {
  if (key === undefined) return;
  m.st.edit = null;
  m.st.sort = nextSort(m.st.sort, key);
  m.st.lastCheck = null;
  paintHead(m);
  redraw(m, false);
}
function setChecks(m: Mount, from: number, to: number, on: boolean): void {
  for (let r = Math.min(from, to); r <= Math.max(from, to); r++) {
    const row = rowAt(m, r);
    if (!row) continue;
    if (on) m.st.checked.add(row.id);
    else m.st.checked.delete(row.id);
  }
  paint(m);
  m.o.onSelectionChange?.(
    m.order.flatMap((_, r) => {
      const id = rowAt(m, r)?.id;
      return id !== undefined && m.st.checked.has(id) ? [id] : [];
    }),
  );
}
function checkAll(m: Mount): void {
  const ids = m.st.rows.map((row) => row.id);
  setChecks(m, 0, m.order.length - 1, checkState(ids, m.st.checked) !== 'all');
}
function checkRow(m: Mount, box: HTMLInputElement, run: boolean): void {
  const r = Number(box.dataset.r),
    last = m.st.lastCheck;
  setChecks(m, run && last !== null ? last : r, r, box.checked);
  m.st.lastCheck = r;
}
function checkRange(m: Mount): void {
  const range = rangeOf(m.st.anchor, m.st.head);
  let every = true;
  for (let r = range.top; r <= range.bottom; r++) every &&= m.st.checked.has(rowAt(m, r)?.id ?? '');
  setChecks(m, range.top, range.bottom, !every);
}
function open(m: Mount, r: number): void {
  const row = rowAt(m, r);
  if (!row || !m.o.onOpen) return;
  m.st.opened = { id: row.id, at: clock() };
  m.o.onOpen(row.id);
}

function pointOf(target: EventTarget | null): Point | null {
  const td = elementOf(target)?.closest<HTMLElement>('td.dt-cell');
  return td ? { r: Number(td.dataset.r), c: Number(td.dataset.c) } : null;
}
function onDown(m: Mount, ev: MouseEvent): void {
  const st = m.st,
    at = pointOf(ev.target);
  if (!at || ev.button !== 0 || elementOf(ev.target)?.closest('.dt-input, .dt-open')) return;
  ev.preventDefault();
  if (st.edit) endEdit(m, true, null, false);
  if (ev.shiftKey) st.head = at;
  else select(st, at);
  st.drag = true;
  st.moved = false;
  window.addEventListener(
    'mouseup',
    () => {
      st.drag = false;
    },
    { once: true },
  );
  paint(m);
  focusActive(m);
}
function onOver(m: Mount, ev: MouseEvent): void {
  const st = m.st,
    at = pointOf(ev.target);
  if (!st.drag) return;
  if (!(ev.buttons & 1)) {
    st.drag = false;
    return;
  }
  if (!at || same(at, st.head)) return;
  st.head = at;
  st.moved = true;
  paint(m);
}
function onClick(m: Mount, ev: MouseEvent): void {
  const target = elementOf(ev.target);
  if (!target) return;
  const tool = target.closest<HTMLElement>('.dt-tool'),
    sort = target.closest<HTMLElement>('.dt-sort'),
    option = target.closest<HTMLElement>('.dt-opt'),
    at = pointOf(target);
  if (tool) act(m, tool.dataset.act);
  else if (sort) sortBy(m, sort.dataset.key);
  else if (target.closest('.dt-add')) addNow(m);
  else if (target === m.all) checkAll(m);
  else if (target instanceof HTMLInputElement && target.classList.contains('dt-box')) checkRow(m, target, ev.shiftKey);
  else if (option) choose(m, Number(option.dataset.i), null);
  else if (
    at &&
    !m.st.moved &&
    ev.detail <= 1 &&
    !ev.shiftKey &&
    !ev.metaKey &&
    !ev.ctrlKey &&
    !target.closest('.dt-input, .dt-open')
  )
    open(m, at.r);
}
function onDouble(m: Mount, ev: MouseEvent): void {
  const at = pointOf(ev.target);
  if (!at || elementOf(ev.target)?.closest('.dt-input, .dt-open')) return;
  if (isEditable(m)) {
    select(m.st, at);
    paint(m);
    startEdit(m, null, true);
    return;
  }
  const id = rowAt(m, at.r)?.id,
    opened = m.st.opened;
  if (!(opened && opened.id === id && clock() - opened.at < REOPEN_MS)) open(m, at.r);
}
function moveTo(m: Mount, ev: KeyboardEvent, at: Point): void {
  ev.preventDefault();
  paint(m);
  focusActive(m);
  reveal(m, at);
}
function gridKey(m: Mount, ev: KeyboardEvent): void {
  const st = m.st,
    rowCount = m.order.length,
    colCount = m.o.columns.length,
    mod = ev.metaKey || ev.ctrlKey,
    key = ev.key,
    letter = key.toLowerCase(),
    move = MOVES[key];
  if (!rowCount || !colCount || ev.altKey) return;
  if (move || key === 'Home' || key === 'End') {
    const from = ev.shiftKey ? st.head : st.active,
      to = move
        ? step(from, move, rowCount, colCount, mod)
        : key === 'Home'
          ? { r: mod ? 0 : from.r, c: 0 }
          : { r: mod ? rowCount - 1 : from.r, c: colCount - 1 };
    if (ev.shiftKey) st.head = to;
    else select(st, to);
    moveTo(m, ev, to);
  } else if (key === 'Tab') {
    const to = tabStep(st.active, ev.shiftKey, rowCount, colCount);
    if (!to) return;
    select(st, to);
    moveTo(m, ev, to);
  } else if (mod && letter === 'a') {
    st.anchor = ORIGIN;
    st.head = { r: rowCount - 1, c: colCount - 1 };
    ev.preventDefault();
    paint(m);
  } else if (key === 'Escape') {
    if (same(st.anchor, st.head) && same(st.anchor, st.active)) return;
    select(st, st.active);
    ev.preventDefault();
    ev.stopPropagation();
    paint(m);
  } else if (mod && letter === 'c') {
    ev.preventDefault();
    copyNow(m);
  } else if (key === ' ' && (ev.shiftKey || !isEditable(m))) {
    ev.preventDefault();
    checkRange(m);
  } else if (key === 'Enter' && !isEditable(m)) {
    ev.preventDefault();
    open(m, st.active.r);
  } else if (isEditable(m)) changeKey(m, ev, mod, letter);
}
function changeKey(m: Mount, ev: KeyboardEvent, mod: boolean, letter: string): void {
  const key = ev.key;
  if (mod && (letter === 'z' || letter === 'y')) {
    ev.preventDefault();
    const forward = letter === 'y' || ev.shiftKey;
    travel(m, forward ? redo(m.st.history, m.st.rows) : undo(m.st.history, m.st.rows));
  } else if (mod && letter === 'x') {
    ev.preventDefault();
    copyNow(m);
    clearNow(m);
  } else if (mod) return;
  else if (key === 'Enter' || key === 'F2') {
    ev.preventDefault();
    startEdit(m, null, key === 'Enter');
  } else if (key === 'Delete' || key === 'Backspace') {
    ev.preventDefault();
    clearNow(m);
  } else if (key.length === 1 && startEdit(m, key, false)) ev.preventDefault();
}
function inputKey(m: Mount, ev: KeyboardEvent): void {
  const back = ev.shiftKey;
  if (ev.key === 'Enter') endEdit(m, true, back ? 'up' : 'down', true);
  else if (ev.key === 'Tab') endEdit(m, true, back ? 'left' : 'right', true);
  else if (ev.key === 'Escape') {
    ev.stopPropagation();
    endEdit(m, false, null, true);
  } else return;
  ev.preventDefault();
}
function pickKey(m: Mount, ev: KeyboardEvent): void {
  const edit = m.st.edit,
    options = edit ? picksOf(m.o.columns[edit.at.c]) : null,
    key = ev.key;
  if (!edit || !options) return;
  const count = options.length,
    typed =
      key.length === 1 && key !== ' ' ? options.findIndex((o) => o.toLowerCase().startsWith(key.toLowerCase())) : -1;
  if (key === 'Enter' || key === ' ') choose(m, edit.pick, null);
  else if (key === 'Tab') choose(m, edit.pick, ev.shiftKey ? 'left' : 'right');
  else if (key === 'Escape') {
    ev.stopPropagation();
    endEdit(m, false, null, true);
  } else {
    const to =
      key === 'ArrowDown'
        ? (edit.pick + 1) % count
        : key === 'ArrowUp'
          ? (edit.pick + count - 1) % count
          : key === 'Home'
            ? 0
            : key === 'End'
              ? count - 1
              : typed;
    if (to < 0) return;
    edit.pick = to;
    m.picker.querySelectorAll('.dt-opt').forEach((node, i) => node.setAttribute('aria-selected', String(i === to)));
  }
  ev.preventDefault();
}
function onKey(m: Mount, ev: KeyboardEvent): void {
  const target = elementOf(ev.target);
  if (!target) return;
  if (target.classList.contains('dt-input')) inputKey(m, ev);
  else if (target.classList.contains('dt-pick')) pickKey(m, ev);
  else if (target.classList.contains('dt-cell')) gridKey(m, ev);
}
function onPaste(m: Mount, ev: ClipboardEvent): void {
  const target = elementOf(ev.target);
  if (!isEditable(m) || !target || !target.closest('td.dt-cell') || target.closest('.dt-input')) return;
  ev.preventDefault();
  pasteNow(m, ev.clipboardData?.getData('text/plain') ?? '');
}
function onInput(m: Mount, ev: Event): void {
  if (m.st.edit && ev.target instanceof HTMLInputElement && ev.target.classList.contains('dt-input'))
    m.st.edit.draft = ev.target.value;
}
function onLeave(m: Mount, ev: FocusEvent): void {
  const target = elementOf(ev.target);
  if (m.drawing || m.st.mount !== m || !m.st.edit || !target) return;
  if (target.classList.contains('dt-input')) endEdit(m, true, null, false);
  else if (target.classList.contains('dt-pick')) endEdit(m, false, null, false);
}
function onScroll(m: Mount): void {
  if (m.st.mount !== m) return;
  m.st.left = m.scroll.scrollLeft;
  m.st.top = m.scroll.scrollTop;
  shade(m);
  placePicker(m);
}

export function dataTable(o: DataTableOptions): HTMLDivElement {
  const st = stateOf(o),
    m = build(o, st);
  st.mount = m;
  drawBody(m);
  paintHead(m);
  paint(m);
  m.root.addEventListener('mousedown', (ev) => onDown(m, ev));
  m.root.addEventListener('mouseover', (ev) => onOver(m, ev));
  m.root.addEventListener('click', (ev) => onClick(m, ev));
  m.root.addEventListener('dblclick', (ev) => onDouble(m, ev));
  m.root.addEventListener('keydown', (ev) => onKey(m, ev));
  m.root.addEventListener('paste', (ev) => onPaste(m, ev));
  m.root.addEventListener('input', (ev) => onInput(m, ev));
  m.root.addEventListener('focusout', (ev) => onLeave(m, ev));
  m.scroll.addEventListener('scroll', () => onScroll(m));
  queueMicrotask(() => settle(m));
  return m.root;
}
