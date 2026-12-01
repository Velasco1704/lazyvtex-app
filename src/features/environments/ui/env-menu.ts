import { F, act, runAction } from '../../../app/actions.js';
import { saveConfig } from '../../../app/config.js';
import { openMenu, openMenuAt } from '../../../app/menu.js';
import { reveal } from '../../../app/reveal.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, MenuItem } from '../../../app/state.js';
import { S, sessionDir } from '../../../app/state.js';
import { openFolderBrowser } from '../../projects/index.js';
import { groupPath, moveToGroup, newGroup } from '../groups.js';
import { removeEnv } from '../service.js';
import { updateTray } from '../tray.js';

type MenuEvent = Parameters<typeof openMenu>[0];
export function openEnvMenu(ev: MenuEvent, env: Env): void {
  openMenu(ev, envMenuItems(env));
}
export function openEnvMenuAt(ev: Pick<MouseEvent, 'clientX' | 'clientY' | 'preventDefault'>, env: Env): void {
  ev.preventDefault();
  openMenuAt(ev.clientX, ev.clientY, envMenuItems(env));
}
function envMenuItems(env: Env): (MenuItem | null)[] {
  const current = S.config.groups.find((g) => g.id === env.group) ?? null;
  return [
    {
      label: 'Rename…',
      icon: 'pen',
      onclick: () =>
        runAction(
          env,
          act('Rename environment', null, {
            fields: [F.text('Name', 'name', true, env.name)],
            runLabel: 'Rename',
            submit: (v) => {
              const name = v[0];
              if (name) {
                env.name = name;
                saveConfig();
                schedule();
                updateTray();
              }
            },
          }),
        ),
    },
    { label: 'Change folder…', icon: 'folder', onclick: () => openFolderBrowser(env) },
    { label: 'Show its login folder', icon: 'folderopen', onclick: () => reveal(sessionDir(env), true) },
    { sep: true },
    {
      label: 'Move to a group',
      icon: 'layers',
      description: current ? 'Now in ' + groupPath(current) : 'Not in a group',
      submenu: [
        ...S.config.groups.map((g) => ({
          label: groupPath(g),
          on: env.group === g.id,
          onclick: () => moveToGroup(env, g.id),
        })),
        env.group ? { label: 'No group', onclick: () => moveToGroup(env, null) } : null,
        S.config.groups.length ? { sep: true } : null,
        { label: 'New group…', icon: 'folderplus', onclick: () => newGroup((id) => moveToGroup(env, id)) },
      ],
    },
    env.home ? { sep: true } : null,
    env.home
      ? {
          label: 'Remove environment…',
          icon: 'trash',
          danger: true,
          onclick: () =>
            runAction(
              env,
              act('Remove ' + env.name, null, {
                warn: 'Stops its commands and moves its saved login to the Trash. Your code and your workspaces are not touched.',
                runLabel: 'Yes, remove it',
                submit: () => removeEnv(env),
              }),
            ),
        }
      : { cap: 'This is your terminal session (~/.vtex), so it cannot be removed.' },
  ];
}
