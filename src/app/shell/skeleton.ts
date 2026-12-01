import { el } from '../../ui/dom.js';
import { saveConfig } from '../config.js';
import { applyOutSize, applyRpanelSize, applySideSize, stacked } from '../layout.js';
import { S } from '../state.js';
import { required } from './required.js';

export function skeleton(): HTMLElement[] {
  return [
    el('aside', { class: 'side', id: 'side' }),
    sideResizer(),
    el(
      'div',
      { class: 'main' },
      el('header', { class: 'head', id: 'head' }),
      el('div', { id: 'banners' }),
      el(
        'div',
        { class: 'body' },
        el(
          'section',
          { class: 'work', id: 'work' },
          el('nav', { class: 'tabs', id: 'tabs', 'aria-label': 'Sections' }),
          el('div', { class: 'pane', id: 'pane' }),
          outResizer(),
          el(
            'aside',
            { class: 'out', id: 'out', 'aria-label': 'Output' },
            el(
              'div',
              { class: 'ohead', id: 'ohead' },
              el('span', { class: 'ohl', id: 'ohl' }),
              el('div', { class: 'jobs', id: 'jobs', role: 'tablist', 'aria-label': 'Commands' }),
              el('span', { class: 'ohr', id: 'ohr' }),
            ),
            el('div', { class: 'log', id: 'log', role: 'log', tabindex: '0' }),
            el('div', { id: 'composer' }),
          ),
        ),
        resizer(),
        el(
          'div',
          { class: 'dock', id: 'dock' },
          el('div', { class: 'drawerbar', id: 'drawerbar' }),
          el(
            'section',
            { class: 'out tcard', id: 'tcard', 'aria-label': 'Terminal' },
            el('div', { class: 'ohead', id: 'thead' }),
            el(
              'div',
              { class: 'tmain' },
              el(
                'div',
                { class: 'tcol' },
                el('div', { class: 'tmount', id: 'tmount' }),
                el('div', { class: 'ttray', id: 'ttray' }),
                el('div', { class: 'tstatus', id: 'tstatus' }),
              ),
              el('aside', { class: 'timgs', id: 'timgs', 'aria-label': 'Images' }),
            ),
          ),
        ),
        rpanelResizer(),
        el('aside', { class: 'rpanel', id: 'rpanel', 'aria-label': 'Side panel' }),
      ),
    ),
  ];
}
function onDrag(
  bar: HTMLDivElement,
  start: () => ((e: PointerEvent) => number) | null,
  set: (px: number) => void,
): void {
  bar.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    bar.setPointerCapture(ev.pointerId);
    bar.classList.add('drag');
    const at = start();
    if (!at) return;
    let next: number | null = null,
      frame = 0;
    const apply = (): void => {
      frame = 0;
      if (next !== null) set(next);
      next = null;
    };
    const move = (e: PointerEvent): void => {
      next = at(e);
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const up = (): void => {
      cancelAnimationFrame(frame);
      apply();
      bar.classList.remove('drag');
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      saveConfig();
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });
}
function outResizer(): HTMLDivElement {
  const set = (px: number): void => {
    S.config.outPanelH = Math.round(px);
    applyOutSize();
  };
  const bar = el('div', {
    class: 'oresizer',
    id: 'oresizer',
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'horizontal',
    'aria-label': 'Resize the output',
    title: 'Drag to resize · double-click to reset',
  });
  onDrag(
    bar,
    () => {
      const bottom = required('#work').getBoundingClientRect().bottom;
      return (e) => bottom - e.clientY;
    },
    set,
  );
  bar.addEventListener('dblclick', () => {
    delete S.config.outPanelH;
    applyOutSize();
    saveConfig();
  });
  bar.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
    ev.preventDefault();
    set(required('#out').getBoundingClientRect().height + (ev.key === 'ArrowUp' ? 24 : -24));
    saveConfig();
  });
  return bar;
}
function sideResizer(): HTMLDivElement {
  const set = (px: number): void => {
    S.config.sideWidth = Math.round(px);
    applySideSize();
    applyOutSize();
  };
  const bar = el('div', {
    class: 'sresizer',
    id: 'sresizer',
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'vertical',
    'aria-label': 'Resize the list of environments',
    title: 'Drag to resize · double-click to reset',
  });
  onDrag(bar, () => (e) => e.clientX, set);
  bar.addEventListener('dblclick', () => {
    delete S.config.sideWidth;
    applySideSize();
    applyOutSize();
    saveConfig();
  });
  bar.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    set(required('#side').getBoundingClientRect().width + (ev.key === 'ArrowRight' ? 16 : -16));
    saveConfig();
  });
  return bar;
}
function resizer(): HTMLDivElement {
  const key = (): 'outHeight' | 'wideWidth' | 'termWidth' =>
    stacked() ? 'outHeight' : S.size === 'wide' ? 'wideWidth' : 'termWidth';
  const set = (px: number): void => {
    S.config[key()] = Math.round(px);
    applyOutSize();
  };
  const size = (): number => {
    const r = required('#dock').getBoundingClientRect();
    return stacked() ? r.height : r.width;
  };
  const bar = el('div', {
    class: 'resizer',
    id: 'resizer',
    role: 'separator',
    tabindex: '0',
    'aria-label': 'Resize the terminal panel',
    'aria-orientation': 'vertical',
    title: 'Drag to resize · double-click to reset',
  });
  onDrag(
    bar,
    () => {
      const parent = bar.parentElement;
      if (!parent) return null;
      const box = parent.getBoundingClientRect();
      return (e) => (stacked() ? box.bottom - e.clientY : box.right - e.clientX);
    },
    set,
  );
  bar.addEventListener('dblclick', () => {
    delete S.config[key()];
    applyOutSize();
    saveConfig();
  });
  bar.addEventListener('keydown', (ev) => {
    const grow = stacked() ? ev.key === 'ArrowUp' : ev.key === 'ArrowLeft',
      shrink = stacked() ? ev.key === 'ArrowDown' : ev.key === 'ArrowRight';
    if (!grow && !shrink) return;
    ev.preventDefault();
    set(size() + (grow ? 24 : -24));
    saveConfig();
  });
  return bar;
}
function rpanelResizer(): HTMLDivElement {
  const set = (px: number): void => {
    S.config.rpanelWidth = Math.round(px);
    applyRpanelSize();
  };
  const bar = el('div', {
    class: 'rresizer',
    id: 'rresizer',
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'vertical',
    'aria-label': 'Resize the side panel',
    title: 'Drag to resize · double-click to reset',
  });
  onDrag(
    bar,
    () => {
      const parent = bar.parentElement;
      if (!parent) return null;
      const right = parent.getBoundingClientRect().right;
      return (e) => right - e.clientX;
    },
    set,
  );
  bar.addEventListener('dblclick', () => {
    delete S.config.rpanelWidth;
    applyRpanelSize();
    saveConfig();
  });
  bar.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    set(required('#rpanel').getBoundingClientRect().width + (ev.key === 'ArrowLeft' ? 16 : -16));
    saveConfig();
  });
  return bar;
}
