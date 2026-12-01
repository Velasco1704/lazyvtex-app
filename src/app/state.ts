import { P } from '../platform/paths.js';
import type { EnvMap } from '../shared/shell.js';
import type { SizeClass } from '../shared/viewport.js';
import type { Child } from '../ui/dom.js';
import type { ToastShown } from '../ui/toast.js';

export interface Env {
  readonly id: string;
  name: string;
  color: string;
  home: string | null;
  folder: string | null;
  group?: string | null;
}
export type EnvRef = Pick<Env, 'id'>;
export interface Group {
  readonly id: string;
  name: string;
  open?: boolean;
  parent?: string | null;
  folder?: string | null;
}
export type DockMode = 'output' | 'terminal';
export interface AppConfig {
  v: number;
  envs: Env[];
  selected?: string | null;
  bin: string;
  groups: Group[];
  dock: DockMode;
  drawerOpen: boolean;
  outOpen: boolean;
  termOpen?: boolean | null;
  sideCollapsed?: boolean;
  sideWidth?: number;
  outHeight?: number;
  wideWidth?: number;
  termWidth?: number;
  outPanelH?: number;
  rpanelWidth?: number;
}
export interface VtexSession {
  readonly account?: string | null;
  readonly login?: string | null;
  readonly lastAccount?: string | null;
  readonly token?: string | null;
  readonly workspace?: string | null;
}
export interface VtexAccount {
  readonly name: string;
  token: string;
  expiresAt: number | null;
  readonly hasRefresh: boolean;
}
export interface EnvRuntime {
  session: VtexSession;
  accounts: VtexAccount[];
}
export interface ModalBase {
  back?: Modal | null;
  beforeClose?: () => boolean;
}
export interface ModalRegistry {
  form: FormModal;
}
export type ModalType = keyof ModalRegistry;
export type Modal = { [K in ModalType]: ModalRegistry[K] & ModalBase & { readonly type: K } }[ModalType];
export type ModalOf<K extends ModalType> = Extract<Modal, { readonly type: K }>;
export interface MenuItem {
  readonly label?: Child;
  readonly sep?: boolean;
  readonly cap?: Child;
  readonly href?: string;
  readonly pre?: Child;
  readonly right?: Child;
  readonly red?: boolean;
  readonly on?: boolean | null;
  readonly mono?: boolean;
  readonly onclick?: () => void;
  readonly icon?: string | null;
  readonly description?: Child;
  readonly shortcut?: string | null;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly type?: 'radio' | 'checkbox';
  readonly submenu?: readonly (MenuItem | null | false | undefined)[] | null;
}
export interface MenuBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
export interface MenuPlace {
  readonly side?: 'bottom' | 'top';
  readonly align?: 'start' | 'end';
  readonly label?: string;
}
export interface MenuState extends MenuPlace {
  readonly x: number;
  readonly y: number;
  readonly items: readonly (MenuItem | null | false | undefined)[];
  readonly anchor?: MenuBox;
  readonly from?: Element | null;
  readonly keyboard?: boolean;
}
export type Phase = 'loading' | 'ready';
export interface AppState {
  phase: Phase;
  home: string;
  sep: string;
  platform: string;
  baseEnv: EnvMap | null;
  vtex: string | null;
  vtexError: string | null;
  gitconfig: boolean;
  git?: string;
  config: AppConfig;
  size: SizeClass;
  max: boolean;
  omax: boolean;
  sideOpen: boolean;
  tmp: string;
  rt: Record<string, EnvRuntime>;
  tab: string;
  modal: Modal | null;
  menu: MenuState | null;
  toast: ToastShown | null;
  now: number;
  can: { notify: boolean; tray: boolean };
}
export const COLORS: readonly string[] = [
  '#c7eeff',
  '#a78bfa',
  '#5eead4',
  '#7dd3fc',
  '#fdba74',
  '#bef264',
  '#f9a8d4',
  '#c4b5fd',
];
export const MAX_LINES = 4000,
  MAX_DOM_LINES = 1500,
  MAX_PROCS = 28;
export const S: AppState = {
  phase: 'loading',
  gate: null,
  home: '',
  sep: '/',
  platform: '',
  baseEnv: null,
  vtex: null,
  vtexError: null,
  gitconfig: false,
  config: {
    v: 1,
    envs: [],
    selected: null,
    bin: 'vtex',
    releases: {},
    groups: [],
    dock: 'output',
    drawerOpen: false,
    outOpen: false,
  },
  size: 'regular',
  max: false,
  omax: false,
  sideOpen: false,
  dragging: false,
  tmp: '',
  preload: false,
  rt: {},
  tab: 'projects',
  modal: null,
  menu: null,
  palette: null,
  toast: null,
  now: Date.now(),
  log: { jobId: null, upto: 0 },
  optional: false,
  optionalBusy: false,
  can: { notify: false, tray: false },
  composerText: '',
};
export const nowSec = (): number => Math.floor(S.now / 1000);
export function rt(env: EnvRef): EnvRuntime {
  return (S.rt[env.id] ||= {
    session: {},
    accounts: [],
    wsGen: 0,
    workspaces: null,
    wsLoading: false,
    wsError: null,
    appsGen: 0,
    apps: null,
    appsLoading: false,
    appsError: null,
    projects: null,
    scanning: false,
    scanGen: 0,
    selProject: null,
    jobs: [],
    activeJob: null,
    appTab: 'installed',
    appFilter: '',
    relType: 'patch',
    relTag: 'stable',
    stale: false,
  });
}
export const curEnv = (): Env | null =>
  S.config.envs.find((e) => e.id === S.config.selected) || S.config.envs[0] || null;
const envHome = (env: Env): string => env.home || S.home;
export const sessionDir = (env: Env): string => P(envHome(env), '.vtex', 'session');
export const tx = (env: EnvRef): TerminalRuntime =>
  (rt(env).tx ||= { sessions: [], active: null, images: [], showImages: false, selImage: null });
