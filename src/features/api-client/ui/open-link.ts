import { desktop } from '../../../platform/desktop.js';
import { toast } from '../../../ui/toast.js';

export function openLink(href: string): void {
  if (desktop && desktop.shell && desktop.shell.openExternal)
    desktop.shell.openExternal(href).catch(() => toast('Could not open the link', true));
}
