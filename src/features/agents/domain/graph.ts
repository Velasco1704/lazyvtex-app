import type {
  AgentStatus,
  FileScan,
  Graph,
  GraphCall,
  GraphLayout,
  GraphLink,
  GraphNode,
  MainAgent,
  NodeStatus,
  Point,
  SessionScan,
  SubAgent,
} from '../types.js';
import { compactTokens, modelName, totalTokens } from './format.js';
import { EMPTY_FILE } from './scan.js';

export const HEAT_MS = 20_000;
export const MINUTE_MS = 60_000;
export const PULSE_MS = 4000;
export const QUIET_LINK_MS = 6000;
export const MAX_AGENTS = 8;
export const MAX_TOOLS = 12;
export const LEAD = 'lead';
export const YOU = 'you';
export const MORE = 'tool:+';
const THIN = 1.25;
const THICK = 4;
const SPAWNERS = new Set(['Agent', 'Task']);
const ASKS = new Set(['AskUserQuestion']);
const NODE_STATUS: Readonly<Record<AgentStatus, NodeStatus>> = {
  running: 'working',
  waiting: 'waiting',
  idle: 'idle',
  done: 'done',
  failed: 'error',
  stopped: 'idle',
};
const NODE_WORDS: Readonly<Record<NodeStatus, string>> = {
  idle: 'idle',
  working: 'working',
  waiting: 'needs you',
  error: 'failed',
  done: 'done',
};
export const nodeWord = (status: NodeStatus): string => NODE_WORDS[status];
export const subNode = (id: string): string => 'sub:' + id;
export const toolNode = (name: string): string => 'tool:' + name;
export function toolName(raw: string): { readonly name: string; readonly detail: string } {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(raw);
  if (!mcp) return { name: raw, detail: 'Tool' };
  return { name: (mcp[2] ?? raw).replace(/_/g, ' '), detail: (mcp[1] ?? '').replace(/_/g, ' ') + ' · MCP' };
}
const short = (name: string, max = 9): string => (name.length > max ? name.slice(0, max - 1) + '…' : name);
function shownSubs(agent: MainAgent): SubAgent[] {
  const ranked = [...agent.subs].sort(
    (a, b) => Number(b.status === 'running') - Number(a.status === 'running') || (b.started ?? 0) - (a.started ?? 0),
  );
  const keep = new Set(ranked.slice(0, MAX_AGENTS).map((sub) => sub.id));
  return agent.subs.filter((sub) => keep.has(sub.id));
}
const ACTIVE = new Set<AgentStatus>(['running', 'waiting']);
const doing = (file: FileScan, status: AgentStatus): string => {
  if (!ACTIVE.has(status)) return '';
  const pending = [...file.calls].reverse().find((c) => c.status === 'pending'),
    last = pending ?? file.calls[file.calls.length - 1];
  return last ? last.tool + (last.label ? ': ' + last.label : '') : '';
};
interface Wiring {
  readonly bySpawn: ReadonlyMap<string, string>;
  readonly tools: ReadonlySet<string>;
}
function target(tool: string, callId: string, wiring: Wiring): string {
  if (ASKS.has(tool)) return YOU;
  const spawned = SPAWNERS.has(tool) ? wiring.bySpawn.get(callId) : undefined;
  if (spawned) return spawned;
  return wiring.tools.has(tool) ? toolNode(tool) : MORE;
}
function toolUse(file: FileScan, spawned: number): Map<string, number> {
  const use = new Map<string, number>();
  let left = spawned;
  for (const [name, n] of Object.entries(file.tools)) {
    if (ASKS.has(name)) continue;
    const taken = SPAWNERS.has(name) ? Math.min(n, left) : 0;
    left -= taken;
    if (n - taken > 0) use.set(name, n - taken);
  }
  return use;
}
const asked = (file: FileScan): number =>
  Object.entries(file.tools).reduce((sum, [name, n]) => sum + (ASKS.has(name) ? n : 0), 0);
