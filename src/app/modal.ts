import { closeMenu } from './menu.js';
import type { Modal } from './state.js';
import { S } from './state.js';

export type ModalRenderer = () => void;
export let renderModal: ModalRenderer = () => {
  throw new Error('No modal renderer is registered');
};
export function setModalRenderer(fn: ModalRenderer): void {
  renderModal = fn;
}
export function openModal(m: Modal): void {
  closeMenu();
  S.modal = m;
  renderModal();
}
export function closeModal(): void {
  S.modal = null;
  renderModal();
}
export function dismissModal(): void {
  const m = S.modal;
  if (!m) return;
  if (m.beforeClose && !m.beforeClose()) return;
  if (m.back) {
    S.modal = m.back;
    renderModal();
  } else closeModal();
}
