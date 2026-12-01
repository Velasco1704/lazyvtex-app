import type { Child } from './dom.js';
import { el } from './dom.js';
import { ic } from './icons.js';

export const kindTag = (kind: string | null | undefined): HTMLSpanElement | null =>
  kind ? el('span', { class: 'tag ' + (kind === 'dev' ? '' : kind) }, kind) : null;
export const extLink = (label: Child, href: string, cls = 'btn'): HTMLAnchorElement =>
  el('a', { class: cls, href, target: '_blank', rel: 'noopener', title: 'Open ' + href }, label, ic('ext', 12));
export const section = (title: Child, sub: Child, right: Child, ...kids: Child[]): HTMLDivElement =>
  el(
    'div',
    { class: 'sec' },
    el(
      'div',
      { class: 'sechead' },
      el('div', { class: 'grow' }, el('h2', {}, title), sub ? el('p', { class: 'sub' }, sub) : null),
      right,
    ),
    kids,
  );
export const emptyBox = (...kids: Child[]): HTMLDivElement => el('div', { class: 'empty' }, kids);
export const previewBox = (text: Child): HTMLParagraphElement => el('p', { class: 'preview' }, el('i', {}, '$ '), text);