export function graphOf(agent: MainAgent, scan: SessionScan | undefined, now: number, toolCap = MAX_TOOLS): Graph {
  const main = scan ? scan.main : EMPTY_FILE,
    subs = shownSubs(agent),
    fileOf = (sub: SubAgent): FileScan => (scan && scan.subs[sub.id]) || EMPTY_FILE,
    bySpawn = new Map<string, string>();
  for (const sub of subs) {
    const callId = scan?.metas[sub.id]?.callId;
    if (callId) bySpawn.set(callId, subNode(sub.id));
  }
  const sources: readonly (readonly [string, FileScan, Map<string, number>])[] = [
    [LEAD, main, toolUse(main, bySpawn.size)],
    ...subs.map((sub): [string, FileScan, Map<string, number>] => [
      subNode(sub.id),
      fileOf(sub),
      toolUse(fileOf(sub), 0),
    ]),
  ];
  const totals = new Map<string, number>();
  for (const [, , use] of sources) for (const [name, n] of use) totals.set(name, (totals.get(name) ?? 0) + n);
  const ranked = [...totals.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)),
    cap = Math.max(1, Math.min(MAX_TOOLS, toolCap)),
    top = ranked.length > cap ? ranked.slice(0, cap - 1) : ranked,
    rest = ranked.slice(top.length),
    wiring: Wiring = { bySpawn, tools: new Set(top.map(([name]) => name)) };
  const calls: GraphCall[] = [];
  const add = (from: string, file: FileScan): void => {
    for (const c of file.calls)
      calls.push({
        id: from + ':' + c.id,
        from,
        to: target(c.tool, c.id, wiring),
        at: c.at,
        status: c.status,
        label: c.tool + (c.label ? ': ' + c.label : ''),
        oneWay: false,
      });
  };
  add(LEAD, main);
  for (const sub of subs) add(subNode(sub.id), fileOf(sub));
  for (const p of main.prompts)
    calls.push({ id: 'ask:' + p.at, from: YOU, to: LEAD, at: p.at, status: 'ok', label: p.text, oneWay: true });
  calls.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const links = linksOf(calls, sources, main.prompts.length, wiring, now),
    lastMinute = (id: string, side: 'from' | 'to'): number =>
      calls.filter((c) => c[side] === id && !c.oneWay && now - c.at < MINUTE_MS).length,
    active = new Set<string>([
      ...(ACTIVE.has(agent.status) ? [LEAD] : []),
      ...subs.filter((sub) => ACTIVE.has(sub.status)).map((sub) => subNode(sub.id)),
    ]),
    busy = (id: string): boolean => calls.some((c) => c.to === id && c.status === 'pending' && active.has(c.from));
  const nodes: GraphNode[] = [
    {
      id: LEAD,
      kind: 'agent',
      name: agent.title || agent.place || 'Claude Code',
      short: 'Lead',
      detail: modelName(agent.model),
      doing: doing(main, agent.status),
      status: agent.status === 'stopped' ? 'done' : NODE_STATUS[agent.status],
      lead: true,
      tokens: totalTokens(agent.own),
      calls: lastMinute(LEAD, 'from'),
    },
    ...subs.map((sub): GraphNode => ({
      id: subNode(sub.id),
      kind: 'agent',
      name: sub.type,
      short: short(sub.type),
      detail: sub.task,
      doing: doing(fileOf(sub), sub.status),
      status: NODE_STATUS[sub.status],
      lead: false,
      tokens: totalTokens(sub.tokens),
      calls: lastMinute(subNode(sub.id), 'from'),
    })),
    ...top.map(([raw, n]): GraphNode => {
      const pretty = toolName(raw);
      return {
        id: toolNode(raw),
        kind: 'tool',
        name: pretty.name,
        short: short(pretty.name),
        detail: pretty.detail + ' · ' + n + (n === 1 ? ' call' : ' calls'),
        doing: '',
        status: busy(toolNode(raw)) ? 'working' : 'idle',
        lead: false,
        tokens: null,
        calls: lastMinute(toolNode(raw), 'to'),
      };
    }),
  ];
  if (rest.length)
    nodes.push({
      id: MORE,
      kind: 'tool',
      name: rest.length + ' more',
      short: '+' + rest.length,
      detail: rest.map(([raw]) => toolName(raw).name).join(', '),
      doing: '',
      status: busy(MORE) ? 'working' : 'idle',
      lead: false,
      tokens: null,
      calls: lastMinute(MORE, 'to'),
    });
  nodes.push({
    id: YOU,
    kind: 'user',
    name: 'You',
    short: 'You',
    detail: agent.status === 'waiting' ? 'Claude Code is waiting for your answer' : 'The person at the keyboard',
    doing: '',
    status: 'idle',
    lead: false,
    tokens: null,
    calls: calls.filter((c) => c.from === YOU && now - c.at < MINUTE_MS).length,
  });
  return { nodes, links, calls };
}
function linksOf(
  calls: readonly GraphCall[],
  sources: readonly (readonly [string, FileScan, Map<string, number>])[],
  prompts: number,
  wiring: Wiring,
  now: number,
): GraphLink[] {
  interface Draft {
    from: string;
    to: string;
    total: number;
    heat: number;
    lastAt: number;
  }
  const drafts = new Map<string, Draft>();
  const link = (from: string, to: string): Draft => {
    const id = from + '>' + to,
      known = drafts.get(id);
    if (known) return known;
    const fresh: Draft = { from, to, total: 0, heat: 0, lastAt: 0 };
    drafts.set(id, fresh);
    return fresh;
  };
  link(YOU, LEAD).total = prompts;
  for (const node of wiring.bySpawn.values()) link(LEAD, node).total = 1;
  for (const [from, file, use] of sources) {
    if (from !== LEAD && !drafts.has(LEAD + '>' + from)) link(LEAD, from).total = 1;
    for (const [name, n] of use) link(from, wiring.tools.has(name) ? toolNode(name) : MORE).total += n;
    if (asked(file)) link(from, YOU).total += asked(file);
  }
  for (const c of calls) {
    const l = link(c.from, c.to);
    if (now >= c.at && now - c.at < HEAT_MS) l.heat++;
    l.lastAt = Math.max(l.lastAt, c.at);
  }
  const hottest = Math.max(0, ...[...drafts.values()].map((d) => d.heat));
  return [...drafts.entries()].map(([id, d]) => ({
    id,
    from: d.from,
    to: d.to,
    total: d.total,
    heat: d.heat,
    width: hottest ? Math.round((THIN + ((THICK - THIN) * d.heat) / hottest) * 100) / 100 : THIN,
    lastAt: d.lastAt,
  }));
}
export interface GraphMetrics {
  readonly width: number;
  readonly height: number;
  readonly compact: boolean;
  readonly radius: number;
  readonly leadRadius: number;
  readonly labelWidth: number;
  readonly leadLabelWidth: number;
  readonly labelHeight: number;
  readonly agentLabelHeight: number;
  readonly leadLabelHeight: number;
  readonly pad: number;
  readonly centre: Point;
  readonly outer: Point;
  readonly inner: Point;
  readonly toolCap: number;
}
const COMPACT_BELOW = 520;
const MIN_WIDTH = 320;
const FALLBACK_WIDTH = 640;
const SAMPLES = 720;
const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));
const tenth = (n: number): number => Math.round(n * 10) / 10;
function arcTable(rx: number, ry: number): number[] {
  const lengths = [0];
  let px = rx,
    py = 0;
  for (let i = 1; i <= SAMPLES; i++) {
    const t = (i / SAMPLES) * 2 * Math.PI,
      x = rx * Math.cos(t),
      y = ry * Math.sin(t);
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(x - px, y - py));
    px = x;
    py = y;
  }
  return lengths;
}
const perimeter = (rx: number, ry: number): number => arcTable(rx, ry)[SAMPLES] ?? 0;
export function ellipsePoints(count: number, centre: Point, radii: Point, startAngle: number): Point[] {
  if (count <= 0) return [];
  const table = arcTable(radii.x, radii.y),
    total = table[SAMPLES] ?? 0,
    turn = 2 * Math.PI,
    startAt = ((((startAngle % turn) + turn) % turn) / turn) * SAMPLES,
    low = Math.floor(startAt),
    startLength = (table[low] ?? 0) + ((table[low + 1] ?? total) - (table[low] ?? 0)) * (startAt - low);
  const points: Point[] = [];
  let at = 0;
  for (let k = 0; k < count; k++) {
    const want = (startLength + (k * total) / count) % total;
    if (k === 0 || want < (table[at] ?? 0)) at = 0;
    while (at < SAMPLES && (table[at + 1] ?? total) < want) at++;
    const span = (table[at + 1] ?? total) - (table[at] ?? 0),
      t = ((at + (span ? (want - (table[at] ?? 0)) / span : 0)) / SAMPLES) * turn;
    points.push({ x: tenth(centre.x + radii.x * Math.cos(t)), y: tenth(centre.y + radii.y * Math.sin(t)) });
  }
  return points;
}
export function graphMetrics(measured: number): GraphMetrics {
  const width = Math.max(MIN_WIDTH, Math.round(measured > 0 ? measured : FALLBACK_WIDTH)),
    compact = width < COMPACT_BELOW,
    height = compact ? clamp(Math.round(width * 1.2), 384, 640) : clamp(Math.round(width * 0.6), 360, 520),
    radius = compact ? 15 : 19,
    leadRadius = compact ? 22 : 27,
    labelWidth = compact ? 64 : clamp(Math.round(width * 0.12), 72, 104),
    leadLabelWidth = compact ? 96 : Math.min(180, Math.round(labelWidth * 1.7)),
    labelHeight = 18,
    agentLabelHeight = 32,
    leadLabelHeight = 34,
    pad = 8,
    boxHeight = 2 * radius + labelHeight,
    outer = { x: width / 2 - labelWidth / 2 - pad, y: (height - 2 * pad - boxHeight) / 2 },
    innerMin = leadRadius + leadLabelHeight + radius + 6,
    inner = { x: outer.x * 0.5, y: clamp(outer.y * 0.5, innerMin, Math.max(innerMin, outer.y - boxHeight - 4)) },
    room = Math.floor(perimeter(outer.x, outer.y) / (Math.hypot(labelWidth, boxHeight) * 1.06));
  return {
    width,
    height,
    compact,
    radius,
    leadRadius,
    labelWidth,
    leadLabelWidth,
    labelHeight,
    agentLabelHeight,
    leadLabelHeight,
    pad,
    centre: { x: width / 2, y: pad + radius + outer.y },
    outer,
    inner,
    toolCap: clamp(room - 1, 2, MAX_TOOLS),
  };
}
interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
const GAP = 2;
const STEP = 4;
const boxAt = (p: Point, halfWidth: number, above: number, below: number): Box => ({
  left: p.x - halfWidth,
  right: p.x + halfWidth,
  top: p.y - above,
  bottom: p.y + below,
});
const apart = (a: Box, b: Box): boolean =>
  a.right + GAP <= b.left || b.right + GAP <= a.left || a.bottom + GAP <= b.top || b.bottom + GAP <= a.top;
