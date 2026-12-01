import type { TerminalSession } from '../../app/state.js';

export const tailLines = (s: TerminalSession, n: number): Promise<string[]> => s.t.tail(n);
