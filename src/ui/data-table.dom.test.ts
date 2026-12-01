import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataColumn, DataRow, DataTableOptions } from './data-table.js';
import { dataTable, resetDataTables } from './data-table.js';
import { keepFocus } from './focus.js';

const columns: DataColumn[] = [
  { key: 'tool', label: 'Tool', icon: 'text', type: 'title', width: 200 },
  { key: 'category', label: 'Category', type: 'tag', options: ['Design', 'Code', 'Docs'] },
  { key: 'site', label: 'Website', type: 'link' },
  { key: 'seats', label: 'Seats', type: 'number' },
  { key: 'owner', label: 'Owner', editable: false },
];
const rows: DataRow[] = [
  {
    id: 'a',
    logo: 'data:image/png;base64,AA==',
    values: { tool: 'Figma', category: 'Design', site: 'figma.com', seats: 12, owner: 'ana' },
  },
  { id: 'b', values: { tool: 'Zed', category: 'Code', site: 'https://zed.dev', seats: -4200, owner: 'leo' } },
  { id: 'c', values: { tool: 'Notion', category: null, site: 'words only', seats: null, owner: null } },
  { id: 'd', values: { tool: 'Arc', category: 'Docs', site: 'arc.net', seats: 12345679, owner: 'mar' } },
];
const copied: string[] = [];
let clip = '';
const changes: (readonly DataRow[])[] = [];
const picked: string[][] = [];
const opened: string[] = [];

const show = (extra: Partial<DataTableOptions> = {}): HTMLDivElement => {
  const node = dataTable({
    id: 'stack',
    title: 'Design Stack',
    icon: 'table',
    columns,
    rows,
    tagTones: { Design: 'violet', Code: 'blue' },
    onRowsChange: (next) => changes.push(next),
    onSelectionChange: (ids) => picked.push(ids),
    ...extra,
  });
  document.body.replaceChildren(node);
  return node;
};
const readOnly = (): HTMLDivElement => show({ editable: false, onOpen: (id) => opened.push(id) });
const all = <E extends Element = HTMLElement>(sel: string): E[] => [...document.querySelectorAll<E>(sel)];
const one = <E extends Element = HTMLElement>(sel: string): E => {
  const found = document.querySelector<E>(sel);
  if (!found) throw new Error('Nothing matches ' + sel);
  return found;
};
const cell = (r: number, c: number): HTMLElement => one('td.dt-cell[data-r="' + r + '"][data-c="' + c + '"]');
const at = (node: Element | null): string =>
  node instanceof HTMLElement && node.dataset.r !== undefined ? node.dataset.r + ':' + node.dataset.c : 'none';
const active = (): string => at(document.querySelector('td.dt-act'));
const focused = (): string => at(document.activeElement);
const chosen = (): string[] => all('td.dt-cell[aria-selected="true"]').map(at);
const column = (c: number): string[] => all('td.dt-cell[data-c="' + c + '"]').map((td) => td.textContent ?? '');
const press = (key: string, init: KeyboardEventInit = {}): boolean => {
  const target = document.activeElement ?? document.body;
  return target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
};
const mouse = (node: EventTarget, type: string, init: MouseEventInit = {}): boolean =>
  node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
