import { closeMenu } from '../../../app/menu.js';
import { openFile } from '../../../app/providers.js';
import { pickedProject } from '../../../app/selectors.js';
import type { FinderFile, FinderState } from '../../../app/state.js';
import { S, curEnv, rt } from '../../../app/state.js';
import { P } from '../../../platform/paths.js';
import { rankFiles } from '../../../shared/fuzzy.js';
import { tildify } from '../../../shared/path.js';
import { plural } from '../../../shared/text.js';
import { $, el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { loadFinderFiles } from '../service.js';
import { marked } from './labels.js';

export function openFinder(): void {
  const env = curEnv();
  if (!env || S.phase !== 'ready') return;
  closeMenu();
  S.palette = null;
  const r = rt(env),
    m: FinderState = (S.finder = { env, q: '', i: 0, files: r.finderFiles || null });
  renderFinder();
  loadFinderFiles(env).then(
    (files) => {
      r.finderFiles = files;
      if (S.finder === m) {
        m.files = files;
        renderFinder();
      }
    },
    () => {
      if (S.finder === m && !m.files) {
        m.files = [];
        renderFinder();
      }
    },
  );
}
export function closeFinder(): void {
  S.finder = null;
  ($('#palette-root') as HTMLElement).replaceChildren();
}
function renderFinder(): void {
  const root = $('#palette-root') as HTMLElement,
    m = S.finder;
  if (!m) return;
  const env = m.env,
    r = rt(env),
    many = (r.projects || []).length > 1,
    sel = pickedProject(env),
    q = m.q.trim();
  let base = m.files || [];
  if (!q) {
    const recent = (r.recentFiles || [])
      .map((full) => base.find((f) => P(f.p.dir, f.path) === full))
      .filter((f): f is FinderFile => Boolean(f));
    const seen = new Set(recent);
    base = [
      ...recent,
      ...base.filter((f) => !seen.has(f) && f.p === sel),
      ...base.filter((f) => !seen.has(f) && f.p !== sel),
    ];
    m.recent = recent.length;
  }
  const found = rankFiles(
      base,
      q,
      (f) => (many ? f.key : f.path),
      50,
      (f) => f.p === sel,
    ),
    list = found.list;
  m.i = Math.max(0, Math.min(m.i, list.length - 1));
  const go = (f: FinderFile | undefined): void => {
    closeFinder();
    if (f) void openFile(env, f.p.dir, f.path);
  };
  const row = (f: FinderFile, i: number): HTMLButtonElement => {
    const cut = f.path.lastIndexOf('/');
    return el(
      'button',
      {
        class: 'pi fi' + (i === m.i ? ' on' : ''),
        role: 'option',
        'aria-selected': i === m.i ? 'true' : 'false',
        title: tildify(P(f.p.dir, f.path), S.home),
        onclick: () => go(f),
        onmousemove: () => {
          if (m.i !== i) {
            m.i = i;
            renderFinder();
          }
        },
      },
      el('code', { class: 'qname' }, marked(f.path.slice(cut + 1), found.terms)),
      el(
        'code',
        { class: 'qdir ell' },
        cut < 0
          ? ''
          : marked(
              f.path.slice(0, cut),
              found.terms.filter(
                (t) =>
                  t.includes('/') ||
                  !f.path
                    .slice(cut + 1)
                    .toLowerCase()
                    .includes(t),
              ),
            ),
      ),
      !q && i < (m.recent ?? 0) ? el('span', { class: 'tiny mute nowrap' }, 'recent') : null,
      many ? el('span', { class: 'qapp' }, f.p.name) : null,
    );
  };
  const where = many ? 'any app of ' + env.name : (r.projects || [])[0]?.name || env.name;
  const listBox = el(
    'div',
    { class: 'list', role: 'listbox' },
    !m.files
      ? el('div', { class: 'pi mute' }, el('span', { class: 'spin' }), 'Listing the files…')
      : list.length
        ? list.map(row)
        : el(
            'div',
            { class: 'pi mute' },
            !(r.projects || []).length
              ? 'This environment has no apps yet. Choose its folder in the Projects tab.'
              : q
                ? 'No file matches “' + q + '”.'
                : 'No files here.',
          ),
  );
  const input = el('input', {
    type: 'text',
    placeholder: 'Go to a file of ' + where + '…',
    value: m.q,
    'aria-label': 'Go to a file',
    spellcheck: 'false',
    autocomplete: 'off',
    oninput: (ev: Event) => {
      if (ev.target instanceof HTMLInputElement) m.q = ev.target.value;
      m.i = 0;
      renderFinder();
    },
    onkeydown: (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowDown') {
        m.i = m.i + 1 >= list.length ? 0 : m.i + 1;
        ev.preventDefault();
        renderFinder();
      } else if (ev.key === 'ArrowUp') {
        m.i = m.i <= 0 ? list.length - 1 : m.i - 1;
        ev.preventDefault();
        renderFinder();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        const picked = list[m.i];
        if (picked) go(picked);
      }
    },
  });
  const total = m.files
    ? q
      ? found.total.toLocaleString('en-US') + ' of ' + m.files.length.toLocaleString('en-US')
      : plural(m.files.length, 'file')
    : '';
  const scroll = root.querySelector('.list')?.scrollTop || 0;
  root.replaceChildren(
    el(
      'div',
      {
        class: 'overlay',
        style: 'align-items:flex-start',
        onmousedown: (e: MouseEvent) => {
          if (e.target === e.currentTarget) closeFinder();
        },
      },
      el(
        'div',
        { class: 'palette finder', role: 'dialog', 'aria-label': 'Go to a file' },
        el('div', { class: 'phead' }, ic('search', 16), input, el('span', { class: 'tiny mute nowrap' }, total)),
        listBox,
        el(
          'div',
          { class: 'pfoot' },
          el('span', {}, el('kbd', {}, '↑'), el('kbd', {}, '↓'), 'move'),
          el('span', {}, el('kbd', {}, '↵'), 'open'),
          el('span', {}, el('kbd', {}, 'esc'), 'close'),
          el('span', { class: 'grow' }),
          el('span', {}, 'Words in any order · ', el('code', {}, 'folder/name'), ' works too'),
        ),
      ),
    ),
  );
  input.focus();
  input.setSelectionRange(m.q.length, m.q.length);
  listBox.scrollTop = scroll;
  const on = listBox.querySelector('.on');
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
}
