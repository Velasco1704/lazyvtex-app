import { F, act, runAction } from '../../app/actions.js';
import { saveConfig } from '../../app/config.js';
import { openMenuAt } from '../../app/menu.js';
import { schedule } from '../../app/scheduler.js';
import type { Env, Group, MenuItem } from '../../app/state.js';
import { S, curEnv } from '../../app/state.js';
import { slug } from '../../shared/text.js';
import { ancestors, descendants } from '../../shared/tree.js';
import { toast } from '../../ui/toast.js';
import { openNewEnv } from './ui/new-env.js';

export const groupOf = (env: Pick<Env, 'group'>): Group | null =>
  S.config.groups.find((g) => g.id === env.group) || null;
export const groupEnvs = (g: Pick<Group, 'id'>): Env[] => S.config.envs.filter((e) => e.group === g.id);
export const subgroups = (parent: Pick<Group, 'id'> | null): Group[] =>
  S.config.groups.filter((g) => (g.parent || null) === (parent ? parent.id : null));
export function groupTreeEnvs(g: Group): Env[] {
  const below = descendants(S.config.groups, g);
  return [g, ...below].flatMap((x) => (x === g ? [] : groupEnvs(x))).concat(groupEnvs(g));
}
export const groupPath = (g: Group): string =>
  [...ancestors(S.config.groups, g).reverse(), g].map((x) => x.name).join(' › ');
export function addGroup(name: string, parent: Group | null): Group {
  const base = slug(name) || 'group';
  let id = base,
    n = 2;
  while (S.config.groups.some((g) => g.id === id)) id = base + '-' + n++;
  const made: Group = parent ? { id, name, open: true, parent: parent.id } : { id, name, open: true };
  S.config.groups.push(made);
  if (parent) parent.open = true;
  return made;
}
export function movableInto(g: Group): Group[] {
  const below = new Set(descendants(S.config.groups, g).map((x) => x.id));
  return S.config.groups.filter((x) => x !== g && !below.has(x.id) && x.id !== g.parent);
}
export function moveGroup(g: Group, parentId: string | null): boolean {
  const parent = parentId ? S.config.groups.find((x) => x.id === parentId) : null;
  if (parentId && (!parent || parent === g || descendants(S.config.groups, g).includes(parent))) return false;
  g.parent = parent ? parent.id : null;
  if (parent) parent.open = true;
  saveConfig();
  schedule();
  return true;
}
export function setGroupFolder(g: Group, dir: string | null): void {
  g.folder = dir;
  saveConfig();
  schedule();
}
export function groupOwner(g: Group): Env | null {
  const all = groupTreeEnvs(g),
    cur = curEnv();
  return cur && all.includes(cur) ? cur : all[0] || null;
}
export function removeGroup(g: Group): void {
  const up = g.parent || null;
  for (const e of groupEnvs(g)) e.group = up;
  for (const x of subgroups(g)) x.parent = up;
  S.config.groups = S.config.groups.filter((x) => x !== g);
  saveConfig();
  schedule();
}
export function moveToGroup(env: Env, id: string | null | undefined): void {
  env.group = id || null;
  const g = groupOf(env);
  if (g) g.open = true;
  saveConfig();
  schedule();
}
export function newGroup(then?: ((id: string) => void) | null, parent: Group | null = null): void {
  const env = curEnv();
  if (!env) return;
  runAction(
    env,
    act(parent ? 'New group in ' + groupPath(parent) : 'New group', null, {
      note: parent
        ? 'A group inside another, like the countries of one client, each with its production and its QA.'
        : 'A group keeps related environments together, like the dev, QA and production of one store.',
      fields: [F.text('Name', 'for example the name of the store')],
      runLabel: 'Create group',
      submit: (v) => {
        const name = (v[0] || '').trim();
        if (!name) return;
        const made = addGroup(name, parent);
        saveConfig();
        if (then) then(made.id);
        schedule();
      },
    }),
  );
}
type MenuPoint = Pick<MouseEvent, 'clientX' | 'clientY' | 'preventDefault'>;
export function openGroupMenuAt(ev: MenuPoint, g: Group, extra: readonly MenuItem[] = []): void {
  const targets = movableInto(g);
  ev.preventDefault();
  openMenuAt(ev.clientX, ev.clientY, [
    {
      label: 'Rename…',
      icon: 'pen',
      onclick: () => {
        const env = curEnv();
        if (!env) return;
        runAction(
          env,
          act('Rename group', null, {
            fields: [F.text('Name', 'name', true, g.name)],
            runLabel: 'Rename',
            submit: (v) => {
              const name = v[0];
              if (name) {
                g.name = name;
                saveConfig();
                schedule();
              }
            },
          }),
        );
      },
    },
    { label: 'New environment here…', icon: 'plus', onclick: () => openNewEnv({ group: g.id }) },
    { label: 'New group inside…', icon: 'folderplus', onclick: () => newGroup(null, g) },
    targets.length || g.parent
      ? {
          label: 'Move into',
          icon: 'layers',
          submenu: [
            ...targets.map((x) => ({ label: groupPath(x), onclick: () => void moveGroup(g, x.id) })),
            g.parent ? { label: 'The top level', onclick: () => void moveGroup(g, null) } : null,
          ],
        }
      : null,
    extra.length ? { sep: true } : null,
    ...extra,
    { sep: true },
    {
      label: 'Remove group',
      icon: 'trash',
      danger: true,
      onclick: () => {
        removeGroup(g);
        toast('Group removed. What it held is still there.');
      },
    },
  ]);
}