const click = (r: number, c: number, init: MouseEventInit = {}): void => {
  mouse(cell(r, c), 'mousedown', init);
  mouse(window, 'mouseup');
};
const paste = (text: string): void => {
  const ev = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'clipboardData', { value: { getData: () => text } });
  (document.activeElement ?? document.body).dispatchEvent(ev);
};
const type = (text: string): void => {
  const input = one<HTMLInputElement>('input.dt-input');
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const sortButton = (label: string): HTMLButtonElement => {
  const found = all<HTMLButtonElement>('button.dt-sort').find((b) => b.textContent === label);
  if (!found) throw new Error('No header ' + label);
  return found;
};
const tool = (name: string): HTMLButtonElement => one<HTMLButtonElement>('button.dt-tool[data-act="' + name + '"]');
const lastChange = (key: string): unknown[] => (changes.at(-1) ?? []).map((r) => r.values[key]);

beforeEach(() => {
  resetDataTables();
  copied.length = 0;
  changes.length = 0;
  picked.length = 0;
  opened.length = 0;
  clip = '';
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text);
      },
      readText: async () => clip,
    },
  });
  document.body.replaceChildren();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('dataTable: what is drawn', () => {
  it('is a tray with a title and an icon around a grid readers can follow', () => {
    const root = show({ className: 'mine' });
    expect(root.className).toBe('dt mine');
    expect(one('.dt-top .dt-title').textContent).toBe('Design Stack');
    expect(all('.dt-top .dt-icon svg').length).toBe(1);
    const grid = one('table.dt-grid');
    expect(
      ['role', 'aria-label', 'aria-rowcount', 'aria-colcount', 'aria-multiselectable', 'aria-readonly'].map((n) =>
        grid.getAttribute(n),
      ),
    ).toEqual(['grid', 'Design Stack', '5', '6', 'true', null]);
    expect(all('tr').map((tr) => [tr.getAttribute('role'), tr.getAttribute('aria-rowindex')])).toEqual([
      ['row', '1'],
      ['row', '2'],
      ['row', '3'],
      ['row', '4'],
      ['row', '5'],
    ]);
    expect(all('thead th').map((th) => [th.getAttribute('role'), th.getAttribute('aria-colindex')])).toEqual([
      ['columnheader', '1'],
      ['columnheader', '2'],
      ['columnheader', '3'],
      ['columnheader', '4'],
      ['columnheader', '5'],
      ['columnheader', '6'],
    ]);
    expect(all('tbody td').every((td) => td.getAttribute('role') === 'gridcell')).toBe(true);
    expect(all('tbody td').length).toBe(24);
    expect(cell(2, 3).getAttribute('aria-colindex')).toBe('5');
    expect(all('td.dt-cell[tabindex="0"]').map(at)).toEqual(['0:0']);
    expect(all('td.dt-cell[tabindex="-1"]').length).toBe(19);
    expect(one('.dt-scroll').getAttribute('data-scroll')).toBe('dt:stack');
  });
  it('draws each kind of column its own way', () => {
    show();
    expect(all('thead th').map((th) => th.className)).toEqual([
      'dt-check',
      'dt-head dt-t-title dt-c0',
      'dt-head dt-t-tag',
      'dt-head dt-t-link',
      'dt-head dt-t-number',
      'dt-head dt-t-text',
    ]);
    expect(all('button.dt-sort').map((b) => [b.textContent, b.querySelectorAll('.dt-colicon').length])).toEqual([
      ['Tool', 1],
      ['Category', 0],
      ['Website', 0],
      ['Seats', 0],
      ['Owner', 0],
    ]);
    expect(all('col').map((c) => c.style.width)).toEqual(['36px', '200px', '130px', '220px', '110px', '']);
    expect(cell(0, 0).className).toBe('dt-cell dt-t-title dt-c0 dt-act');
    expect(one<HTMLImageElement>('td.dt-cell[data-r="0"] img.dt-logo').alt).toBe('');
    expect(all('td.dt-cell[data-c="1"] .dt-tag').map((t) => [t.textContent, t.getAttribute('data-tone')])).toEqual([
      ['Design', 'violet'],
      ['Code', 'blue'],
      ['Docs', 'gray'],
    ]);
    expect(
      all<HTMLAnchorElement>('a.dt-open').map((a) => [
        a.getAttribute('href'),
        a.target,
        a.rel,
        a.getAttribute('aria-label'),
        a.tabIndex,
      ]),
    ).toEqual([
      ['https://figma.com', '_blank', 'noopener', 'Open figma.com', -1],
      ['https://zed.dev', '_blank', 'noopener', 'Open https://zed.dev', -1],
      ['https://arc.net', '_blank', 'noopener', 'Open arc.net', -1],
    ]);
    expect(column(3)).toEqual(['12', '−4,200', '', '12,345,679']);
    expect(one('.dt-note').textContent).toBe('4 rows');
  });
  it('says so when there is no row', () => {
    show({ rows: [] });
    expect(one('table.dt-grid').getAttribute('aria-rowcount')).toBe('1');
    expect(all('tbody td').map((td) => [td.getAttribute('role'), td.getAttribute('colspan'), td.textContent])).toEqual([
      ['gridcell', '6', 'No rows'],
    ]);
    expect(press('ArrowDown')).toBe(true);
  });
});

