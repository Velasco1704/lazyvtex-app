import type { MenuItem, MenuPlace } from './state.js';
import { S } from './state.js';

export type MenuRenderer = () => void;
export let renderMenu: MenuRenderer = () => {
  throw new Error('No menu renderer is registered');
};
export function setMenuRenderer(fn: MenuRenderer): void {
  renderMenu = fn;
}
export type MenuAnchor = Pick<MouseEvent, 'currentTarget' | 'stopPropagation'> & { readonly detail?: number };
type MenuItems = readonly (MenuItem | null | false | undefined)[];
let pickedByKeyboard: boolean | null = null;

const focused = (): Element | null => {
  const now = document.activeElement;
  return now && now !== document.body ? now : null;
};
export function pickFromMenu(keyboard: boolean, run: () => void): void {
  pickedByKeyboard = keyboard;
  try {
    run();
  } finally {
    pickedByKeyboard = null;
  }
}
export function openMenu(ev: MenuAnchor, items: MenuItems, place: MenuPlace = {}): void {
  const target = ev.currentTarget;
  if (!(target instanceof Element)) throw new TypeError('A menu opens from an element');
  const rect = target.getBoundingClientRect();
  S.menu = {
    ...place,
    x: rect.left,
    y: rect.bottom + 6,
    items,
    anchor: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
    from: target,
    keyboard: pickedByKeyboard ?? !ev.detail,
  };
  renderMenu();
  ev.stopPropagation();
}
export function openMenuAt(x: number, y: number, items: MenuItems, place: MenuPlace = {}): void {
  S.menu = { ...place, x, y, items, from: focused(), keyboard: pickedByKeyboard ?? false };
  renderMenu();
}
export function closeMenu(): void {
  if (S.menu) {
    S.menu = null;
    renderMenu();
  }
}
