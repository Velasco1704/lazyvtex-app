import type { DesktopBridge } from './mock/types';

export interface Environment {
  id: string;
  name: string;
  color?: string;
  home?: string | null;
  folder: string;
  group?: string | null;
}

export interface EnvironmentGroup {
  id: string;
  name: string;
  open: boolean;
  parent?: string | null;
  folder?: string | null;
}

export interface AppConfig {
  v: number;
  envs: Environment[];
  selected: string | null;
  groups: EnvironmentGroup[];
  termWidth?: number;
  outPanelH?: number;
  favWs?: Record<string, string[]>;
  sideCollapsed?: boolean;
  rpanel?: string | null;
  rpanelWidth?: number;
}

export interface Project {
  name: string;
  dir: string;
}

export interface Session {
  account?: string;
  login?: string;
  token?: string;
  workspace?: string;
}

export interface Workspace {
  name: string;
}

export interface ApiRuntime {
  history: unknown[];
}

export interface EnvironmentRuntime {
  session: Session;
  projects: Project[] | null;
  selProject: string | null;
  noSel?: boolean;
  git?: Record<string, unknown>;
  gitView?: string;
  gitSel: Record<string, string>;
  api: ApiRuntime;
}

export interface Modal {
  text: string;
}

export interface AppState {
  phase: string;
  home: string;
  tab: string;
  config: AppConfig;
  modal: Modal | null;
  rt: Record<string, EnvironmentRuntime>;
}

export interface GitStatus {
  ok?: boolean;
  root: string;
}

export interface TerminalSession {
  id: string;
  kind: string;
  claudeId: string | null;
  state: string;
  exited: boolean;
  cwd: string;
  name: string;
  term: { cols: number; rows: number };
}

export interface TerminalImage {
  path: string;
  url: string;
  name: string;
  from: string;
  w?: number;
  h?: number;
}

export interface Terminals {
  sessions: TerminalSession[];
  active: string | null;
  images: TerminalImage[];
}

export interface WorkspaceAction {
  label: string;
  onDone?: (...args: never[]) => unknown;
}

export interface JobRequest {
  args: string[];
  program?: string;
  kind?: string;
  onDone?: WorkspaceAction['onDone'];
}

export interface NewEnvironment {
  name: string;
  account: string;
  workspace: string;
  folder: string;
  group?: string;
}

export interface EditorTabProbe {
  path: string;
  active: boolean;
  dirty: boolean;
  preview: boolean;
  deleted: boolean;
  language: string | null;
}

export interface EditorProbe {
  surface(): string | null;
  tabs(env: Environment): EditorTabProbe[];
  text(env: Environment): string | null;
  run(action: string): boolean;
  sync(env: Environment): Promise<void>;
}

export interface AgentsGraphProbe {
  running: boolean;
  frames: number;
  sent: number;
  travelling: number;
}

export interface AgentsProbe {
  reads(): number;
  graph(): AgentsGraphProbe;
  refresh(force?: boolean): Promise<void>;
}

export type HttpTransport = ((req: unknown, real: (req: unknown) => Promise<unknown>) => Promise<unknown>) | null;

export interface LazyVtex {
  API_PINNED: string;
  MD: Record<string, unknown>;
  S: AppState;
  activeSession(env: Environment): TerminalSession | null;
  agents: AgentsProbe;
  apiCurl(sent: unknown): string;
  apiLib: { index: unknown[] | null; state: string; error: string | null; specs: Record<string, unknown> };
  apiLoadSpec(name: string, force?: boolean): Promise<void>;
  apiPick(env: Environment, coll: unknown, op: unknown): void;
  apiSend(env: Environment): unknown;
  apiState(env: Environment): Record<string, unknown>;
  applyLayout(): void;
  closePalette(): void;
  closeSession(env: Environment, session: TerminalSession): void;
  createEnv(env: NewEnvironment): Promise<Environment>;
  curEnv(): Environment;
  currentWs(env: Environment): Workspace | null;
  readonly desktop: DesktopBridge;
  editor: EditorProbe;
  gitStatus(env: Environment, project: Project | null): GitStatus;
  mdEnt(md: Record<string, unknown>, acronym: string): Record<string, unknown>;
  mdSchema(entity: Record<string, unknown>): Record<string, unknown> | null;
  mdState(env: Environment): Record<string, unknown>;
  moveToGroup(env: Environment, id: string | null): void;
  nativeFrame(): void;
  nativeTerm(): boolean;
  readonly nsRaf: number;
  openEditor(env: Environment, root: string, path: string): Promise<void>;
  openPalette(): void;
  openSession(env: Environment, kind: string, options?: Record<string, unknown>): TerminalSession | null;
  pickedProject(env: Environment): Project | null;
  render(): void;
  rt(env: Environment): EnvironmentRuntime;
  runningCount(): number;
  scanProjects(env: Environment): Promise<void>;
  schedule(): void;
  selProject(env: Environment): Project | null;
  selectEnv(env: Environment): void;
  setHttpTransport(transport: HttpTransport): void;
  startJob(env: Environment, job: JobRequest): unknown;
  tailLines(session: TerminalSession, lines: number): string;
  toggleQuick(force?: boolean): void;
  tx(env: Environment): Terminals;
  workspaceActions(env: Environment, workspace: Workspace, current: boolean): WorkspaceAction[];
}

declare global {
  interface Window {
    __lazyvtex: LazyVtex;
  }
}
