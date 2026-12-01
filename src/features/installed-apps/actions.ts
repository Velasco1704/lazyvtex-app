import { APPS, F, act } from '../../app/actions.js';
import type { Action, AppListName, EnvRef, InstalledApp } from '../../app/state.js';
import { rt } from '../../app/state.js';

export function installedActions(env: EnvRef, tab: AppListName, app: InstalledApp): Action[] {
  const full = app.name + '@' + app.version,
    ws = rt(env).session.workspace || '?';
  const logs = act('Logs', (v) => ['logs', app.name, v[0]], { fields: [F.check('Show previous logs', '--past')] });
  if (tab === 'linked') return [act('Unlink', () => ['unlink', full], { refresh: APPS }), logs];
  if (tab === 'installed')
    return [
      act('Update', () => ['deps', 'update', app.name], { refresh: APPS }),
      logs,
      act('Uninstall…', () => ['uninstall', app.name, '--yes'], {
        warn: 'Uninstalls ' + app.name + ' from workspace ' + ws + '.',
        refresh: APPS,
        danger: true,
      }),
    ];
  return [logs];
}
