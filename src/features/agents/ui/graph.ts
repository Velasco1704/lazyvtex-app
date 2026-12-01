import { el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { canAnimate, clock } from '../../../ui/motion.js';
import { compactTokens } from '../domain/format.js';
import type { FittedGraph } from '../domain/graph.js';
import {
  MINUTE_MS,
  MORE,
  QUIET_LINK_MS,
  YOU,
  describeNode,
  fitGraph,
  graphMetrics,
  graphOf,
  nodeWord,
} from '../domain/graph.js';
import { agentsUi, chooseAgent, pickNode } from '../service.js';
import type { Graph, GraphCall, GraphLayout, GraphNode, MainAgent, NodeStatus, Point, SessionScan } from '../types.js';
import { setAttr, setText, svg } from './glyphs.js';

export const PULSE_WINDOW_MS = 10_000;
const TRAVEL_MS = 650;
const GAP_MS = 140;
const MAX_WAIT_MS = 1500;
const LIGHT_MS = 900;
const STIFFNESS = 170;
const DAMPING = 24;
const TAIL = 0.16;
const LATEST = 5;

interface NodeRefs {
  readonly root: HTMLButtonElement;
  readonly dot: HTMLSpanElement;
  readonly badge: HTMLSpanElement;
  readonly name: HTMLSpanElement;
  readonly line: HTMLSpanElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
}
interface LinkRefs {
  readonly line: SVGLineElement;
  readonly from: string;
  readonly to: string;
  lit: number;
}
type Tone = 'call' | 'ok' | 'ask' | 'error';
interface Pulse {
  readonly link: string;
  readonly from: string;
  readonly to: string;
  readonly start: number;
  readonly tone: Tone;
  readonly head: SVGCircleElement;
  readonly tail: SVGLineElement | null;
  begun: boolean;
}
interface Frame {
  readonly root: HTMLDivElement;
  readonly pick: HTMLDivElement;
  readonly chips: HTMLDivElement;
  readonly stage: HTMLDivElement;
  readonly lines: SVGGElement;
  readonly pulses: SVGGElement;
  readonly list: HTMLUListElement;
}
interface Shown {
  readonly agents: readonly MainAgent[];
  readonly agent: MainAgent;
  readonly scan: SessionScan | undefined;
}
interface Card {
  readonly id: string;
  readonly root: HTMLDivElement;
  readonly kind: HTMLSpanElement;
  readonly state: HTMLSpanElement;
  readonly name: HTMLDivElement;
  readonly body: HTMLDivElement;
}
let frame: Frame | null = null,
  shown: Shown | null = null,
  drawn: FittedGraph | null = null,
  fitKey = '',
  subject = '',
  card: Card | null = null,
  measured = 0,
  running = false,
  lastFrame = 0,
  frames = 0,
  sent = 0,
  near: string | null = null;
const nodes = new Map<string, NodeRefs>(),
  links = new Map<string, LinkRefs>(),
  seen = new Map<string, GraphCall['status']>();
let pulses: Pulse[] = [];

const linkId = (from: string, to: string): string => from + '>' + to;
const lineOf = (a: string, b: string): LinkRefs | undefined => links.get(linkId(a, b)) ?? links.get(linkId(b, a));
const initials = (name: string): string => {
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean),
    [first = '', second = ''] = words;
  return (second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)).toUpperCase();
};
const still = (): boolean => !frame || !canAnimate(frame.stage);
function place(refs: NodeRefs): void {
  refs.root.style.translate = Math.round(refs.x * 10) / 10 + 'px ' + Math.round(refs.y * 10) / 10 + 'px';
}
function stretch(link: LinkRefs): void {
  const a = nodes.get(link.from),
    b = nodes.get(link.to);
  if (!a || !b) return;
  setAttr(link.line, 'x1', String(Math.round(a.x * 10) / 10));
  setAttr(link.line, 'y1', String(Math.round(a.y * 10) / 10));
  setAttr(link.line, 'x2', String(Math.round(b.x * 10) / 10));
  setAttr(link.line, 'y2', String(Math.round(b.y * 10) / 10));
}
function snap(): void {
  for (const refs of nodes.values()) {
    refs.x = refs.tx;
    refs.y = refs.ty;
    refs.vx = 0;
    refs.vy = 0;
    place(refs);
  }
  for (const link of links.values()) stretch(link);
}
function ripple(id: string, tone: Tone): void {
  const refs = nodes.get(id);
  if (!refs) return;
  const ring = el('span', { class: 'aggripple ' + tone, 'aria-hidden': 'true' });
  ring.addEventListener('animationend', () => ring.remove());
  refs.dot.append(ring);
}
function light(link: LinkRefs, on: boolean): void {
  link.lit = Math.max(0, link.lit + (on ? 1 : -1));
  link.line.classList.toggle('lit', link.lit > 0);
}
function flash(link: LinkRefs): void {
  link.line.classList.add('fail');
  setTimeout(() => link.line.classList.remove('fail'), 700);
}
function along(p: Pulse, part: number): Point | null {
  const a = nodes.get(p.from),
    b = nodes.get(p.to);
  if (!a || !b) return null;
  const t = Math.max(0, Math.min(1, part)),
    eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return { x: a.x + (b.x - a.x) * eased, y: a.y + (b.y - a.y) * eased };
}
function retire(p: Pulse, landed: boolean): void {
  p.head.remove();
  p.tail?.remove();
  const link = links.get(p.link);
  if (link && p.begun) light(link, false);
  if (!landed) return;
  ripple(p.to, p.tone);
  if (p.tone === 'error' && link) flash(link);
}
function movePulses(now: number): void {
  const left: Pulse[] = [];
  for (const p of pulses) {
    const part = (now - p.start) / TRAVEL_MS,
      head = along(p, part),
      link = links.get(p.link);
    if (!head || !link) {
      retire(p, false);
      continue;
    }
    if (part < 0) {
      left.push(p);
      continue;
    }
    if (part >= 1) {
      retire(p, true);
      continue;
    }
    if (!p.begun) {
      p.begun = true;
      p.head.style.display = '';
      if (p.tail) p.tail.style.display = '';
      light(link, true);
    }
    setAttr(p.head, 'cx', String(Math.round(head.x * 10) / 10));
    setAttr(p.head, 'cy', String(Math.round(head.y * 10) / 10));
    const back = p.tail ? along(p, part - TAIL) : null;
    if (p.tail && back) {
      setAttr(p.tail, 'x1', String(Math.round(back.x * 10) / 10));
      setAttr(p.tail, 'y1', String(Math.round(back.y * 10) / 10));
      setAttr(p.tail, 'x2', String(Math.round(head.x * 10) / 10));
      setAttr(p.tail, 'y2', String(Math.round(head.y * 10) / 10));
    }
    left.push(p);
  }
  pulses = left;
}
function glide(dt: number): boolean {
  let moving = false;
  for (const refs of nodes.values()) {
    const dx = refs.tx - refs.x,
      dy = refs.ty - refs.y;
    if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3 && Math.abs(refs.vx) < 4 && Math.abs(refs.vy) < 4) {
      if (refs.x !== refs.tx || refs.y !== refs.ty) {
        refs.x = refs.tx;
        refs.y = refs.ty;
        place(refs);
      }
      refs.vx = 0;
      refs.vy = 0;
      continue;
    }
    refs.vx += (STIFFNESS * dx - DAMPING * refs.vx) * dt;
    refs.vy += (STIFFNESS * dy - DAMPING * refs.vy) * dt;
    refs.x += refs.vx * dt;
    refs.y += refs.vy * dt;
    place(refs);
    moving = true;
  }
  return moving;
}
function step(now: number): void {
  const f = frame;
  if (!f || !f.stage.isConnected || document.hidden) {
    running = false;
    return;
  }
  frames++;
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  const moving = glide(dt);
  if (moving) for (const link of links.values()) stretch(link);
  movePulses(now);
  if (moving || pulses.length) requestAnimationFrame(step);
  else running = false;
}
function kick(): void {
  if (running || still() || typeof requestAnimationFrame !== 'function') return;
  running = true;
  lastFrame = clock();
  requestAnimationFrame(step);
}
function send(call: GraphCall, back: boolean, wait: number): void {
  const f = frame,
    link = lineOf(call.from, call.to);
  if (!f || !link) return;
  sent++;
  if (still()) {
    link.line.classList.add('lit');
    setTimeout(() => link.line.classList.toggle('lit', link.lit > 0), LIGHT_MS);
    return;
  }
  const tone: Tone = !back ? 'call' : call.status === 'error' ? 'error' : call.to === YOU ? 'ask' : 'ok',
    head = svg('circle', { class: 'aggpulse ' + tone + (back ? ' hollow' : ''), r: back ? 3.4 : 3 }),
    tail = back ? null : svg('line', { class: 'aggtail' });
  head.style.display = 'none';
  if (tail) {
    tail.style.display = 'none';
    f.pulses.append(tail);
  }
  f.pulses.append(head);
  pulses.push({
    link: linkId(link.from, link.to),
    from: back ? call.to : call.from,
    to: back ? call.from : call.to,
    start: clock() + wait,
    tone,
    head,
    tail,
    begun: false,
  });
}
function announce(calls: readonly GraphCall[], now: number): void {
  let wait = 0;
  for (const call of calls) {
    const before = seen.get(call.id),
      fresh = before === undefined,
      answered = call.status !== 'pending' && !call.oneWay;
    seen.set(call.id, call.status);
    if (fresh && now - call.at >= PULSE_WINDOW_MS) continue;
    if (fresh) {
      send(call, false, wait);
      if (answered) send(call, true, wait + TRAVEL_MS + 80);
    } else if (before === 'pending' && answered) send(call, true, wait);
    else continue;
    wait = Math.min(MAX_WAIT_MS, wait + GAP_MS);
  }
  for (const id of [...seen.keys()]) if (!calls.some((c) => c.id === id)) seen.delete(id);
}
function focusNode(id: string): void {
  nodes.get(id)?.root.focus();
}
function closeCard(): void {
  const id = agentsUi().node;
  pickNode(null);
  if (id) focusNode(id);
}
function neighbours(id: string | null): void {
  const f = frame;
  if (!f) return;
  near = id;
  f.stage.classList.toggle('focusing', !!id);
  const close = new Set<string>(id ? [id] : []);
  for (const link of links.values()) {
    const touches = !!id && (link.from === id || link.to === id);
    link.line.classList.toggle('near', touches);
    if (touches) {
      close.add(link.from);
      close.add(link.to);
    }
  }
  for (const [key, refs] of nodes) refs.root.classList.toggle('near', close.has(key));
}
function buildNode(id: string): NodeRefs {
  const dot = el('span', { class: 'aggdot' }),
    badge = el('span', { class: 'aggbadge', 'aria-hidden': 'true' }),
    name = el('span', { class: 'aggname ell' }),
    line = el('span', { class: 'aggline ell' });
  const root = el(
    'button',
    {
      class: 'aggnode',
      'data-node': id,
      'data-fid': 'agg:' + id,
      onclick: () => pickNode(id),
      onfocus: () => neighbours(id),
      onblur: () => neighbours(null),
      onpointerenter: () => neighbours(id),
      onpointerleave: () => neighbours(document.activeElement?.getAttribute('data-node') ?? null),
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape' || agentsUi().node !== id) return;
        ev.stopPropagation();
        closeCard();
      },
    },
    el('span', { class: 'aggmark' }, dot, badge),
    el('span', { class: 'agglabel' }, name, line),
  );
  return { root, dot, badge, name, line, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
}
const BADGES: Readonly<Partial<Record<NodeStatus, string>>> = { waiting: 'clock', error: 'alert' };
function markOf(node: GraphNode): string {
  if (node.kind === 'user') return 'icon:person';
  if (node.lead) return 'icon:spark';
  return node.id === MORE ? node.short : initials(node.name);
}
function drawNode(refs: NodeRefs, node: GraphNode, graph: Graph, layout: GraphLayout, now: number): void {
  const mark = markOf(node),
    badge = BADGES[node.status] ?? '',
    word = nodeWord(node.status),
    said = word.charAt(0).toUpperCase() + word.slice(1),
    line = node.kind !== 'agent' ? '' : node.lead && !layout.compact && node.detail ? node.detail + ' · ' + said : said;
  setAttr(refs.root, 'data-kind', node.lead ? 'lead' : node.kind);
  setAttr(refs.root, 'data-status', node.status);
  setAttr(refs.root, 'aria-label', describeNode(node, graph, now));
  setAttr(refs.root, 'aria-expanded', agentsUi().node === node.id ? 'true' : 'false');
  setAttr(refs.root, 'aria-haspopup', 'dialog');
  if (refs.dot.dataset.mark !== mark) {
    refs.dot.dataset.mark = mark;
    refs.dot.replaceChildren(mark.startsWith('icon:') ? ic(mark.slice(5), node.lead ? 18 : 14) : mark);
  }
  if (refs.badge.dataset.badge !== badge) {
    refs.badge.dataset.badge = badge;
    refs.badge.replaceChildren(...(badge ? [ic(badge, 10)] : []));
  }
  setText(refs.name, layout.compact ? node.short : node.name);
  setAttr(refs.name, 'title', node.name);
  setText(refs.line, line);
  refs.line.style.display = line ? '' : 'none';
}
function syncNodes(fitted: FittedGraph, now: number, fresh: boolean): void {
  const f = frame;
  if (!f) return;
  const { graph, layout } = fitted,
    ids = new Set(graph.nodes.map((n) => n.id));
  for (const [id, refs] of nodes)
    if (!ids.has(id)) {
      nodes.delete(id);
      refs.root.classList.remove('in');
      setTimeout(() => refs.root.remove(), 220);
    }
  graph.nodes.forEach((node, i) => {
    const at = layout.at[node.id];
    if (!at) return;
    let refs = nodes.get(node.id);
    if (!refs) {
      const created = buildNode(node.id),
        parent = graph.links.find((l) => l.to === node.id && nodes.has(l.from)),
        origin = (parent ? nodes.get(parent.from) : undefined) ?? { x: at.x, y: at.y };
      created.x = fresh ? at.x : origin.x;
      created.y = fresh ? at.y : origin.y;
      created.root.style.transitionDelay = fresh ? Math.min(i, 14) * 45 + 'ms' : '0ms';
      nodes.set(node.id, created);
      f.stage.append(created.root);
      place(created);
      created.root.getBoundingClientRect();
      created.root.classList.add('in');
      refs = created;
    }
    refs.tx = at.x;
    refs.ty = at.y;
    drawNode(refs, node, graph, layout, now);
  });
}
function syncLinks(graph: Graph, now: number, fresh: boolean): void {
  const f = frame;
  if (!f) return;
  const ids = new Set(graph.links.map((l) => l.id));
  for (const [id, link] of links)
    if (!ids.has(id)) {
      link.line.remove();
      links.delete(id);
    }
  graph.links.forEach((link, i) => {
    let refs = links.get(link.id);
    if (!refs) {
      const line = svg('line', { class: 'agglink', pathLength: 1, 'data-link': link.id });
      refs = { line, from: link.from, to: link.to, lit: 0 };
      links.set(link.id, refs);
      f.lines.append(line);
      if (canAnimate(line))
        line.animate(
          [
            { strokeDasharray: '1 2', strokeDashoffset: '1' },
            { strokeDasharray: '1 2', strokeDashoffset: '0' },
          ],
          { duration: 420, delay: fresh ? 120 + Math.min(i, 14) * 45 : 0, easing: 'ease-out', fill: 'backwards' },
        );
    }
    refs.line.style.strokeWidth = link.width + 'px';
    refs.line.classList.toggle('quiet', now - link.lastAt > QUIET_LINK_MS);
    refs.line.classList.toggle('hot', link.heat > 0);
  });
}
function refill(holder: HTMLElement, key: string, draw: () => void): void {
  if (holder.dataset.key === key) return;
  holder.dataset.key = key;
  draw();
}
function drawChips(f: Frame, graph: Graph): void {
  const urgent = graph.nodes.filter((n) => n.status === 'waiting' || n.status === 'error');
  refill(f.chips, urgent.map((n) => n.id + ':' + n.status + ':' + n.name).join('|'), () =>
    fill(
      f.chips,
      urgent.map((node) =>
        el(
          'button',
          {
            class: 'aggchip ' + node.status,
            'data-fid': 'aggchip:' + node.id,
            onclick: () => {
              if (agentsUi().node !== node.id) pickNode(node.id);
              focusNode(node.id);
            },
          },
          ic(node.status === 'waiting' ? 'clock' : 'warn', 12),
          node.name + (node.status === 'waiting' ? ' needs you' : ' failed'),
        ),
      ),
    ),
  );
}
function drawPick(f: Frame, agents: readonly MainAgent[], agent: MainAgent): void {
  f.pick.style.display = agents.length > 1 ? '' : 'none';
  fill(
    f.pick,
    agents.map((a) =>
      el(
        'button',
        {
          class: 'aggopt' + (a.id === agent.id ? ' on' : ''),
          role: 'tab',
          'aria-selected': a.id === agent.id ? 'true' : 'false',
          'data-fid': 'aggopt:' + a.id,
          title: a.title,
          onclick: () => chooseAgent(a.id),
        },
        el('span', { class: 'ell' }, a.title),
      ),
    ),
  );
}
const KIND_TITLES: Readonly<Record<GraphNode['kind'], string>> = { agent: 'Agent', tool: 'Tool', user: 'Person' };
const CALL_WORDS: Readonly<Record<GraphCall['status'], string>> = { pending: 'Running', ok: 'Done', error: 'Failed' };
function since(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? s + 's ago' : s < 3600 ? Math.floor(s / 60) + 'm ago' : Math.floor(s / 3600) + 'h ago';
}
function cardBody(node: GraphNode, graph: Graph, now: number): (HTMLElement | null)[] {
  const mine = graph.calls.filter((c) =>
      node.kind === 'tool' ? c.to === node.id : c.from === node.id || c.to === node.id,
    ),
    latest = mine.slice(-LATEST).reverse(),
    minute = mine.filter((c) => now - c.at < MINUTE_MS).length;
  return [
    node.detail ? el('p', { class: 'aggdetail' }, node.detail) : null,
    node.doing ? el('p', { class: 'aggdoing' }, el('span', { class: 'mute' }, 'Now '), node.doing) : null,
    el(
      'p',
      { class: 'aggstats' },
      minute + (minute === 1 ? ' call' : ' calls') + ' in the last minute',
      node.tokens === null ? null : ' · ' + compactTokens(node.tokens) + ' tokens',
    ),
    latest.length
      ? el(
          'div',
          { class: 'aggcalls', role: 'list', 'aria-label': 'Latest calls' },
          latest.map((c) =>
            el(
              'div',
              { class: 'aggcall ' + c.status, role: 'listitem' },
              el('span', { class: 'aggcalltext ell', title: c.label }, c.label),
              el('span', { class: 'aggcallend' }, c.oneWay ? since(now - c.at) : CALL_WORDS[c.status]),
            ),
          ),
        )
      : el('p', { class: 'aggstats mute' }, 'No call in what was read last.'),
  ];
}
function buildCard(id: string): Card {
  const kind = el('span', {}),
    state = el('span', { class: 'aggstate' }),
    name = el('div', { class: 'aggcardname ell' }),
    body = el('div', { class: 'aggcardbody' });
  const root = el(
    'div',
    {
      class: 'aggcard',
      role: 'dialog',
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        ev.stopPropagation();
        closeCard();
      },
    },
    el(
      'div',
      { class: 'aggcardhead' },
      el('div', { class: 'grow', style: 'min-width:0' }, el('div', { class: 'aggkind' }, kind, state), name),
      el(
        'button',
        { class: 'iconbtn xs', 'aria-label': 'Close', 'data-fid': 'aggcard:close', onclick: () => closeCard() },
        ic('close', 11),
      ),
    ),
    body,
  );
  return { id, root, kind, state, name, body };
}
function drawCard(f: Frame, fitted: FittedGraph, now: number): void {
  const id = agentsUi().node,
    node = id ? fitted.graph.nodes.find((n) => n.id === id) : undefined,
    at = id ? fitted.layout.at[id] : undefined;
  if (!id || !node || !at) {
    card?.root.remove();
    card = null;
    return;
  }
  const opened = !card || card.id !== id;
  if (!card || card.id !== id) {
    card?.root.remove();
    card = buildCard(id);
    f.stage.append(card.root);
  }
  setAttr(card.root, 'aria-label', node.name);
  setText(card.kind, node.lead ? 'Lead agent' : KIND_TITLES[node.kind]);
  setText(card.state, node.kind === 'user' ? '' : nodeWord(node.status));
  card.state.className = 'aggstate ' + node.status;
  card.state.style.display = node.kind === 'user' ? 'none' : '';
  setText(card.name, node.name);
  setAttr(card.name, 'title', node.name);
  fill(card.body, cardBody(node, fitted.graph, now));
  const { layout } = fitted,
    wide = card.root.offsetWidth || 260,
    tall = card.root.offsetHeight || 160,
    reach = (node.lead ? layout.leadRadius : layout.radius) + 14,
    left = at.x < layout.width / 2 ? at.x + reach : at.x - reach - wide;
  card.root.classList.toggle('docked', layout.compact);
  card.root.style.left = layout.compact ? '' : Math.round(Math.max(8, Math.min(left, layout.width - wide - 8))) + 'px';
  card.root.style.top = layout.compact
    ? ''
    : Math.round(Math.max(8, Math.min(at.y - 36, layout.height - tall - 8))) + 'px';
  const close = card.root.querySelector<HTMLElement>('[data-fid="aggcard:close"]');
  if (opened && close) queueMicrotask(() => close.focus());
}
function fit(graph: Graph, width: number): FittedGraph {
  const key = width + '|' + graph.nodes.map((n) => n.id).join(',') + '|' + graph.links.map((l) => l.id).join(',');
  if (drawn && key === fitKey) {
    const placed = (id: string): boolean => !!drawn?.layout.at[id];
    return {
      layout: drawn.layout,
      graph: {
        nodes: graph.nodes.filter((n) => placed(n.id)),
        links: graph.links.filter((l) => placed(l.from) && placed(l.to)),
        calls: graph.calls.filter((c) => placed(c.from) && placed(c.to)),
      },
    };
  }
  fitKey = key;
  return fitGraph(graph, graphMetrics(width));
}
function draw(now: number): void {
  const f = frame,
    s = shown;
  if (!f || !s) return;
  const width = f.stage.clientWidth,
    fresh = subject !== s.agent.id,
    first = measured === 0 && width > 0;
  if (fresh) {
    for (const refs of nodes.values()) refs.root.remove();
    for (const link of links.values()) link.line.remove();
    for (const p of pulses) retire(p, false);
    nodes.clear();
    links.clear();
    seen.clear();
    pulses = [];
    drawn = null;
    fitKey = '';
    subject = s.agent.id;
  }
  if (width > 0) measured = width;
  const metrics = graphMetrics(width),
    fitted = fit(graphOf(s.agent, s.scan, now, metrics.toolCap), metrics.width);
  drawn = fitted;
  f.stage.style.height = fitted.layout.height + 'px';
  f.stage.style.setProperty('--agg-r', fitted.layout.radius + 'px');
  f.stage.style.setProperty('--agg-lead', fitted.layout.leadRadius + 'px');
  f.stage.style.setProperty('--agg-label', fitted.layout.labelWidth + 'px');
  f.stage.style.setProperty('--agg-leadlabel', fitted.layout.leadLabelWidth + 'px');
  f.stage.classList.toggle('compact', fitted.layout.compact);
  syncNodes(fitted, now, fresh);
  syncLinks(fitted.graph, now, fresh);
  if (fresh || first || still()) snap();
  for (const link of links.values()) stretch(link);
  announce(fitted.graph.calls, now);
  drawChips(f, fitted.graph);
  const said = fitted.graph.nodes.map((node) => describeNode(node, fitted.graph, now));
  refill(f.list, said.join('\n'), () =>
    fill(
      f.list,
      said.map((line) => el('li', {}, line)),
    ),
  );
  drawCard(f, fitted, now);
  if (near && !nodes.has(near)) neighbours(null);
  kick();
}
function build(): Frame {
  const pick = el('div', {
      class: 'aggpick',
      role: 'tablist',
      'aria-label': 'Session',
      'data-glide': 'agents-session',
    }),
    chips = el('div', { class: 'aggchips', 'aria-live': 'polite' }),
    lines = svg('g', { class: 'agglines' }),
    dots = svg('g', { class: 'aggpulses' }),
    canvas = svg('svg', { class: 'aggsvg', 'aria-hidden': 'true' }),
    stage = el('div', { class: 'aggstage' }),
    list = el('ul', { class: 'agsr', 'aria-label': 'Agents, tools and calls as text' }),
    root = el(
      'div',
      { class: 'aggraph', role: 'group', 'aria-label': 'Agent graph' },
      el('div', { class: 'agghead' }, pick, chips),
      stage,
      list,
    );
  canvas.append(lines, dots);
  stage.append(canvas);
  if (typeof ResizeObserver !== 'undefined')
    new ResizeObserver(() => {
      if (stage.clientWidth !== measured) draw(Date.now());
    }).observe(stage);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && stage.isConnected) kick();
  });
  return { root, pick, chips, stage, lines, pulses: dots, list };
}
export function graphView(
  agents: readonly MainAgent[],
  agent: MainAgent,
  scan: SessionScan | undefined,
): HTMLDivElement {
  const f = (frame ||= build());
  shown = { agents, agent, scan };
  drawPick(f, agents, agent);
  if (f.root.isConnected) draw(Date.now());
  else {
    draw(Date.now());
    queueMicrotask(() => draw(Date.now()));
  }
  return f.root;
}
export function tickGraph(now: number): void {
  if (frame && frame.stage.isConnected && shown) draw(now);
}
export interface GraphProbe {
  readonly running: boolean;
  readonly frames: number;
  readonly sent: number;
  readonly travelling: number;
}
export const graphProbe = (): GraphProbe => ({ running, frames, sent, travelling: pulses.length });
export function resetGraphView(): void {
  frame?.root.remove();
  frame = null;
  shown = null;
  drawn = null;
  card = null;
  fitKey = '';
  subject = '';
  measured = 0;
  running = false;
  near = null;
  sent = 0;
  frames = 0;
  nodes.clear();
  links.clear();
  seen.clear();
  pulses = [];
}
