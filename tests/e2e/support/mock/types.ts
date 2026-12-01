export type FileData = string | Uint8Array;

export interface ExecOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
  timeout?: number;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number;
}

export type Listener<T extends unknown[]> = (...args: T) => void;

export interface FakeProcess {
  pid: Promise<number>;
  stdout: { on: (event: string, listener: Listener<[string]>) => void };
  stderr: { on: (event: string, listener: Listener<[string]>) => void };
  stdin: { write: (data: string) => Promise<void>; end: () => Promise<void> };
  on: (event: ProcessEvent, listener: Listener<[number | null, null]>) => void;
  kill: () => Promise<void>;
  _in?: (data: string) => void;
  _end?: () => void;
}

export type ProcessEvent = 'exit' | 'close' | 'error';

export interface HttpRecord {
  method: string;
  url: string;
  host: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: string | null;
  cmd: string;
}

export type HttpReply = (status: number, body?: unknown, extra?: Record<string, string>) => ExecResult;

export type HttpRoute = (req: HttpRecord, out: HttpReply) => ExecResult | undefined;

export interface MdEntity {
  acronym: string;
  name: string | null;
  primaryKeyType: string;
  allowGetAll: boolean;
}

export type Json = Record<string, unknown>;

export interface MdSchema {
  name: string;
  schema: Json;
}

export interface MdIndex {
  name: string;
  multiple: boolean;
  fields: string;
}

export interface MdStore {
  entities: MdEntity[];
  schemas: Record<string, MdSchema[]>;
  docs: Record<string, Json[]>;
  indices: Record<string, MdIndex[]>;
}

export interface RepoFile {
  xy: string;
  path: string;
  num?: [number, number];
  orig?: string;
}

export interface Commit {
  h: string;
  s: string;
  a: string;
  w: string;
  merge?: boolean;
}

export interface Repo {
  cur: string;
  changes: number;
  ahead: number;
  behind: number;
  tag: string | null;
  since: number;
  local: string[];
  remote: string[];
  pool?: RepoFile[];
  log?: Commit[];
  tagAt?: string;
  reverting?: boolean;
}

export interface WhereRecord {
  cmd: string;
  cwd: string | undefined;
  pwd: string | undefined;
  oldpwd: string | undefined;
  force: string | undefined;
  nocolor: string | undefined;
}

export interface SpawnRecord {
  args: string[];
  cwd: string | undefined;
}

export interface ClaudeHistoryItem {
  id: string;
  at: number;
  title: string;
}

export interface AgentLine {
  at: number;
  tokens?: [number, number, number, number];
  call?: { id: string; tool: string; input?: Record<string, unknown> };
  result?: { id: string; failed?: boolean };
  agent?: { id: string; status: string; failed?: boolean };
  prompt?: string;
}

export interface AgentFile {
  model?: string;
  meta?: Record<string, unknown>;
  lines: AgentLine[];
}

export interface AgentFiles {
  main: AgentFile;
  subs?: Record<string, AgentFile>;
  older?: number;
}

export interface AgentRead {
  session: string;
  offsets: Record<string, number>;
}

export interface PtyOptions {
  cwd?: string;
  cols?: number;
  rows?: number;
  env?: Record<string, string>;
}

