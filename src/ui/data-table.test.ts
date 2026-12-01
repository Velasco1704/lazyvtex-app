import { describe, expect, it } from 'vitest';
import type { DataColumn, DataRow, History } from './data-table-model.js';
import {
  addRow,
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
  parseCell,
  pasteBlock,
  rangeOf,
  rangeSummary,
  redo,
  remember,
  setCell,
  sortOrder,
  step,
  tabStep,
  toTsv,
  undo,
} from './data-table-model.js';

const columns: DataColumn[] = [
  { key: 'tool', label: 'Tool', type: 'title' },
  { key: 'category', label: 'Category', type: 'tag', options: ['Design', 'Code', 'Docs'] },
  { key: 'site', label: 'Website', type: 'link' },
  { key: 'seats', label: 'Seats', type: 'number' },
  { key: 'owner', label: 'Owner', editable: false },
];
const rows: DataRow[] = [
  { id: 'a', values: { tool: 'Figma', category: 'Design', site: 'figma.com', seats: 12, owner: 'ana' } },
  { id: 'b', values: { tool: 'Zed', category: 'Code', site: 'https://zed.dev', seats: -4200, owner: 'leo' } },
  { id: 'c', values: { tool: 'notion', category: null, site: null, seats: null, owner: null } },
  { id: 'd', values: { tool: 'Arc 10', category: 'Docs', site: 'arc.net', seats: 12345679, owner: 'mar' } },
];
const plain = [0, 1, 2, 3];
const values = (list: readonly DataRow[], key: string): unknown[] => list.map((r) => r.values[key]);

describe('formatNumber', () => {
  it('groups the digits and writes a real minus sign', () => {
    expect(formatNumber(12345679)).toBe('12,345,679');
    expect(formatNumber(-4200)).toBe('−4,200');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(1000)).toBe('1,000');
  });
  it('keeps the decimals out of the grouping', () => {
    expect(formatNumber(1234.5678)).toBe('1,234.5678');
    expect(formatNumber(-0.25)).toBe('−0.25');
  });
  it('leaves what is not a plain number readable', () => {
    expect(formatNumber(1e21)).toBe('1e+21');
    expect(formatNumber(-1e-7)).toBe('−1e-7');
    expect(formatNumber(Number.NaN)).toBe('NaN');
    expect(formatNumber(Number.NEGATIVE_INFINITY)).toBe('−Infinity');
  });
});

describe('cellShown and cellText', () => {
  const seats = columns[3] as DataColumn;
  it('shows a number formatted and copies it as plain digits', () => {
    expect(cellShown(seats, -4200)).toBe('−4,200');
    expect(cellText(-4200)).toBe('-4200');
    expect(cellShown({ ...seats, format: (n) => n.toFixed(1) + ' %' }, 4)).toBe('4.0 %');
  });
  it('shows nothing for an empty cell and text for the rest', () => {
    expect([cellShown(seats, null), cellText(null)]).toEqual(['', '']);
    expect([cellShown(seats, 'many'), cellShown(columns[0] as DataColumn, true), cellText(false)]).toEqual([
      'many',
      'true',
      'false',
    ]);
  });
});

describe('nextSort', () => {
  it('cycles a column through ascending, descending and no sort', () => {
    const up = nextSort(null, 'seats');
    const down = nextSort(up, 'seats');
    expect([up, down, nextSort(down, 'seats')]).toEqual([
      { key: 'seats', dir: 'ascending' },
      { key: 'seats', dir: 'descending' },
      null,
    ]);
  });
  it('starts ascending on another column', () => {
    expect(nextSort({ key: 'seats', dir: 'descending' }, 'tool')).toEqual({ key: 'tool', dir: 'ascending' });
  });
});

