import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import type { DirEntry, DesktopFs } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { bindHost } from '../../platform/host.js';
import { copiesChanged, scanFolder, scanProjects, workOnCopy } from './service.js';

const seen = vi.hoisted(() => {
  const toasts: string[] = [];
  const saves: number[] = [];
  return { toasts, saves };
});
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn() }));
vi.mock('../../app/config.js', () => ({ saveConfig: () => seen.saves.push(1) }));
vi.mock('../../ui/toast.js', () => ({ toast: (text: string) => seen.toasts.push(text) }));

const files = new Map<string, string>();
const dirs = new Set<string>();
const put = (path: string, text: string): void => {
  files.set(path, text);
  for (let up = path.slice(0, path.lastIndexOf('/')); up; up = up.slice(0, up.lastIndexOf('/'))) dirs.add(up);
};
const drop = (under: string): void => {
  for (const path of [...files.keys()]) if (path.startsWith(under + '/')) files.delete(path);
  for (const path of [...dirs]) if (path === under || path.startsWith(under + '/')) dirs.delete(path);
};
const children = (path: string): DirEntry[] => {
  const names = new Map<string, boolean>();
  for (const dir of dirs)
    if (dir.startsWith(path + '/') && !dir.slice(path.length + 1).includes('/'))
      names.set(dir.slice(path.length + 1), true);
  for (const file of files.keys())
    if (file.startsWith(path + '/') && !file.slice(path.length + 1).includes('/'))
      names.set(file.slice(path.length + 1), false);
  return [...names].map(([name, isDirectory]) => ({ name, isDirectory, isFile: !isDirectory }));
};
const fs: DesktopFs = {
  ...fakeDesktop().fs,
  readFile: async (path) => {
    const text = files.get(path);
    if (text === undefined) throw new Error('ENOENT ' + path);
    return text;
  },
  exists: async (path) => files.has(path) || dirs.has(path),
  readdir: async (path) => {
    if (!dirs.has(path)) throw new Error('ENOENT ' + path);
    return children(path);
  },
  realpath: async (path) => path,
};

const manifest = (name: string, version: string): string =>
  JSON.stringify({ vendor: 'acme', name, version, builders: { store: '0.x' } });
const THEME = '/w/acme/theme';
const worktree = (name: string, root: string, branch: string, app = '', version = '1.1.0'): void => {
  put(THEME + '/.git/worktrees/' + name + '/gitdir', root + '/.git\n');
  put(THEME + '/.git/worktrees/' + name + '/HEAD', 'ref: refs/heads/' + branch + '\n');
  put(root + '/.git', 'gitdir: ' + THEME + '/.git/worktrees/' + name + '\n');
  put(root + app + '/manifest.json', manifest('theme', version));
};
const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: '/w/acme' };

beforeEach(() => {
  files.clear();
  dirs.clear();
  seen.toasts.length = 0;
  seen.saves.length = 0;
  S.home = '/Users/fake';
  S.sep = '/';
  S.rt = {};
  S.config.envs = [env];
  delete env.copies;
  setDesktop(fakeDesktop({ fs }));
  bindHost(S, rt);
  put(THEME + '/manifest.json', manifest('theme', '1.0.0'));
  put(THEME + '/.git/HEAD', 'ref: refs/heads/main\n');
  put('/w/acme/checkout/manifest.json', manifest('checkout', '2.0.0'));
});

