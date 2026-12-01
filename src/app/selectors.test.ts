import { beforeEach, describe, expect, it } from 'vitest';
import { groupFolders } from './selectors.js';
import { S } from './state.js';

beforeEach(() => {
  S.config.groups = [
    { id: 'globex', name: 'Globex', folder: '/work/globex' },
    { id: 'col', name: 'COL', parent: 'globex' },
    { id: 'qa', name: 'QA', parent: 'col', folder: '/work/globex/COL' },
    { id: 'plain', name: 'Plain' },
  ];
});

describe('groupFolders', () => {
  it('lists the folders of the groups an environment is in, nearest first', () => {
    expect(groupFolders({ group: 'qa' }).map((x) => [x.group.name, x.dir])).toEqual([
      ['QA', '/work/globex/COL'],
      ['Globex', '/work/globex'],
    ]);
    expect(groupFolders({ group: 'col' }).map((x) => x.dir)).toEqual(['/work/globex']);
  });
  it('is empty outside a group and in groups with no folder', () => {
    expect(groupFolders({ group: null })).toEqual([]);
    expect(groupFolders({ group: 'plain' })).toEqual([]);
    expect(groupFolders({ group: 'gone' })).toEqual([]);
  });
});