describe('sortOrder', () => {
  it('keeps the given order without a sort or with an unknown column', () => {
    expect(sortOrder(rows, columns, null)).toEqual(plain);
    expect(sortOrder(rows, columns, { key: 'nope', dir: 'ascending' })).toEqual(plain);
  });
  it('sorts numbers as numbers, with the empty ones last in both directions', () => {
    expect(sortOrder(rows, columns, { key: 'seats', dir: 'ascending' })).toEqual([1, 0, 3, 2]);
    expect(sortOrder(rows, columns, { key: 'seats', dir: 'descending' })).toEqual([3, 0, 1, 2]);
  });
  it('sorts text without minding the case and reads the digits inside it', () => {
    const list: DataRow[] = ['v10', 'V2', 'alpha', ''].map((tool, i) => ({ id: String(i), values: { tool } }));
    expect(sortOrder(list, columns, { key: 'tool', dir: 'ascending' })).toEqual([2, 1, 0, 3]);
    expect(sortOrder(list, columns, { key: 'tool', dir: 'descending' })).toEqual([0, 1, 2, 3]);
  });
  it('leaves equal values in the order they came', () => {
    const list: DataRow[] = [3, 1, 3, 1].map((seats, i) => ({ id: String(i), values: { seats } }));
    expect(sortOrder(list, columns, { key: 'seats', dir: 'ascending' })).toEqual([1, 3, 0, 2]);
    expect(sortOrder(list, columns, { key: 'seats', dir: 'descending' })).toEqual([0, 2, 1, 3]);
  });
});

