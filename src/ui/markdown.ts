import { highlightTokens, langNamed } from '../shared/highlight.js';
import type { MdAlign, MdBlock, MdListItem, MdRefs, MdSpan } from '../shared/markdown.js';
import { mdDocument, mdInline, mdSafeLink } from '../shared/markdown.js';
import type { Child } from './dom.js';
import { el } from './dom.js';

export type LinkOpener = (href: string) => void;
export type MdImageSource = (src: string) => string | null;
export interface MdOptions {
  readonly image?: MdImageSource;
}
interface Ctx {
  readonly open: LinkOpener;
  readonly refs: MdRefs;
  readonly image: MdImageSource | null;
  readonly colour: { left: number };
}

const MOST_COLOURED_BLOCK = 50_000,
  MOST_COLOURED_LINE = 2_000,
  MOST_COLOURED_DOCUMENT = 200_000;
const IMAGE_DATA = /^data:image\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*(;base64)?,[a-z0-9+/=%._~-]*$/i;
const ALIGN: Readonly<Record<'left' | 'center' | 'right', string>> = { left: 'al', center: 'ac', right: 'ar' };
const alignClass = (a: MdAlign | undefined): string | null => (a ? ALIGN[a] : null);

function anchor(href: string, kids: Child, ctx: Ctx, cls?: string): HTMLAnchorElement {
  return el(
    'a',
    {
      href,
      class: cls ?? null,
      rel: 'noopener noreferrer',
      draggable: 'false',
      title: 'Opens ' + href + ' in your browser',
      onclick: (ev: MouseEvent) => {
        ev.preventDefault();
        ctx.open(href);
      },
      onauxclick: (ev: MouseEvent) => ev.preventDefault(),
    },
    kids,
  );
}

function imageSpan(src: string, alt: string, ctx: Ctx): Child {
  if (mdSafeLink(src)) return anchor(src, alt || src, ctx, 'mdimglink');
  const local = ctx.image && !/^[a-z][a-z0-9+.-]*:/i.test(src) ? ctx.image(src) : null;
  if (local && IMAGE_DATA.test(local)) return el('img', { src: local, alt, draggable: 'false' });
  return el('span', { class: 'mdimgalt', title: src }, alt || src);
}

function spans(tokens: readonly MdSpan[], ctx: Ctx): Child[] {
  return tokens.map((t) => {
    if (t.t === 'text') return t.text;
    if (t.t === 'code') return el('code', {}, t.text);
    if (t.t === 'br') return el('br');
    if (t.t === 'b') return el('b', {}, spans(t.kids, ctx));
    if (t.t === 'i') return el('i', {}, spans(t.kids, ctx));
    if (t.t === 's') return el('del', {}, spans(t.kids, ctx));
    if (t.t === 'img') return imageSpan(t.src, t.alt, ctx);
    if (!mdSafeLink(t.href)) return spans(t.kids, ctx);
    return anchor(t.href, spans(t.kids, ctx), ctx);
  });
}

function longestLine(text: string): number {
  let most = 0,
    from = 0;
  while (from <= text.length) {
    const end = text.indexOf('\n', from),
      stop = end < 0 ? text.length : end;
    most = Math.max(most, stop - from);
    from = stop + 1;
  }
  return most;
}
function colours(text: string, ctx: Ctx): boolean {
  if (text.length > MOST_COLOURED_BLOCK || text.length > ctx.colour.left) return false;
  if (longestLine(text) > MOST_COLOURED_LINE) return false;
  ctx.colour.left -= text.length;
  return true;
}
function codeBlock(text: string, lang: string, ctx: Ctx): HTMLElement {
  const tokens = colours(text, ctx) ? highlightTokens(text, langNamed(lang)) : [['', text] as const];
  return el(
    'pre',
    { 'data-lang': lang || null },
    el(
      'code',
      {},
      tokens.map(([cls, t]) => (cls ? el('span', { class: 't' + cls }, t) : t)),
    ),
  );
}

function listItem(item: MdListItem, tight: boolean, ctx: Ctx): HTMLElement {
  const body = item.blocks.map((b) => (tight && b.t === 'p' ? spans(mdInline(b.text, ctx.refs), ctx) : block(b, ctx)));
  if (item.task == null) return el('li', {}, body);
  return el(
    'li',
    { class: 'task' },
    el('input', {
      type: 'checkbox',
      disabled: true,
      checked: item.task,
      tabindex: '-1',
      'aria-label': item.task ? 'Done' : 'Not done',
    }),
    body,
  );
}

function listBlock(b: Extract<MdBlock, { t: 'ul' | 'ol' }>, ctx: Ctx): HTMLElement {
  const cls = [b.tight ? '' : 'loose', b.items.some((it) => it.task != null) ? 'tasks' : ''].filter(Boolean).join(' ');
  return el(
    b.t,
    { class: cls || null, start: b.t === 'ol' && b.start !== 1 ? String(b.start) : null },
    b.items.map((it) => listItem(it, b.tight, ctx)),
  );
}

function tableBlock(b: Extract<MdBlock, { t: 'table' }>, ctx: Ctx): HTMLElement {
  const line = (s: string): Child[] => spans(mdInline(s, ctx.refs), ctx);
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
          b.head.map((c, n) => el('th', { class: alignClass(b.align[n]) }, line(c))),
        ),
      ),
      el(
        'tbody',
        {},
        b.rows.map((r) =>
          el(
            'tr',
            {},
            b.head.map((_, n) => el('td', { class: alignClass(b.align[n]) }, line(r[n] ?? ''))),
          ),
        ),
      ),
    ),
  );
}

function block(b: MdBlock, ctx: Ctx): HTMLElement {
  const line = (s: string): Child[] => spans(mdInline(s, ctx.refs), ctx);
  if (b.t === 'h') return el('h' + Math.min(6, b.level + 2), { class: 'h' + b.level }, line(b.text));
  if (b.t === 'p') return el('p', {}, line(b.text));
  if (b.t === 'ul' || b.t === 'ol') return listBlock(b, ctx);
  if (b.t === 'code') return codeBlock(b.text, b.lang, ctx);
  if (b.t === 'hr') return el('hr');
  if (b.t === 'quote')
    return el(
      'blockquote',
      { class: b.alert ? b.kind + ' alert' : b.kind },
      b.alert ? el('p', { class: 'mdalert' }, b.alert) : null,
      b.blocks.map((x) => block(x, ctx)),
    );
  return tableBlock(b, ctx);
}

export function apiMd(text: string | null | undefined, open: LinkOpener, options?: MdOptions): (HTMLElement | null)[] {
  const doc = mdDocument(text);
  const ctx: Ctx = { open, refs: doc.refs, image: options?.image ?? null, colour: { left: MOST_COLOURED_DOCUMENT } };
  return doc.blocks.map((b) => block(b, ctx));
}
