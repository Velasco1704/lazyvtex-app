import type { Env, VtexAccount } from '../../app/state.js';

export interface KnownAccount extends VtexAccount {
  readonly env: Env;
}
export interface NewEnvData {
  readonly name: string;
  readonly account?: string;
  readonly workspace?: string;
  readonly folder?: string | null;
  readonly group?: string | null;
}
export interface RefreshOptions {
  readonly projects?: boolean;
}
