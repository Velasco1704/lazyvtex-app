export type Awaitable<T> = T | Promise<T>;
export type FileEncoding = 'utf8' | 'base64';
export interface DirEntry {
  readonly name: string;
  readonly isFile?: boolean;
  readonly isDirectory: boolean;
  readonly isSymbolicLink?: boolean;
}
export interface FileStat {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly size: number;
  readonly mtimeMs?: number;
}
export interface DesktopFs {
  readFile(path: string, encoding: FileEncoding): Promise<string>;
  writeFile(path: string, data: string | Uint8Array, encoding?: FileEncoding): Promise<unknown>;
  mkdir(path: string, options?: { readonly recursive?: boolean }): Promise<unknown>;
  exists(path: string): Promise<boolean>;
  stat(path: string): Promise<FileStat>;
  readdir(path: string): Promise<DirEntry[]>;
  realpath(path: string): Promise<string>;
  copyFile(from: string, to: string): Promise<unknown>;
  rm?(path: string): Promise<unknown>;
}
export interface ExecOptions {
  cwd?: string;
  timeout?: number;
  env?: Record<string, string>;
}
export interface SpawnOptions {
  cwd?: string;
  env?: Record<string, string>;
  shell?: boolean;
}
export interface ExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number | null;
}
export interface ProcessOutput {
  on(event: 'data', listener: (chunk: string) => void): void;
}
export interface ProcessInput {
  write(data: string): Awaitable<unknown>;
  end(): Awaitable<unknown>;
}
export interface ChildProcess {
  readonly pid: Promise<number | undefined>;
  readonly stdout: ProcessOutput;
  readonly stderr: ProcessOutput;
  readonly stdin: ProcessInput;
  on(event: 'exit' | 'close', listener: (code: number | null, signal: string | null) => void): void;
  on(event: 'error', listener: (error: unknown) => void): void;
  kill(signal?: string): Awaitable<unknown>;
}
export interface DesktopChildProcess {
  exec(command: string, options?: ExecOptions): Promise<ExecResult>;
  spawn(command: string | null, args: readonly string[], options?: SpawnOptions): ChildProcess;
}
export interface PtyOptions {
  readonly cols: number;
  readonly rows: number;
  readonly cwd: string;
}
export interface Pty {
  readonly pid?: Promise<number>;
  onData(listener: (data: string) => void): void;
  onExit(listener: (event: { readonly exitCode: number } | null | undefined) => void): void;
  onError(listener: (error: unknown) => void): void;
  write(data: string): Awaitable<unknown>;
  resize(cols: number, rows: number): Awaitable<unknown>;
  kill(): Awaitable<unknown>;
}
export interface DesktopPty {
  spawn(file: string | undefined, args: readonly string[] | undefined, options: PtyOptions): Pty;
}
export interface TerminalSize {
  readonly cols: number;
  readonly rows: number;
}
export interface TerminalRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface OccluderRect extends TerminalRect {
  readonly skip?: string | null;
}
export interface DroppedImage {
  readonly path: string;
  readonly name?: string;
}
export interface NativeTerminalEvents {
  readonly title: { readonly title?: string } | null;
  readonly size: TerminalSize;
  readonly exit: { readonly code?: number | null } | null;
  readonly activity: { readonly delta?: number } | null;
  readonly enter: undefined;
  readonly focus: { readonly focused?: boolean } | null;
  readonly bell: undefined;
  readonly notify: { readonly title?: string; readonly body?: string } | null;
  readonly progress: { readonly state?: number; readonly progress?: number } | null;
  readonly pwd: { readonly pwd?: string } | null;
  readonly openUrl: { readonly url?: string } | null;
  readonly images: { readonly items?: readonly DroppedImage[] } | null;
  readonly dropRejected: undefined;
  readonly dispose: undefined;
}
export interface NativeTerminalOptions {
  readonly cwd: string;
  readonly command: string;
  readonly env: Readonly<Record<string, string>>;
  readonly watch: boolean;
  readonly imageDir: string;
}
export interface NativeTerminal {
  readonly id: string;
  readonly ready: Promise<TerminalSize | null | undefined>;
  on<K extends keyof NativeTerminalEvents>(event: K, listener: (payload: NativeTerminalEvents[K]) => void): void;
  setRect(rect: TerminalRect): Promise<unknown>;
  show(): Promise<unknown>;
  hide(): Promise<unknown>;
  focus(): Promise<unknown>;
  blur(): Promise<unknown>;
  text(text: string): Promise<unknown>;
  paste(text: string): Promise<unknown>;
  pressReturn(): Promise<unknown>;
  readText(options?: { readonly screen?: boolean }): Promise<string>;
  close(): Promise<unknown>;
}
export interface TerminalLookOptions {
  readonly font: string;
  readonly fontSize: number;
  readonly thicker: boolean;
  readonly inherit: boolean;
}
export interface DesktopTerminal {
  create(options: NativeTerminalOptions): NativeTerminal;
  available?(): Promise<unknown>;
  configure?(look: TerminalLookOptions): Promise<unknown>;
  watchLook?(changed: (answer: unknown) => void): Promise<unknown>;
  fonts?(): Promise<readonly string[]>;
  setOccluders(rects: readonly OccluderRect[]): Promise<unknown>;
}
export interface DesktopOs {
  homedir(): Promise<string>;
  tmpdir(): Promise<string>;
  platform(): Promise<string>;
}
export interface DesktopShell {
  trashItem(path: string): Promise<unknown>;
  openPath(path: string): Promise<unknown>;
  showItemInFolder(path: string): Promise<unknown>;
  openExternal?(url: string): Promise<unknown>;
}
export interface WindowOptions {
  readonly titleBarStyle?: string;
  readonly dragHeight?: number;
  readonly width?: number;
  readonly height?: number;
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly backgroundColor?: string;
  readonly trafficLightPosition?: { readonly x: number; readonly y: number };
}
export interface DesktopWindow {
  show(): Promise<unknown>;
  setOptions(options: WindowOptions): Promise<unknown>;
}
export interface DesktopNotification {
  show(options: { readonly title?: string; readonly body: string }): Promise<unknown>;
}
export type PermissionName = 'full-access' | 'notifications' | 'menu-bar' | 'shortcuts' | 'overlay';
export type PermissionState = 'granted' | 'denied' | 'prompt' | 'unavailable';
export type PermissionStates = Partial<Record<PermissionName, PermissionState>>;
export interface DesktopPermissions {
  state(): Promise<PermissionStates>;
  state(name: PermissionName): Promise<PermissionState>;
  request(names: readonly PermissionName[]): Promise<PermissionStates>;
  manage(): Promise<unknown>;
}
export type InstallState = 'installed' | 'available' | 'unavailable';
export interface DesktopInstall {
  state(): Promise<InstallState>;
  request(): Promise<InstallState>;
}
export interface TrayMenuItem {
  readonly label?: string;
  readonly type?: 'separator';
  readonly enabled?: boolean;
  readonly href?: string;
  readonly click?: () => void;
  readonly submenu?: readonly TrayMenuItem[];
}
export interface TrayOptions {
  title: string;
  toolTip: string;
  menu: readonly TrayMenuItem[];
  icon?: string;
}
export interface DesktopTray {
  set(options: TrayOptions): Promise<unknown>;
  remove?(): Promise<unknown>;
}
export interface DesktopGlobalShortcut {
  register(accelerator: string, listener: () => void): Promise<unknown>;
  unregister?(accelerator: string): Promise<unknown>;
  unregisterAll?(): Promise<unknown>;
}
export interface DesktopDock {
  setIcon(dataUrl: string): Promise<unknown>;
}
export interface SecretStatus {
  readonly saved: boolean;
  readonly label: string;
}
export interface SecretValue {
  readonly label: string;
  readonly secret: string;
}
export interface SecretRequest {
  readonly name: string;
  readonly method: string;
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeout?: number;
  readonly unsaved?: SecretValue;
}
export interface DesktopSecrets {
  status(name: string): Promise<SecretStatus>;
  save(name: string, value: SecretValue): Promise<unknown>;
  remove(name: string): Promise<unknown>;
  request(request: SecretRequest): Promise<ExecResult>;
}
export interface Desktop {
  readonly native?: boolean;
  readonly fs: DesktopFs;
  readonly os: DesktopOs;
  readonly shell: DesktopShell;
  readonly window: DesktopWindow;
  readonly notification: DesktopNotification;
  readonly permissions: DesktopPermissions;
  readonly install?: DesktopInstall;
  readonly app: { readonly dock: DesktopDock };
  readonly tray: DesktopTray;
  readonly globalShortcut: DesktopGlobalShortcut;
  readonly childProcess: DesktopChildProcess;
  readonly pty?: DesktopPty;
  readonly terminal?: DesktopTerminal;
  readonly secrets?: DesktopSecrets;
}
export let desktop: Desktop | null = null;
export function setDesktop(value: Desktop | null): void {
  desktop = value;
}
export function bridge(): Desktop {
  if (!desktop) throw new Error('The desktop bridge is not available');
  return desktop;
}
