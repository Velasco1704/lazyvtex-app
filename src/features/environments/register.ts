import { onJobEnd, onStatusChange } from '../../app/events.js';
import { setNewEnvOpener, setSessionLoader } from '../../app/providers.js';
import { refreshAfterJob } from './service.js';
import { loadSession } from './session.js';
import { updateTray } from './tray.js';
import { openNewEnv } from './ui/new-env.js';

export function registerEnvironments(): void {
  setSessionLoader(loadSession);
  setNewEnvOpener(openNewEnv);
  onJobEnd(refreshAfterJob);
  onStatusChange(updateTray);
}
