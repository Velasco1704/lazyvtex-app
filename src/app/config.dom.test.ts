import { afterEach, describe, expect, it } from 'vitest';
import { setDesktop } from '../platform/desktop.js';
import { fakeDesktop } from '../platform/fake-desktop.js';
import { bindHost } from '../platform/host.js';
import { loadConfig } from './config.js';
import { S, rt } from './state.js';

const saved = (config: unknown): void => {
  S.home = '/Users/fake';
  S.sep = '/';
  bindHost(S, rt);
  setDesktop(
    fakeDesktop({
      fs: {
        ...fakeDesktop().fs,
        readFile: () => Promise.resolve(JSON.stringify(config)),
        writeFile: () => Promise.resolve(),
        mkdir: () => Promise.resolve(),
      },
    }),
  );
};
afterEach(() => {
  setDesktop(null);
});

describe('loadConfig and groups', () => {
  const envs = [{ id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null, group: 'col' }];
  it('keeps groups inside groups and the folder of a group', async () => {
    saved({
      envs,
      groups: [
        { id: 'globex', name: 'Globex', folder: '/Users/fake/globex' },
        { id: 'col', name: 'COL', parent: 'globex' },
      ],
    });
    await loadConfig();
    expect(S.config.groups).toEqual([
      { id: 'globex', name: 'Globex', folder: '/Users/fake/globex' },
      { id: 'col', name: 'COL', parent: 'globex' },
    ]);
    expect(S.config.envs[0]?.group).toBe('col');
  });
  it('puts at the top a group whose parent is gone or whose parents form a loop', async () => {
    saved({
      envs,
      groups: [
        { id: 'col', name: 'COL', parent: 'gone' },
        { id: 'a', name: 'A', parent: 'b' },
        { id: 'b', name: 'B', parent: 'a' },
        { id: 'c', name: 'C', parent: 'col' },
      ],
    });
    await loadConfig();
    expect(S.config.groups.map((g) => [g.id, g.parent ?? null])).toEqual([
      ['col', null],
      ['a', null],
      ['b', null],
      ['c', 'col'],
    ]);
  });
  it('loads a configuration saved before groups could nest', async () => {
    saved({ envs, groups: [{ id: 'col', name: 'COL', open: false }] });
    await loadConfig();
    expect(S.config.groups).toEqual([{ id: 'col', name: 'COL', open: false }]);
  });
});
