import { reveal } from '../../../app/reveal.js';
import { schedule } from '../../../app/scheduler.js';
import type { EditorTab } from '../../../app/state.js';
import { S } from '../../../app/state.js';
import { baseName } from '../../../shared/path.js';
import type { Child } from '../../../ui/dom.js';
import { el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { apiMd } from '../../../ui/markdown.js';
import { bytesLabel, extOf } from '../domain/kind.js';
import { nextZoom, zoomLabel } from '../domain/zoom.js';
import { openLink, openOutside, setView, setZoom } from '../service.js';

interface ImageView {
  readonly root: HTMLElement;
  readonly img: HTMLImageElement;
  url: string;
  width: number;
  height: number;
}
interface TextView {
  readonly root: HTMLElement;
  text: string | null;
}
const images = new WeakMap<EditorTab, ImageView>(),
  previews = new WeakMap<EditorTab, TextView>(),
  cards = new WeakMap<EditorTab, HTMLElement>();
const SVG_URL = 'data:image/svg+xml;charset=utf-8,';
const finderName = (): string => (S.platform === 'darwin' ? 'Show in Finder' : 'Show in the file manager');
const sourceText = (tab: EditorTab): string => (tab.doc ? tab.doc.text() : '');
export const showsImage = (tab: EditorTab): boolean => !!tab.image || (tab.kind === 'svg' && tab.view === 'preview');
export const showsPreview = (tab: EditorTab): boolean => tab.kind === 'markdown' && tab.view === 'preview';
const imageUrl = (tab: EditorTab): string =>
  tab.image ? tab.image.url : SVG_URL + encodeURIComponent(sourceText(tab));
const imageBytes = (tab: EditorTab): number =>
  tab.image ? tab.image.bytes : new TextEncoder().encode(sourceText(tab)).length;
function scaleNow(tab: EditorTab, view: ImageView): number {
  if (tab.zoom !== 'fit') return tab.zoom;
  const shown = view.img.getBoundingClientRect().width;
  return view.width && shown ? shown / view.width : 1;
}
function newImageView(tab: EditorTab): ImageView {
  const img = el('img', { alt: baseName(tab.path), draggable: 'false' });
  const view: ImageView = { root: el('div', { class: 'edviewer' }, img), img, url: '', width: 0, height: 0 };
  img.addEventListener('load', () => {
    view.width = img.naturalWidth;
    view.height = img.naturalHeight;
    schedule();
  });
  img.addEventListener('click', () => setZoom(tab, tab.zoom === 'fit' ? 1 : 'fit'));
  images.set(tab, view);
  return view;
}
export function imageView(tab: EditorTab): HTMLElement {
  const view = images.get(tab) ?? newImageView(tab),
    url = imageUrl(tab),
    fit = tab.zoom === 'fit';
  if (view.url !== url) {
    view.url = url;
    view.img.src = url;
  }
  view.root.classList.toggle('fit', fit);
  view.img.style.width = fit || !view.width ? '' : Math.round(view.width * Number(tab.zoom)) + 'px';
  view.img.title = fit ? 'Click to see it at its real size' : 'Click to fit it to the window';
  return view.root;
}
export function imageTools(tab: EditorTab): Child {
  const step = (direction: 1 | -1): void => {
    const view = images.get(tab);
    setZoom(tab, nextZoom(view ? scaleNow(tab, view) : 1, direction));
  };
  const tool = (label: string, icon: string, run: () => void, on = false): HTMLButtonElement =>
    el(
      'button',
      { class: 'iconbtn xs' + (on ? ' on' : ''), 'aria-label': label, 'data-tip': label, onclick: run },
      ic(icon, 13),
    );
  return el(
    'div',
    { class: 'edtools', role: 'toolbar', 'aria-label': 'Zoom' },
    tool('Zoom out', 'minus', () => step(-1)),
    el('span', { class: 'edzoom' }, zoomLabel(tab.zoom)),
    tool('Zoom in', 'plus', () => step(1)),
    tool('Fit to the window', 'shrink', () => setZoom(tab, 'fit'), tab.zoom === 'fit'),
    tool('Real size', 'grow', () => setZoom(tab, 1), tab.zoom === 1),
  );
}
export function imageStatus(tab: EditorTab): Child[] {
  const view = images.get(tab);
  return [
    view && view.width ? el('span', {}, view.width + ' × ' + view.height) : null,
    el('span', {}, bytesLabel(imageBytes(tab))),
    el('span', {}, zoomLabel(tab.zoom)),
    el('span', {}, extOf(tab.path).toUpperCase()),
  ];
}
export function viewSwitch(tab: EditorTab): Child {
  if (!tab.doc || (tab.kind !== 'svg' && tab.kind !== 'markdown')) return null;
  const choice = (view: 'source' | 'preview', label: string): HTMLButtonElement =>
    el(
      'button',
      {
        class: tab.view === view ? 'on' : '',
        'aria-pressed': tab.view === view ? 'true' : 'false',
        onclick: () => setView(tab, view),
      },
      label,
    );
  return el(
    'div',
    { class: 'seg', role: 'group', 'aria-label': 'What to see' },
    tab.kind === 'svg'
      ? [choice('preview', 'Image'), choice('source', 'Source')]
      : [choice('source', 'Source'), choice('preview', 'Preview')],
  );
}
export function markdownView(tab: EditorTab): HTMLElement {
  const view = previews.get(tab) ?? { root: el('div', { class: 'edmdwrap' }), text: null },
    text = sourceText(tab);
  previews.set(tab, view);
  if (view.text !== text) {
    view.text = text;
    fill(view.root, el('div', { class: 'apimd edmd' }, apiMd(text, openLink)));
  }
  return view.root;
}
export function cardView(tab: EditorTab): HTMLElement {
  const made = cards.get(tab);
  if (made || !tab.card) return made ?? el('div');
  const card = el(
    'div',
    { class: 'edcard' },
    el('span', { class: 'edmark' }, ic('file', 22)),
    el('h2', {}, tab.card.what),
    el('code', { class: 'mute' }, tab.path),
    el('p', { class: 'edwhy soft' }, tab.card.why),
    el(
      'div',
      { class: 'row' },
      el('button', { class: 'btn primary', onclick: () => openOutside(tab) }, 'Open with the default app'),
      el('button', { class: 'btn', onclick: () => void reveal(tab.full) }, finderName()),
    ),
  );
  cards.set(tab, card);
  return card;
}
export function cardStatus(tab: EditorTab): Child[] {
  if (!tab.card) return [];
  return [el('span', {}, tab.card.what), tab.card.bytes == null ? null : el('span', {}, bytesLabel(tab.card.bytes))];
}