describe('ranges', () => {
  it('makes one rectangle from two corners in any order', () => {
    expect(rangeOf({ r: 3, c: 1 }, { r: 1, c: 4 })).toEqual({ top: 1, left: 1, bottom: 3, right: 4 });
    const range = rangeOf({ r: 1, c: 1 }, { r: 2, c: 2 });
    expect([inRange(range, 1, 1), inRange(range, 2, 2), inRange(range, 0, 1), inRange(range, 1, 3)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
  it('keeps a point inside the table', () => {
    expect(clampPoint({ r: 9, c: -2 }, 4, 5)).toEqual({ r: 3, c: 0 });
    expect(clampPoint({ r: 2, c: 2 }, 0, 0)).toEqual({ r: 0, c: 0 });
  });
});

describe('step and tabStep', () => {
  it('moves one cell and stops at the edges', () => {
    expect(step({ r: 1, c: 1 }, 'down', 4, 5, false)).toEqual({ r: 2, c: 1 });
    expect(step({ r: 0, c: 1 }, 'up', 4, 5, false)).toEqual({ r: 0, c: 1 });
    expect(step({ r: 1, c: 4 }, 'right', 4, 5, false)).toEqual({ r: 1, c: 4 });
    expect(step({ r: 1, c: 1 }, 'left', 4, 5, false)).toEqual({ r: 1, c: 0 });
  });
  it('jumps to the first or last row or column', () => {
    expect(step({ r: 1, c: 1 }, 'down', 4, 5, true)).toEqual({ r: 3, c: 1 });
    expect(step({ r: 1, c: 1 }, 'up', 4, 5, true)).toEqual({ r: 0, c: 1 });
    expect(step({ r: 1, c: 1 }, 'right', 4, 5, true)).toEqual({ r: 1, c: 4 });
    expect(step({ r: 1, c: 1 }, 'left', 4, 5, true)).toEqual({ r: 1, c: 0 });
  });
  it('walks the cells with Tab, wraps to the next row and leaves at both ends', () => {
    expect(tabStep({ r: 0, c: 3 }, false, 4, 5)).toEqual({ r: 0, c: 4 });
    expect(tabStep({ r: 0, c: 4 }, false, 4, 5)).toEqual({ r: 1, c: 0 });
    expect(tabStep({ r: 1, c: 0 }, true, 4, 5)).toEqual({ r: 0, c: 4 });
    expect(tabStep({ r: 3, c: 4 }, false, 4, 5)).toBeNull();
    expect(tabStep({ r: 0, c: 0 }, true, 4, 5)).toBeNull();
  });
});

describe('tab-separated text', () => {
  it('writes one line per row and one tab per column', () => {
    expect(
      toTsv([
        ['a', 'b'],
        ['c', ''],
      ]),
    ).toBe('a\tb\nc\t');
  });
  it('quotes a cell that holds a tab, a line break or a quote, as spreadsheets do', () => {
    expect(toTsv([['two\nlines', 'a\tb', 'say "hi"', 'plain']])).toBe('"two\nlines"\t"a\tb"\t"say ""hi"""\tplain');
  });
  it('reads back what it wrote', () => {
    const block = [
      ['two\nlines', 'a\tb', 'say "hi"'],
      ['', 'x', ''],
    ];
    expect(fromTsv(toTsv(block))).toEqual(block);
  });
  it('reads what Excel and Google Sheets put on the clipboard', () => {
    expect(fromTsv('a\tb\r\nc\td\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(fromTsv('one')).toEqual([['one']]);
    expect(fromTsv('')).toEqual([]);
    expect(fromTsv('a "quoted" word\tb')).toEqual([['a "quoted" word', 'b']]);
  });
  it('copies a range in the order shown, with numbers as plain digits', () => {
    const order = sortOrder(rows, columns, { key: 'seats', dir: 'descending' });
    expect(copyRange(rows, order, columns, { top: 0, left: 0, bottom: 2, right: 3 })).toBe(
      'Arc 10\tDocs\tarc.net\t12345679\nFigma\tDesign\tfigma.com\t12\nZed\tCode\thttps://zed.dev\t-4200',
    );
    expect(copyRange(rows, plain, columns, { top: 2, left: 1, bottom: 2, right: 1 })).toBe('');
  });
});

describe('parseCell', () => {
  const [tool, category, , seats] = columns as [DataColumn, DataColumn, DataColumn, DataColumn];
  it('reads a number however it was written, and refuses what is not one', () => {
    expect(parseCell(seats, '12,345,679', null)).toEqual({ ok: true, value: 12345679 });
    expect(parseCell(seats, ' −4,200 ', null)).toEqual({ ok: true, value: -4200 });
    expect(parseCell(seats, '0.5', null)).toEqual({ ok: true, value: 0.5 });
    expect(parseCell(seats, '', 3)).toEqual({ ok: true, value: null });
    expect(parseCell(seats, 'many', 3)).toEqual({ ok: false });
    expect(parseCell(seats, 'Infinity', 3)).toEqual({ ok: false });
  });
  it('takes a tag only from its options, whatever the case', () => {
    expect(parseCell(category, 'code', null)).toEqual({ ok: true, value: 'Code' });
    expect(parseCell(category, 'Sales', null)).toEqual({ ok: false });
    expect(parseCell(category, '', 'Code')).toEqual({ ok: true, value: null });
    expect(parseCell({ key: 'k', label: 'K', type: 'tag' }, 'Sales', null)).toEqual({ ok: true, value: 'Sales' });
  });
  it('keeps text as it is and a yes or no as a yes or no', () => {
    expect(parseCell(tool, ' Figma ', null)).toEqual({ ok: true, value: ' Figma ' });
    expect(parseCell(tool, '', 'x')).toEqual({ ok: true, value: null });
    expect(parseCell(tool, 'false', true)).toEqual({ ok: true, value: false });
    expect(parseCell(tool, 'maybe', true)).toEqual({ ok: true, value: 'maybe' });
  });
});

describe('changing cells', () => {
  it('sets one cell in the row shown there and leaves the rows it was given alone', () => {
    const order = [3, 2, 1, 0];
    const next = setCell(rows, order, columns, { r: 0, c: 3 }, '7');
    expect(values(next, 'seats')).toEqual([12, -4200, null, 7]);
    expect(values(rows, 'seats')).toEqual([12, -4200, null, 12345679]);
    expect(next[0]).toBe(rows[0]);
  });
  it('returns the same rows when nothing changes or the cell may not change', () => {
    expect(setCell(rows, plain, columns, { r: 0, c: 3 }, '12')).toBe(rows);
    expect(setCell(rows, plain, columns, { r: 0, c: 3 }, 'many')).toBe(rows);
    expect(setCell(rows, plain, columns, { r: 0, c: 4 }, 'eva')).toBe(rows);
    expect(setCell(rows, plain, columns, { r: 9, c: 0 }, 'x')).toBe(rows);
  });
  it('clears a range but not the columns that may not change', () => {
    const next = clearRange(rows, plain, columns, { top: 0, left: 3, bottom: 1, right: 4 });
    expect(values(next, 'seats')).toEqual([null, null, null, 12345679]);
    expect(values(next, 'owner')).toEqual(['ana', 'leo', null, 'mar']);
    expect(clearRange(rows, plain, columns, { top: 2, left: 1, bottom: 2, right: 3 })).toBe(rows);
  });
  it('pastes a block from the top left corner and says what it covered', () => {
    const pasted = pasteBlock(rows, plain, columns, { top: 1, left: 0, bottom: 1, right: 0 }, [
      ['Vim', 'docs', 'vim.org', '1,000', 'nobody'],
      ['Emacs', 'Sales', '', 'x', 'nobody'],
      ['Nano', 'Code', 'nano.org', '2', 'nobody'],
      ['Off the table', '', '', '', ''],
    ]);
    expect(pasted.range).toEqual({ top: 1, left: 0, bottom: 3, right: 4 });
    expect(pasted.rows.map((r) => r.values)).toEqual([
      rows[0]?.values,
      { tool: 'Vim', category: 'Docs', site: 'vim.org', seats: 1000, owner: 'leo' },
      { tool: 'Emacs', category: null, site: null, seats: null, owner: null },
      { tool: 'Nano', category: 'Code', site: 'nano.org', seats: 2, owner: 'mar' },
    ]);
  });
  it('fills the whole range with one copied cell', () => {
    const pasted = pasteBlock(rows, plain, columns, { top: 0, left: 3, bottom: 2, right: 3 }, [['5']]);
    expect(values(pasted.rows, 'seats')).toEqual([5, 5, 5, 12345679]);
    expect(pasted.range).toEqual({ top: 0, left: 3, bottom: 2, right: 3 });
  });
  it('pastes nothing from an empty clipboard', () => {
    const at = { top: 0, left: 0, bottom: 0, right: 0 };
    expect(pasteBlock(rows, plain, columns, at, [])).toEqual({ rows, range: at });
  });
  it('adds an empty row at the end', () => {
    const next = addRow(rows, columns, 'new');
    expect(next.length).toBe(5);
    expect(next[4]).toEqual({
      id: 'new',
      values: { tool: null, category: null, site: null, seats: null, owner: null },
    });
    expect(rows.length).toBe(4);
  });
});

describe('history', () => {
  const empty: History = { past: [], future: [] };
  const one = rows.slice(0, 1),
    two = rows.slice(0, 2),
    three = rows.slice(0, 3);
  it('goes back and forward through the changes', () => {
    const h1 = remember(empty, one),
      h2 = remember(h1, two);
    const back = undo(h2, three);
    expect(back?.rows).toBe(two);
    const again = back ? undo(back.history, back.rows) : null;
    expect(again?.rows).toBe(one);
    expect(again ? undo(again.history, again.rows) : 'x').toBeNull();
    const forward = again ? redo(again.history, again.rows) : null;
    expect(forward?.rows).toBe(two);
    const last = forward ? redo(forward.history, forward.rows) : null;
    expect(last?.rows).toBe(three);
    expect(last ? redo(last.history, last.rows) : 'x').toBeNull();
  });
  it('forgets what was undone once something new changes', () => {
    const back = undo(remember(empty, one), two);
    const moved = back ? remember(back.history, back.rows) : empty;
    expect(redo(moved, three)).toBeNull();
  });
  it('keeps the last hundred changes', () => {
    let h = empty;
    for (let i = 0; i < 130; i++) h = remember(h, [{ id: String(i), values: {} }]);
    expect(h.past.length).toBe(100);
    expect(h.past[0]?.[0]?.id).toBe('30');
  });
});

describe('checkState', () => {
  it('says whether none, some or all of the rows are checked', () => {
    const ids = ['a', 'b', 'c'];
    expect(checkState(ids, new Set())).toBe('none');
    expect(checkState(ids, new Set(['b']))).toBe('some');
    expect(checkState(ids, new Set(['a', 'b', 'c', 'gone']))).toBe('all');
    expect(checkState([], new Set(['a']))).toBe('none');
  });
});

describe('rangeSummary', () => {
  it('counts the cells and adds up the numbers when there are at least two', () => {
    expect(rangeSummary(rows, plain, columns, { top: 0, left: 3, bottom: 3, right: 3 })).toEqual({
      cells: 4,
      sum: 12345679 + 12 - 4200,
    });
    expect(rangeSummary(rows, plain, columns, { top: 0, left: 0, bottom: 1, right: 1 })).toEqual({
      cells: 4,
      sum: null,
    });
    expect(rangeSummary(rows, plain, columns, { top: 0, left: 3, bottom: 0, right: 3 })).toEqual({
      cells: 1,
      sum: null,
    });
  });
});

describe('linkHref', () => {
  it('opens web addresses and writes to mail addresses, and nothing else', () => {
    expect(linkHref('https://zed.dev/x?y=1')).toBe('https://zed.dev/x?y=1');
    expect(linkHref('HTTP://zed.dev')).toBe('HTTP://zed.dev');
    expect(linkHref('figma.com/files')).toBe('https://figma.com/files');
    expect(linkHref('ana@store.com')).toBe('mailto:ana@store.com');
    expect(linkHref('javascript:alert(1)')).toBeNull();
    expect(linkHref('file:///etc/passwd')).toBeNull();
    expect(linkHref('just words')).toBeNull();
    expect(linkHref('')).toBeNull();
  });
});
