import { sizeClass } from '../shared/viewport.js';
import { $ } from '../ui/dom.js';
import { saveConfig } from './config.js';
import { render } from './scheduler.js';
import { activeSession } from './selectors.js';
import type { DockMode } from './state.js';
import { S, curEnv } from './state.js';

function focusActiveSession(): void {
  const env = curEnv();
  const s = env ? activeSession(env) : null;
  if (s && s.opened) s.t.focus();
}

export const stacked = (): boolean => S.size === 'compact' || S.size === 'medium';
export const termShown = (): boolean =>
  S.config.termOpen == null ? sizeClass(window.innerWidth) === 'wide' : !!S.config.termOpen;
export function applyLayout(): void {
  const b = document.body,
    size = sizeClass(window.innerWidth);
  S.size = size;
  b.dataset.size = size;
  const stack = stacked();
  b.toggleAttribute('data-stack', stack);
  if (window.innerHeight < 620) b.dataset.short = '1';
  else delete b.dataset.short;
  b.dataset.dock = S.config.dock === 'terminal' ? 'terminal' : 'output';
  if (stack) S.omax = false;
  if (S.max) b.dataset.max = '1';
  else delete b.dataset.max;
  if (S.omax) b.dataset.omax = '1';
  else delete b.dataset.omax;
  b.dataset.drawer = stack && !S.config.drawerOpen && !S.max ? 'closed' : 'open';
  b.dataset.out = stack || S.config.outOpen || S.omax ? 'open' : 'closed';
  b.dataset.term = !stack && !termShown() && !S.max ? 'closed' : 'open';
  if (size !== 'compact') S.sideOpen = false;
  b.toggleAttribute('data-rail', size === 'compact' || !!S.config.sideCollapsed);
  const out = $('#out'),
    home = stack ? $('#dock') : $('#work');
  if (out && home && out.parentElement !== home) home.append(out);
  applySideSize();
  applyRpanelSize();
  applyOutSize();
}
export function setDock(mode: DockMode, focus?: boolean): void {
  if (stacked()) {
    S.config.dock = mode;
    S.config.drawerOpen = true;
  } else if (mode === 'terminal') S.config.termOpen = true;
  else S.config.outOpen = true;
  saveConfig();
  applyLayout();
  render();
  if (mode === 'terminal' && focus !== false) focusActiveSession();
}
export function revealOutput(): void {
  if (!stacked() && !S.config.outOpen && $('#out')) {
    S.config.outOpen = true;
    saveConfig();
    applyLayout();
  }
}
export function setOutput(open: boolean): void {
  S.config.outOpen = open;
  if (!open) S.omax = false;
  saveConfig();
  applyLayout();
  render();
}
export function setTerminal(open: boolean): void {
  S.config.termOpen = open;
  if (!open) S.max = false;
  saveConfig();
  applyLayout();
  render();
  if (open) focusActiveSession();
}
export function setDrawer(open: boolean): void {
  S.config.drawerOpen = open;
  if (!open) S.max = false;
  saveConfig();
  applyLayout();
  render();
}
export function toggleMax(): void {
  S.max = !S.max;
  if (S.max) S.omax = false;
  applyLayout();
  render();
}
export function toggleOutMax(): void {
  S.omax = !S.omax;
  if (S.omax) {
    S.max = false;
    S.config.outOpen = true;
  }
  applyLayout();
  render();
}
export function applyOutSize(): void {
  const dock = $('#dock'),
    out = $('#out'),
    body = dock && dock.parentElement;
  if (!dock || !out || !body) return;
  const box = body.getBoundingClientRect(),
    c = S.config;
  dock.style.width = '';
  dock.style.height = '';
  out.style.height = '';
  document.body.toggleAttribute('data-dockfixed', S.size === 'wide' && !!c.wideWidth && !S.max);
  if (stacked()) {
    if (!S.max && document.body.dataset.drawer !== 'closed')
      dock.style.height =
        Math.max(160, Math.min(c.outHeight || Math.round(box.height * 0.44), box.height - 130)) + 'px';
  } else {
    if (!S.max) {
      if (S.size === 'wide') {
        if (c.wideWidth) dock.style.width = Math.max(420, Math.min(c.wideWidth, box.width - 420)) + 'px';
      } else
        dock.style.width =
          Math.max(
            320,
            Math.min(c.termWidth || Math.max(480, Math.min(760, Math.round(box.width * 0.5))), box.width - 360),
          ) + 'px';
    }
    if (c.outOpen && !S.omax) out.style.height = Math.max(150, Math.min(c.outPanelH || 280, box.height - 190)) + 'px';
  }
  const bar = $('#resizer');
  if (bar) bar.setAttribute('aria-orientation', stacked() ? 'horizontal' : 'vertical');
}
export const railed = (): boolean => (S.size === 'compact' ? !S.sideOpen : !!S.config.sideCollapsed);
export function toggleSide(): void {
  if (S.size === 'compact') S.sideOpen = !S.sideOpen;
  else {
    S.config.sideCollapsed = !S.config.sideCollapsed;
    saveConfig();
  }
  applyLayout();
  render();
}
export function applySideSize(): void {
  const side = $('#side');
  if (!side) return;
  side.style.width =
    document.body.hasAttribute('data-rail') || !S.config.sideWidth
      ? ''
      : Math.max(232, Math.min(S.config.sideWidth, 440, window.innerWidth - 560)) + 'px';
}
export function applyRpanelSize(): void {
  const panel = $('#rpanel');
  if (!panel) return;
  const width = S.config.rpanelWidth;
  panel.style.width = width ? Math.max(220, Math.min(width, 640, window.innerWidth - 640)) + 'px' : '';
}