describe('dataTable: sorting', () => {
  it('cycles the direction from the header, says it, and keeps the header where it was', () => {
    show();
    const seats = sortButton('Seats');
    const sorts = (): (string | null)[] => all('thead th.dt-head').map((th) => th.getAttribute('aria-sort'));
    expect(sorts()).toEqual(['none', 'none', 'none', 'none', 'none']);
    seats.click();
    expect(sorts()).toEqual(['none', 'none', 'none', 'ascending', 'none']);
    expect(column(0)).toEqual(['Zed', 'Figma', 'Arc', 'Notion']);
    seats.click();
    expect(sorts()[3]).toBe('descending');
    expect(column(0)).toEqual(['Arc', 'Figma', 'Zed', 'Notion']);
    sortButton('Tool').click();
    expect(sorts()).toEqual(['ascending', 'none', 'none', 'none', 'none']);
    expect(column(0)).toEqual(['Arc', 'Figma', 'Notion', 'Zed']);
    sortButton('Tool').click();
    sortButton('Tool').click();
    expect(sorts()[0]).toBe('none');
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', 'Arc']);
    expect(sortButton('Seats')).toBe(seats);
    expect(seats.querySelectorAll('.dt-arrow svg').length).toBe(1);
    expect(changes).toEqual([]);
  });
});

describe('dataTable: checked rows', () => {
  const header = (): HTMLInputElement => one<HTMLInputElement>('thead input[type="checkbox"]');
  const boxes = (): HTMLInputElement[] => all<HTMLInputElement>('tbody input[type="checkbox"]');
  const look = (): unknown[] => [header().checked, header().indeterminate, header().getAttribute('aria-checked')];
  it('labels every checkbox and mixes the header one when only some rows are checked', () => {
    show();
    expect(header().getAttribute('aria-label')).toBe('Select all rows');
    expect(boxes().map((b) => [b.getAttribute('aria-label'), b.tabIndex])).toEqual([
      ['Select row Figma', -1],
      ['Select row Zed', -1],
      ['Select row Notion', -1],
      ['Select row Arc', -1],
    ]);
    expect(look()).toEqual([false, false, null]);
    boxes()[1]?.click();
    expect(picked).toEqual([['b']]);
    expect(look()).toEqual([false, true, 'mixed']);
    expect(all('tr.dt-picked').map((tr) => tr.getAttribute('data-id'))).toEqual(['b']);
    expect(one('.dt-note').textContent).toBe('4 rows · 1 checked');
    header().click();
    expect(picked.at(-1)).toEqual(['a', 'b', 'c', 'd']);
    expect(look()).toEqual([true, false, null]);
    expect(boxes().every((b) => b.checked)).toBe(true);
    header().click();
    expect(picked.at(-1)).toEqual([]);
    expect(look()).toEqual([false, false, null]);
  });
  it('checks a run of rows with Shift, and the rows of the range with the space bar', () => {
    readOnly();
    boxes()[0]?.click();
    mouse(boxes()[2] as HTMLInputElement, 'click', { shiftKey: true });
    expect(picked.at(-1)).toEqual(['a', 'b', 'c']);
    click(1, 1);
    click(3, 2, { shiftKey: true });
    press(' ');
    expect(picked.at(-1)).toEqual(['a', 'b', 'c', 'd']);
    press(' ', { shiftKey: true });
    expect(picked.at(-1)).toEqual(['a']);
  });
  it('reports the checked rows in the order shown', () => {
    show();
    sortButton('Tool').click();
    header().click();
    expect(picked.at(-1)).toEqual(['d', 'a', 'c', 'b']);
  });
});

