import { bridge } from '../platform/desktop.js';
import type { ExecOptions } from '../platform/desktop.js';
import { envVars } from '../platform/shell-env.js';
import { errorText } from '../shared/error.js';
import { tildify } from '../shared/path.js';
import { quoteArg } from '../shared/shell.js';
import { toast } from '../ui/toast.js';
import { S } from './state.js';

export async function reveal(path: string, isDir?: boolean): Promise<void> {
  try {
    const d = bridge();
    if (S.platform === 'darwin') {
      const o: ExecOptions = { timeout: 8000 },
        e = envVars(null);
      if (e) o.env = e;
      const r = await d.childProcess.exec('/usr/bin/open ' + (isDir ? '' : '-R ') + quoteArg(path), o);
      if (r.code === 0) return;
    }
    if (isDir) await d.shell.openPath(path);
    else await d.shell.showItemInFolder(path);
  } catch (e) {
    toast('Could not show ' + tildify(path, S.home) + ': ' + errorText(e), true);
  }
}
