import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fill } from '../../ui/dom.js';
import { applyRpanelSize } from '../layout.js';
import { S } from '../state.js';
import { resetState } from './fake-state.js';
import { skeleton } from './skeleton.js';

const key = (sel: string, k: string): void => {
  document.querySelector(sel)?.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true }));
};
const dblclick = (sel: string): void => {
  document.querySelector(sel)?.dispatchEvent(new MouseEvent('dblclick'));
};

beforeEach(() => {
  vi.useFakeTimers();
  resetState();
  const app = document.createElement('div');
  app.id = 'app';
  document.body.replaceChildren(app);
  fill(app, skeleton());
});
afterEach(() => {
  vi.useRealTimers();
});

describe('skeleton', () => {
  it('lays out the regions every view fills, in order', () => {
    const app = document.querySelector('#app');
    expect([...(app?.children ?? [])].map((n) => n.id || n.className)).toEqual(['side', 'sresizer', 'main']);
    expect([...document.querySelectorAll('[id]')].map((n) => n.id)).toEqual([
      'app',
      'side',
      'sresizer',
      'head',
      'banners',
      'work',
      'tabs',
      'pane',
      'oresizer',
      'out',
      'ohead',
      'ohl',
      'jobs',
      'ohr',
      'log',
      'composer',
      'resizer',
      'dock',
      'drawerbar',
      'tcard',
      'thead',
      'tmount',
      'ttray',
      'tstatus',
      'timgs',
      'rresizer',
      'rpanel',
    ]);
  });
  it('labels the landmarks and the separators', () => {
    const attr = (sel: string, name: string): string | null | undefined =>
      document.querySelector(sel)?.getAttribute(name);
    expect(attr('#tabs', 'aria-label')).toBe('Sections');
    expect(attr('#out', 'aria-label')).toBe('Output');
    expect(attr('#jobs', 'role')).toBe('tablist');
    expect(attr('#jobs', 'aria-label')).toBe('Commands');
    expect(attr('#log', 'role')).toBe('log');
    expect(attr('#tcard', 'aria-label')).toBe('Terminal');
    expect(attr('#timgs', 'aria-label')).toBe('Images');
    expect(attr('#rpanel', 'aria-label')).toBe('Side panel');
    for (const [sel, label, orientation] of [
      ['#sresizer', 'Resize the list of environments', 'vertical'],
      ['#oresizer', 'Resize the output', 'horizontal'],
      ['#resizer', 'Resize the terminal panel', 'vertical'],
      ['#rresizer', 'Resize the side panel', 'vertical'],
    ] as const) {
      expect(attr(sel, 'role')).toBe('separator');
      expect(attr(sel, 'tabindex')).toBe('0');
      expect(attr(sel, 'aria-label')).toBe(label);
      expect(attr(sel, 'aria-orientation')).toBe(orientation);
      expect(attr(sel, 'title')).toBe('Drag to resize · double-click to reset');
    }
  });
  it('resizes the panels with the arrow keys and resets them with a double click', () => {
    key('#sresizer', 'ArrowRight');
    expect(S.config.sideWidth).toBe(16);
    key('#sresizer', 'ArrowUp');
    expect(S.config.sideWidth).toBe(16);
    dblclick('#sresizer');
    expect('sideWidth' in S.config).toBe(false);
    key('#oresizer', 'ArrowUp');
    expect(S.config.outPanelH).toBe(24);
    dblclick('#oresizer');
    expect('outPanelH' in S.config).toBe(false);
    key('#resizer', 'ArrowLeft');
    expect(S.config.termWidth).toBe(24);
    S.size = 'wide';
    key('#resizer', 'ArrowRight');
    expect(S.config.wideWidth).toBe(-24);
    dblclick('#resizer');
    expect('wideWidth' in S.config).toBe(false);
    S.size = 'compact';
    key('#resizer', 'ArrowUp');
    expect(S.config.outHeight).toBe(24);
    key('#rresizer', 'ArrowLeft');
    expect(S.config.rpanelWidth).toBe(16);
    key('#rresizer', 'ArrowUp');
    expect(S.config.rpanelWidth).toBe(16);
    dblclick('#rresizer');
    expect('rpanelWidth' in S.config).toBe(false);
  });
  it('keeps the side panel between its narrowest and widest size, and at its own width by default', () => {
    vi.stubGlobal('innerWidth', 1400);
    const width = (): string | undefined => document.querySelector<HTMLElement>('#rpanel')?.style.width;
    S.config.rpanelWidth = 5000;
    applyRpanelSize();
    expect(width()).toBe('640px');
    S.config.rpanelWidth = 10;
    applyRpanelSize();
    expect(width()).toBe('220px');
    S.config.rpanelWidth = 333;
    applyRpanelSize();
    expect(width()).toBe('333px');
    delete S.config.rpanelWidth;
    applyRpanelSize();
    expect(width()).toBe('');
    vi.unstubAllGlobals();
  });
  it('drags the side panel from its left edge', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const bar = document.querySelector<HTMLElement>('#rresizer'),
      body = bar?.parentElement;
    if (!bar || !body) throw new Error('no separator');
    bar.setPointerCapture = vi.fn();
    body.getBoundingClientRect = (): DOMRect => new DOMRect(200, 0, 1200, 800);
    bar.dispatchEvent(new MouseEvent('pointerdown', { clientX: 1100, cancelable: true }));
    bar.dispatchEvent(new MouseEvent('pointermove', { clientX: 1040, cancelable: true }));
    bar.dispatchEvent(new MouseEvent('pointerup', { clientX: 1040, cancelable: true }));
    expect(S.config.rpanelWidth).toBe(360);
    vi.unstubAllGlobals();
  });
  it('follows the pointer once per frame while a separator is dragged and ends on the last position', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const bar = document.querySelector<HTMLElement>('#sresizer');
    if (!bar) throw new Error('no separator');
    bar.setPointerCapture = vi.fn();
    const pointer = (type: string, clientX: number): void => {
      bar.dispatchEvent(new MouseEvent(type, { clientX, cancelable: true }));
    };
    pointer('pointerdown', 250);
    expect(bar.classList.contains('drag')).toBe(true);
    pointer('pointermove', 300);
    pointer('pointermove', 320);
    expect(frames.length).toBe(1);
    expect('sideWidth' in S.config).toBe(false);
    frames[0]?.(0);
    expect(S.config.sideWidth).toBe(320);
    pointer('pointermove', 350);
    pointer('pointerup', 350);
    expect(S.config.sideWidth).toBe(350);
    expect(bar.classList.contains('drag')).toBe(false);
    pointer('pointermove', 400);
    expect(S.config.sideWidth).toBe(350);
    vi.unstubAllGlobals();
  });
});