function freeSpot(want: Point, taken: readonly Box[], m: GraphMetrics): Point | null {
  const half = m.labelWidth / 2,
    below = m.radius + m.agentLabelHeight,
    fits = (p: Point): boolean => {
      const box = boxAt(p, half, m.radius, below);
      return taken.every((other) => apart(box, other));
    };
  if (fits(want)) return want;
  let best: Point | null = null,
    near = Number.POSITIVE_INFINITY;
  for (let x = m.pad + half; x <= m.width - m.pad - half; x += STEP)
    for (let y = m.pad + m.radius; y <= m.height - m.pad - below; y += STEP) {
      const far = Math.hypot(x - want.x, y - want.y);
      if (far >= near || !fits({ x, y })) continue;
      near = far;
      best = { x, y };
    }
  return best;
}
export function placeNodes(graph: Pick<Graph, 'nodes' | 'links'>, m: GraphMetrics): GraphLayout {
  const lead = graph.nodes.find((n) => n.lead),
    agents = graph.nodes.filter((n) => n.kind === 'agent' && !n.lead),
    outside = graph.nodes.filter((n) => n.kind !== 'agent'),
    at: Record<string, Point> = {},
    ideal: Record<string, Point> = {},
    taken: Box[] = [];
  if (lead) {
    at[lead.id] = { x: tenth(m.centre.x), y: tenth(m.centre.y) };
    taken.push(
      boxAt(m.centre, Math.max(m.leadRadius, m.leadLabelWidth / 2), m.leadRadius, m.leadRadius + m.leadLabelHeight),
    );
  }
  const innerSlots = ellipsePoints(agents.length, m.centre, m.inner, m.compact ? -Math.PI / 2 : Math.PI);
  agents.forEach((node, i) => {
    const slot = innerSlots[i];
    if (slot) ideal[node.id] = slot;
  });
  const agentIds = new Set(agents.map((n) => n.id)),
    slots = ellipsePoints(outside.length, m.centre, m.outer, Math.PI),
    free = new Set(slots.keys());
  const wish = (node: GraphNode): Point | null => {
    const friends = graph.links
      .filter((l) => (l.to === node.id && agentIds.has(l.from)) || (l.from === node.id && agentIds.has(l.to)))
      .map((l) => ideal[l.to === node.id ? l.from : l.to])
      .filter((p): p is Point => !!p);
    const dx = friends.reduce((sum, p) => sum + p.x - m.centre.x, 0),
      dy = friends.reduce((sum, p) => sum + p.y - m.centre.y, 0);
    if (Math.hypot(dx, dy) < 1) return node.kind === 'user' ? { x: m.centre.x - m.outer.x, y: m.centre.y } : null;
    const angle = Math.atan2(dy / m.outer.y, dx / m.outer.x);
    return { x: m.centre.x + m.outer.x * Math.cos(angle), y: m.centre.y + m.outer.y * Math.sin(angle) };
  };
  const take = (node: GraphNode, want: Point | null): void => {
    let best = -1,
      near = Number.POSITIVE_INFINITY;
    for (const k of free) {
      const slot = slots[k],
        far = slot && want ? Math.hypot(slot.x - want.x, slot.y - want.y) : k;
      if (slot && far < near) {
        near = far;
        best = k;
      }
    }
    const slot = slots[best];
    if (!slot) return;
    free.delete(best);
    at[node.id] = slot;
    taken.push(boxAt(slot, m.labelWidth / 2, m.radius, m.radius + m.labelHeight));
  };
  const wishes = outside.map((node) => ({ node, want: wish(node) }));
  for (const w of wishes) if (w.want) take(w.node, w.want);
  for (const w of wishes) if (!w.want) take(w.node, null);
  for (const node of agents) {
    const want = ideal[node.id],
      spot = want ? freeSpot(want, taken, m) : null;
    if (!spot) continue;
    at[node.id] = { x: tenth(spot.x), y: tenth(spot.y) };
    taken.push(boxAt(spot, m.labelWidth / 2, m.radius, m.radius + m.agentLabelHeight));
  }
  return {
    width: m.width,
    height: m.height,
    compact: m.compact,
    radius: m.radius,
    leadRadius: m.leadRadius,
    labelWidth: m.labelWidth,
    leadLabelWidth: m.leadLabelWidth,
    at,
  };
}
export interface FittedGraph {
  readonly graph: Graph;
  readonly layout: GraphLayout;
}
export function fitGraph(graph: Graph, m: GraphMetrics): FittedGraph {
  const layout = placeNodes(graph, m),
    placed = (id: string): boolean => !!layout.at[id];
  return {
    graph: {
      nodes: graph.nodes.filter((n) => placed(n.id)),
      links: graph.links.filter((l) => placed(l.from) && placed(l.to)),
      calls: graph.calls.filter((c) => placed(c.from) && placed(c.to)),
    },
    layout,
  };
}
const KIND_WORDS: Readonly<Record<GraphNode['kind'], string>> = { agent: 'agent', tool: 'tool', user: 'person' };
const times = (n: number): string => (n === 1 ? 'once' : n + ' times');
export function describeNode(node: GraphNode, graph: Graph, now: number): string {
  const recent = graph.calls.filter((c) => now - c.at < MINUTE_MS),
    name = (id: string): string => graph.nodes.find((n) => n.id === id)?.name ?? id,
    parts = [node.name + ', ' + KIND_WORDS[node.kind] + (node.kind === 'user' ? '' : ', ' + nodeWord(node.status))];
  if (node.detail) parts.push(node.detail);
  if (node.doing) parts.push('Now: ' + node.doing);
  if (node.kind === 'tool')
    parts.push('Called ' + times(recent.filter((c) => c.to === node.id).length) + ' in the last minute');
  else {
    const made = new Map<string, number>();
    for (const c of recent) if (c.from === node.id) made.set(c.to, (made.get(c.to) ?? 0) + 1);
    parts.push(
      made.size
        ? 'In the last minute called ' + [...made.entries()].map(([to, n]) => name(to) + ' ' + times(n)).join(', ')
        : 'No calls in the last minute',
    );
  }
  if (node.tokens !== null) parts.push(compactTokens(node.tokens) + ' tokens');
  return parts.join('. ') + '.';
}
