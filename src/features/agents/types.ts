export interface Tokens {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}
export interface TokenGroup {
  readonly id: string;
  readonly tokens: Tokens;
}
export type CallStatus = 'pending' | 'ok' | 'error';
export interface ToolCall {
  readonly id: string;
  readonly tool: string;
  readonly label: string;
  readonly at: number;
  readonly status: CallStatus;
  readonly endedAt: number | null;
}
export interface Prompt {
  readonly at: number;
  readonly text: string;
}
export interface SubMeta {
  readonly type: string;
  readonly task: string;
  readonly model: string;
  readonly callId: string;
  readonly finished: boolean;
}
export interface SubResult {
  readonly at: number;
  readonly status: string;
  readonly failed: boolean;
}
export type ScanEvent =
  | { readonly kind: 'call'; readonly at: number; readonly id: string; readonly tool: string; readonly input: string }
  | { readonly kind: 'result'; readonly at: number; readonly id: string; readonly failed: boolean }
  | { readonly kind: 'prompt'; readonly at: number; readonly text: string };
export interface FileDelta {
  readonly label: string;
  readonly offset: number;
  readonly firstAt: number | null;
  readonly lastAt: number | null;
  readonly model: string;
  readonly first: TokenGroup | null;
  readonly middle: Tokens | null;
  readonly last: TokenGroup | null;
  readonly tools: Readonly<Record<string, number>>;
  readonly events: readonly ScanEvent[];
  readonly results: Readonly<Record<string, SubResult>>;
}
export interface ScanDelta {
  readonly session: string;
  readonly subs: number | null;
  readonly metas: Readonly<Record<string, SubMeta>>;
  readonly files: readonly FileDelta[];
  readonly resets: readonly string[];
}
export interface FileScan {
  readonly offset: number;
  readonly firstAt: number | null;
  readonly lastAt: number | null;
  readonly model: string;
  readonly sum: Tokens;
  readonly pending: TokenGroup | null;
  readonly tools: Readonly<Record<string, number>>;
  readonly calls: readonly ToolCall[];
  readonly prompts: readonly Prompt[];
}
export interface SessionScan {
  readonly main: FileScan;
  readonly subs: Readonly<Record<string, FileScan>>;
  readonly metas: Readonly<Record<string, SubMeta>>;
  readonly results: Readonly<Record<string, SubResult>>;
  readonly subCount: number;
}
export interface ScanRequest {
  readonly dir: string;
  readonly session: string;
  readonly offsets: Readonly<Record<string, number>>;
  readonly settled: readonly string[];
}
export type AgentStatus = 'running' | 'waiting' | 'idle' | 'done' | 'failed' | 'stopped';
export type StepStatus = 'running' | 'done' | 'failed' | 'skipped';
export interface Step {
  readonly id: string;
  readonly tool: string;
  readonly label: string;
  readonly status: StepStatus;
  readonly took: number | null;
}
export interface SubAgent {
  readonly id: string;
  readonly type: string;
  readonly task: string;
  readonly model: string;
  readonly status: AgentStatus;
  readonly started: number | null;
  readonly ended: number | null;
  readonly tokens: Tokens;
  readonly steps: readonly Step[];
  readonly stepCount: number;
}
export interface AgentSource {
  readonly id: string;
  readonly claudeId: string | null;
  readonly title: string;
  readonly envId: string;
  readonly envName: string;
  readonly place: string;
  readonly state: 'idle' | 'working' | 'needs';
  readonly exited: boolean;
}
export interface MainAgent {
  readonly id: string;
  readonly claudeId: string | null;
  readonly title: string;
  readonly model: string;
  readonly envId: string;
  readonly envName: string;
  readonly place: string;
  readonly status: AgentStatus;
  readonly started: number | null;
  readonly ended: number | null;
  readonly own: Tokens;
  readonly tokens: Tokens;
  readonly subs: readonly SubAgent[];
  readonly older: number;
  readonly loaded: boolean;
}
export interface FleetTotals {
  readonly agents: number;
  readonly running: number;
  readonly waiting: number;
  readonly tokens: Tokens;
}
export interface Ring {
  readonly through: number;
  readonly total: number;
  readonly share: number;
  readonly phrase: string;
}
export type NodeKind = 'agent' | 'tool' | 'user';
export type NodeStatus = 'idle' | 'working' | 'waiting' | 'error' | 'done';
export interface GraphNode {
  readonly id: string;
  readonly kind: NodeKind;
  readonly name: string;
  readonly short: string;
  readonly detail: string;
  readonly doing: string;
  readonly status: NodeStatus;
  readonly lead: boolean;
  readonly tokens: number | null;
  readonly calls: number;
}
export interface GraphCall {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly at: number;
  readonly status: CallStatus;
  readonly label: string;
  readonly oneWay: boolean;
}
export interface GraphLink {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly total: number;
  readonly heat: number;
  readonly width: number;
  readonly lastAt: number;
}
export interface Graph {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
  readonly calls: readonly GraphCall[];
}
export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface GraphLayout {
  readonly width: number;
  readonly height: number;
  readonly compact: boolean;
  readonly radius: number;
  readonly leadRadius: number;
  readonly labelWidth: number;
  readonly leadLabelWidth: number;
  readonly at: Readonly<Record<string, Point>>;
}