export interface PtyRecord {
  file: string;
  args: string[];
  opts: PtyOptions;
  script: string;
  written: string;
  sizes: [number | undefined, number | undefined][];
  killed: boolean;
  line?: string;
  pid: Promise<number>;
  onData: (listener: Listener<[string]>) => void;
  onExit: (listener: Listener<[{ exitCode: number }]>) => void;
  onError: (listener: Listener<[unknown]>) => void;
  write: (data: string) => Promise<void>;
  resize: (cols: number, rows: number) => Promise<void>;
  kill: () => Promise<void>;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Occluder extends Rect {
  skip?: string;
}

export interface NativeTerminalOptions {
  command: string;
  cwd: string;
  watch: boolean;
  imageDir: string;
  env: Record<string, string>;
}

export interface NativeTerminalRecord {
  id: string;
  opts: NativeTerminalOptions;
  rects: Rect[];
  hidden: number;
  focused: number;
  pasted: string[];
  typed: string[];
  text: string;
  closed: boolean;
  emit: (name: string, payload?: unknown) => void;
}

export interface TerminalLookRecord {
  font: string;
  fontSize: number;
  thicker: boolean;
  inherit: boolean;
}
export interface GhosttyLookRecord {
  found: boolean;
  theme: string;
  font: string;
  fontSize: number;
  background: string;
  missingTheme?: string;
}
export interface NativeRegistry {
  made: NativeTerminalRecord[];
  occluders: Occluder[][];
  looks: TerminalLookRecord[];
  ghostty: GhosttyLookRecord | null;
  tellLook: ((answer: unknown) => void) | null;
}

export interface NativeTerminal {
  id: string;
  ready: Promise<{ cols: number; rows: number }>;
  on: (name: string, listener: Listener<[unknown]>) => void;
  setRect: (rect: Rect) => Promise<void>;
  hide: () => Promise<void>;
  show: () => Promise<void>;
  focus: () => Promise<void>;
  blur: () => Promise<void>;
  text: (text: string) => Promise<void>;
  paste: (text: string) => Promise<void>;
  pressReturn: () => Promise<void>;
  readText: () => Promise<string>;
  close: () => Promise<void>;
}

export interface DirEntry {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  isSymbolicLink: boolean;
}

export interface FileStat {
  isDirectory: boolean;
  isFile: boolean;
  size?: number;
  mtimeMs?: number;
}

export interface FsBridge {
  readFile: (path: string, encoding?: string) => Promise<FileData>;
  writeFile: (path: string, data: FileData, encoding?: string) => Promise<void>;
  stat: (path: string) => Promise<FileStat>;
  exists: (path: string) => Promise<boolean>;
  mkdir: (path: string, options?: { recursive?: boolean }) => Promise<void>;
  readdir: (path: string) => Promise<DirEntry[]>;
  copyFile: (from: string, to: string) => Promise<void>;
  realpath: (path: string) => Promise<string>;
}

export interface GithubCall {
  cmd: string;
  cwd: string | undefined;
  env: string[];
}

export interface GithubMock {
  installed: boolean;
  account: string | null;
  prs: Record<string, Json>;
  calls: GithubCall[];
  fail?: string;
}

export interface SecretValueRecord {
  label: string;
  secret: string;
}

export interface SecretRequestRecord {
  name: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  unsaved: string | null;
}

export interface BitbucketMock {
  saved: { label: string } | null;
  accepts: string;
  prs: Record<string, Json[]>;
  statuses: Record<string, Json[]>;
  requests: SecretRequestRecord[];
  saves: number;
}

export interface SecretsBridge {
  status: (name: string) => Promise<{ saved: boolean; label: string }>;
  save: (name: string, value: SecretValueRecord) => Promise<void>;
  remove: (name: string) => Promise<void>;
  request: (request: {
    name: string;
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
    timeout?: number;
    unsaved?: SecretValueRecord;
  }) => Promise<ExecResult>;
}

export interface ChildProcessBridge {
  exec: (cmd: string, options?: ExecOptions) => Promise<ExecResult>;
  spawn: (cmd: string, args: string[], options?: ExecOptions) => FakeProcess;
}

export type Grants = Record<string, string>;

export interface InstallBridge {
  state: () => Promise<string>;
  request: () => Promise<string>;
}

export interface DesktopBridge {
  install: InstallBridge;
  permissions: {
    state: (name?: string) => Promise<string | Grants>;
    request: () => Promise<Grants>;
    manage: () => Promise<void>;
  };
  window: {
    setOptions: () => Promise<{ applied: string; reloading: boolean; options: Json }>;
    show: () => Promise<void>;
  };
  app: { dock: { setIcon: () => Promise<{ written: boolean }> } };
  os: { platform: () => Promise<string>; homedir: () => Promise<string>; tmpdir: () => Promise<string> };
  pty?: { spawn: (file: string, args: string[], options?: PtyOptions) => PtyRecord };
  fs: FsBridge;
  childProcess: ChildProcessBridge;
  shell: {
    showItemInFolder: () => Promise<void>;
    trashItem: (path: string) => Promise<void>;
    openPath: () => Promise<void>;
  };
  tray: { set: () => Promise<boolean>; remove: () => Promise<void> };
  notification: { show: () => Promise<void> };
  globalShortcut: {
    register: () => Promise<boolean>;
    unregister: () => Promise<void>;
    unregisterAll: () => Promise<void>;
  };
  native?: boolean;
  secrets?: SecretsBridge;
  terminal?: {
    setOccluders: (rects: Occluder[]) => Promise<void>;
    create: (options: NativeTerminalOptions) => NativeTerminal;
    configure: (look: TerminalLookRecord) => Promise<boolean | GhosttyLookRecord>;
    watchLook: (changed: (answer: unknown) => void) => Promise<void>;
    fonts: () => Promise<string[]>;
  };
}

export interface ClaudeHost {
  use: (name: string) => Promise<DesktopBridge | { install: InstallBridge } | null>;
}

declare global {
  interface Window {
    claude: ClaudeHost;
    __NATIVE?: boolean;
    __NO_DESKTOP?: boolean;
    __http?: HttpRecord[];
    __httpRoutes?: HttpRoute[];
    __offline?: boolean;
    __md?: MdStore;
    __repos?: Record<string, Repo>;
    __resets?: string[][];
    __argv?: string[][];
    __where?: WhereRecord[];
    __opened?: string[];
    __histReads?: string[];
    __claudeHist?: Record<string, ClaudeHistoryItem[]>;
    __agentFiles?: Record<string, AgentFiles>;
    __agentReads?: AgentRead[];
    __agentStates?: Record<string, string>;
    __pty?: PtyRecord[];
    __ptyWork?: number;
    __nt?: NativeRegistry;
    __spawns?: SpawnRecord[];
    __clip?: string[];
    __failClip?: boolean;
    __remotes?: Record<string, string>;
    __gh?: GithubMock;
    __bb?: BitbucketMock;
    __trashed?: string[];
  }
}
