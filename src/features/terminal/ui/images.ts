import { closeModal, renderModal } from '../../../app/modal.js';
import { reveal } from '../../../app/reveal.js';
import { schedule } from '../../../app/scheduler.js';
import { activeSession } from '../../../app/selectors.js';
import type { Env, ImageModal, ImageZoom, TerminalImage } from '../../../app/state.js';
import { S, tx } from '../../../app/state.js';
import { copyText } from '../../../ui/clipboard.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { clock, copyImage, imageMeta, openImage, sendPaths } from '../images.js';

export const thumb = (g: TerminalImage, cls = ''): HTMLSpanElement =>
  el('span', { class: 'thumb ' + cls }, el('img', { src: g.url, alt: '', draggable: 'false' }));
const imageTitle = (g: TerminalImage): string => (g.n ? 'Image #' + g.n + ' · ' : '') + g.name;
export function imagesPanel(env: Env): Child[] {
  const x = tx(env),
    list = x.images,
    sel = list.find((g) => g.id === x.selImage) || list[list.length - 1];
  if (!list.length || !sel)
    return [
      el('div', { class: 'row', style: 'gap:8px' }, el('span', { class: 'caps accent' }, 'Images')),
      el(
        'p',
        { class: 'small mute', style: 'line-height:18px' },
        'Nothing yet. Copy a screenshot and press ' +
          (S.platform === 'darwin' ? '⌘V' : 'Ctrl V') +
          ' in the terminal. Images Claude saves show up here too.',
      ),
    ];
  const row = (g: TerminalImage): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'irow' + (g === sel ? ' on' : ''),
        onclick: () => {
          x.selImage = g.id;
          schedule();
        },
        ondblclick: () => openImage(env, g.id),
      },
      thumb(g, g.from === 'claude' ? 'wide' : ''),
      el(
        'span',
        { class: 'col', style: 'gap:1px;min-width:0' },
        el('span', { class: 'white ell', style: 'font-size:12.5px;font-weight:600' }, imageTitle(g)),
        el(
          'span',
          { class: 'tiny mute ell' },
          clock(g.at) + ' · ' + (g.from === 'you' ? 'you pasted it' : 'from Claude'),
        ),
      ),
    );
  const mine = list.filter((g) => g.from === 'you'),
    theirs = list.filter((g) => g.from === 'claude');
  const s = activeSession(env);
  return [
    el(
      'div',
      { class: 'row', style: 'gap:8px' },
      el('span', { class: 'caps accent' }, 'Images'),
      el('span', { class: 'tiny mute' }, list.length + ' in this environment'),
    ),
    el(
      'button',
      { class: 'ipreview', 'aria-label': 'Open ' + sel.name + ' large', onclick: () => openImage(env, sel.id) },
      el('img', { src: sel.url, alt: sel.name, draggable: 'false' }),
      sel.n ? el('span', { class: 'ibadge' }, 'Image #' + sel.n) : null,
    ),
    el(
      'div',
      {},
      el('div', { class: 'white ell', style: 'font-size:14px;font-weight:700;letter-spacing:-.01em' }, sel.name),
      el(
        'div',
        { class: 'tiny mute', style: 'margin-top:2px' },
        imageMeta(sel) + ' · ' + (sel.from === 'you' ? 'you pasted it at ' : 'saved at ') + clock(sel.at),
      ),
    ),
    el(
      'div',
      { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
      el('button', { class: 'btn sm', onclick: () => openImage(env, sel.id) }, 'Open'),
      s && !s.exited
        ? el(
            'button',
            {
              class: 'btn sm',
              'data-tip': 'Types its path into the prompt of ' + s.name,
              onclick: () => sendPaths(s, [sel.path]),
            },
            'Send again',
          )
        : null,
      el('button', { class: 'btn sm', onclick: () => copyText(sel.path, 'Path copied') }, 'Copy path'),
      el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'Show in the file manager',
          'data-tip': 'Show in the file manager',
          onclick: () => reveal(sel.path),
        },
        ic('folder', 15),
      ),
    ),
    mine.length
      ? el(
          'div',
          { class: 'col', style: 'gap:2px' },
          el('span', { class: 'caps accent', style: 'padding:4px 6px' }, 'You pasted'),
          mine.slice(-30).reverse().map(row),
        )
      : null,
    theirs.length
      ? el(
          'div',
          { class: 'col', style: 'gap:2px' },
          el('span', { class: 'caps accent', style: 'padding:4px 6px' }, 'From Claude'),
          theirs.slice(-30).reverse().map(row),
        )
      : null,
  ];
}
export function imageModal(m: ImageModal): HTMLDivElement {
  const x = tx(m.env),
    list = x.images,
    i = list.findIndex((g) => g.id === m.id),
    g = list[i];
  if (!g)
    return el(
      'div',
      { class: 'dialog', role: 'dialog', 'aria-modal': 'true' },
      el('h2', {}, 'That image is gone'),
      el('div', { class: 'actions' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
    );
  const go = (d: number): void => {
    const n = list[(i + d + list.length) % list.length];
    if (!n) return;
    m.id = n.id;
    m.zoom = 'fit';
    x.selImage = n.id;
    renderModal();
    schedule();
  };
  const s = activeSession(m.env),
    many = list.length > 1;
  const img = el('img', { src: g.url, alt: g.name, draggable: 'false' });
  const stage = el('div', { class: 'vstage' + (m.zoom === 'fit' ? ' fit' : '') }, img);
  const pct = el('span', { class: 'pct' }, m.zoom === 'fit' ? 'Fit' : Math.round(m.zoom * 100) + '%');
  const current = (): number => (m.zoom === 'fit' ? (g.w && img.clientWidth ? img.clientWidth / g.w : 1) : m.zoom);
  const zoom = (z: ImageZoom): void => {
    m.zoom = z === 'fit' ? 'fit' : Math.max(0.1, Math.min(8, z));
    renderModal();
  };
  if (m.zoom !== 'fit' && g.w) {
    img.style.width = Math.round(g.w * m.zoom) + 'px';
    img.style.maxWidth = 'none';
    img.style.maxHeight = 'none';
  } else
    requestAnimationFrame(() => {
      if (g.w && img.clientWidth) pct.textContent = Math.round((img.clientWidth / g.w) * 100) + '%';
    });
  const film = (v: TerminalImage): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'film' + (v === g ? ' on' : ''),
        onclick: () => {
          m.id = v.id;
          m.zoom = 'fit';
          x.selImage = v.id;
          renderModal();
          schedule();
        },
      },
      thumb(v, v.from === 'claude' ? 'wide lg' : 'lg'),
      el(
        'span',
        { class: 'col', style: 'gap:1px;min-width:0' },
        el('span', { class: 'white nowrap', style: 'font-size:12.5px;font-weight:600' }, imageTitle(v)),
        el('span', { class: 'tiny mute nowrap' }, v.from === 'you' ? 'You pasted it' : 'From Claude'),
      ),
    );
  return el(
    'div',
    {
      class: 'dialog wide viewer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': g.name,
      tabindex: '-1',
      'data-autofocus': '1',
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key === 'ArrowRight' && many) {
          ev.preventDefault();
          go(1);
        } else if (ev.key === 'ArrowLeft' && many) {
          ev.preventDefault();
          go(-1);
        } else if (ev.key === ' ') {
          ev.preventDefault();
          closeModal();
        }
      },
    },
    el(
      'div',
      { class: 'ehead' },
      el('span', { class: 'caps accent nowrap' }, 'Image ' + (i + 1) + ' of ' + list.length),
      el(
        'span',
        { class: 'white nowrap', style: 'font-size:15px;font-weight:700;letter-spacing:-.015em;margin-left:4px' },
        g.name,
      ),
      el(
        'span',
        { class: 'small mute grow ell' },
        imageMeta(g) + ' · ' + (g.from === 'you' ? 'pasted at ' : 'saved at ') + clock(g.at),
      ),
      s && !s.exited
        ? el(
            'button',
            {
              class: 'btn primary sm',
              'data-tip': 'Types its path into the prompt of ' + s.name,
              onclick: () => {
                closeModal();
                sendPaths(s, [g.path]);
              },
            },
            'Send to Claude again',
          )
        : null,
      el('button', { class: 'btn sm', onclick: () => copyImage(g) }, 'Copy image'),
      el('button', { class: 'btn sm', onclick: () => copyText(g.path, 'Path copied') }, 'Copy path'),
      el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'Show in the file manager',
          'data-tip': 'Show in the file manager',
          onclick: () => reveal(g.path),
        },
        ic('folder', 15),
      ),
      el('button', { class: 'btn sm', onclick: closeModal }, 'Close', el('kbd', {}, 'Esc')),
    ),
    el(
      'div',
      { class: 'vwrap' },
      stage,
      many
        ? el(
            'button',
            { class: 'vnav', style: 'left:14px', 'aria-label': 'Previous image', onclick: () => go(-1) },
            ic('left', 17),
          )
        : null,
      many
        ? el(
            'button',
            { class: 'vnav', style: 'right:14px', 'aria-label': 'Next image', onclick: () => go(1) },
            ic('right', 17),
          )
        : null,
      el(
        'div',
        { class: 'vzoom' },
        el('button', { 'aria-label': 'Zoom out', onclick: () => zoom(current() / 1.25) }, ic('minus', 14)),
        pct,
        el('button', { 'aria-label': 'Zoom in', onclick: () => zoom(current() * 1.25) }, ic('plus', 14)),
        el('span', { class: 'vsep', 'aria-hidden': 'true' }),
        el('button', { class: 'txt' + (m.zoom === 'fit' ? ' on' : ''), onclick: () => zoom('fit') }, 'Fit'),
        el('button', { class: 'txt' + (m.zoom === 1 ? ' on' : ''), onclick: () => zoom(1) }, '100%'),
      ),
    ),
    el(
      'div',
      { class: 'vfilm' },
      list.slice(-12).map(film),
      el('span', { class: 'grow' }),
      many
        ? el(
            'span',
            { class: 'row tiny mute nowrap', style: 'gap:6px' },
            el('kbd', {}, '←'),
            el('kbd', {}, '→'),
            'Previous and next',
          )
        : null,
    ),
  );
}
