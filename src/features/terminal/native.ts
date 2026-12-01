import { allSessions } from '../../app/selectors.js';
import { S, curEnv, tx } from '../../app/state.js';
import type { DesktopTerminal, OccluderRect } from '../../platform/desktop.js';
import { bridge, desktop } from '../../platform/desktop.js';

export const nativeTerm = (): boolean => !!(desktop && desktop.native && desktop.terminal);
export function nativeHost(): DesktopTerminal {
  const terminal = bridge().terminal;
  if (!terminal) throw new Error('The desktop bridge has no native terminal');
  return terminal;
}
export let nsRaf = 0,
  nsTimer: number | ReturnType<typeof setTimeout> = 0,
  nsUntil = 0,
  nsOcc = '';
let watching = false;
export function nativeSync(ms = 0): void {
  if (!nativeTerm()) return;
  nsUntil = Math.max(nsUntil, performance.now() + ms);
  nativeNext();
}
function nativeNext(): void {
  if (nsRaf || nsTimer) return;
  nsRaf = requestAnimationFrame(nativeFrame);
  nsTimer = setTimeout(nativeFrame, 50);
}
function overlayRects(): OccluderRect[] {
  const out: OccluderRect[] = [];
  const add = (n: Element): void => {
    const r = n.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  };
  for (const id of ['over', 'palette-root', 'menu-root', 'toast-root']) {
    const root = document.getElementById(id);
    if (root) for (const c of root.children) add(c);
  }
  for (const n of document.querySelectorAll('body > .tip')) add(n);
  const panel = document.querySelector('#quick-root .qterm'),
    env = curEnv(),
    q = env && tx(env).quick;
  if (panel) {
    const r = panel.getBoundingClientRect();
    if (r.width > 0 && r.height > 0)
      out.push({ x: r.left, y: r.top, w: r.width, h: r.height, skip: q && q.native ? q.native.id : null });
  }
  return out;
}
interface Placing {
  busy: boolean;
  next: (() => unknown) | null;
}
const placing = new WeakMap<object, Placing>();
function place(t: object, move: () => unknown): void {
  const q = placing.get(t) ?? { busy: false, next: null };
  placing.set(t, q);
  if (q.busy) {
    q.next = move;
    return;
  }
  q.busy = true;
  const done = (): void => {
    q.busy = false;
    const next = q.next;
    q.next = null;
    if (next) place(t, next);
  };
  let moved: unknown = null;
  try {
    moved = move();
  } catch {}
  Promise.resolve(moved).then(done, done);
}
export function nativeFrame(): void {
  cancelAnimationFrame(nsRaf);
  clearTimeout(nsTimer);
  nsRaf = 0;
  nsTimer = 0;
  if (!S.config) return;
  const occ = overlayRects(),
    key = JSON.stringify(occ);
  if (key !== nsOcc) {
    nsOcc = key;
    Promise.resolve(nativeHost().setOccluders(occ)).catch(() => {});
  }
  for (const s of allSessions()) {
    const t = s.native;
    if (!t) continue;
    const r = s.host.isConnected ? s.host.getBoundingClientRect() : null;
    const vis = !!r && r.width > 20 && r.height > 20;
    const rk = r && vis ? [r.left, r.top, r.width, r.height].map(Math.round).join(',') : '';
    if (rk === s.rectKey) continue;
    s.rectKey = rk;
    const box = r && vis ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
    place(t, () => (box ? t.setRect(box) : t.hide()));
  }
  if (performance.now() < nsUntil) nativeNext();
}
export function watchNative(): void {
  if (!nativeTerm() || watching) return;
  watching = true;
  const mo = new MutationObserver(() => nativeSync(450));
  mo.observe(document.body, {
    attributes: true,
    attributeFilter: [
      'data-drawer',
      'data-term',
      'data-max',
      'data-omax',
      'data-dock',
      'data-size',
      'data-rail',
      'data-stack',
      'class',
      'style',
    ],
    childList: true,
  });
  for (const id of ['quick-root', 'over', 'palette-root', 'menu-root', 'toast-root']) {
    const root = document.getElementById(id);
    if (root) mo.observe(root, { childList: true, subtree: true, attributes: true });
  }
  window.addEventListener('resize', () => nativeSync(200));
}
