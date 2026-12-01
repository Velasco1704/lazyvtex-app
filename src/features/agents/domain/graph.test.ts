import { describe, expect, it } from 'vitest';
import type { AgentSource, FileScan, Graph, GraphLayout, SessionScan, ToolCall } from '../types.js';
import { mainAgent } from './fleet.js';
import {
  HEAT_MS,
  LEAD,
  MAX_AGENTS,
  MAX_TOOLS,
  MORE,
  YOU,
  describeNode,
  ellipsePoints,
  fitGraph,
  graphMetrics,
  graphOf,
  placeNodes,
  subNode,
  toolName,
  toolNode,
} from './graph.js';
import { EMPTY_FILE } from './scan.js';

const NOW = 1_800_000_000_000;
const source: AgentSource = {
  id: 't1',
  claudeId: 'c1',
  title: 'Fix the minicart',
  envId: 'qa',
  envName: 'COL QA',
  place: 'store-theme',
  state: 'working',
  exited: false,
};
const call = (
  id: string,
  tool: string,
  ago: number,
  status: ToolCall['status'] = 'ok',
  label = 'for ' + id,
): ToolCall => ({ id, tool, label, at: NOW - ago, status, endedAt: status === 'pending' ? null : NOW - ago + 500 });
const file = (extra: Partial<FileScan> = {}): FileScan => ({ ...EMPTY_FILE, lastAt: NOW - 1000, ...extra });
const scan: SessionScan = {
  main: file({
    model: 'claude-fable-5-2',
    sum: { input: 1200, output: 0, cacheRead: 0, cacheWrite: 0 },
    tools: { Bash: 30, Read: 12, Agent: 3, AskUserQuestion: 2, mcp__ccd_turn__update_plan: 5 },
    calls: [
      call('b1', 'Bash', 90_000),
      call('spawn', 'Agent', 80_000),
      call('b2', 'Bash', 5000),
      call('b3', 'Bash', 3000, 'error'),
      call('r1', 'Read', 2000),
      call('q1', 'AskUserQuestion', 1000, 'pending', 'Which account?'),
    ],
    prompts: [{ at: NOW - 100_000, text: 'Fix the minicart total' }],
  }),
  subs: {
    aaa: file({
      firstAt: NOW - 70_000,
      sum: { input: 400, output: 0, cacheRead: 0, cacheWrite: 0 },
      tools: { Grep: 4, Read: 1 },
      calls: [call('g1', 'Grep', 4000), call('g2', 'Grep', 1500, 'pending', 'total')],
    }),
  },
  metas: {
    aaa: { type: 'Explore', task: 'Map the checkout', model: 'claude-haiku-5-5', callId: 'spawn', finished: false },
  },
  results: {},
  subCount: 1,
};
const graph = (cap = MAX_TOOLS, from: SessionScan = scan, state: AgentSource['state'] = 'working'): Graph =>
  graphOf(mainAgent({ ...source, state }, from, NOW), from, NOW, cap);
const node = (g: Graph, id: string): Graph['nodes'][number] | undefined => g.nodes.find((n) => n.id === id);
const link = (g: Graph, from: string, to: string): Graph['links'][number] | undefined =>
  g.links.find((l) => l.from === from && l.to === to);

