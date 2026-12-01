export {};

declare module '../../app/state.js' {
  type AgentsView = 'fleet' | 'graph';
  interface AgentsUi {
    view: AgentsView;
    open?: string | null;
    steps: string | null;
    node: string | null;
  }
  interface AppState {
    agents?: AgentsUi;
  }
}
