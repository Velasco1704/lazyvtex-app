import type { EnvMap } from '../shared/shell.js';

export interface HostState {
  readonly home: string;
  readonly sep: string;
  readonly platform: string;
  readonly tmp: string;
  baseEnv: EnvMap | null;
  readonly gitconfig: boolean;
  git?: string;
  vtex: string | null;
  vtexError: string | null;
  readonly config: { readonly bin: string };
  readonly can: { readonly notify: boolean };
}
export interface HostEnv {
  readonly id: string;
  readonly home?: string | null;
}
export interface HostSession {
  readonly account?: string | null;
  readonly token?: string | null;
}
export interface HostRuntime {
  readonly session: HostSession;
}
export type RuntimeOf = (env: HostEnv) => HostRuntime;
let state: HostState | null = null;
let runtime: RuntimeOf | null = null;
export function bindHost(value: HostState, lookup: RuntimeOf): void {
  state = value;
  runtime = lookup;
}
export function host(): HostState {
  if (!state) throw new Error('The platform host is not bound');
  return state;
}
export function runtimeOf(env: HostEnv): HostRuntime {
  if (!runtime) throw new Error('The platform host is not bound');
  return runtime(env);
}