describe('dataTable: the active cell and the range', () => {
  it('selects with a click, a drag and Shift with a click', () => {
    show();
    click(1, 1);
    expect([active(), focused(), chosen()]).toEqual(['1:1', '1:1', ['1:1']]);
    mouse(cell(0, 1), 'mousedown');
    mouse(cell(1, 2), 'mouseover', { buttons: 1 });
    mouse(cell(2, 3), 'mouseover', { buttons: 1 });
    expect(chosen()).toEqual(['0:1', '0:2', '0:3', '1:1', '1:2', '1:3', '2:1', '2:2', '2:3']);
    mouse(window, 'mouseup');
    mouse(cell(3, 4), 'mouseover', { buttons: 0 });
    expect([active(), chosen().length]).toEqual(['0:1', 9]);
    click(1, 0, { shiftKey: true });
    expect([active(), chosen()]).toEqual(['0:1', ['0:0', '0:1', '1:0', '1:1']]);
    expect(one('.dt-note').textContent).toBe('4 rows · 4 cells');
  });
  it('draws the range as one rectangle: only its outer cells carry an edge', () => {
    show();
    mouse(cell(1, 1), 'mousedown');
    mouse(cell(3, 3), 'mouseover', { buttons: 1 });
    mouse(window, 'mouseup');
    const edges = (r: number, c: number): string =>
      ['dt-et', 'dt-er', 'dt-eb', 'dt-el'].filter((name) => cell(r, c).classList.contains(name)).join(' ');
    expect([edges(1, 1), edges(1, 2), edges(1, 3)]).toEqual(['dt-et dt-el', 'dt-et', 'dt-et dt-er']);
    expect([edges(2, 1), edges(2, 2), edges(2, 3)]).toEqual(['dt-el', '', 'dt-er']);
    expect([edges(3, 1), edges(3, 2), edges(3, 3)]).toEqual(['dt-eb dt-el', 'dt-eb', 'dt-er dt-eb']);
    expect(edges(0, 1)).toBe('');
    click(2, 2);
    expect([edges(2, 2), cell(2, 2).classList.contains('dt-act')]).toEqual(['', true]);
    expect(one('.dt-note').textContent).toBe('4 rows');
  });
  it('moves with the arrows, grows with Shift and jumps with the command or control key', () => {
    show();
    click(1, 1);
    press('ArrowDown');
    press('ArrowRight');
    expect([active(), focused(), chosen()]).toEqual(['2:2', '2:2', ['2:2']]);
    press('ArrowUp', { shiftKey: true });
    press('ArrowRight', { shiftKey: true });
    expect([active(), focused(), chosen()]).toEqual(['2:2', '2:2', ['1:2', '1:3', '2:2', '2:3']]);
    press('ArrowLeft');
    expect([active(), chosen()]).toEqual(['2:1', ['2:1']]);
    press('ArrowDown', { metaKey: true });
    expect(active()).toBe('3:1');
    press('ArrowRight', { ctrlKey: true });
    expect(active()).toBe('3:4');
    press('ArrowUp', { metaKey: true });
    press('ArrowLeft', { metaKey: true });
    expect(active()).toBe('0:0');
    press('ArrowDown', { metaKey: true, shiftKey: true });
    expect(chosen()).toEqual(['0:0', '1:0', '2:0', '3:0']);
    press('End');
    expect(active()).toBe('0:4');
    press('Home');
    expect(active()).toBe('0:0');
    expect(all('td.dt-cell[tabindex="0"]').map(at)).toEqual(['0:0']);
  });
  it('walks the cells with Tab and lets the focus leave at both ends', () => {
    show();
    click(0, 3);
    expect(press('Tab')).toBe(false);
    expect(press('Tab')).toBe(false);
    expect(active()).toBe('1:0');
    expect(press('Tab', { shiftKey: true })).toBe(false);
    expect(active()).toBe('0:4');
    click(3, 4);
    expect(press('Tab')).toBe(true);
    expect(active()).toBe('3:4');
    click(0, 0);
    expect(press('Tab', { shiftKey: true })).toBe(true);
    expect(active()).toBe('0:0');
  });
  it('selects every cell and collapses the range with Escape', () => {
    show();
    click(2, 2);
    expect(press('a', { metaKey: true })).toBe(false);
    expect([chosen().length, active(), focused()]).toEqual([20, '2:2', '2:2']);
    expect(one('.dt-note').textContent).toBe('4 rows · 20 cells · Sum 12,341,491');
    expect(press('Escape')).toBe(false);
    expect(chosen()).toEqual(['2:2']);
    expect(press('Escape')).toBe(true);
  });
  it('copies the range as tab-separated text, from the keyboard and from the tray', () => {
    show();
    click(0, 0);
    click(1, 3, { shiftKey: true });
    expect(press('c', { metaKey: true })).toBe(false);
    expect(copied).toEqual(['Figma\tDesign\tfigma.com\t12\nZed\tCode\thttps://zed.dev\t-4200']);
    click(3, 0);
    press('c', { ctrlKey: true });
    tool('copy').click();
    expect(copied.slice(1)).toEqual(['Arc', 'Arc']);
    expect(tool('copy').getAttribute('aria-label')).toBe('Copy the selected cells');
  });
});