describe('graphOf', () => {
  it('puts the session in the middle, its sub-agents, the tools they call and you around it', () => {
    const g = graph();
    expect(g.nodes.map((n) => [n.id, n.kind, n.name])).toEqual([
      [LEAD, 'agent', 'Fix the minicart'],
      [subNode('aaa'), 'agent', 'Explore'],
      [toolNode('Bash'), 'tool', 'Bash'],
      [toolNode('Read'), 'tool', 'Read'],
      [toolNode('mcp__ccd_turn__update_plan'), 'tool', 'update plan'],
      [toolNode('Grep'), 'tool', 'Grep'],
      [toolNode('Agent'), 'tool', 'Agent'],
      [YOU, 'user', 'You'],
    ]);
    expect(node(g, LEAD)).toMatchObject({ lead: true, detail: 'Fable 5.2', status: 'working', tokens: 1200 });
    expect(node(g, subNode('aaa'))).toMatchObject({
      detail: 'Map the checkout',
      doing: 'Grep: total',
      status: 'working',
      tokens: 400,
    });
    expect(node(g, toolNode('mcp__ccd_turn__update_plan'))?.detail).toBe('ccd turn · MCP · 5 calls');
    expect(node(g, toolNode('Read'))?.detail).toBe('Tool · 13 calls');
    expect(node(g, toolNode('Agent'))?.detail).toBe('Tool · 2 calls');
  });
  it('links each pair that talks, with every call it ever made', () => {
    const g = graph();
    expect(g.links.map((l) => [l.from, l.to, l.total]).sort()).toEqual(
      [
        [YOU, LEAD, 1],
        [LEAD, subNode('aaa'), 1],
        [LEAD, toolNode('Bash'), 30],
        [LEAD, toolNode('Read'), 12],
        [LEAD, toolNode('Agent'), 2],
        [LEAD, toolNode('mcp__ccd_turn__update_plan'), 5],
        [LEAD, YOU, 2],
        [subNode('aaa'), toolNode('Grep'), 4],
        [subNode('aaa'), toolNode('Read'), 1],
      ].sort(),
    );
  });
  it('sends each call to its tool, the call that started a sub-agent to it, and a question to you', () => {
    const g = graph();
    expect(g.calls.map((c) => [c.from, c.to, c.status, c.oneWay])).toEqual([
      [YOU, LEAD, 'ok', true],
      [LEAD, toolNode('Bash'), 'ok', false],
      [LEAD, subNode('aaa'), 'ok', false],
      [LEAD, toolNode('Bash'), 'ok', false],
      [subNode('aaa'), toolNode('Grep'), 'ok', false],
      [LEAD, toolNode('Bash'), 'error', false],
      [LEAD, toolNode('Read'), 'ok', false],
      [subNode('aaa'), toolNode('Grep'), 'pending', false],
      [LEAD, YOU, 'pending', false],
    ]);
    expect(g.calls[8]).toMatchObject({ id: 'lead:q1', label: 'AskUserQuestion: Which account?' });
    expect(g.calls[0]?.label).toBe('Fix the minicart total');
  });
  it('makes the link with the most calls of the last twenty seconds the thickest, and a quiet one thin', () => {
    const g = graph();
    expect(link(g, LEAD, toolNode('Bash'))).toMatchObject({ heat: 2, width: 4, lastAt: NOW - 3000 });
    expect(link(g, LEAD, toolNode('Read'))).toMatchObject({ heat: 1, width: 2.63 });
    expect(link(g, LEAD, subNode('aaa'))).toMatchObject({ heat: 0, width: 1.25 });
    expect(link(g, YOU, LEAD)?.width).toBe(1.25);
    const later = graphOf(mainAgent(source, scan, NOW + HEAT_MS), scan, NOW + HEAT_MS);
    expect(later.links.every((l) => l.width === 1.25 && l.heat === 0)).toBe(true);
  });
  it('counts the calls of the last minute on every node and marks a tool that is being called', () => {
    const g = graph();
    expect([node(g, LEAD)?.calls, node(g, subNode('aaa'))?.calls, node(g, toolNode('Bash'))?.calls]).toEqual([4, 2, 2]);
    expect([node(g, toolNode('Grep'))?.status, node(g, toolNode('Bash'))?.status]).toEqual(['working', 'idle']);
  });
  it('says what an agent does only while it works, and does not mark a tool for a call nobody waits for', () => {
    const over: SessionScan = { ...scan, metas: { aaa: { ...scan.metas.aaa!, finished: true } } },
      g = graph(MAX_TOOLS, over);
    expect([node(g, subNode('aaa'))?.status, node(g, subNode('aaa'))?.doing]).toEqual(['done', '']);
    expect(node(g, toolNode('Grep'))?.status).toBe('idle');
    expect(node(graph(), LEAD)?.doing).toBe('AskUserQuestion: Which account?');
    const idle = graphOf(mainAgent({ ...source, state: 'idle' }, scan, NOW), scan, NOW);
    expect(node(idle, LEAD)?.doing).toBe('');
  });
  it('turns the session amber when it needs you and marks one that ended as done', () => {
    expect(node(graph(MAX_TOOLS, scan, 'needs'), LEAD)?.status).toBe('waiting');
    expect(node(graph(MAX_TOOLS, scan, 'needs'), YOU)?.detail).toBe('Claude Code is waiting for your answer');
    const ended = mainAgent({ ...source, exited: true }, scan, NOW);
    expect(
      graphOf(ended, scan, NOW)
        .nodes.slice(0, 2)
        .map((n) => n.status),
    ).toEqual(['done', 'idle']);
  });
  it('shows a failed sub-agent as an error', () => {
    const failed: SessionScan = { ...scan, results: { aaa: { at: NOW, status: 'completed', failed: true } } };
    expect(node(graph(MAX_TOOLS, failed), subNode('aaa'))?.status).toBe('error');
  });
  it('keeps the most used tools and sums the rest as one node', () => {
    const g = graph(3);
    expect(g.nodes.filter((n) => n.kind === 'tool').map((n) => [n.id, n.name, n.detail])).toEqual([
      [toolNode('Bash'), 'Bash', 'Tool · 30 calls'],
      [toolNode('Read'), 'Read', 'Tool · 13 calls'],
      [MORE, '3 more', 'update plan, Grep, Agent'],
    ]);
    expect(link(g, LEAD, MORE)?.total).toBe(7);
    expect(link(g, subNode('aaa'), MORE)?.total).toBe(4);
    expect(g.calls.filter((c) => c.to === MORE).map((c) => c.id)).toEqual(['sub:aaa:g1', 'sub:aaa:g2']);
    const many: SessionScan = {
      ...scan,
      main: file({ tools: Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['Tool' + i, 20 - i])) }),
    };
    expect(graph(99, many).nodes.filter((n) => n.kind === 'tool').length).toBe(MAX_TOOLS);
  });
  it('shows at most a handful of sub-agents: the ones that run, then the latest', () => {
    const subs: Record<string, FileScan> = {},
      metas: Record<string, SessionScan['metas'][string]> = {};
    for (let i = 0; i < MAX_AGENTS + 3; i++) {
      subs['s' + i] = file({ firstAt: NOW - 1_000_000 + i * 1000, lastAt: NOW - 900_000 });
      metas['s' + i] = { type: 'Explore', task: 'Task ' + i, model: '', callId: 'c' + i, finished: i !== 0 };
    }
    subs.s0 = file({ firstAt: NOW - 1_000_000, lastAt: NOW - 1000 });
    const g = graph(MAX_TOOLS, { ...scan, subs, metas });
    expect(g.nodes.filter((n) => n.kind === 'agent' && !n.lead).map((n) => n.id)).toEqual(
      ['s0', 's4', 's5', 's6', 's7', 's8', 's9', 's10'].map(subNode),
    );
  });
  it('draws a session that has not been read as itself and you', () => {
    const bare = graphOf(mainAgent({ ...source, title: '' }, undefined, NOW), undefined, NOW);
    expect(bare.nodes.map((n) => [n.id, n.name])).toEqual([
      [LEAD, 'store-theme'],
      [YOU, 'You'],
    ]);
    expect(bare.links.map((l) => l.id)).toEqual(['you>lead']);
    expect(bare.calls).toEqual([]);
  });
});

