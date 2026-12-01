import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env, Project } from '../../app/state.js';
import { S, rt, tx } from '../../app/state.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { bindHost } from '../../platform/host.js';
import { launchScript } from './lifecycle.js';
import { makeSession, resumeConversation } from './sessions.js';

vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn(), render: vi.fn() }));

const env: Env = { id: 'qa', name: 'COL QA', color: '#c7eeff', home: null, folder: '/work/globex/COL' };
const theme: Project = {
  dir: '/work/globex/COL/store-theme',
  rel: 'store-theme',
  id: 'globex.b2b-store',
  vendor: 'globex',
  name: 'b2b-store',
  version: '1.0.0',
  title: '',
  builders: ['store'],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  worktrees: [],
};

beforeEach(() => {
  S.home = '/Users/fake';
  S.sep = '/';
  S.config.envs = [env];
  S.config.selected = env.id;
  S.rt = {};
  bindHost(S, rt);
  rt(env).projects = [theme];
  rt(env).selProject = theme.dir;
  setDesktop(
    fakeDesktop({
      native: true,
      terminal: {
        create: () => {
          throw new Error('no native terminal is created in this test');
        },
        setOccluders: () => Promise.resolve(),
      },
    }),
  );
});
afterEach(() => {
  setDesktop(null);
});

describe('a session in a given folder', () => {
  it('starts in the folder it is given, whatever app is picked, and is named after it', () => {
    const s = makeSession(env, 'claude', { dir: '/work/globex' });
    expect([s.cwd, s.name, s.envId]).toEqual(['/work/globex', 'globex', 'qa']);
  });
  it('still starts in the picked app, or in the folder of the environment, without one', () => {
    expect(makeSession(env, 'shell').cwd).toBe('/work/globex/COL/store-theme');
    expect(makeSession(env, 'shell', { project: null }).cwd).toBe('/work/globex/COL');
  });
  it('resumes a conversation of that folder in that folder', () => {
    resumeConversation(env, null, { id: 'c-1', title: 'Sync QA', at: 1 }, '/work/globex');
    expect(tx(env).sessions.map((s) => [s.cwd, s.resumeId, s.title])).toEqual([['/work/globex', 'c-1', 'Sync QA']]);
  });
});

describe('a shell session that starts with a command', () => {
  const LOGIN = 'gh auth login --hostname github.com --web';
  it('runs the command before the interactive shell, in the folder of the session', () => {
    const s = makeSession(env, 'shell', { command: LOGIN, title: 'Sign in to GitHub' });
    expect([s.kind, s.cwd, s.title]).toEqual(['shell', '/work/globex/COL/store-theme', 'Sign in to GitHub']);
    expect(launchScript(env, s)).toContain('trap : INT; ' + LOGIN + '; trap - INT; exec "$LAZYVTEX_SHELL" -i');
  });
  it('leaves a shell session without one exactly as it was', () => {
    const plain = launchScript(env, makeSession(env, 'shell'));
    expect(plain).not.toContain('trap');
    expect(plain.split('\n').pop()).toBe(
      'exec "$LAZYVTEX_SHELL" -lc \'cd -- "$LAZYVTEX_DIR" 2>/dev/null || echo "LazyVtex: could not open $LAZYVTEX_DIR, so this session starts in your home folder."; exec "$LAZYVTEX_SHELL" -i\'',
    );
    expect(launchScript(env, makeSession(env, 'shell', { command: '' }))).toBe(plain);
  });
  it('never hands it to a Claude Code session', () => {
    const s = makeSession(env, 'claude', { command: LOGIN });
    expect(launchScript(env, s)).not.toContain('gh auth login');
    expect(launchScript(env, s)).toContain('claude ');
  });
});
