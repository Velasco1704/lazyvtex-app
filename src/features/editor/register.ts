import { onEnvRemove } from '../../app/events.js';
import { setFileOpener } from '../../app/providers.js';
import { forgetEnv, openFile, syncOnFocus } from './service.js';

let watching = false;
export function registerEditor(): void {
  setFileOpener(openFile);
  onEnvRemove(forgetEnv);
  if (watching) return;
  watching = true;
  window.addEventListener('focus', syncOnFocus);
}
