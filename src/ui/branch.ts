import { EASE, canAnimate, clock } from './motion.js';

export interface BranchShape {
  readonly trunk: number;
  readonly radius: number;
  readonly end: number;
}
export interface BranchPaths {
  readonly base: string;
  readonly reach: string;
}
const SVG = 'http://www.w3.org/2000/svg';
const RADIUS = 8;
const RUN = 9;
const ROOM = 12;
const DEFAULT_TRUNK = 10;
const DRAW_MS = 400;
const RETRACT_MS = 200;
const FOLD_MS = 300;
const GLIDE_MS = 220;

const n = (value: number): string => String(Math.round(value * 100) / 100);
const elbow = (y: number, s: BranchShape): string =>
  'Q' + n(s.trunk) + ' ' + n(y) + ' ' + n(s.trunk + s.radius) + ' ' + n(y) + 'H' + n(s.end);
const turn = (y: number, s: BranchShape): number => Math.max(0, y - s.radius);
const reachTo = (y: number, s: BranchShape): string => 'M' + n(s.trunk) + ' 0V' + n(turn(y, s)) + elbow(y, s);

export function branchPaths(ys: readonly number[], reach: number | null, s: BranchShape): BranchPaths {
  const last = ys[ys.length - 1];
  if (last === undefined) return { base: '', reach: '' };
  const base =
    'M' +
    n(s.trunk) +
    ' 0V' +
    n(turn(last, s)) +
    ys.map((y) => 'M' + n(s.trunk) + ' ' + n(turn(y, s)) + elbow(y, s)).join('');
  const chosen = reach === null ? undefined : ys[reach];
  return { base, reach: chosen === undefined ? '' : reachTo(chosen, s) };
}
export function branchAttrs(id: string, trunk: number): Record<string, string> {
  return { 'data-branch': id, 'data-trunk': String(trunk), style: 'padding-left:' + (trunk + ROOM) + 'px' };
}
export function asTwig<T extends Element>(node: T, key: string, chosen = false): T {
  node.setAttribute('data-twig', key);
  if (chosen) node.setAttribute('data-reach', '');
  return node;
}

interface Move {
  readonly from: string | null;
  readonly fresh: boolean;
  readonly at: number;
}
interface Glide {
  readonly from: number;
  readonly at: number;
}
interface Close {
  readonly ghost: HTMLElement;
  readonly at: number;
}
interface Measured {
  readonly twigs: readonly Element[];
  readonly ys: readonly number[];
  readonly at: number;
  readonly shape: BranchShape;
  readonly paths: BranchPaths;
}
interface Marked {
  readonly holder: HTMLElement;
  readonly current: string;
}
let known = new Map<string, string | null>();
let live = new Map<string, HTMLElement>();
let traced = false;
let markAt: number | null = null;
let glide: Glide | null = null;
let settleUntil = 0;
let settling = false;
let tracedRoot: ParentNode | null = null;
let marked: Marked | null = null;
const moves = new Map<string, Move>();
const closes = new Map<string, Close>();