describe('toolName', () => {
  it('reads the tool and the server out of the name of an MCP tool', () => {
    expect(toolName('mcp__claude_browser__read_page')).toEqual({ name: 'read page', detail: 'claude browser · MCP' });
    expect(toolName('Bash')).toEqual({ name: 'Bash', detail: 'Tool' });
  });
});

describe('describeNode', () => {
  it('says in words what the picture shows of an agent, a tool and you', () => {
    const g = graph();
    expect(describeNode(g.nodes[1] ?? g.nodes[0]!, g, NOW)).toBe(
      'Explore, agent, working. Map the checkout. Now: Grep: total. In the last minute called Grep 2 times. 400 tokens.',
    );
    expect(describeNode(node(g, toolNode('Bash'))!, g, NOW)).toBe(
      'Bash, tool, idle. Tool · 30 calls. Called 2 times in the last minute.',
    );
    expect(describeNode(node(g, YOU)!, g, NOW)).toBe(
      'You, person. The person at the keyboard. No calls in the last minute.',
    );
    expect(describeNode(node(g, LEAD)!, g, NOW)).toContain(
      'In the last minute called Bash 2 times, Read once, You once. 1.2k tokens.',
    );
  });
});

describe('graphMetrics', () => {
  it('fits the height to the width: wider than tall when wide, taller than wide when narrow', () => {
    expect([1000, 700, 520].map((w) => graphMetrics(w).height)).toEqual([520, 420, 360]);
    expect([519, 400, 320].map((w) => graphMetrics(w).height)).toEqual([623, 480, 384]);
    expect([graphMetrics(519).compact, graphMetrics(520).compact]).toEqual([true, false]);
  });
  it('never lays out narrower than 320 and uses a default before it was measured', () => {
    expect([graphMetrics(200).width, graphMetrics(0).width]).toEqual([320, 640]);
  });
  it('allows as many tools as fit around the outer orbit, a dozen at most', () => {
    const caps = [320, 420, 520, 640, 1000, 1600].map((w) => graphMetrics(w).toolCap);
    expect(caps.every((cap) => cap >= 2 && cap <= MAX_TOOLS)).toBe(true);
    expect([caps[0], caps[2], caps[4], caps[5]]).toEqual([9, 10, MAX_TOOLS, MAX_TOOLS]);
  });
  it('gives labels less room in a narrow panel', () => {
    expect([320, 520, 760, 1000].map((w) => graphMetrics(w).labelWidth)).toEqual([64, 72, 91, 104]);
  });
});

