import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../../../app/modal.js';
import { setRender } from '../../../app/scheduler.js';
import type { Env, MdEntityState } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { setDesktop } from '../../../platform/desktop.js';
import { fakeDesktop } from '../../../platform/fake-desktop.js';
import { bindHost } from '../../../platform/host.js';
import type { HttpRequest } from '../../../platform/http.js';
import { setHttpTransport } from '../../../platform/http.js';
import { resetDataTables } from '../../../ui/data-table.js';
import { keepFocus } from '../../../ui/focus.js';
import { mdDocStart } from '../documents.js';
import { mdEnt, mdState } from '../state.js';
import { mdDocsView } from './documents.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const sent: HttpRequest[] = [];
let es: MdEntityState;
const show = (): void => document.body.replaceChildren(mdDocsView(env, 'reviews', es));
const all = <E extends Element = HTMLElement>(sel: string): E[] => [...document.querySelectorAll<E>(sel)];
const one = <E extends Element = HTMLElement>(sel: string): E => {
  const found = document.querySelector<E>(sel);
  if (!found) throw new Error('Nothing matches ' + sel);
  return found;
};
const cell = (r: number, c: number): HTMLElement => one('td.dt-cell[data-r="' + r + '"][data-c="' + c + '"]');
const mouse = (node: EventTarget, type: string, init: MouseEventInit = {}): boolean =>
  node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
const press = (key: string, init: KeyboardEventInit = {}): boolean =>
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );
const asked = (): string[] => sent.map((r) => r.method + ' ' + r.url.split('?')[0]?.split('/api/dataentities')[1]);
const column = (c: number): string[] => all('td.dt-cell[data-c="' + c + '"]').map((td) => td.textContent ?? '');

beforeEach(() => {
  sent.length = 0;
  resetDataTables();
  S.rt = {};
  S.modal = null;
  S.platform = 'darwin';
  S.tab = 'masterdata';
  S.config.envs = [env];
  S.config.selected = env.id;
  bindHost(S, rt);
  setDesktop(fakeDesktop());
  setRender(() => {});
  setModalRenderer(() => {});
  setHttpTransport(async (req) => {
    sent.push(req);
    return { ok: false, status: 0, time: 0, headers: {}, body: '', error: 'No network in tests' };
  });
  rt(env).session = { account: 'acme', token: 'fake.token.value' };
  es = mdEnt(mdState(env), 'reviews');
  es.schemas = [
    {
      name: 'v1',
      schema: {
        properties: {
          rating: { type: 'integer' },
          approved: { type: 'boolean' },
          site: { type: 'string', format: 'uri' },
          text: { type: 'string' },
        },
      },
    },
  ];
  es.schema = 'v1';
  es.res = {
    rows: [
      { id: '1', rating: 5, approved: true, site: 'https://store.com/a', text: 'fine' },
      { id: '2', rating: -1200, approved: false, site: null, text: null },
      { rating: 2 },
    ],
    from: 0,
    total: 3,
    time: 0.012,
  };
  document.body.replaceChildren();
});
afterEach(() => {
  setHttpTransport(null);
  setDesktop(null);
});

