import type { MdBlock, MdSpan } from '../shared/markdown.js';
import { mdBlocks, mdInline, mdSafeLink } from '../shared/markdown.js';
import type { Child } from './dom.js';
import { el } from './dom.js';

export type LinkOpener = (href: string) => void;

function apiMdSpan(tokens: readonly MdSpan[], open: LinkOpener): Child[] {
  return tokens.map((t) => {
    if (t.t === 'text') return t.text;
    if (t.t === 'code') return el('code', {}, t.text);
    if (t.t === 'b') return el('b', {}, apiMdSpan(t.kids, open));
    if (t.t === 'i') return el('i', {}, apiMdSpan(t.kids, open));
    if (!mdSafeLink(t.href)) return apiMdSpan(t.kids, open);
    return el(
      'a',
      {
        href: t.href,
        title: 'Opens ' + t.href + ' in your browser',
        onclick: (ev: MouseEvent) => {
          ev.preventDefault();
          open(t.href);
        },
      },
      apiMdSpan(t.kids, open),
    );
  });
}
export function apiMd(text: string | null | undefined, open: LinkOpener): (HTMLElement | null)[] {
  const span = (s: string): Child[] => apiMdSpan(mdInline(s), open);
  const block = (b: MdBlock): HTMLElement | null => {
    if (b.t === 'h') return el('h' + Math.min(6, b.level + 2), { class: 'h' + b.level }, span(b.text));
    if (b.t === 'p') return el('p', {}, span(b.text));
    if (b.t === 'ul' || b.t === 'ol')
      return el(
        b.t,
        {},
        b.items.map((it) => el('li', {}, span(it))),
      );
    if (b.t === 'code') return el('pre', {}, el('code', {}, b.text));
    if (b.t === 'hr') return el('hr');
    if (b.t === 'quote') return el('blockquote', { class: b.kind }, b.blocks.map(block));
    if (b.t === 'table')
      return el(
        'div',
        { class: 'apimdtable' },
        el(
          'table',
          {},
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              b.head.map((c) => el('th', {}, span(c))),
            ),
          ),
          el(
            'tbody',
            {},
            b.rows.map((r) =>
              el(
                'tr',
                {},
                b.head.map((_, n) => el('td', {}, span(r[n] || ''))),
              ),
            ),
          ),
        ),
      );
    return null;
  };
  return mdBlocks(text).map(block);
}
