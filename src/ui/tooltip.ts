import { el } from './dom.js';

export let tipTimer: ReturnType<typeof setTimeout> | null = null,
  tipEl: HTMLDivElement | null = null,
  tipFor: HTMLElement | null = null;
export function hideTip(): void {
  if (tipTimer !== null) clearTimeout(tipTimer);
  tipTimer = null;
  tipFor = null;
  if (tipEl) {
    tipEl.remove();
    tipEl = null;
  }
}
function showTip(t: HTMLElement): void {
  if (tipEl) tipEl.remove();
  if (!t.isConnected) {
    tipEl = null;
    return;
  }
  const tip = el(
    'div',
    { class: 'tip', role: 'tooltip' },
    t.dataset.tipLabel ? el('span', { class: 'mute' }, t.dataset.tipLabel) : null,
    t.dataset.tipLabel ? el('code', {}, t.dataset.tip) : t.dataset.tip,
  );
  tipEl = tip;
  document.body.append(tip);
  const r = t.getBoundingClientRect(),
    w = tip.offsetWidth,
    h = tip.offsetHeight,
    below = r.bottom + 8 + h <= window.innerHeight - 8;
  tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8)) + 'px';
  tip.style.top = (below ? r.bottom + 8 : r.top - h - 8) + 'px';
}
const tipTarget = (e: Event): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null;
export function bindTooltips(): void {
  document.addEventListener('mouseover', (e) => {
    const t = tipTarget(e);
    if (!t || t === tipFor) return;
    hideTip();
    tipFor = t;
    tipTimer = setTimeout(() => showTip(t), 500);
  });
  document.addEventListener('mouseout', (e) => {
    const t = tipTarget(e);
    if (t && !(e.relatedTarget instanceof Node && t.contains(e.relatedTarget))) hideTip();
  });
  document.addEventListener('focusin', (e) => {
    const t = tipTarget(e);
    if (t && t.matches(':focus-visible')) {
      hideTip();
      tipFor = t;
      showTip(t);
    }
  });
  document.addEventListener('focusout', (e) => {
    if (tipTarget(e)) hideTip();
  });
  document.addEventListener('mousedown', hideTip, true);
  document.addEventListener('scroll', hideTip, true);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') hideTip();
    },
    true,
  );
}
