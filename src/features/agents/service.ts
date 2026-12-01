import { setDock } from '../../app/layout.js';
import { schedule } from '../../app/scheduler.js';
import { envOfSession } from '../../app/selectors.js';
import type { AgentsUi, AgentsView, TerminalSession } from '../../app/state.js';
import { S, curEnv, tx } from '../../app/state.js';
import { bridge, desktop } from '../../platform/desktop.js';
import { win } from '../../platform/paths.js';
import { selectEnv } from '../environments/index.js';
import { canTerminal, claudeProjectDir, openSession, sessionTitle } from '../terminal/index.js';
import { fleetOf } from './domain/fleet.js';
import { EMPTY_SCAN, applyScan, changed, offsetsOf, parseScan, scanScript, settledOf } from './domain/scan.js';
import type { AgentSource, MainAgent, SessionScan } from './types.js';

export const REFRESH_MS = 4000;
const READ_TIMEOUT = 15_000;
interface Feed {
  scan: SessionScan;
  at: number;
  busy: boolean;
  loaded: boolean;
  sealed: boolean;
}
const feeds = new Map<string, Feed>();
let timer: ReturnType<typeof setTimeout> | 0 = 0,
  reads = 0;

export const agentsUi = (): AgentsUi => (S.agents ||= { view: 'fleet', steps: null, node: null });
export const canReadAgents = (): boolean => !!desktop && !!desktop.childProcess && !!S.home && !win();
export function claudeSessions(): TerminalSession[] {
  return S.config.envs.flatMap((env) => tx(env).sessions.filter((s) => s.kind === 'claude'));
}
function sourceOf(s: TerminalSession): AgentSource {
  const env = envOfSession(s);
  return {
    id: s.id,
    claudeId: s.claudeId,
    title: sessionTitle(s) || 'Claude Code in ' + s.name,
    envId: s.envId,
    envName: env ? env.name : '',
    place: s.name,
    state: s.state,
    exited: s.exited,
  };
}
export const agentCount = (): number => claudeSessions().filter((s) => !s.exited).length;
export const scanOf = (claudeId: string | null): SessionScan | undefined => {
  const feed = claudeId ? feeds.get(claudeId) : undefined;
  return feed && feed.loaded ? feed.scan : undefined;
};
export function fleet(now = Date.now()): MainAgent[] {
  const scans: Record<string, SessionScan | undefined> = {};
  const sessions = claudeSessions();
  for (const s of sessions) if (s.claudeId) scans[s.claudeId] = scanOf(s.claudeId);
  return fleetOf(sessions.map(sourceOf), scans, now);
}
export function openAgentOf(agents: readonly MainAgent[]): MainAgent | null {
  const ui = agentsUi();
  if (ui.open === null) return null;
  return agents.find((a) => a.id === ui.open) ?? agents[0] ?? null;
}
export const graphAgentOf = (agents: readonly MainAgent[]): MainAgent | null =>
  agents.find((a) => a.id === agentsUi().open) ?? agents[0] ?? null;
async function read(s: TerminalSession, claudeId: string, feed: Feed): Promise<boolean> {
  feed.busy = true;
  const ended = s.exited,
    fresh = !feed.loaded;
  let different = false;
  try {
    reads++;
    const answer = await bridge().childProcess.exec(
      scanScript({
        dir: claudeProjectDir(S.home, s.cwd),
        session: claudeId,
        offsets: offsetsOf(feed.scan),
        settled: settledOf(feed.scan, Date.now()),
      }),
      { timeout: READ_TIMEOUT },
    );
    const delta = answer && answer.code === 0 ? parseScan(answer.stdout) : null;
    if (delta && delta.session === claudeId) {
      different = changed(feed.scan, delta);
      feed.scan = applyScan(feed.scan, delta);
    }
  } catch {}
  feed.loaded = true;
  feed.sealed = ended;
  feed.at = Date.now();
  feed.busy = false;
  return different || fresh;
}
export async function refreshAgents(force = false): Promise<void> {
  if (!canReadAgents()) return;
  const sessions = claudeSessions(),
    known = new Set(sessions.map((s) => s.claudeId)),
    now = Date.now(),
    due: Promise<boolean>[] = [];
  for (const id of [...feeds.keys()]) if (!known.has(id)) feeds.delete(id);
  for (const s of sessions) {
    if (!s.claudeId) continue;
    let feed = feeds.get(s.claudeId);
    if (!feed) {
      feed = { scan: EMPTY_SCAN, at: 0, busy: false, loaded: false, sealed: false };
      feeds.set(s.claudeId, feed);
    }
    if (feed.busy || feed.sealed) continue;
    if (!force && now - feed.at < REFRESH_MS) continue;
    due.push(read(s, s.claudeId, feed));
  }
  if (!due.length) return;
  const results = await Promise.all(due);
  if (results.some(Boolean)) schedule();
}
const agentsShown = (): boolean => S.tab === 'agents' && S.phase === 'ready';
function arm(): void {
  if (timer || !agentsShown()) return;
  timer = setTimeout(beat, REFRESH_MS);
}
function beat(): void {
  timer = 0;
  if (!agentsShown()) return;
  if (document.hidden) {
    arm();
    return;
  }
  void refreshAgents().finally(arm);
}
export function watchAgents(): void {
  if (!canReadAgents()) return;
  void refreshAgents();
  arm();
}
export function toggleAgent(id: string): void {
  const ui = agentsUi(),
    open = openAgentOf(fleet());
  ui.open = open && open.id === id ? null : id;
  ui.steps = null;
  schedule();
}
export function chooseAgent(id: string): void {
  const ui = agentsUi();
  if (ui.open === id) return;
  ui.open = id;
  ui.steps = null;
  ui.node = null;
  schedule();
}
export function showSteps(key: string | null): void {
  const ui = agentsUi();
  ui.steps = key !== null && ui.steps === key ? null : key;
  schedule();
}
export function pickNode(id: string | null): void {
  const ui = agentsUi();
  ui.node = id !== null && ui.node === id ? null : id;
  schedule();
}
export function setAgentsView(view: AgentsView): void {
  const ui = agentsUi();
  if (ui.view === view) return;
  ui.view = view;
  ui.steps = null;
  ui.node = null;
  schedule();
}
export function showInTerminal(agentId: string): void {
  const session = claudeSessions().find((s) => s.id === agentId),
    env = session ? envOfSession(session) : null;
  if (!session || !env) return;
  if (curEnv() !== env) selectEnv(env);
  tx(env).active = session.id;
  setDock('terminal');
}
export function startClaude(): void {
  const env = curEnv();
  if (env && canTerminal()) openSession(env, 'claude');
}
export function showAgents(view: AgentsView = 'fleet'): void {
  agentsUi().view = view;
  S.tab = 'agents';
  schedule();
}
export const agentReads = (): number => reads;
export function resetAgents(): void {
  feeds.clear();
  if (timer) clearTimeout(timer);
  timer = 0;
  reads = 0;
  delete S.agents;
}