describe('mdDocsView: the documents as a grid', () => {
  it('shows the fields as typed columns of a grid nobody can edit in place', () => {
    show();
    const grid = one('table.dt-grid');
    expect([grid.getAttribute('role'), grid.getAttribute('aria-label'), grid.getAttribute('aria-readonly')]).toEqual([
      'grid',
      'Documents',
      'true',
    ]);
    expect(all('thead th.dt-head').map((th) => [th.textContent, th.className])).toEqual([
      ['id', 'dt-head dt-t-title dt-c0'],
      ['rating', 'dt-head dt-t-number'],
      ['approved', 'dt-head dt-t-tag'],
      ['site', 'dt-head dt-t-link'],
      ['text', 'dt-head dt-t-text'],
    ]);
    expect(
      all('tbody tr.dt-row').map((tr) =>
        all('td.dt-cell')
          .filter((td) => tr.contains(td))
          .map((td) => td.textContent),
      ),
    ).toEqual([
      ['1', '5', 'true', 'https://store.com/a', 'fine'],
      ['2', '−1,200', 'false', '', ''],
      ['', '2', '', '', ''],
    ]);
    expect(all('.dt-tag').map((t) => [t.textContent, t.getAttribute('data-tone')])).toEqual([
      ['true', 'green'],
      ['false', 'gray'],
    ]);
    expect(all('button.dt-add, input.dt-input').length).toBe(0);
    expect(all('button.dt-tool').map((b) => b.getAttribute('data-act'))).toEqual(['copy']);
    expect(one('.mdtablewrap + .row .grow').textContent).toBe('1–3 of 3 · 12 ms');
    expect(all('.mdquery input').map((x) => x.getAttribute('data-fid'))).toEqual(['mdwhere', 'mdfields', 'mdsort']);
    expect(sent).toEqual([]);
  });
  it('opens a document with a click, as before, and with Enter or a double click', async () => {
    show();
    mouse(cell(0, 1), 'click', { detail: 1 });
    expect([es.doc?.id, es.doc?.busy]).toEqual(['1', true]);
    await vi.waitFor(() => expect(asked()).toEqual(['GET /reviews/documents/1']));
    mouse(cell(1, 0), 'mousedown');
    mouse(window, 'mouseup');
    expect(press('Enter')).toBe(false);
    expect(es.doc?.id).toBe('2');
    await vi.waitFor(() => expect(asked()).toEqual(['GET /reviews/documents/1', 'GET /reviews/documents/2']));
    mouse(cell(0, 2), 'dblclick', { detail: 2 });
    expect(es.doc?.id).toBe('1');
    await vi.waitFor(() => expect(asked().length).toBe(3));
    es.doc = null;
    mouse(cell(2, 1), 'click', { detail: 1 });
    mouse(cell(2, 1), 'dblclick', { detail: 2 });
    expect(es.doc).toBeNull();
    expect(asked().length).toBe(3);
  });
  it('marks the row of the open document', () => {
    mdDocStart(es, es.schemas?.[0] ?? null, '2', { id: '2', rating: -1200 }, false);
    show();
    expect(all('tr[aria-current="true"]').map((tr) => tr.getAttribute('data-id'))).toEqual(['2']);
  });
  it('changes nothing from the grid: typing, deleting, cutting and pasting send no request', () => {
    show();
    mouse(cell(0, 1), 'mousedown');
    mouse(cell(1, 4), 'mousedown', { shiftKey: true });
    mouse(window, 'mouseup');
    press('9');
    press('F2');
    press('Delete');
    press('Backspace');
    press('x', { metaKey: true });
    press('z', { metaKey: true });
    const pasted = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasted, 'clipboardData', { value: { getData: () => '1\t2' } });
    (document.activeElement ?? document.body).dispatchEvent(pasted);
    expect(all('input.dt-input, .dt-pick').length).toBe(0);
    expect(column(1)).toEqual(['5', '−1,200', '2']);
    expect([sent.length, S.modal, es.doc]).toEqual([0, null, null]);
    expect(all('td.dt-cell[aria-selected="true"]').length).toBe(8);
  });
  it('still asks before a write: saving the open document sends nothing until confirmed', () => {
    mdDocStart(es, es.schemas?.[0] ?? null, '1', { id: '1', rating: 5 }, false);
    if (es.doc) {
      es.doc.mode = 'json';
      es.doc.text = JSON.stringify({ id: '1', rating: 4 });
    }
    show();
    const save = all<HTMLButtonElement>('.mddoc .btn.primary').find((b) => b.textContent === 'Save changes…');
    save?.click();
    const m = S.modal;
    expect(m && m.type === 'form' ? String(m.a.warn) : '').toMatch(
      /^PATCH \/api\/dataentities\/reviews\/documents\/1 on the account acme\. /,
    );
    expect(sent).toEqual([]);
  });
  it('keeps the sort, the range and the focus when the app renders again', () => {
    show();
    all<HTMLButtonElement>('button.dt-sort')
      .find((b) => b.textContent === 'rating')
      ?.click();
    mouse(cell(1, 1), 'mousedown');
    mouse(cell(2, 2), 'mouseover', { buttons: 1 });
    mouse(window, 'mouseup');
    keepFocus(show);
    expect(column(0)).toEqual(['2', '', '1']);
    expect(all('td.dt-cell[aria-selected="true"]').length).toBe(4);
    const focus = document.activeElement;
    expect(focus instanceof HTMLElement ? [focus.dataset.r, focus.dataset.c] : null).toEqual(['1', '1']);
    expect(sent).toEqual([]);
  });
});
