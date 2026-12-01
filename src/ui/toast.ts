import { $, el } from './dom.js';

export interface ToastShown {
  readonly text: string | null | undefined;
  readonly err: boolean;
}
let toastListener: ((shown: ToastShown) => void) | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function onToast(listener: ((shown: ToastShown) => void) | null): void {
  toastListener = listener;
}
export function toast(text: string | null | undefined, err?: boolean): void {
  if (toastListener) toastListener({ text, err: !!err });
  const root = $('#toast-root');
  if (!root) return;
  root.replaceChildren(el('div', { class: 'toast' + (err ? ' err' : ''), role: 'status' }, text));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => root.replaceChildren(), err ? 6000 : 2600);
}