describe('dataTable: a render rebuilds it', () => {
  it('keeps the sort, the checked rows, the active cell, the range and the focus', () => {
    show();
    sortButton('Seats').click();
    all<HTMLInputElement>('tbody input[type="checkbox"]')[0]?.click();
    click(1, 1);
    press('ArrowDown', { shiftKey: true });
    const before = cell(1, 1);
    keepFocus(() => show());
    expect(cell(1, 1)).not.toBe(before);
    expect(all('thead th.dt-head').map((th) => th.getAttribute('aria-sort'))[3]).toBe('ascending');
    expect(column(0)).toEqual(['Zed', 'Figma', 'Arc', 'Notion']);
    expect(all('tr.dt-picked').map((tr) => tr.getAttribute('data-id'))).toEqual(['b']);
    expect([active(), focused(), chosen()]).toEqual(['1:1', '1:1', ['1:1', '2:1']]);
    expect(document.activeElement?.getAttribute('data-fid')).toBe('dt:stack:cell');
    press('ArrowRight');
    expect(active()).toBe('1:2');
  });
  it('keeps the cell being edited, what was typed in it and the changes that can be undone', () => {
    show();
    click(0, 0);
    press('Enter');
    type('Fig');
    keepFocus(() => show());
    const input = one<HTMLInputElement>('input.dt-input');
    expect([input.value, document.activeElement === input, input.getAttribute('data-fid')]).toEqual([
      'Fig',
      true,
      'dt:stack:edit',
    ]);
    press('Enter');
    expect(lastChange('tool')).toEqual(['Fig', 'Zed', 'Notion', 'Arc']);
    keepFocus(() => show());
    expect(column(0)).toEqual(['Fig', 'Zed', 'Notion', 'Arc']);
    press('z', { metaKey: true });
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', 'Arc']);
  });
  it('takes new rows from the caller, keeps a table for each id and stays inside the new size', () => {
    show();
    click(3, 4);
    show({ rows: rows.slice(0, 2) });
    expect([active(), column(0)]).toEqual(['1:4', ['Figma', 'Zed']]);
    show({ id: 'other' });
    expect(active()).toBe('0:0');
  });
});

