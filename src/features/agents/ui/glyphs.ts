import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { piePath } from '../domain/fleet.js';
import type { AgentStatus, Ring, StepStatus } from '../types.js';

const SVG = 'http://www.w3.org/2000/svg';
type Glyph = AgentStatus | StepStatus;
const ICONS: Readonly<Partial<Record<Glyph, string>>> = {
  waiting: 'clock',
  done: 'check',
  failed: 'warn',
  stopped: 'stop',
  skipped: 'minus',
};
const SPIN_MS = 750;
function mark(status: Glyph): HTMLSpanElement {
  if (status !== 'running') return el('span', { class: 'agdot' });
  return el('span', { class: 'agspin', style: 'animation-delay:' + -Math.round(performance.now() % SPIN_MS) + 'ms' });
}
export function statusGlyph(status: Glyph, size = 13): HTMLSpanElement {
  const icon = ICONS[status];
  return el('span', { class: 'agglyph ' + status, 'aria-hidden': 'true' }, icon ? ic(icon, size) : mark(status));
}
export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
export function setAttr(node: Element, name: string, value: string | null): void {
  if (value === null) node.removeAttribute(name);
  else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string | number>> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}
export interface RingRefs {
  readonly root: SVGSVGElement;
  readonly pie: SVGPathElement;
}
export function ringMark(): RingRefs {
  const root = svg('svg', {
      class: 'agringmark',
      width: 16,
      height: 16,
      viewBox: '-8 -8 16 16',
      'aria-hidden': 'true',
    }),
    pie = svg('path', { class: 'agpie' });
  root.append(svg('circle', { class: 'agrim', r: 6.25 }), pie);
  return { root, pie };
}
export function drawRing(refs: RingRefs, ring: Ring): void {
  setAttr(refs.pie, 'd', piePath(ring.share, 4));
}
