import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env, GitGlance, Project } from './state.js';

type Providers = typeof import('./providers.js');
let providers: Providers;
const env: Env = { id: 'e1', name: 'Acme', color: '#c7eeff', home: null, folder: '/w' };
const project = { dir: '/w/theme', name: 'theme' } satisfies Partial<Project>;

beforeEach(async () => {
  vi.resetModules();
  providers = await import('./providers.js');
});

describe('before anything is registered', () => {
  it('fails loudly instead of doing nothing', () => {
    expect(() => providers.loadSession(env)).toThrow('No session loader is registered');
    expect(() => providers.openNewEnv()).toThrow('No new environment dialog is registered');
    expect(() => providers.gitInfo(env, project)).toThrow('No git glance is registered');
    expect(() => providers.openFile(env, '/w/theme', 'manifest.json')).toThrow('No file opener is registered');
  });
});

describe('the slot of the git views', () => {
  it('draws nothing until a feature fills it, so the git views work on their own', () => {
    expect(providers.gitSlot(env, fullProject(), 'pane')).toBe(null);
    expect(providers.gitSlot(env, fullProject(), 'panel')).toBe(null);
  });
  it('hands the environment, the app and the place to the feature that filled it', () => {
    const block = document.createElement('section');
    const slot = vi.fn<Providers['gitSlot']>(() => block);
    providers.setGitSlot(slot);
    expect(providers.gitSlot(env, fullProject(), 'panel')).toBe(block);
    expect(slot.mock.calls).toStrictEqual([[env, fullProject(), 'panel']]);
  });
});

describe('setSessionLoader', () => {
  it('hands back the very promise the loader returned, so .then runs at the same moment', () => {
    const pending = Promise.resolve(true);
    const loader = vi.fn<(e: Env) => Promise<boolean>>(() => pending);
    providers.setSessionLoader(loader);
    expect(providers.loadSession(env)).toBe(pending);
    expect(loader).toHaveBeenCalledWith(env);
  });
  it('lets a later registration replace the earlier one', () => {
    providers.setSessionLoader(() => Promise.resolve(false));
    const second = Promise.resolve(true);
    providers.setSessionLoader(() => second);
    expect(providers.loadSession(env)).toBe(second);
  });
});

describe('setNewEnvOpener', () => {
  it('passes the prefill through unchanged', () => {
    const opener = vi.fn();
    providers.setNewEnvOpener(opener);
    providers.openNewEnv({ name: 'feature/x', folder: '/w/wt', workspace: 'featurex' });
    providers.openNewEnv();
    expect(opener.mock.calls).toStrictEqual([[{ name: 'feature/x', folder: '/w/wt', workspace: 'featurex' }], []]);
  });
});

describe('setFileOpener', () => {
  it('hands the file and the way to open it to the editor that registered', async () => {
    const opener = vi.fn<Providers['openFile']>(() => Promise.resolve());
    providers.setFileOpener(opener);
    await providers.openFile(env, '/w/theme', 'manifest.json');
    await providers.openFile(env, '/w/theme', 'react/index.tsx', { preview: true });
    expect(opener.mock.calls).toStrictEqual([
      [env, '/w/theme', 'manifest.json'],
      [env, '/w/theme', 'react/index.tsx', { preview: true }],
    ]);
  });
});

describe('setGitGlance', () => {
  it('answers with the glance and the branch chip of the provider', () => {
    const glance: GitGlance = { ok: true, branch: 'main', changes: 2, at: 1, loading: false };
    const chip = document.createElement('button');
    providers.setGitGlance({ gitInfo: (_env, p) => (p.dir === project.dir ? glance : null), branchChip: () => chip });
    expect(providers.gitInfo(env, project)).toBe(glance);
    expect(providers.gitInfo(env, { dir: '/elsewhere' })).toBe(null);
    expect(providers.branchChip(env, fullProject())).toBe(chip);
  });
});

function fullProject(): Project {
  return {
    dir: '/w/theme',
    rel: 'theme',
    id: 'acme.theme',
    vendor: 'acme',
    name: 'theme',
    version: '1.0.0',
    title: '',
    builders: [],
    autoPublish: false,
    postScript: '',
    deps: [],
    peers: [],
    worktrees: [],
  };
}