function line(d: string, cls: string): SVGPathElement {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', cls);
  path.setAttribute('pathLength', '1');
  return path;
}
function stroke(path: SVGPathElement, from: 'drawn' | 'empty', ms: number, delay: number, elapsed: number): void {
  if (!canAnimate(path)) return;
  const drawn = { strokeDasharray: '1 2', strokeDashoffset: '0' },
    empty = { strokeDasharray: '1 2', strokeDashoffset: '1' };
  const drawing = path.animate(from === 'empty' ? [empty, drawn] : [drawn, empty], {
    duration: ms,
    delay,
    easing: EASE,
    fill: from === 'empty' ? 'backwards' : 'both',
  });
  drawing.currentTime = elapsed;
}
function unfold(branch: HTMLElement, elapsed: number): void {
  if (!canAnimate(branch) || elapsed >= FOLD_MS) return;
  const height = branch.scrollHeight;
  if (!height) return;
  branch.style.overflow = 'clip';
  const done = (): void => {
    branch.style.overflow = '';
  };
  const fold = branch.animate(
    [
      { height: '0px', opacity: '0' },
      { height: height + 'px', opacity: '1' },
    ],
    { duration: FOLD_MS, easing: EASE },
  );
  fold.currentTime = elapsed;
  fold.onfinish = done;
  fold.oncancel = done;
}
const centre = (node: Element, top: number): number => {
  const box = node.getBoundingClientRect();
  return box.top + box.height / 2 - top;
};
const isGhost = (node: Element): boolean => !!node.closest('[data-ghost]');
const branchesOf = (root: ParentNode): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>('.branch')].filter((branch) => !isGhost(branch));
function measure(branch: HTMLElement): Measured | null {
  const twigs = [...branch.querySelectorAll(':scope > [data-twig], :scope > .twigs > [data-twig]')];
  if (!twigs.length) return null;
  const trunk = Number(branch.dataset.trunk) || DEFAULT_TRUNK,
    shape: BranchShape = { trunk, radius: RADIUS, end: trunk + RUN },
    top = branch.getBoundingClientRect().top,
    ys = twigs.map((twig) => centre(twig.querySelector('[data-anchor]') ?? twig, top)),
    at = twigs.findIndex((twig) => twig.hasAttribute('data-reach'));
  return { twigs, ys, at, shape, paths: branchPaths(ys, at < 0 ? null : at, shape) };
}
function replay(svg: SVGSVGElement, branch: HTMLElement, move: Move, old: string): void {
  if (!canAnimate(svg)) return;
  const elapsed = clock() - move.at,
    wait = old ? RETRACT_MS / 2 : move.fresh ? FOLD_MS / 2 : 0;
  if (move.fresh) unfold(branch, elapsed);
  if (old && elapsed < RETRACT_MS) {
    const leaving = line(old, 'reach leaving');
    svg.append(leaving);
    stroke(leaving, 'drawn', RETRACT_MS, 0, elapsed);
  }
  const path = svg.querySelector<SVGPathElement>('path.reach');
  if (path && elapsed < wait + DRAW_MS) stroke(path, 'empty', DRAW_MS, wait, elapsed);
}
function traceBranch(branch: HTMLElement, now: Map<string, string | null>, nodes: Map<string, HTMLElement>): void {
  branch.querySelector(':scope > svg.bsvg')?.remove();
  const drawn = measure(branch);
  if (!drawn) return;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'bsvg');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(line(drawn.paths.base, 'base'));
  if (drawn.paths.reach) svg.append(line(drawn.paths.reach, 'reach'));
  branch.append(svg);
  const id = branch.dataset.branch ?? '',
    key = drawn.at < 0 ? null : (drawn.twigs[drawn.at]?.getAttribute('data-twig') ?? null),
    fresh = !known.has(id),
    before = known.get(id) ?? null;
  now.set(id, key);
  nodes.set(id, branch);
  if (traced && (fresh || before !== key)) moves.set(id, { from: before, fresh, at: clock() });
  const move = moves.get(id);
  if (!move) return;
  if (move.fresh) settleFor(move.at + FOLD_MS);
  const left = move.from === null ? -1 : drawn.twigs.findIndex((twig) => twig.getAttribute('data-twig') === move.from);
  replay(svg, branch, move, left < 0 ? '' : branchPaths(drawn.ys, left, drawn.shape).reach);
}
function ghostOf(branch: HTMLElement): HTMLElement {
  const ghost = document.createElement('div');
  ghost.setAttribute('data-ghost', '');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.append(branch.cloneNode(true));
  for (const copy of ghost.querySelectorAll('[id], [data-fid], [data-scroll], [data-tip]'))
    for (const name of ['id', 'data-fid', 'data-scroll', 'data-tip']) copy.removeAttribute(name);
  return ghost;
}
function traceShut(holder: HTMLElement, shut: Set<string>): void {
  const id = holder.dataset.shut ?? '',
    was = live.get(id);
  shut.add(id);
  holder.replaceChildren();
  holder.classList.remove('closing');
  if (traced && known.has(id) && was && canAnimate(holder)) closes.set(id, { ghost: ghostOf(was), at: clock() });
  const close = closes.get(id);
  if (!close) return;
  const elapsed = clock() - close.at;
  if (elapsed >= FOLD_MS) {
    closes.delete(id);
    return;
  }
  holder.append(close.ghost);
  holder.classList.add('closing');
  const fold = holder.animate(
    [
      { height: holder.offsetHeight + 'px', opacity: '1' },
      { height: '0px', opacity: '0' },
    ],
    { duration: FOLD_MS, easing: EASE, fill: 'forwards' },
  );
  fold.currentTime = elapsed;
  fold.onfinish = () => {
    if (close.ghost.parentElement !== holder) return;
    holder.replaceChildren();
    holder.classList.remove('closing');
    fold.cancel();
  };
  settleFor(close.at + FOLD_MS);
}
function follow(): void {
  if (tracedRoot)
    for (const branch of branchesOf(tracedRoot)) {
      const drawn = measure(branch),
        svg = branch.querySelector(':scope > svg.bsvg');
      if (!drawn || !svg) continue;
      svg.querySelector('path.base')?.setAttribute('d', drawn.paths.base);
      svg.querySelector('path.reach:not(.leaving)')?.setAttribute('d', drawn.paths.reach);
    }
  if (marked) placeMark(marked.holder, marked.current);
}
function settleFor(until: number): void {
  settleUntil = Math.max(settleUntil, until);
  if (settling || typeof requestAnimationFrame !== 'function') return;
  settling = true;
  const step = (): void => {
    follow();
    if (clock() < settleUntil) requestAnimationFrame(step);
    else settling = false;
  };
  requestAnimationFrame(step);
}
export function traceBranches(root: ParentNode): void {
  const now = new Map<string, string | null>(),
    nodes = new Map<string, HTMLElement>(),
    shut = new Set<string>(),
    over = clock() - (RETRACT_MS + FOLD_MS + DRAW_MS);
  tracedRoot = root;
  for (const branch of branchesOf(root)) traceBranch(branch, now, nodes);
  for (const holder of root.querySelectorAll<HTMLElement>('[data-shut]')) if (!isGhost(holder)) traceShut(holder, shut);
  for (const [id, move] of moves) if (!now.has(id) || move.at < over) moves.delete(id);
  for (const id of [...closes.keys()]) if (!shut.has(id)) closes.delete(id);
  known = now;
  live = nodes;
  traced = true;
  if (clock() < settleUntil) follow();
}
function placeMark(holder: HTMLElement, current: string): number | null {
  const row = holder.querySelector(current),
    mark = holder.querySelector<HTMLElement>(':scope > .bmark');
  if (!row || !mark) return null;
  const at = centre(row.querySelector('[data-anchor]') ?? row, holder.getBoundingClientRect().top) + holder.scrollTop;
  mark.style.top = n(at) + 'px';
  return at;
}
export function traceMarker(holder: HTMLElement | null, current: string): void {
  if (!holder) return;
  holder.querySelector(':scope > .bmark')?.remove();
  marked = { holder, current };
  if (!holder.querySelector(current)) {
    markAt = null;
    glide = null;
    return;
  }
  const mark = document.createElement('span');
  mark.className = 'bmark';
  mark.setAttribute('aria-hidden', 'true');
  holder.append(mark);
  const at = placeMark(holder, current) ?? 0,
    folding = clock() < settleUntil;
  if (markAt !== null && markAt !== at && !folding) glide = { from: markAt, at: clock() };
  markAt = at;
  if (!glide || folding || !canAnimate(mark)) return;
  const elapsed = clock() - glide.at;
  if (elapsed >= GLIDE_MS) {
    glide = null;
    return;
  }
  const gliding = mark.animate(
    [{ transform: 'translateY(' + n(glide.from - at) + 'px)' }, { transform: 'translateY(0)' }],
    { duration: GLIDE_MS, easing: EASE },
  );
  gliding.currentTime = elapsed;
}
