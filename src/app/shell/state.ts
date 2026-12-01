import type { InstallState, PermissionState } from '../../platform/desktop.js';

declare module '../state.js' {
  type Gate =
    | { readonly kind: 'loading'; readonly text: string }
    | { readonly kind: 'error'; readonly text: string }
    | { readonly kind: 'install'; readonly state: InstallState }
    | { readonly kind: 'permission'; readonly state: PermissionState };
  interface PaletteItem {
    readonly label: string;
    readonly hint: string;
    readonly run: () => void;
  }
  interface PaletteState {
    q: string;
    i: number;
    readonly items: readonly PaletteItem[];
  }
  interface AppState {
    gate: Gate | null;
    dragging: boolean;
    palette: PaletteState | null;
    optional: boolean;
    optionalBusy: boolean;
  }
  interface AppConfig {
    rpanel?: string | null;
  }
  interface ModalRegistry {
    settings: object;
  }
  interface EnvRuntime {
    histOpen?: Record<string, boolean>;
    histMore?: Record<string, number>;
  }
}