describe('scanFolder', () => {
  it('lists the apps of a folder with no worktrees as before', async () => {
    const found = await scanFolder('/w/acme');
    expect(found.map((p) => [p.id, p.rel, p.dir, p.worktrees, p.wt])).toEqual([
      ['acme.checkout', 'checkout', '/w/acme/checkout', [], undefined],
      ['acme.theme', 'theme', THEME, [], undefined],
    ]);
  });
  it('finds the worktrees git has registered, in a hidden folder and outside the folder', async () => {
    worktree('fix-cart', THEME + '/.claude/worktrees/fix-cart', 'claude/fix-cart');
    worktree('hotfix', '/elsewhere/theme-hotfix', 'hotfix', '', '1.0.1');
    const found = await scanFolder('/w/acme');
    expect(found.map((p) => p.dir)).toEqual(['/w/acme/checkout', THEME]);
    expect(found[1]?.worktrees).toEqual([
      {
        dir: THEME + '/.claude/worktrees/fix-cart',
        rel: 'theme/.claude/worktrees/fix-cart',
        branch: 'claude/fix-cart',
        version: '1.1.0',
      },
      { dir: '/elsewhere/theme-hotfix', rel: '/elsewhere/theme-hotfix', branch: 'hotfix', version: '1.0.1' },
    ]);
  });
  it('lists once a worktree that is also a subfolder of the folder', async () => {
    worktree('feat-a', '/w/acme/theme-worktrees/feat-a', 'feat-a');
    const found = await scanFolder('/w/acme');
    expect(found.map((p) => p.dir)).toEqual(['/w/acme/checkout', THEME]);
    expect(found[1]?.worktrees.map((w) => w.dir)).toEqual(['/w/acme/theme-worktrees/feat-a']);
  });
  it('finds the copy of an app that sits below the root of its repository', async () => {
    put('/w/acme/mono/.git/HEAD', 'ref: refs/heads/main\n');
    put('/w/acme/mono/apps/pixel/manifest.json', manifest('pixel', '0.1.0'));
    put('/w/acme/mono/.git/worktrees/exp/gitdir', '/w/trees/exp/.git\n');
    put('/w/acme/mono/.git/worktrees/exp/HEAD', 'ref: refs/heads/exp\n');
    put('/w/trees/exp/.git', 'gitdir: /w/acme/mono/.git/worktrees/exp\n');
    put('/w/trees/exp/apps/pixel/manifest.json', manifest('pixel', '0.2.0'));
    const pixel = (await scanFolder('/w/acme')).find((p) => p.id === 'acme.pixel');
    expect(pixel?.worktrees).toEqual([
      { dir: '/w/trees/exp/apps/pixel', rel: '/w/trees/exp/apps/pixel', branch: 'exp', version: '0.2.0' },
    ]);
  });
  it('skips a registered worktree whose folder has no manifest', async () => {
    put(THEME + '/.git/worktrees/gone/gitdir', '/w/gone/.git\n');
    put(THEME + '/.git/worktrees/gone/HEAD', 'ref: refs/heads/gone\n');
    expect((await scanFolder('/w/acme'))[1]?.worktrees).toEqual([]);
  });
  it('puts the chosen worktree in the place of the app and keeps the main copy one step away', async () => {
    worktree('fix-cart', THEME + '/.claude/worktrees/fix-cart', 'claude/fix-cart');
    worktree('hotfix', '/elsewhere/theme-hotfix', 'hotfix', '', '1.0.1');
    const found = await scanFolder('/w/acme', { [THEME]: '/elsewhere/theme-hotfix' });
    expect(found.map((p) => p.dir)).toEqual(['/w/acme/checkout', '/elsewhere/theme-hotfix']);
    const theme = found[1];
    expect([theme?.version, theme?.home, theme?.wt?.branch, theme?.wt?.mainDir]).toEqual([
      '1.0.1',
      THEME,
      'hotfix',
      THEME,
    ]);
    expect(theme?.worktrees).toEqual([
      { dir: THEME, rel: 'theme', branch: 'main', version: '1.0.0', main: true },
      {
        dir: THEME + '/.claude/worktrees/fix-cart',
        rel: 'theme/.claude/worktrees/fix-cart',
        branch: 'claude/fix-cart',
        version: '1.1.0',
      },
    ]);
  });
  it('stays on the main copy when the chosen worktree is not there', async () => {
    const found = await scanFolder('/w/acme', { [THEME]: '/elsewhere/theme-hotfix' });
    expect(found.map((p) => [p.dir, p.wt])).toEqual([
      ['/w/acme/checkout', undefined],
      [THEME, undefined],
    ]);
  });
});
describe('workOnCopy', () => {
  it('moves the app to a worktree, keeps it selected and saves the choice', async () => {
    worktree('hotfix', '/elsewhere/theme-hotfix', 'hotfix');
    await scanProjects(env);
    const r = rt(env);
    r.selProject = THEME;
    const theme = r.projects?.find((p) => p.dir === THEME);
    if (!theme) throw new Error('no theme');
    await workOnCopy(env, theme, '/elsewhere/theme-hotfix');
    expect(env.copies).toEqual({ [THEME]: '/elsewhere/theme-hotfix' });
    expect(seen.saves).toHaveLength(1);
    expect(r.projects?.map((p) => p.dir)).toEqual(['/w/acme/checkout', '/elsewhere/theme-hotfix']);
    expect(r.selProject).toBe('/elsewhere/theme-hotfix');
    const copy = r.projects?.[1];
    if (!copy) throw new Error('no copy');
    await workOnCopy(env, copy, THEME);
    expect(env.copies).toEqual({});
    expect(r.projects?.map((p) => p.dir)).toEqual(['/w/acme/checkout', THEME]);
    expect(r.selProject).toBe(THEME);
  });
  it('goes back to the main copy and says so when the worktree is gone', async () => {
    worktree('hotfix', '/elsewhere/theme-hotfix', 'hotfix');
    env.copies = { [THEME]: '/elsewhere/theme-hotfix' };
    await scanProjects(env);
    expect(rt(env).projects?.[1]?.dir).toBe('/elsewhere/theme-hotfix');
    expect(seen.toasts).toEqual([]);
    drop('/elsewhere/theme-hotfix');
    drop(THEME + '/.git/worktrees/hotfix');
    await scanProjects(env);
    expect(rt(env).projects?.map((p) => p.dir)).toEqual(['/w/acme/checkout', THEME]);
    expect(env.copies).toEqual({});
    expect(seen.toasts).toEqual(['The worktree of theme is gone, so it is back on its main copy']);
  });
});
describe('copiesChanged', () => {
  it('is false until a worktree appears or goes away, and looks again without the spinner', async () => {
    await scanProjects(env);
    const r = rt(env);
    expect(await copiesChanged(env)).toBe(false);
    worktree('fix-cart', THEME + '/.claude/worktrees/fix-cart', 'claude/fix-cart');
    expect(await copiesChanged(env)).toBe(true);
    const scan = scanProjects(env, true);
    expect(r.scanning).toBe(false);
    await scan;
    expect(r.projects?.[1]?.worktrees.map((w) => w.branch)).toEqual(['claude/fix-cart']);
    expect(await copiesChanged(env)).toBe(false);
    drop(THEME + '/.claude/worktrees/fix-cart');
    drop(THEME + '/.git/worktrees/fix-cart');
    expect(await copiesChanged(env)).toBe(true);
  });
  it('waits for the manifest of a worktree that git is still writing', async () => {
    await scanProjects(env);
    put(THEME + '/.git/worktrees/slow/gitdir', '/w/slow/.git\n');
    put(THEME + '/.git/worktrees/slow/HEAD', 'ref: refs/heads/slow\n');
    expect(await copiesChanged(env)).toBe(false);
    put('/w/slow/manifest.json', manifest('theme', '1.2.0'));
    expect(await copiesChanged(env)).toBe(true);
  });
  it('is false for an environment with no folder or no scan yet', async () => {
    expect(await copiesChanged(env)).toBe(false);
    expect(await copiesChanged({ ...env, id: 'none', folder: null })).toBe(false);
  });
});