describe('dataTable: editing', () => {
  it('edits with Enter, saves with Enter and moves down', () => {
    show();
    click(0, 0);
    expect(press('Enter')).toBe(false);
    const input = one<HTMLInputElement>('input.dt-input');
    expect([input.value, document.activeElement === input, input.getAttribute('aria-label')]).toEqual([
      'Figma',
      true,
      'Edit Tool',
    ]);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 5]);
    expect(cell(0, 0).classList.contains('dt-editing')).toBe(true);
    expect(cell(0, 0).querySelector('.dt-in')?.textContent).toBe('Figma');
    type('Sketch');
    press('Enter');
    expect(all('input.dt-input')).toEqual([]);
    expect(lastChange('tool')).toEqual(['Sketch', 'Zed', 'Notion', 'Arc']);
    expect([column(0)[0], active(), focused()]).toEqual(['Sketch', '1:0', '1:0']);
    expect(rows[0]?.values.tool).toBe('Figma');
  });
  it('starts with the typed character, edits at the end with F2 and cancels with Escape', () => {
    show();
    click(1, 0);
    expect(press('x')).toBe(false);
    expect(one<HTMLInputElement>('input.dt-input').value).toBe('x');
    expect(press('Escape')).toBe(false);
    expect([all('input.dt-input').length, column(0)[1], focused(), changes.length]).toEqual([0, 'Zed', '1:0', 0]);
    press('F2');
    const input = one<HTMLInputElement>('input.dt-input');
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['Zed', 3, 3]);
    type('Zed 2');
    press('Tab');
    expect([column(0)[1], active()]).toEqual(['Zed 2', '1:1']);
  });
  it('edits with a double click and saves when the focus leaves', () => {
    show();
    mouse(cell(2, 3), 'dblclick');
    type('1,500');
    click(0, 0);
    expect([column(3)[2], lastChange('seats'), active()]).toEqual(['1,500', [12, -4200, 1500, 12345679], '0:0']);
    mouse(cell(2, 3), 'dblclick');
    type('not a number');
    one('input.dt-input').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect([all('input.dt-input').length, column(3)[2], changes.length]).toEqual([0, '1,500', 1]);
  });
  it('picks a tag from its options', () => {
    show();
    click(2, 1);
    press('Enter');
    const list = one('.dt-pick');
    expect([list.getAttribute('role'), list.getAttribute('aria-label'), document.activeElement === list]).toEqual([
      'listbox',
      'Category',
      true,
    ]);
    const options = (): (string | null)[][] =>
      all('.dt-opt').map((o) => [o.getAttribute('role'), o.textContent, o.getAttribute('aria-selected')]);
    expect(options()).toEqual([
      ['option', 'Design', 'true'],
      ['option', 'Code', 'false'],
      ['option', 'Docs', 'false'],
    ]);
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowUp');
    expect(options().map((o) => o[2])).toEqual(['false', 'false', 'true']);
    press('Enter');
    expect([all('.dt-pick').length, lastChange('category'), focused()]).toEqual([
      0,
      ['Design', 'Code', 'Docs', 'Docs'],
      '2:1',
    ]);
    press('Enter');
    all('.dt-opt')[1]?.click();
    expect(lastChange('category')).toEqual(['Design', 'Code', 'Code', 'Docs']);
    press('Enter');
    press('Escape');
    expect([all('.dt-pick').length, changes.length]).toEqual([0, 2]);
  });
  it('leaves a column that may not change alone', () => {
    show();
    click(0, 4);
    press('Enter');
    press('x');
    press('Delete');
    expect([all('input.dt-input').length, changes.length, cell(0, 4).getAttribute('aria-readonly')]).toEqual([
      0,
      0,
      'true',
    ]);
  });
  it('clears, cuts and pastes a block, and undoes and redoes each step', () => {
    show();
    click(0, 3);
    click(1, 3, { shiftKey: true });
    press('Delete');
    expect(lastChange('seats')).toEqual([null, null, null, 12345679]);
    click(3, 0);
    click(3, 3, { shiftKey: true });
    expect(press('x', { metaKey: true })).toBe(false);
    expect(copied).toEqual(['Arc\tDocs\tarc.net\t12345679']);
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', '']);
    click(1, 0);
    paste('Vim\tdocs\tvim.org\t1,000\nNano\tCode\tnano.org\t2\n');
    expect(column(0)).toEqual(['Figma', 'Vim', 'Nano', '']);
    expect(column(3)).toEqual(['', '1,000', '2', '']);
    expect([active(), chosen().length]).toEqual(['1:0', 8]);
    expect(changes.length).toBe(3);
    press('z', { metaKey: true });
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', '']);
    press('z', { ctrlKey: true });
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', 'Arc']);
    press('z', { metaKey: true, shiftKey: true });
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', '']);
    expect(changes.length).toBe(6);
    expect([tool('undo').disabled, tool('redo').disabled]).toEqual([false, false]);
    tool('redo').click();
    expect([column(0), tool('redo').disabled]).toEqual([['Figma', 'Vim', 'Nano', ''], true]);
    tool('undo').click();
    tool('undo').click();
    tool('undo').click();
    expect([column(3), tool('undo').disabled]).toEqual([['12', '−4,200', '', '12,345,679'], true]);
  });
  it('cuts, pastes and clears from the tray too', async () => {
    show();
    click(0, 0);
    tool('cut').click();
    expect([copied, column(0)[0]]).toEqual([['Figma'], '']);
    clip = 'Linear';
    click(2, 0);
    tool('paste').click();
    await vi.waitFor(() => expect(column(0)).toEqual(['', 'Zed', 'Linear', 'Arc']));
    tool('clear').click();
    expect(column(0)).toEqual(['', 'Zed', '', 'Arc']);
    expect(all('button.dt-tool').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Undo',
      'Redo',
      'Cut the selected cells',
      'Copy the selected cells',
      'Paste',
      'Clear the selected cells',
    ]);
  });
  it('adds a row at the end and goes to it', () => {
    show();
    const add = one<HTMLButtonElement>('button.dt-add');
    expect(add.textContent).toBe('Add row');
    add.click();
    expect(changes.at(-1)?.length).toBe(5);
    expect(changes.at(-1)?.[4]).toEqual({
      id: 'row-1',
      values: { tool: null, category: null, site: null, seats: null, owner: null },
    });
    expect([one('table.dt-grid').getAttribute('aria-rowcount'), active(), focused()]).toEqual(['6', '4:0', '4:0']);
    press('z', { metaKey: true });
    expect(all('tbody tr').length).toBe(4);
  });
});