describe('ellipsePoints', () => {
  it('spreads points evenly along the orbit, from the angle it is given', () => {
    const four = ellipsePoints(4, { x: 100, y: 100 }, { x: 50, y: 50 }, -Math.PI / 2);
    expect(four).toEqual([
      { x: 100, y: 50 },
      { x: 150, y: 100 },
      { x: 100, y: 150 },
      { x: 50, y: 100 },
    ]);
    const wide = ellipsePoints(12, { x: 0, y: 0 }, { x: 400, y: 100 }, 0),
      steps = wide.map((p, i) => {
        const next = wide[(i + 1) % wide.length] ?? p;
        return Math.hypot(next.x - p.x, next.y - p.y);
      });
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.25);
    expect(ellipsePoints(0, { x: 0, y: 0 }, { x: 1, y: 1 }, 0)).toEqual([]);
  });
});

describe('placeNodes', () => {
  const crowded = (agents: number, tools: number, width: number): { g: Graph; layout: GraphLayout; asked: number } => {
    const subs: Record<string, FileScan> = {},
      metas: Record<string, SessionScan['metas'][string]> = {};
    for (let i = 0; i < agents; i++) {
      subs['s' + i] = file({ firstAt: NOW - 50_000 + i, tools: { ['Tool' + (i % Math.max(1, tools))]: 2 } });
      metas['s' + i] = { type: 'general-purpose', task: 'Task ' + i, model: '', callId: 'c' + i, finished: false };
    }
    const full: SessionScan = {
      ...scan,
      main: file({ tools: Object.fromEntries(Array.from({ length: tools }, (_, i) => ['Tool' + i, 50 - i])) }),
      subs,
      metas,
    };
    const m = graphMetrics(width),
      fitted = fitGraph(graph(m.toolCap, full), m);
    return { g: fitted.graph, layout: fitted.layout, asked: 1 + agents };
  };
  const boxes = (
    g: Graph,
    layout: GraphLayout,
    width: number,
  ): { id: string; l: number; r: number; t: number; b: number }[] => {
    const m = graphMetrics(width);
    return g.nodes.map((n) => {
      const p = layout.at[n.id] ?? { x: -999, y: -999 },
        half = n.lead ? Math.max(m.leadRadius, m.leadLabelWidth / 2) : m.labelWidth / 2,
        r = n.lead ? m.leadRadius : m.radius,
        label = n.lead ? m.leadLabelHeight : n.kind === 'agent' ? m.agentLabelHeight : m.labelHeight;
      return { id: n.id, l: p.x - half, r: p.x + half, t: p.y - r, b: p.y + r + label };
    });
  };
  it('puts the session in the centre and gives every node a place', () => {
    const { g, layout } = crowded(3, 6, 900);
    expect(layout.at[LEAD]).toEqual({ x: 450, y: graphMetrics(900).centre.y });
    expect(Object.keys(layout.at).sort()).toEqual(g.nodes.map((n) => n.id).sort());
    expect([layout.width, layout.height, layout.compact]).toEqual([900, 520, false]);
  });
  it('keeps every node and its label inside the panel and apart from the others, down to 320 wide', () => {
    for (const width of [320, 380, 519, 520, 640, 900, 1400])
      for (const [agents, tools] of [
        [0, 1],
        [1, 3],
        [3, 6],
        [5, 12],
        [MAX_AGENTS, 20],
      ] as const) {
        const { g, layout, asked } = crowded(agents, tools, width),
          all = boxes(g, layout, width),
          where = width + 'px with ' + agents + ' agents and ' + tools + ' tools',
          drawn = g.nodes.filter((n) => n.kind === 'agent').length;
        if (agents <= 5) expect(drawn, where).toBe(asked);
        else expect(drawn, where).toBeGreaterThanOrEqual(5);
        expect(g.links.every((l) => layout.at[l.from] && layout.at[l.to])).toBe(true);
        for (const box of all) {
          expect(box.l, where + ': ' + box.id).toBeGreaterThanOrEqual(0);
          expect(box.r, where + ': ' + box.id).toBeLessThanOrEqual(layout.width);
          expect(box.t, where + ': ' + box.id).toBeGreaterThanOrEqual(0);
          expect(box.b, where + ': ' + box.id).toBeLessThanOrEqual(layout.height);
        }
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++) {
            const a = all[i]!,
              b = all[j]!,
              apart = a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
            expect(apart, where + ': ' + a.id + ' and ' + b.id).toBe(true);
          }
      }
  });
  it('turns a tool towards the sub-agent that calls it, and you to the left', () => {
    const one: SessionScan = {
      ...scan,
      main: file({ tools: { Bash: 9, Read: 8, Edit: 7, Write: 6, Glob: 5 } }),
      subs: { aaa: file({ firstAt: NOW - 100, tools: { Grep: 3 } }) },
    };
    const m = graphMetrics(1000),
      g = graph(m.toolCap, one),
      layout = placeNodes(g, m),
      sub = layout.at[subNode('aaa')] ?? { x: 0, y: 0 },
      grep = layout.at[toolNode('Grep')] ?? { x: 9999, y: 9999 };
    expect(sub.x).toBeLessThan(m.centre.x);
    expect(grep.x).toBeLessThan(sub.x);
    expect(Math.abs(grep.y - sub.y)).toBeLessThan(1);
    expect(layout.at[YOU]?.x).toBeLessThan(m.centre.x);
    const bare = graphOf(mainAgent(source, undefined, NOW), undefined, NOW),
      alone = placeNodes(bare, m);
    expect(alone.at[YOU]?.x).toBeLessThan(m.centre.x);
  });
  it('gives the same places for the same graph', () => {
    const a = crowded(4, 9, 800),
      b = crowded(4, 9, 800);
    expect(a.layout).toEqual(b.layout);
  });
});
