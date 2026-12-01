import { onEnvRemove } from '../../app/events.js';
import { closeAllSessions } from './sessions.js';

export function registerTerminal(): void {
  onEnvRemove(closeAllSessions);
}
