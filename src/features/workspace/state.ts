export {};
declare module '../../app/state.js' {
  type WorkspaceFilter = 'all' | 'fav' | 'dev' | 'prod';
  interface WorkspaceMenuState extends MenuState {
    readonly ws: Env;
    q: string;
    i: number;
    shown?: Workspace[];
  }
  interface AppConfig {
    favWs?: Record<string, string[]>;
  }
  interface EnvRuntime {
    wsFilter?: WorkspaceFilter;
    wsQuery?: string;
  }
}