describe('dataTable: read only', () => {
  it('keeps selection, copy and sort, and changes nothing', () => {
    readOnly();
    expect(one('table.dt-grid').getAttribute('aria-readonly')).toBe('true');
    expect(all('button.dt-add')).toEqual([]);
    expect(all('button.dt-tool').map((b) => b.getAttribute('data-act'))).toEqual(['copy']);
    click(0, 0);
    click(1, 1, { shiftKey: true });
    press('x');
    press('F2');
    press('Delete');
    press('Backspace');
    press('x', { metaKey: true });
    press('z', { metaKey: true });
    paste('Vim\tCode');
    mouse(cell(1, 0), 'dblclick');
    expect([all('input.dt-input, .dt-pick').length, changes.length, copied.length]).toEqual([0, 0, 0]);
    expect(column(0)).toEqual(['Figma', 'Zed', 'Notion', 'Arc']);
    click(0, 0);
    click(1, 1, { shiftKey: true });
    press('c', { metaKey: true });
    expect(copied).toEqual(['Figma\tDesign\nZed\tCode']);
    sortButton('Tool').click();
    expect(column(0)).toEqual(['Arc', 'Figma', 'Notion', 'Zed']);
  });
  it('opens a row with Enter, a click or a double click, and not while a range is being made', () => {
    readOnly();
    click(1, 2);
    expect(press('Enter')).toBe(false);
    expect(opened).toEqual(['b']);
    mouse(cell(2, 0), 'click', { detail: 1 });
    expect(opened).toEqual(['b', 'c']);
    mouse(cell(2, 0), 'click', { detail: 2 });
    mouse(cell(2, 0), 'dblclick', { detail: 2 });
    expect(opened).toEqual(['b', 'c']);
    mouse(cell(3, 0), 'dblclick', { detail: 2 });
    expect(opened).toEqual(['b', 'c', 'd']);
    mouse(cell(0, 0), 'click', { detail: 1, shiftKey: true });
    mouse(cell(0, 0), 'click', { detail: 1, metaKey: true });
    mouse(cell(0, 0), 'mousedown');
    mouse(cell(0, 1), 'mouseover', { buttons: 1 });
    mouse(cell(0, 0), 'mouseover', { buttons: 1 });
    mouse(window, 'mouseup');
    mouse(cell(0, 0), 'click', { detail: 1 });
    one('a.dt-open').addEventListener('click', (ev) => ev.preventDefault());
    mouse(one('a.dt-open'), 'click', { detail: 1 });
    mouse(one('tbody input[type="checkbox"]'), 'click', { detail: 1 });
    expect(opened).toEqual(['b', 'c', 'd']);
  });
  it('marks the row the caller says is open', () => {
    readOnly();
    expect(all('tr[aria-current]')).toEqual([]);
    show({ editable: false, current: 'c' });
    expect(all('tr[aria-current="true"]').map((tr) => tr.getAttribute('data-id'))).toEqual(['c']);
  });
});
