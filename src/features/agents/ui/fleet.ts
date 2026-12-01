import { schedule } from '../../../app/scheduler.js';
import { el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { EASE, canAnimate, clock } from '../../../ui/motion.js';
import { mainLabel, ringOf, statusLabel, stepLabel } from '../domain/fleet.js';
import { compactTokens, modelName, runningTime, tokenBreakdown, totalTokens } from '../domain/format.js';
import { agentsUi, showInTerminal, showSteps, toggleAgent } from '../service.js';
import type { AgentStatus, MainAgent, Step, SubAgent } from '../types.js';
import type { RingRefs } from './glyphs.js';
import { drawRing, ringMark, setAttr, setText, statusGlyph, svg } from './glyphs.js';

const NARROW_BELOW = 640;
const FOLLOW_MS = 520;
const DRAW_MS = 360;
const STAGGER_MS = 45;
const LEAVE_MS = 200;
const LEAVE_STAGGER_MS = 30;
const TREE_ID = 'agtree';
const STEPS_SHOWN = 40;

interface MainRefs {
  readonly root: HTMLDivElement;
  readonly card: HTMLButtonElement;
  readonly glyph: HTMLSpanElement;
  readonly title: HTMLSpanElement;
  readonly meta: HTMLSpanElement;
  readonly word: HTMLSpanElement;
  readonly time: HTMLSpanElement;
  readonly tokens: HTMLSpanElement;
  readonly term: HTMLButtonElement;
  readonly ring: RingRefs;
  readonly phrase: HTMLSpanElement;
  readonly slot: HTMLDivElement;
}
interface SubRefs {
  readonly card: HTMLButtonElement;
  readonly glyph: HTMLSpanElement;
  readonly type: HTMLElement;
  readonly task: HTMLSpanElement;
  readonly word: HTMLSpanElement;
  readonly time: HTMLSpanElement;
  readonly tokens: HTMLSpanElement;
}
interface Frame {
  readonly root: HTMLDivElement;
  readonly col: HTMLDivElement;
  readonly side: HTMLDivElement;
  readonly tree: HTMLDivElement;
  readonly wires: SVGSVGElement;
  readonly dot: SVGCircleElement;
}
interface Popover {
  readonly key: string;
  readonly root: HTMLDivElement;
  readonly title: HTMLDivElement;
  readonly task: HTMLDivElement;
  readonly list: HTMLDivElement;
}
interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
let frame: Frame | null = null,
  narrow = false,
  shown: MainAgent | null = null,
  treeOf: string | null = null,
  popover: Popover | null = null,
  followUntil = 0,
  leftAt = -LEAVE_MS,
  following = false,
  current: string | null = null;
const mains = new Map<string, MainRefs>(),
  subs = new Map<string, SubRefs>(),
  wires = new Map<string, SVGPathElement>();

const stepsKey = (agent: MainAgent, sub: SubAgent): string => agent.id + '/' + sub.id;
const round = (n: number): number => Math.round(n * 10) / 10;
function glyphFor(holder: HTMLSpanElement, status: AgentStatus): void {
  if (holder.dataset.status === status) return;
  holder.dataset.status = status;
  holder.replaceChildren(statusGlyph(status));
}
function clockOf(node: HTMLElement, started: number | null, ended: number | null): void {
  if (started === null) {
    delete node.dataset.agsince;
    setText(node, '');
    return;
  }
  if (ended === null) node.dataset.agsince = String(started);
  else delete node.dataset.agsince;
  setText(node, runningTime((ended ?? Date.now()) - started));
}
export function tickFleet(now: number): void {
  if (!frame || !frame.root.isConnected) return;
  for (const node of frame.root.querySelectorAll<HTMLElement>('[data-agsince]'))
    setText(node, runningTime(now - Number(node.dataset.agsince)));
}
function tokensOf(node: HTMLElement, agent: Pick<MainAgent | SubAgent, 'tokens' | 'status'>): void {
  setText(node, compactTokens(totalTokens(agent.tokens)) + ' tokens');
  setAttr(node, 'title', tokenBreakdown(agent.tokens));
  node.classList.toggle('agclimb', agent.status === 'running');
}
function moveFocus(from: HTMLElement, key: string): boolean {
  if (!frame) return false;
  const cards = [...frame.col.querySelectorAll<HTMLButtonElement>(':scope > .agmain > .agcard')],
    at = cards.findIndex((card) => card === from),
    to =
      key === 'ArrowDown'
        ? Math.min(cards.length - 1, at + 1)
        : key === 'ArrowUp'
          ? Math.max(0, at - 1)
          : key === 'Home'
            ? 0
            : key === 'End'
              ? cards.length - 1
              : -1,
    next = cards[to];
  if (at < 0 || !next) return false;
  next.focus();
  return true;
}
function rove(id: string): void {
  current = id;
  for (const [key, refs] of mains) {
    const on = key === id ? '0' : '-1';
    setAttr(refs.card, 'tabindex', on);
    setAttr(refs.term, 'tabindex', on);
  }
}
function buildMain(id: string): MainRefs {
  const glyph = el('span', { class: 'agstat' }),
    title = el('span', { class: 'agtitle ell' }),
    meta = el('span', { class: 'agmeta ell' }),
    word = el('span', { class: 'agword' }),
    time = el('span', { class: 'agtime' }),
    tokens = el('span', { class: 'agtok' }),
    ring = ringMark(),
    phrase = el('span', { class: 'agphrase' }),
    slot = el('div', { class: 'agslot' });
  const card = el(
    'button',
    {
      class: 'agcard',
      'data-fid': 'ag:' + id,
      onclick: (ev: MouseEvent) => {
        if (ev.detail < 2) toggleAgent(id);
      },
      ondblclick: () => showInTerminal(id),
      onfocus: () => rove(id),
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.currentTarget instanceof HTMLElement && moveFocus(ev.currentTarget, ev.key)) ev.preventDefault();
      },
    },
    el('span', { class: 'agl1' }, glyph, title),
    meta,
    el('span', { class: 'agl2' }, word, time, tokens),
  );
  const term = el(
    'button',
    {
      class: 'iconbtn xs agterm',
      'data-fid': 'agterm:' + id,
      'data-tip': 'Open terminal',
      onclick: () => showInTerminal(id),
    },
    ic('term', 13),
  );
  const root = el(
    'div',
    { class: 'agmain', 'data-agent': id },
    card,
    term,
    el('div', { class: 'agring' }, ring.root, phrase),
    slot,
  );
  return { root, card, glyph, title, meta, word, time, tokens, term, ring, phrase, slot };
}
function drawMain(refs: MainRefs, agent: MainAgent, open: MainAgent | null): void {
  const isOpen = !!open && open.id === agent.id,
    ring = ringOf(agent.subs),
    label = mainLabel(agent.status);
  refs.root.classList.toggle('open', isOpen);
  refs.root.classList.toggle('dim', !!open && !isOpen);
  setAttr(refs.root, 'data-status', agent.status);
  setAttr(refs.card, 'aria-expanded', isOpen ? 'true' : 'false');
  setAttr(refs.card, 'aria-controls', isOpen ? TREE_ID : null);
  setAttr(
    refs.card,
    'aria-label',
    agent.title + ', ' + label + ', ' + ring.phrase + '. ' + (isOpen ? 'Folds' : 'Opens') + ' its sub-agents',
  );
  setAttr(refs.card, 'title', 'Double click to show this session in the terminal');
  setAttr(refs.term, 'aria-label', 'Open terminal of ' + agent.title);
  glyphFor(refs.glyph, agent.status);
  setText(refs.title, agent.title);
  setText(refs.meta, [modelName(agent.model), agent.envName, agent.place].filter(Boolean).join(' · '));
  setText(refs.word, label);
  clockOf(refs.time, agent.started, agent.ended);
  tokensOf(refs.tokens, agent);
  drawRing(refs.ring, ring);
  setText(refs.phrase, ring.phrase);
}
function buildSub(key: string, order: number): SubRefs {
  const glyph = el('span', { class: 'agstat' }),
    type = el('b', { class: 'agtype' }),
    task = el('span', { class: 'agtask ell' }),
    word = el('span', { class: 'agword' }),
    time = el('span', { class: 'agtime' }),
    tokens = el('span', { class: 'agtok' });
  const card = el(
    'button',
    {
      class: 'agsubcard rise',
      role: 'treeitem',
      'data-fid': 'agsub:' + key,
      'data-key': key,
      'aria-haspopup': 'dialog',
      style: '--i:' + order,
      onclick: () => showSteps(key),
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape' || agentsUi().steps !== key) return;
        ev.stopPropagation();
        showSteps(null);
      },
      onanimationend: (ev: AnimationEvent) => {
        if (ev.currentTarget instanceof HTMLElement) ev.currentTarget.classList.remove('rise');
      },
    },
    el('span', { class: 'agl1' }, type, task),
    el('span', { class: 'agl2' }, glyph, word, time, tokens),
  );
  return { card, glyph, type, task, word, time, tokens };
}
function drawSub(refs: SubRefs, sub: SubAgent, key: string): void {
  const label = statusLabel(sub.status);
  setAttr(refs.card, 'data-status', sub.status);
  setAttr(refs.card, 'aria-label', sub.type + ', ' + label + (sub.task ? ': ' + sub.task : ''));
  setAttr(refs.card, 'aria-expanded', agentsUi().steps === key ? 'true' : 'false');
  setAttr(refs.card, 'title', sub.task || null);
  glyphFor(refs.glyph, sub.status);
  setText(refs.type, sub.type);
  setText(refs.task, sub.task);
  setText(refs.word, label);
  clockOf(refs.time, sub.started, sub.ended);
  tokensOf(refs.tokens, sub);
}
function note(holder: HTMLElement, cls: string, text: string): HTMLElement | null {
  if (!text) return null;
  const known = [...holder.children].find((child) => child.className === cls);
  if (known instanceof HTMLElement) {
    setText(known, text);
    return known;
  }
  return el('p', { class: cls }, text);
}
function emptyText(agent: MainAgent): string {
  return agent.loaded
    ? 'No sub-agents yet. They show up here when this session starts one.'
    : agent.claudeId
      ? 'Reading the transcript of this session…'
      : 'This conversation was continued without its id, so its transcript cannot be read.';
}
function drawTree(tree: HTMLDivElement, agent: MainAgent): void {
  const keys = new Set(agent.subs.map((sub) => stepsKey(agent, sub))),
    fresh = treeOf !== agent.id;
  let born = 0;
  for (const key of [...subs.keys()]) if (!keys.has(key)) subs.delete(key);
  const cards = agent.subs.map((sub, i) => {
    const key = stepsKey(agent, sub);
    let refs = subs.get(key);
    if (!refs) {
      refs = buildSub(key, fresh ? i : born++);
      subs.set(key, refs);
    }
    drawSub(refs, sub, key);
    return refs.card;
  });
  setAttr(tree, 'role', cards.length ? 'tree' : 'status');
  setAttr(tree, 'aria-label', cards.length ? 'Sub-agents of ' + agent.title : null);
  fill(
    tree,
    cards.length ? cards : note(tree, 'agnone', emptyText(agent)),
    note(
      tree,
      'agolder',
      agent.older
        ? agent.older + (agent.older === 1 ? ' older sub-agent is' : ' older sub-agents are') + ' not listed'
        : '',
    ),
  );
  treeOf = agent.id;
}
function stepRow(step: Step, i: number): HTMLDivElement {
  const right = step.status === 'done' && step.took !== null ? runningTime(step.took) : stepLabel(step.status);
  return el(
    'div',
    { class: 'agstep ' + step.status, role: 'listitem', style: '--i:' + Math.min(i, 12) },
    statusGlyph(step.status, 12),
    el('b', { class: 'agtool' }, step.tool),
    el('span', { class: 'agwhat ell', title: step.label || null }, step.label),
    el('span', { class: 'agend' + (step.status === 'running' ? ' agclimb' : '') }, right),
  );
}
function closeSteps(key: string): void {
  showSteps(null);
  subs.get(key)?.card.focus();
}
function buildPopover(key: string): Popover {
  const title = el('div', { class: 'agstepstitle ell' }),
    task = el('div', { class: 'agstepssub ell' }),
    list = el('div', { class: 'agsteplist', role: 'list' });
  const root = el(
    'div',
    {
      class: 'agsteps enter',
      role: 'dialog',
      'data-steps': key,
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        ev.stopPropagation();
        closeSteps(key);
      },
    },
    el(
      'div',
      { class: 'agstepshead' },
      el('div', { class: 'grow', style: 'min-width:0' }, title, task),
      el(
        'button',
        {
          class: 'iconbtn xs',
          'aria-label': 'Close the steps',
          'data-fid': 'agsteps:close',
          onclick: () => closeSteps(key),
        },
        ic('close', 11),
      ),
    ),
    list,
  );
  setTimeout(() => root.classList.remove('enter'), 700);
  return { key, root, title, task, list };
}
function drawSteps(agent: MainAgent | null): void {
  const f = frame,
    key = agentsUi().steps,
    sub = agent && key ? agent.subs.find((s) => stepsKey(agent, s) === key) : undefined;
  if (!f) return;
  if (!sub || !key) {
    popover?.root.remove();
    popover = null;
    return;
  }
  if (!popover || popover.key !== key) {
    popover?.root.remove();
    popover = buildPopover(key);
  }
  const steps = sub.steps.slice(-STEPS_SHOWN),
    earlier = sub.stepCount - steps.length,
    top = popover.list.scrollTop;
  setAttr(popover.root, 'aria-label', 'Steps of ' + sub.type + (sub.task ? ': ' + sub.task : ''));
  setText(popover.title, 'Steps of ' + sub.type);
  setText(popover.task, sub.task);
  fill(
    popover.list,
    earlier > 0
      ? el('p', { class: 'agearlier' }, earlier + (earlier === 1 ? ' earlier step' : ' earlier steps'))
      : null,
    steps.length
      ? steps.map(stepRow)
      : el('p', { class: 'agearlier' }, sub.status === 'running' ? 'No tool call yet.' : 'It called no tool.'),
  );
  popover.list.scrollTop = top;
  if (popover.root.parentElement !== f.root) f.root.append(popover.root);
}
function build(): Frame {
  const col = el('div', { class: 'agcol' }),
    tree = el('div', { class: 'agtree', id: TREE_ID }),
    side = el('div', { class: 'agside' }),
    wiresRoot = svg('svg', { class: 'agwires', 'aria-hidden': 'true' }),
    dot = svg('circle', { class: 'agwiredot', r: 3 }),
    root = el('div', { class: 'agfleet' }, col, side, wiresRoot);
  wiresRoot.append(dot);
  if (typeof ResizeObserver !== 'undefined')
    new ResizeObserver(() => {
      const tight = root.clientWidth > 0 && root.clientWidth < NARROW_BELOW;
      if (tight !== narrow) schedule();
      else trace();
    }).observe(root);
  document.addEventListener('pointerdown', (ev) => {
    const key = agentsUi().steps,
      target = ev.target;
    if (!key || !(target instanceof Element) || !root.isConnected) return;
    if (target.closest('.agsteps') || target.closest('.agsubcard')?.getAttribute('data-key') === key) return;
    showSteps(null);
  });
  return { root, col, side, tree, wires: wiresRoot, dot };
}
function within(node: Element, root: Element): Rect {
  const a = node.getBoundingClientRect(),
    b = root.getBoundingClientRect();
  return { left: a.left - b.left, top: a.top - b.top, width: a.width, height: a.height };
}
const besidePath = (x1: number, y1: number, x2: number, y2: number): string => {
  const mid = round((x1 + x2) / 2);
  return (
    'M' +
    round(x1) +
    ' ' +
    round(y1) +
    'C' +
    mid +
    ' ' +
    round(y1) +
    ' ' +
    mid +
    ' ' +
    round(y2) +
    ' ' +
    round(x2) +
    ' ' +
    round(y2)
  );
};
const belowPath = (x1: number, y1: number, x2: number, y2: number): string => {
  const r = Math.min(8, Math.max(0, x2 - x1), Math.max(0, y2 - y1));
  return (
    'M' +
    round(x1) +
    ' ' +
    round(y1) +
    'V' +
    round(y2 - r) +
    'Q' +
    round(x1) +
    ' ' +
    round(y2) +
    ' ' +
    round(x1 + r) +
    ' ' +
    round(y2) +
    'H' +
    round(x2)
  );
};
function wireFor(key: string, order: number): SVGPathElement {
  const known = wires.get(key);
  if (known) return known;
  const path = svg('path', { class: 'agwire', pathLength: 1 });
  wires.set(key, path);
  frame?.wires.append(path);
  if (canAnimate(path))
    path.animate(
      [
        { strokeDasharray: '1 2', strokeDashoffset: '1' },
        { strokeDasharray: '1 2', strokeDashoffset: '0' },
      ],
      {
        duration: DRAW_MS,
        delay: order * STAGGER_MS + (clock() - leftAt < LEAVE_MS ? LEAVE_MS : 0),
        easing: EASE,
        fill: 'backwards',
      },
    );
  return path;
}
function leave(f: Frame): void {
  const cards = [...f.tree.querySelectorAll<HTMLElement>('.agsubcard')];
  if (narrow || !cards.length || !f.tree.isConnected || !canAnimate(f.tree)) return;
  const at = within(f.tree, f.root),
    ghost = el(
      'div',
      {
        class: 'agghost',
        'aria-hidden': 'true',
        style: 'left:' + round(at.left) + 'px;top:' + round(at.top) + 'px;width:' + round(at.width) + 'px',
      },
      cards.map((card, i) =>
        el(
          'div',
          { class: 'agsubghost', 'data-status': card.dataset.status, style: '--i:' + (cards.length - 1 - i) },
          [...card.children].map((child) => child.cloneNode(true)),
        ),
      ),
    );
  ghost.inert = true;
  f.root.append(ghost);
  setTimeout(() => ghost.remove(), LEAVE_MS + cards.length * LEAVE_STAGGER_MS + 60);
  for (const path of wires.values()) {
    path.setAttribute('class', 'agwireout');
    const pull = path.animate(
      [
        { strokeDasharray: '1 2', strokeDashoffset: '0' },
        { strokeDasharray: '1 2', strokeDashoffset: '1' },
      ],
      { duration: LEAVE_MS, easing: EASE, fill: 'forwards' },
    );
    pull.onfinish = () => path.remove();
    pull.oncancel = () => path.remove();
  }
  wires.clear();
  leftAt = clock();
}
function centreTree(f: Frame, card: Rect): void {
  if (narrow) {
    f.tree.style.marginTop = '';
    return;
  }
  const room = f.col.offsetHeight,
    tall = f.tree.offsetHeight,
    top = Math.max(0, Math.min(card.top + card.height / 2 - tall / 2, room - tall));
  f.tree.style.marginTop = Math.round(top) + 'px';
}
function placeSteps(f: Frame): void {
  f.root.style.minHeight = '';
  if (!popover) return;
  const anchor = subs.get(popover.key)?.card;
  if (!anchor || !anchor.isConnected) return;
  const at = within(anchor, f.root),
    wide = popover.root.offsetWidth,
    left = Math.max(0, Math.min(at.left, f.root.clientWidth - wide));
  popover.root.style.left = Math.round(left) + 'px';
  popover.root.style.top = Math.round(at.top + at.height + 6) + 'px';
  f.root.style.minHeight = Math.round(at.top + at.height + 6 + popover.root.offsetHeight + 4) + 'px';
}
function trace(): void {
  const f = frame,
    agent = shown,
    main = agent ? mains.get(agent.id) : undefined;
  if (!f || !f.root.isConnected) return;
  if (!agent || !main) {
    for (const path of wires.values()) path.remove();
    wires.clear();
    f.dot.style.display = 'none';
    placeSteps(f);
    return;
  }
  const card = within(main.card, f.root);
  centreTree(f, card);
  const live = new Set<string>(),
    ring = within(main.ring.root, f.root),
    startX = narrow ? ring.left + ring.width / 2 : card.left + card.width,
    startY = narrow ? ring.top + ring.height + 2 : card.top + card.height / 2;
  agent.subs.forEach((sub, i) => {
    const key = stepsKey(agent, sub),
      refs = subs.get(key);
    if (!refs || !refs.card.isConnected) return;
    const to = within(refs.card, f.root),
      path = wireFor(key, i),
      endY = to.top + to.height / 2;
    live.add(key);
    setAttr(path, 'd', narrow ? belowPath(startX, startY, to.left, endY) : besidePath(startX, startY, to.left, endY));
    path.classList.toggle('muted', sub.status === 'stopped');
  });
  for (const [key, path] of wires)
    if (!live.has(key)) {
      path.remove();
      wires.delete(key);
    }
  f.dot.style.display = live.size && !narrow ? '' : 'none';
  setAttr(f.dot, 'cx', String(round(startX)));
  setAttr(f.dot, 'cy', String(round(startY)));
  placeSteps(f);
}
function follow(): void {
  followUntil = clock() + FOLLOW_MS;
  if (following || typeof requestAnimationFrame !== 'function') return;
  following = true;
  const step = (): void => {
    trace();
    if (clock() < followUntil && frame && frame.root.isConnected) requestAnimationFrame(step);
    else following = false;
  };
  requestAnimationFrame(step);
}
export function fleetView(agents: readonly MainAgent[], open: MainAgent | null): HTMLDivElement {
  const f = (frame ||= build()),
    wasNarrow = narrow,
    before = treeOf,
    count = shown ? shown.subs.length : -1;
  if (before !== null && before !== (open ? open.id : null)) leave(f);
  narrow = f.root.clientWidth > 0 && f.root.clientWidth < NARROW_BELOW;
  f.root.classList.toggle('narrow', narrow);
  f.root.classList.toggle('has-open', !!open);
  const ids = new Set(agents.map((a) => a.id));
  for (const id of [...mains.keys()]) if (!ids.has(id)) mains.delete(id);
  if (!current || !ids.has(current)) current = open ? open.id : (agents[0]?.id ?? null);
  fill(
    f.col,
    agents.map((agent) => {
      let refs = mains.get(agent.id);
      if (!refs) {
        refs = buildMain(agent.id);
        mains.set(agent.id, refs);
      }
      drawMain(refs, agent, open);
      setAttr(refs.card, 'tabindex', agent.id === current ? '0' : '-1');
      setAttr(refs.term, 'tabindex', agent.id === current ? '0' : '-1');
      return refs.root;
    }),
  );
  shown = open;
  if (open) {
    const home = narrow ? mains.get(open.id)?.slot : f.side;
    if (before !== open.id) {
      f.tree.classList.add('jump');
      for (const path of wires.values()) path.remove();
      wires.clear();
    }
    drawTree(f.tree, open);
    if (home && f.tree.parentElement !== home) home.append(f.tree);
  } else {
    f.tree.remove();
    treeOf = null;
    subs.clear();
  }
  drawSteps(open);
  const settle = (): void => {
    trace();
    if (f.tree.classList.contains('jump')) {
      f.tree.getBoundingClientRect();
      f.tree.classList.remove('jump');
    }
  };
  if (f.root.isConnected) settle();
  else queueMicrotask(settle);
  if (before !== (open ? open.id : null) || wasNarrow !== narrow || count !== (open ? open.subs.length : -1)) follow();
  return f.root;
}
export function resetFleetView(): void {
  frame?.root.remove();
  frame = null;
  popover = null;
  shown = null;
  treeOf = null;
  current = null;
  leftAt = -LEAVE_MS;
  narrow = false;
  mains.clear();
  subs.clear();
  wires.clear();
}
