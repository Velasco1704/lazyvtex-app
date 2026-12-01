import type { AgentsView, Env } from '../../../app/state.js';
import { S } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import type { Child } from '../../../ui/dom.js';
import { el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { canTerminal } from '../../terminal/index.js';
import { fleetTotals } from '../domain/fleet.js';
import { compactTokens, tokenBreakdown, totalTokens } from '../domain/format.js';
import {
  agentsUi,
  fleet,
  graphAgentOf,
  openAgentOf,
  scanOf,
  setAgentsView,
  startClaude,
  watchAgents,
} from '../service.js';
import type { FleetTotals } from '../types.js';
import { fleetView, resetFleetView, tickFleet } from './fleet.js';
import { setAttr, setText } from './glyphs.js';
import { graphView, resetGraphView, tickGraph } from './graph.js';

interface Total {
  readonly root: HTMLSpanElement;
  readonly value: HTMLElement;
  readonly label: HTMLSpanElement;
}
interface Frame {
  readonly root: HTMLDivElement;
  readonly bar: HTMLDivElement;
  readonly totals: HTMLDivElement;
  readonly switcher: HTMLDivElement;
  readonly body: HTMLDivElement;
  readonly agents: Total;
  readonly running: Total;
  readonly waiting: Total;
  readonly tokens: Total;
}
const TICK_MS = 1000;
let frame: Frame | null = null,
  ticker: ReturnType<typeof setInterval> | 0 = 0;

function total(cls: string): Total {
  const value = el('b', { class: 'agnum' }),
    label = el('span', {}),
    root = el('span', { class: 'agtotal ' + cls }, value, label);
  return { root, value, label };
}
function build(): Frame {
  const agents = total('all'),
    running = total('running'),
    waiting = total('waiting'),
    tokens = total('tokens'),
    totals = el(
      'div',
      { class: 'agtotals', role: 'status', 'aria-live': 'polite' },
      agents.root,
      running.root,
      waiting.root,
      tokens.root,
    ),
    switcher = el('div', { class: 'seg agswitch', role: 'tablist', 'aria-label': 'View of the agents' }),
    bar = el('div', { class: 'agbar' }, el('h2', { class: 'agheading' }, 'Agents'), totals, switcher),
    body = el('div', { class: 'agbody' });
  return {
    root: el('div', { class: 'agpane' }, bar, body),
    bar,
    totals,
    switcher,
    body,
    agents,
    running,
    waiting,
    tokens,
  };
}
function drawTotal(refs: Total, value: string, label: string): void {
  setText(refs.value, value);
  setText(refs.label, ' ' + label);
}
function drawTotals(f: Frame, totals: FleetTotals): void {
  drawTotal(f.agents, String(totals.agents), totals.agents === 1 ? 'agent' : 'agents');
  drawTotal(f.running, String(totals.running), 'running');
  drawTotal(f.waiting, String(totals.waiting), totals.waiting === 1 ? 'needs you' : 'need you');
  drawTotal(f.tokens, compactTokens(totalTokens(totals.tokens)), 'tokens');
  f.waiting.root.classList.toggle('on', totals.waiting > 0);
  f.running.root.classList.toggle('on', totals.running > 0);
  setAttr(f.tokens.root, 'title', tokenBreakdown(totals.tokens));
}
const VIEWS: readonly (readonly [AgentsView, string, string])[] = [
  ['fleet', 'Fleet', 'rows'],
  ['graph', 'Graph', 'nodes'],
];
function switchView(view: AgentsView): Child {
  return VIEWS.map(([id, label, icon]) =>
    el(
      'button',
      {
        class: view === id ? 'on' : '',
        role: 'tab',
        'aria-selected': view === id ? 'true' : 'false',
        'data-fid': 'agview:' + id,
        onclick: () => setAgentsView(id),
      },
      ic(icon, 13),
      label,
    ),
  );
}
function emptyView(env: Env): HTMLDivElement {
  if (!canTerminal())
    return el(
      'div',
      { class: 'empty agempty' },
      el('p', { class: 'white b' }, 'Agents need a terminal'),
      el('p', {}, 'Update the Claude desktop app and open LazyVtex again.'),
    );
  return el(
    'div',
    { class: 'empty agempty' },
    el('span', { class: 'agemptymark' }, ic('bot', 22)),
    el('p', { class: 'white b' }, 'No Claude Code session is running'),
    el(
      'p',
      {},
      'Every session you start, in any environment, shows up here with its sub-agents, the tools they call and the tokens they use.',
    ),
    el(
      'p',
      { class: 'row', style: 'justify-content:center;margin-top:12px' },
      el(
        'button',
        { class: 'btn primary', 'data-fid': 'agstart', onclick: () => startClaude() },
        ic('spark', 14),
        'Start Claude Code',
      ),
    ),
    el(
      'p',
      { class: 'tiny mute', style: 'margin-top:10px' },
      'It starts in ' +
        (env.folder ? tildify(env.folder, S.home) : 'your home folder') +
        ', with the VTEX login of ' +
        env.name +
        '.',
    ),
  );
}
function tick(): void {
  const f = frame;
  if (!f || !f.root.isConnected || S.tab !== 'agents') {
    if (ticker) clearInterval(ticker);
    ticker = 0;
    return;
  }
  if (document.hidden) return;
  const now = Date.now();
  tickFleet(now);
  if (agentsUi().view === 'graph') tickGraph(now);
}
export function paneAgents(env: Env): Child {
  const f = (frame ||= build()),
    ui = agentsUi(),
    agents = fleet();
  watchAgents();
  if (!ticker) ticker = setInterval(tick, TICK_MS);
  f.root.classList.toggle('none', !agents.length);
  drawTotals(f, fleetTotals(agents));
  fill(f.switcher, switchView(ui.view));
  if (!agents.length) {
    fill(f.body, emptyView(env));
    return f.root;
  }
  const lead = graphAgentOf(agents);
  fill(
    f.body,
    ui.view === 'graph' && lead
      ? graphView(agents, lead, scanOf(lead.claudeId))
      : fleetView(agents, openAgentOf(agents)),
  );
  return f.root;
}
export function resetAgentsPane(): void {
  frame?.root.remove();
  frame = null;
  if (ticker) clearInterval(ticker);
  ticker = 0;
  resetFleetView();
  resetGraphView();
}
