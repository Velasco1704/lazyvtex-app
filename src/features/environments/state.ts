import type { TokenStatus } from '../../shared/token.js';

declare module '../../app/state.js' {
  interface Workspace {
    readonly name: string;
    readonly weight: number;
    readonly production: boolean;
    readonly unknown?: boolean;
  }
  interface InstalledApp {
    readonly name: string;
    readonly version: string;
  }
  interface AppLists {
    readonly edition: InstalledApp[];
    readonly installed: InstalledApp[];
    readonly linked: InstalledApp[];
  }
  type AppListName = keyof AppLists;
  interface NewEnvModal {
    name: string;
    account: string;
    other: boolean;
    workspace: string;
    folder: string | null;
    group?: string | null;
  }
  interface TokenModal {
    readonly env: Env;
    readonly token: string;
    readonly st: TokenStatus;
  }
  interface ModalRegistry {
    newenv: NewEnvModal;
    token: TokenModal;
  }
  interface EnvRuntime {
    wsGen: number;
    workspaces: Workspace[] | null;
    wsLoading: boolean;
    wsError: string | null;
    appsGen: number;
    apps: AppLists | null;
    appsLoading: boolean;
    appsError: string | null;
    stale: boolean;
  }
}
