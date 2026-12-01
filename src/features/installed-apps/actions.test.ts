import { beforeEach, describe, expect, it } from 'vitest';
import { previewOf } from '../../app/actions.js';
import type { Env, InstalledApp } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { installedActions } from './actions.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const app: InstalledApp = { name: 'acme.theme', version: '1.2.3' };
const rows = (tab: 'installed' | 'edition' | 'linked'): string[][] =>
  installedActions(env, tab, app).map((a) => [a.label, previewOf(a), a.danger ? 'danger' : '']);

beforeEach(() => {
  S.rt = {};
  rt(env).session = { account: 'acme', workspace: 'dev' };
});

describe('installedActions', () => {
  it('updates, shows logs of or uninstalls an installed app', () => {
    expect(rows('installed')).toEqual([
      ['Update', 'vtex deps update acme.theme', ''],
      ['Logs', 'vtex logs acme.theme', ''],
      ['Uninstall…', 'vtex uninstall acme.theme --yes', 'danger'],
    ]);
    expect(installedActions(env, 'installed', app)[2]?.warn).toBe('Uninstalls acme.theme from workspace dev.');
  });
  it('unlinks a linked app by name and version', () => {
    expect(rows('linked')).toEqual([
      ['Unlink', 'vtex unlink acme.theme@1.2.3', ''],
      ['Logs', 'vtex logs acme.theme', ''],
    ]);
  });
  it('only shows logs for an edition app', () => {
    expect(rows('edition')).toEqual([['Logs', 'vtex logs acme.theme', '']]);
  });
  it('refreshes the app lists after a change', () => {
    const [update, logs] = installedActions(env, 'installed', app);
    expect(update?.refresh).toEqual({ apps: true });
    expect(logs?.refresh).toEqual({});
  });
});
