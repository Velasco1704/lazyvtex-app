import { EASE, canAnimate, clock } from './motion.js';

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
interface Slide {
  readonly from: Box;
  readonly at: number;
}
const HOLDERS = '.seg, .tabscroll, .rphead, .palette .list, .wlist, [data-glide]';
const CHOSEN = ':scope > .on, :scope > [aria-selected="true"]';
const SLIDE_MS = 380;
const SPIN_MS = 750;
const SHEEN_MS = 2000;

let boxes = new Map<string, Box>();
const slides = new Map<string, Slide>();

const boxOf = (node: HTMLElement): Box => ({
  left: node.offsetLeft,
  top: node.offsetTop,
  width: node.offsetWidth,
  height: node.offsetHeight,
});
const same = (a: Box, b: Box): boolean =>
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
const frame = (box: Box): Record<string, string> => ({
  left: box.left + 'px',
  top: box.top + 'px',
  width: box.width + 'px',
  height: box.height + 'px',
});
function idOf(holder: HTMLElement, seen: Map<string, number>): string {
  const key = [
    holder.closest('[id]')?.id ?? '',
    holder.closest<HTMLElement>('[data-shown]')?.dataset.shown ?? '',
    holder.className,
    holder.dataset.glide ?? holder.getAttribute('aria-label') ?? '',
  ].join('|');
  const nth = seen.get(key) ?? 0;
  seen.set(key, nth + 1);
  return key + '|' + nth;
}
function pillFor(chosen: HTMLElement, box: Box): HTMLSpanElement {
  const pill = document.createElement('span'),
    look = getComputedStyle(chosen);
  pill.className = 'gpill';
  pill.setAttribute('aria-hidden', 'true');
  Object.assign(pill.style, frame(box), {
    background: look.backgroundColor,
    borderRadius: look.borderRadius,
    boxShadow: look.boxShadow,
  });
  return pill;
}
function slide(pill: HTMLElement, id: string, box: Box): void {
  const move = slides.get(id);
  if (!move || !canAnimate(pill)) return;
  const elapsed = clock() - move.at;
  if (elapsed >= SLIDE_MS) {
    slides.delete(id);
    return;
  }
  const sliding = pill.animate([frame(move.from), frame(box)], { duration: SLIDE_MS, easing: EASE });
  sliding.currentTime = elapsed;
}
function keepLoops(): void {
  const at = clock();
  for (const spin of document.querySelectorAll<HTMLElement>('.spin')) {
    spin.style.animationDelay = -(at % SPIN_MS) + 'ms';
    const text = spin.parentElement;
    if (text?.classList.contains('mute')) text.style.animationDelay = -(at % SHEEN_MS) + 'ms';
  }
}
export function tracePills(): void {
  const now = new Map<string, Box>(),
    seen = new Map<string, number>();
  for (const holder of document.querySelectorAll<HTMLElement>(HOLDERS)) {
    holder.querySelector(':scope > .gpill')?.remove();
    holder.classList.remove('glides');
    const id = idOf(holder, seen),
      chosen = holder.querySelector<HTMLElement>(CHOSEN);
    if (!chosen) continue;
    const box = boxOf(chosen);
    if (!box.width || !box.height) continue;
    const pill = pillFor(chosen, box),
      before = boxes.get(id);
    holder.append(pill);
    holder.classList.add('glides');
    now.set(id, box);
    if (before && !same(before, box)) slides.set(id, { from: before, at: clock() });
    slide(pill, id, box);
  }
  for (const id of [...slides.keys()]) if (!now.has(id)) slides.delete(id);
  boxes = now;
  keepLoops();
}
export function glideHover(holder: HTMLElement, rows: string): void {
  const light = document.createElement('span');
  light.className = 'ghi';
  light.setAttribute('aria-hidden', 'true');
  holder.append(light);
  holder.classList.add('glides');
  let lit: HTMLElement | null = null;
  const hide = (): void => {
    lit = null;
    light.classList.remove('show');
  };
  const follow = (ev: Event): void => {
    const row = ev.target instanceof Element ? ev.target.closest<HTMLElement>(rows) : null;
    if (!row || !holder.contains(row)) {
      if (ev.target === holder && ev.type === 'focusin') hide();
      return;
    }
    if (row === lit) return;
    if (row.matches(':disabled, [aria-disabled="true"]')) return hide();
    const fresh = !light.classList.contains('show');
    lit = row;
    light.classList.toggle('jump', fresh);
    light.classList.toggle('danger', row.matches('.red, [data-danger]'));
    light.style.left = row.offsetLeft + 'px';
    light.style.width = row.offsetWidth + 'px';
    light.style.height = row.offsetHeight + 'px';
    light.style.translate = '0px ' + row.offsetTop + 'px';
    if (fresh) light.getBoundingClientRect();
    light.classList.remove('jump');
    light.classList.add('show');
  };
  holder.addEventListener('pointermove', follow);
  holder.addEventListener('focusin', follow);
  holder.addEventListener('pointerleave', hide);
}
