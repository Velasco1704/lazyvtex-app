import type { FitAddon as FitAddonClass } from '@xterm/addon-fit';
import type { Terminal as TerminalClass } from '@xterm/xterm';

declare global {
  const Terminal: typeof TerminalClass;
  const FitAddon: { readonly FitAddon: typeof FitAddonClass };
}
