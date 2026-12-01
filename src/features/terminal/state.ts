import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';
import type { NativeTerminal, Pty } from '../../platform/desktop.js';
import type { TerminalLook } from './domain/look.js';

declare module '../../app/state.js' {
  type SessionKind = 'claude' | 'shell';
  type AgentState = 'idle' | 'working' | 'needs';
  type ImageSource = 'you' | 'claude';
  type ImageZoom = 'fit' | number;
  interface TerminalBackend {
    open(host: HTMLElement): void;
    start(): void;
    fit(): void;
    focus(): void;
    paste(text: string): void;
    notice(text: string): void;
    tail(lines: number): Promise<string[]>;
    kill(): void;
    dispose(): void;
  }
  interface OpenSessionOptions {
    readonly project?: Project | null;
    readonly dir?: string | null;
    readonly resume?: boolean;
    readonly resumeId?: string | null;
    readonly title?: string;
    readonly command?: string | null;
  }
  interface TerminalSession {
    readonly id: string;
    readonly envId: string;
    readonly kind: SessionKind;
    readonly resume: boolean;
    readonly resumeId: string | null;
    readonly claudeId: string | null;
    readonly title: string;
    readonly cwd: string;
    readonly name: string;
    readonly command?: string;
    state: AgentState;
    exited: boolean;
    code: number | null;
    pty: Pty | null;
    opened: boolean;
    started: boolean;
    lastData: number;
    lastKey: number;
    burst: number;
    tray: string[];
    n: number;
    cols: number;
    rows: number;
    readonly host: HTMLDivElement;
    t: TerminalBackend;
    native?: NativeTerminal | null;
    term?: Terminal;
    fit?: FitAddon;
    focused?: boolean;
    rectKey?: string;
    quick?: boolean;
    checking?: boolean;
    trayChecking?: boolean;
    trayMiss?: Record<string, number>;
  }
  interface TerminalImage {
    readonly id: string;
    readonly n: number;
    readonly name: string;
    readonly path: string;
    readonly url: string;
    readonly bytes: number;
    w: number;
    h: number;
    readonly at: number;
    readonly from: ImageSource;
    readonly sid: string;
    readonly sname: string;
    sentAt?: number;
  }
  interface TerminalRuntime {
    sessions: TerminalSession[];
    active: string | null;
    images: TerminalImage[];
    showImages: boolean;
    selImage: string | null;
    quick?: TerminalSession | null;
  }
  interface HistoryItem {
    readonly id: string;
    readonly at: number;
    readonly title: string;
  }
  interface HistoryEntry {
    items: HistoryItem[] | null;
    at: number;
    busy: boolean;
  }
  interface ImageModal {
    readonly env: Env;
    id: string;
    zoom: ImageZoom;
  }
  interface ModalRegistry {
    image: ImageModal;
  }
  interface AppState {
    preload: boolean;
    quickOpen?: boolean;
    hist?: Record<string, HistoryEntry>;
  }
  interface EnvRuntime {
    tx?: TerminalRuntime;
  }
  interface AppConfig {
    terminal?: Partial<TerminalLook>;
  }
}
