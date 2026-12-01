import { onEnvRemove } from '../../app/events.js';
import { sendNativeLook } from './look.js';
import { closeAllSessions } from './sessions.js';

let watchingFocus = false;
function rereadLookOnFocus(): void {
  if (watchingFocus) return;
  watchingFocus = true;
  window.addEventListener('focus', () => sendNativeLook(true));
}
export function registerTerminal(): void {
  onEnvRemove(closeAllSessions);
  rereadLookOnFocus();
}
