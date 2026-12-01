import { renderWsMenu } from '../../features/workspace/index.js';
import { el, entering } from '../../ui/dom.js';
import { glideHover } from '../../ui/glide.js';
import { ic } from '../../ui/icons.js';
import { bindMenuKeys, focusRow, menuRows } from '../../ui/menu-keys.js';
import { seatMenu } from '../../ui/menu-place.js';
import { closeMenu, pickFromMenu } from '../menu.js';
import type { MenuItem, MenuState, WorkspaceMenuState } from '../state.js';
import { S } from '../state.js';
import { required } from './required.js';

type Entry = MenuItem | null | false | undefined;
interface Branch {
  readonly row: HTMLElement;
  readonly panel: HTMLElement;
}
const TRIGGER_GAP = 6,
  BRANCH_GAP = 3,
  PANEL_PAD = 5,
  REST_MS = 90,
  LINGER_MS = 220;
const ADDRESSES = ['data-fid', 'id', 'aria-label', 'title'] as const;
const TICK =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7"/></svg>';

let opener: Element | null = null,
  openerAt: DOMRect | null = null,
  announced = false,
  watching: AbortController | null = null,
  branches: Branch[] = [],
  waiting = 0,
  waitingFor: HTMLElement | 'shut' | null = null;
const kids = new WeakMap<HTMLElement, readonly MenuItem[]>();

const isWsMenu = (m: MenuState): m is WorkspaceMenuState => 'ws' in m && !!m.ws;
const isItem = (it: Entry): it is MenuItem => !!it;
const nameOf = (row: HTMLElement): string => row.querySelector('.grow')?.textContent ?? '';
const slot = (name: string): HTMLSpanElement => el('span', { class: name, 'aria-hidden': 'true' });
const rest = (node: HTMLElement): void => node.focus({ preventScroll: true });

