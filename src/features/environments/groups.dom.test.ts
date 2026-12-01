import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env, Group } from '../../app/state.js';
import { S } from '../../app/state.js';
import { setMenuRenderer } from '../../app/menu.js';
import {
  addGroup,
  groupOwner,
  groupPath,
  groupTreeEnvs,
  movableInto,
  moveGroup,
  openGroupMenuAt,
  removeGroup,
  setGroupFolder,
  subgroups,
} from './groups.js';

vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn() }));

const env = (id: string, group: string | null): Env => ({
  id,
  name: id,
  color: '#c7eeff',
  home: null,
  folder: null,
  group,
});
const group = (id: string): Group => {
  const found = S.config.groups.find((g) => g.id === id);
  if (!found) throw new Error('No group ' + id);
  return found;
};
const names = (list: readonly { readonly name: string }[]): string[] => list.map((x) => x.name);

beforeEach(() => {
  S.config.groups = [
    { id: 'globex', name: 'Globex', open: false },
    { id: 'col', name: 'COL', parent: 'globex' },
    { id: 'cl', name: 'CL', parent: 'globex' },
    { id: 'other', name: 'Other' },
  ];
  S.config.envs = [
    env('col-prod', 'col'),
    env('col-qa', 'col'),
    env('cl-prod', 'cl'),
    env('root', 'globex'),
    env('free', null),
  ];
});

describe('groups inside groups', () => {
  it('lists the groups of one level', () => {
    expect(names(subgroups(null))).toEqual(['Globex', 'Other']);
    expect(names(subgroups(group('globex')))).toEqual(['COL', 'CL']);
    expect(subgroups(group('col'))).toEqual([]);
  });
  it('counts the environments of a group with those of its subgroups', () => {
    expect(names(groupTreeEnvs(group('globex')))).toEqual(['col-prod', 'col-qa', 'cl-prod', 'root']);
    expect(names(groupTreeEnvs(group('col')))).toEqual(['col-prod', 'col-qa']);
  });
  it('names a group with the groups it is in', () => {
    expect(groupPath(group('col'))).toBe('Globex › COL');
    expect(groupPath(group('other'))).toBe('Other');
  });
  it('creates a group inside another and opens the parent', () => {
    const made = addGroup('QA shared', group('col'));
    expect(made).toEqual({ id: 'qa-shared', name: 'QA shared', open: true, parent: 'col' });
    expect(group('col').open).toBe(true);
    expect(addGroup('COL', null)).toEqual({ id: 'col-2', name: 'COL', open: true });
  });
  it('moves a group into another and back to the top, never into itself or its own subgroups', () => {
    expect(names(movableInto(group('globex')))).toEqual(['Other']);
    expect(names(movableInto(group('col')))).toEqual(['CL', 'Other']);
    expect(moveGroup(group('globex'), 'col')).toBe(false);
    expect(moveGroup(group('col'), 'col')).toBe(false);
    expect(group('globex').parent ?? null).toBe(null);
    expect(moveGroup(group('col'), 'other')).toBe(true);
    expect(group('col').parent).toBe('other');
    expect(group('other').open).toBe(true);
    expect(moveGroup(group('col'), null)).toBe(true);
    expect(group('col').parent ?? null).toBe(null);
  });
  it('keeps what a removed group held, one level up', () => {
    S.config.groups.push({ id: 'deep', name: 'Deep', parent: 'col' });
    removeGroup(group('col'));
    expect(S.config.groups.map((g) => g.id)).toEqual(['globex', 'cl', 'other', 'deep']);
    expect(group('deep').parent).toBe('globex');
    expect(S.config.envs.filter((e) => e.group === 'globex').map((e) => e.id)).toEqual(['col-prod', 'col-qa', 'root']);
    removeGroup(group('globex'));
    expect(group('cl').parent ?? null).toBe(null);
    expect(group('deep').parent ?? null).toBe(null);
    expect(S.config.envs.find((e) => e.id === 'root')?.group).toBe(null);
  });
});
describe('the folder of a group', () => {
  it('is set and forgotten', () => {
    setGroupFolder(group('globex'), '/work/globex');
    expect(group('globex').folder).toBe('/work/globex');
    setGroupFolder(group('globex'), null);
    expect(group('globex').folder ?? null).toBe(null);
  });
  it('is used by the current environment when it is in the group, and by the first one otherwise', () => {
    S.config.selected = 'cl-prod';
    expect(groupOwner(group('globex'))?.id).toBe('cl-prod');
    expect(groupOwner(group('col'))?.id).toBe('col-prod');
    S.config.selected = 'free';
    expect(groupOwner(group('globex'))?.id).toBe('col-prod');
    expect(groupOwner(group('other'))).toBe(null);
  });
});
describe('the menu of a group', () => {
  const anchor = (): MouseEvent => new MouseEvent('contextmenu', { clientX: 12, clientY: 34, cancelable: true });
  const shown = (): string[] =>
    (S.menu && 'items' in S.menu ? S.menu.items : []).flatMap((it) =>
      !it
        ? []
        : it.sep
          ? ['-']
          : it.cap
            ? ['# ' + String(it.cap)]
            : [
                String(it.label) +
                  (it.submenu ? ' > ' + it.submenu.flatMap((sub) => (sub ? [String(sub.label)] : [])).join(', ') : ''),
              ],
    );
  it('offers to create a group inside, to move it, what the caller adds, and to remove it last', () => {
    setMenuRenderer(() => {});
    openGroupMenuAt(anchor(), group('col'), [{ label: 'Choose its folder…' }]);
    expect(S.menu && 'items' in S.menu ? [S.menu.x, S.menu.y] : null).toEqual([12, 34]);
    expect(shown()).toEqual([
      'Rename…',
      'New environment here…',
      'New group inside…',
      'Move into > Globex › CL, Other, The top level',
      '-',
      'Choose its folder…',
      '-',
      'Remove group',
    ]);
    openGroupMenuAt(anchor(), group('other'));
    expect(shown()).toEqual([
      'Rename…',
      'New environment here…',
      'New group inside…',
      'Move into > Globex, Globex › COL, Globex › CL',
      '-',
      'Remove group',
    ]);
    S.menu = null;
  });
});
