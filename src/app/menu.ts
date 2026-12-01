import type { MenuItem } from './state.js';
import { S } from './state.js';

export type MenuRenderer = () => void;
export let renderMenu: MenuRenderer = () => {
  throw new Error('No menu renderer is registered');
};
export function setMenuRenderer(fn: MenuRenderer): void {
  renderMenu = fn;
}
export type MenuAnchor = Pick<MouseEvent, 'currentTarget' | 'stopPropagation'>;
export function openMenu(ev: MenuAnchor, items: readonly (MenuItem | null | false | undefined)[]): void {
  const target = ev.currentTarget;
  if (!(target instanceof Element)) throw new TypeError('A menu opens from an element');
  const rect = target.getBoundingClientRect();
  S.menu = { x: rect.left, y: rect.bottom + 6, items };
  renderMenu();
  ev.stopPropagation();
}
export function openMenuAt(x: number, y: number, items: readonly (MenuItem | null | false | undefined)[]): void {
  S.menu = { x, y, items };
  renderMenu();
}
export function closeMenu(): void {
  if (S.menu) {
    S.menu = null;
    renderMenu();
  }
}
