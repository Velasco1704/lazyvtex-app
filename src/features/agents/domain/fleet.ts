import type {
  AgentSource,
  AgentStatus,
  FileScan,
  FleetTotals,
  MainAgent,
  Ring,
  SessionScan,
  Step,
  StepStatus,
  SubAgent,
  SubMeta,
  SubResult,
  Tokens,
} from '../types.js';
import { NO_TOKENS, addTokens } from './format.js';
import { EMPTY_FILE, QUIET_MS } from './scan.js';

export const ACTIVE_MS = 180_000;
const LABELS: Readonly<Record<AgentStatus, string>> = {
  running: 'Running',
  waiting: 'Needs you',
  idle: 'Idle',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
};
export const statusLabel = (status: AgentStatus): string => LABELS[status];
export const mainLabel = (status: AgentStatus): string => (status === 'stopped' ? 'Ended' : LABELS[status]);
const STEP_LABELS: Readonly<Record<StepStatus, string>> = {
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
};
export const stepLabel = (status: StepStatus): string => STEP_LABELS[status];
export const tokensOfFile = (file: FileScan): Tokens =>
  file.pending ? addTokens(file.sum, file.pending.tokens) : file.sum;
export function mainStatus(source: Pick<AgentSource, 'state' | 'exited'>): AgentStatus {
  if (source.exited) return 'stopped';
  return source.state === 'needs' ? 'waiting' : source.state === 'working' ? 'running' : 'idle';
}
export function subStatus(
  meta: SubMeta | undefined,
  result: SubResult | undefined,
  file: FileScan,
  parent: AgentStatus,
  now: number,
): AgentStatus {
  if (result && result.failed) return 'failed';
  if ((meta && meta.finished) || (result && result.status === 'completed')) return 'done';
  if (parent === 'stopped') return 'stopped';
  const quiet = file.lastAt === null ? Number.POSITIVE_INFINITY : now - file.lastAt;
  if (quiet < ACTIVE_MS) return 'running';
  const waitsOnTool = file.calls.some((c) => c.status === 'pending');
  return (parent === 'running' || parent === 'waiting') && waitsOnTool && quiet < QUIET_MS ? 'running' : 'stopped';
}
function stepsOf(file: FileScan, running: boolean): Step[] {
  return file.calls.map((c) => ({
    id: c.id,
    tool: c.tool,
    label: c.label,
    status: c.status === 'ok' ? 'done' : c.status === 'error' ? 'failed' : running ? 'running' : 'skipped',
    took: c.endedAt === null ? null : Math.max(0, c.endedAt - c.at),
  }));
}
const callCount = (file: FileScan): number => Object.values(file.tools).reduce((sum, n) => sum + n, 0);
function subAgent(id: string, scan: SessionScan, parent: AgentStatus, now: number): SubAgent {
  const file = scan.subs[id] ?? EMPTY_FILE,
    meta = scan.metas[id],
    result = scan.results[id],
    status = subStatus(meta, result, file, parent, now);
  return {
    id,
    type: (meta && meta.type) || 'agent',
    task: (meta && meta.task) || file.prompts[0]?.text || '',
    model: (meta && meta.model) || file.model,
    status,
    started: file.firstAt,
    ended: status === 'running' ? null : (file.lastAt ?? (result ? result.at : null)),
    tokens: tokensOfFile(file),
    steps: stepsOf(file, status === 'running'),
    stepCount: callCount(file),
  };
}
const byStart = (a: SubAgent, b: SubAgent): number =>
  (a.started ?? Number.MAX_SAFE_INTEGER) - (b.started ?? Number.MAX_SAFE_INTEGER) || (a.id < b.id ? -1 : 1);
export function mainAgent(source: AgentSource, scan: SessionScan | undefined, now: number): MainAgent {
  const status = mainStatus(source),
    main = scan ? scan.main : EMPTY_FILE,
    ids = scan ? [...new Set([...Object.keys(scan.subs), ...Object.keys(scan.metas)])] : [],
    subs = scan ? ids.map((id) => subAgent(id, scan, status, now)).sort(byStart) : [],
    own = tokensOfFile(main);
  return {
    id: source.id,
    claudeId: source.claudeId,
    title: source.title,
    model: main.model,
    envId: source.envId,
    envName: source.envName,
    place: source.place,
    status,
    started: main.firstAt,
    ended: status === 'running' ? null : main.lastAt,
    own,
    tokens: subs.reduce((sum, sub) => addTokens(sum, sub.tokens), own),
    subs,
    older: scan ? Math.max(0, scan.subCount - subs.length) : 0,
    loaded: !!scan,
  };
}
export function fleetOf(
  sources: readonly AgentSource[],
  scans: Readonly<Record<string, SessionScan | undefined>>,
  now: number,
): MainAgent[] {
  return sources.map((source) => mainAgent(source, source.claudeId ? scans[source.claudeId] : undefined, now));
}
export function fleetTotals(fleet: readonly MainAgent[]): FleetTotals {
  const all: AgentStatus[] = fleet.flatMap((agent) => [agent.status, ...agent.subs.map((sub) => sub.status)]);
  return {
    agents: all.length,
    running: all.filter((s) => s === 'running').length,
    waiting: all.filter((s) => s === 'waiting').length,
    tokens: fleet.reduce((sum, agent) => addTokens(sum, agent.tokens), NO_TOKENS),
  };
}
const URGENCY: readonly (readonly [AgentStatus, string])[] = [
  ['waiting', 'need you'],
  ['failed', 'failed'],
  ['running', 'running'],
  ['done', 'done'],
  ['stopped', 'stopped'],
  ['idle', 'idle'],
];
export function ringOf(subs: readonly Pick<SubAgent, 'status'>[]): Ring {
  const total = subs.length,
    count = (status: AgentStatus): number => subs.filter((sub) => sub.status === status).length,
    through = count('done') + count('failed') + count('stopped');
  if (!total) return { through: 0, total: 0, share: 0, phrase: 'No sub-agents' };
  const urgent = URGENCY.find(([status]) => count(status) > 0),
    phrase = urgent ? count(urgent[0]) + '/' + total + ' ' + urgent[1] : total + ' sub-agents';
  return { through, total, share: through / total, phrase };
}
export function piePath(share: number, radius: number): string {
  const part = Math.max(0, Math.min(1, share));
  if (part <= 0) return '';
  if (part >= 1)
    return (
      'M0 ' +
      -radius +
      'A' +
      radius +
      ' ' +
      radius +
      ' 0 1 1 0 ' +
      radius +
      'A' +
      radius +
      ' ' +
      radius +
      ' 0 1 1 0 ' +
      -radius +
      'Z'
    );
  const angle = part * 2 * Math.PI,
    round = (n: number): number => Math.round(n * 100) / 100,
    x = round(Math.sin(angle) * radius),
    y = round(-Math.cos(angle) * radius);
  return 'M0 0L0 ' + -radius + 'A' + radius + ' ' + radius + ' 0 ' + (part > 0.5 ? 1 : 0) + ' 1 ' + x + ' ' + y + 'Z';
}