function still(): void {
  window.clearTimeout(waiting);
  waitingFor = null;
}
function later(what: HTMLElement | 'shut', ms: number, run: () => void): void {
  if (waitingFor === what) return;
  still();
  waitingFor = what;
  waiting = window.setTimeout(() => {
    waitingFor = null;
    run();
  }, ms);
}
function twinOf(gone: Element): Element | null {
  for (const name of ADDRESSES) {
    const value = gone.getAttribute(name);
    if (!value) continue;
    const same = [...document.getElementsByTagName(gone.localName)].filter((n) => n.getAttribute(name) === value);
    return same.length === 1 ? (same[0] ?? null) : null;
  }
  return null;
}
function comeBack(): void {
  const to = opener && (opener.isConnected ? opener : twinOf(opener));
  if (to instanceof HTMLElement) rest(to);
}
function release(): void {
  if (announced && opener?.isConnected) opener.setAttribute('aria-expanded', 'false');
  announced = false;
  opener = null;
  openerAt = null;
}
function adopt(root: HTMLElement, menu: MenuState): void {
  const from = menu.from ?? null;
  if (from && root.contains(from)) return;
  release();
  opener = from;
  openerAt = from ? from.getBoundingClientRect() : null;
  if (!from || !menu.anchor) return;
  announced = true;
  from.setAttribute('aria-haspopup', 'menu');
  from.setAttribute('aria-expanded', 'true');
}
function openerMoved(): boolean {
  if (!opener || !openerAt || !opener.isConnected) return false;
  const now = opener.getBoundingClientRect();
  return Math.abs(now.left - openerAt.left) > 1 || Math.abs(now.top - openerAt.top) > 1;
}
function watch(root: HTMLElement): void {
  if (watching) return;
  watching = new AbortController();
  const signal = watching.signal;
  window.addEventListener('resize', closeMenu, { signal });
  window.addEventListener('blur', closeMenu, { signal });
  window.addEventListener(
    'scroll',
    (ev) => {
      if (ev.target instanceof Node && !root.contains(ev.target) && openerMoved()) closeMenu();
    },
    { signal, capture: true },
  );
}
function settle(held: boolean): void {
  if (watching) watching.abort();
  watching = null;
  if (held) comeBack();
  release();
}
function shutFrom(depth: number, focusBack = false): void {
  still();
  const first = branches[depth];
  for (const branch of branches.splice(depth)) {
    branch.panel.remove();
    branch.row.classList.remove('open');
    branch.row.setAttribute('aria-expanded', 'false');
  }
  if (focusBack && first) focusRow(first.row);
}
function branchOut(root: HTMLElement, row: HTMLElement, depth: number, focus: boolean): boolean {
  const items = kids.get(row);
  if (!items) return false;
  still();
  if (branches[depth]?.row !== row) {
    shutFrom(depth);
    const panel = panelOf(root, items, depth + 1, nameOf(row)),
      box = row.getBoundingClientRect();
    root.append(panel);
    seatMenu(
      panel,
      {
        left: box.left - PANEL_PAD,
        top: box.top - PANEL_PAD,
        right: box.right + PANEL_PAD,
        bottom: box.bottom + PANEL_PAD,
      },
      'right',
      'start',
      BRANCH_GAP,
    );
    panel.classList.add('enter');
    panel.addEventListener('pointerenter', still);
    row.classList.add('open');
    row.setAttribute('aria-expanded', 'true');
    branches[depth] = { row, panel };
  }
  const open = branches[depth];
  if (focus && open) focusRow(menuRows(open.panel)[0] ?? open.panel);
  return true;
}
function hover(root: HTMLElement, row: HTMLElement, it: MenuItem, depth: number): void {
  const panel = row.parentElement;
  if (it.disabled) {
    if (panel && document.activeElement !== panel) rest(panel);
    return;
  }
  if (document.activeElement !== row) rest(row);
  const open = branches[depth];
  if (kids.has(row)) {
    if (open?.row === row) still();
    else later(row, REST_MS, () => branchOut(root, row, depth, false));
  } else if (!open) still();
  else later('shut', LINGER_MS, () => shutFrom(depth));
}
function pick(root: HTMLElement, row: HTMLElement, it: MenuItem, depth: number, keyboard: boolean): void {
  if (it.disabled) return;
  if (kids.has(row)) {
    if (!keyboard && branches[depth]?.row === row) shutFrom(depth);
    else branchOut(root, row, depth, keyboard);
    return;
  }
  closeMenu();
  const run = it.onclick;
  if (run) pickFromMenu(keyboard, run);
}
function tickOf(checked: boolean): HTMLSpanElement {
  const tick = slot('mtick');
  if (checked) tick.innerHTML = TICK;
  return tick;
}
function leadOf(it: MenuItem, icons: boolean): HTMLSpanElement | null {
  if (it.icon) return el('span', { class: 'mico', 'aria-hidden': 'true' }, ic(it.icon, 14));
  return icons && !it.pre ? slot('mico') : null;
}
function textOf(it: MenuItem): HTMLSpanElement {
  if (!it.description) return el('span', { class: 'grow ell' }, it.label);
  return el(
    'span',
    { class: 'grow mtext' },
    el('span', { class: 'ell' }, it.label),
    el('span', { class: 'mdesc ell' }, it.description),
  );
}
function rowOf(root: HTMLElement, it: MenuItem, icons: boolean, depth: number): HTMLElement {
  if (it.sep) return el('div', { class: 'sep', role: 'separator' });
  if (it.cap) return el('div', { class: 'cap' }, it.cap);
  const below = it.submenu ? it.submenu.filter(isItem) : [],
    choice = it.on != null && !below.length,
    keys = it.shortcut ? el('kbd', { class: 'mkey' }, it.shortcut) : null,
    rich = it.description ? ' rich' : '';
  if (it.href)
    return el(
      'a',
      {
        class: 'mi' + rich,
        role: 'menuitem',
        tabindex: '-1',
        href: it.href,
        target: '_blank',
        rel: 'noopener',
        onclick: () => closeMenu(),
        onpointermove: (ev) => {
          if (ev.currentTarget instanceof HTMLElement) hover(root, ev.currentTarget, it, depth);
        },
      },
      leadOf(it, icons),
      it.pre || null,
      textOf(it),
      keys,
      ic('ext', 12),
    );
  const row: HTMLButtonElement = el(
    'button',
    {
      class: 'mi' + (it.red || it.danger ? ' red' : '') + (it.on ? ' on' : '') + (it.mono ? ' mono' : '') + rich,
      role: !choice ? 'menuitem' : it.type === 'checkbox' ? 'menuitemcheckbox' : 'menuitemradio',
      tabindex: '-1',
      'aria-checked': choice ? (it.on ? 'true' : 'false') : null,
      'aria-disabled': it.disabled ? 'true' : null,
      'aria-haspopup': below.length ? 'menu' : null,
      'aria-expanded': below.length ? 'false' : null,
      onclick: (ev): void => pick(root, row, it, depth, ev.detail === 0),
      onpointermove: (): void => hover(root, row, it, depth),
    },
    leadOf(it, icons),
    it.pre || null,
    textOf(it),
    it.right || null,
    keys,
    below.length ? el('span', { class: 'mmore', 'aria-hidden': 'true' }, ic('right', 12)) : null,
    choice ? tickOf(!!it.on) : null,
  );
  if (below.length) kids.set(row, below);
  return row;
}
function panelOf(root: HTMLElement, entries: readonly Entry[], depth: number, label: string | null): HTMLElement {
  const items = entries.filter(isItem),
    icons = items.some((it) => !!it.icon);
  const panel: HTMLDivElement = el(
    'div',
    {
      class: depth ? 'menu sub' : 'menu',
      role: 'menu',
      tabindex: '-1',
      'aria-orientation': 'vertical',
      'aria-label': label || null,
      onclick: (ev) => ev.stopPropagation(),
      oncontextmenu: (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      },
      onpointermove: (): void => panel.classList.add('pointing'),
      onkeydown: (): void => panel.classList.remove('pointing'),
      onpointerleave: (): void => {
        if (panel.contains(document.activeElement) && document.activeElement !== panel) rest(panel);
      },
    },
    items.map((it) => rowOf(root, it, icons, depth)),
  );
  glideHover(panel, '.mi');
  bindMenuKeys(panel, {
    nameOf,
    pick: (row) => row.click(),
    close: closeMenu,
    leave: () => {
      comeBack();
      closeMenu();
    },
    moved: () => shutFrom(depth),
    into: (row) => branchOut(root, row, depth, true),
    ...(depth ? { back: () => shutFrom(depth - 1, true) } : {}),
  });
  return panel;
}
function labelOf(menu: MenuState): string | null {
  if (menu.label) return menu.label;
  const from = menu.anchor ? menu.from : null;
  return from ? from.getAttribute('aria-label') || from.getAttribute('title') : null;
}
function drawMenu(root: HTMLElement): void {
  const menu = S.menu;
  still();
  branches = [];
  if (!menu) {
    root.replaceChildren();
    return;
  }
  adopt(root, menu);
  if (isWsMenu(menu)) return renderWsMenu(root);
  const panel = panelOf(root, menu.items, 0, labelOf(menu)),
    rows = menuRows(panel),
    checked = rows.find((row) => row.getAttribute('aria-checked') === 'true'),
    anchor = menu.anchor ?? { left: menu.x, top: menu.y, right: menu.x, bottom: menu.y };
  root.replaceChildren(panel);
  seatMenu(panel, anchor, menu.side ?? 'bottom', menu.align ?? 'start', menu.anchor ? TRIGGER_GAP : 0);
  watch(root);
  if (checked && typeof checked.scrollIntoView === 'function') checked.scrollIntoView({ block: 'center' });
  if (checked) focusRow(checked);
  else if (menu.keyboard === false) rest(panel);
  else focusRow(rows[0] ?? panel);
}
export function renderMenu(): void {
  const root = required('#menu-root'),
    held = root.contains(document.activeElement);
  entering(root, () => drawMenu(root));
  if (!S.menu) settle(held);
}
