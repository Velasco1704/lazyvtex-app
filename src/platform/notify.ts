import { desktop } from './desktop.js';
import { host } from './host.js';

export function notify(body: string): void {
  if (!desktop || !host().can.notify) return;
  desktop.notification.show({ body: String(body).slice(0, 290) }).catch(() => {});
}
