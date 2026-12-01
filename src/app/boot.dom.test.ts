import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ChildProcess,
  Desktop,
  ExecResult,
  PermissionName,
  PermissionState,
  PermissionStates,
  WindowOptions,
} from '../platform/desktop.js';
import { desktop, setDesktop } from '../platform/desktop.js';
import { fakeDesktop } from '../platform/fake-desktop.js';
import { bindGlobalEvents, boot, main } from './boot.js';
import { setRender } from './scheduler.js';
import type { Gate } from './state.js';
import { S } from './state.js';

vi.mock('../features/output/log.js', async (original) => ({
  ...(await original<typeof import('../features/output/log.js')>()),
  scheduleLog: vi.fn(),
}));

const gates: (Gate | null)[] = [];
const fullAccess = (value: PermissionState) => {
  function state(): Promise<PermissionStates>;
  function state(name: PermissionName): Promise<PermissionState>;
  function state(name?: PermissionName): Promise<PermissionStates | PermissionState> {
    return Promise.resolve(name ? value : {});
  }
  return state;
};

beforeEach(() => {
  gates.length = 0;
  setRender(() => gates.push(S.gate));
  setDesktop(null);
  S.phase = 'loading';
  S.gate = null;
  S.platform = '';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('main', () => {
  it('asks to install the app when the page has no desktop bridge', async () => {
    await main();
    expect(desktop).toBe(null);
    expect(gates).toEqual([
      { kind: 'loading', text: 'Starting…' },
      { kind: 'install', state: 'unavailable' },
    ]);
  });
  it('treats a host that fails to give the bridge as no bridge', async () => {
    vi.stubGlobal('claude', { use: () => Promise.reject(new Error('refused')) });
    await main();
    expect(desktop).toBe(null);
    expect(S.gate).toEqual({ kind: 'install', state: 'unavailable' });
  });
  it('sets up the window and asks for full access when it is not granted', async () => {
    const setOptions = vi.fn((options: WindowOptions) => Promise.resolve(options));
    const bridge = fakeDesktop({
      os: {
        homedir: () => Promise.resolve('/Users/me'),
        tmpdir: () => Promise.resolve('/tmp'),
        platform: () => Promise.resolve('darwin'),
      },
      window: { show: () => Promise.resolve(), setOptions },
      permissions: {
        state: fullAccess('denied'),
        request: () => Promise.resolve({}),
        manage: () => Promise.resolve(),
      },
    });
    const use = vi.fn((name: string) => Promise.resolve(name === 'desktop' ? bridge : null));
    vi.stubGlobal('claude', { use });
    await main();
    expect(use).toHaveBeenCalledWith('desktop');
    expect(desktop).toBe(bridge);
    expect(setOptions).toHaveBeenCalledWith({
      titleBarStyle: 'hiddenInset',
      dragHeight: 36,
      width: 1360,
      height: 860,
      minWidth: 560,
      minHeight: 420,
      backgroundColor: '#000000',
      trafficLightPosition: { x: 18, y: 18 },
    });
    expect(S.platform).toBe('darwin');
    expect(gates).toEqual([
      { kind: 'loading', text: 'Starting…' },
      { kind: 'permission', state: 'denied' },
    ]);
  });
});

describe('boot', () => {
  it('shows what failed when the start-up cannot read the home folder', async () => {
    setDesktop(fakeDesktop({ os: { ...fakeDesktop().os, homedir: () => Promise.reject(new Error('no home')) } }));
    await boot();
    expect(S.phase).toBe('loading');
    expect(gates).toEqual([
      { kind: 'loading', text: 'Reading your VTEX sessions…' },
      { kind: 'error', text: 'no home' },
    ]);
  });
});

describe('bindGlobalEvents', () => {
  it('adds the listeners in the order the app has always used', () => {
    const added: string[] = [];
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string) => added.push('window ' + type));
    vi.spyOn(document, 'addEventListener').mockImplementation((type: string) => added.push('document ' + type));
    bindGlobalEvents();
    expect(added).toEqual([
      'document mouseover',
      'document mouseout',
      'document focusin',
      'document focusout',
      'document mousedown',
      'document scroll',
      'document keydown',
      'window resize',
      'document click',
      'document pointerdown',
      'document keydown',
    ]);
  });
  it('closes the list of environments on a click outside it', () => {
    bindGlobalEvents();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    document.body.innerHTML = '<aside id="side"><b>env</b></aside><button data-sidetoggle="1">list</button><p>pane</p>';
    S.sideOpen = true;
    document.querySelector('#side b')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(S.sideOpen).toBe(true);
    document.querySelector('[data-sidetoggle]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(S.sideOpen).toBe(true);
    document.querySelector('p')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(S.sideOpen).toBe(false);
  });
});

describe('boot and the probe of the VTEX CLI', () => {
  const HOME = '/Users/me';
  const SESSION = HOME + '/.vtex/session/session.json';
  const LOGIN_SHELL: ExecResult = {
    stdout: 'welcome\n__LV_S__\nPATH=/opt/vtex/bin:/usr/bin\nHOME=/Users/me\n__LV_E__\n',
    stderr: '',
    code: 0,
  };
  const FOUND: ExecResult = { stdout: '/opt/vtex/bin/vtex\n', stderr: '', code: 0 };
  const log: string[] = [];
  let loginShell: () => Promise<ExecResult> = () => Promise.resolve(LOGIN_SHELL);
  let vtexFound: ExecResult = FOUND;
  const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
  const fakeProcess = (): ChildProcess => {
    const closes: ((code: number | null, signal: string | null) => void)[] = [];
    function on(event: 'exit' | 'close', listener: (code: number | null, signal: string | null) => void): void;
    function on(event: 'error', listener: (error: unknown) => void): void;
    function on(event: string, listener: (code: number | null, signal: string | null) => void): void {
      if (event === 'close') closes.push(listener);
    }
    queueMicrotask(() => closes.forEach((l) => l(0, null)));
    return {
      pid: Promise.resolve(7),
      stdout: { on: () => {} },
      stderr: { on: () => {} },
      stdin: { write: () => undefined, end: () => undefined },
      on,
      kill: () => undefined,
    };
  };
  function permissionState(): Promise<PermissionStates>;
  function permissionState(name: PermissionName): Promise<PermissionState>;
  function permissionState(name?: PermissionName): Promise<PermissionStates | PermissionState> {
    log.push('permissions ' + (name ?? 'all'));
    return Promise.resolve(name ? 'granted' : {});
  }
  const fakeBridge = (parts: Partial<Desktop> = {}): Desktop => {
    const files = new Map<string, string>([[SESSION, JSON.stringify({ account: 'acme', login: 'me@example.com' })]]);
    return fakeDesktop({
      fs: {
        ...fakeDesktop().fs,
        readFile: (path) => {
          log.push('read ' + path);
          const text = files.get(path);
          return text === undefined ? Promise.reject(new Error('ENOENT: ' + path)) : Promise.resolve(text);
        },
        writeFile: (path, data) => {
          log.push('write ' + path);
          files.set(path, String(data));
          return Promise.resolve();
        },
        mkdir: (path) => {
          log.push('mkdir ' + path);
          return Promise.resolve();
        },
        exists: (path) => Promise.resolve(files.has(path)),
      },
      os: { ...fakeDesktop().os, homedir: () => Promise.resolve(HOME), tmpdir: () => Promise.resolve('/tmp') },
      childProcess: {
        exec: (cmd) => {
          if (cmd.includes('__LV_S__')) {
            log.push('exec login shell');
            return loginShell();
          }
          log.push('exec ' + cmd);
          if (cmd === 'command -v git') return Promise.resolve({ stdout: '/usr/bin/git\n', stderr: '', code: 0 });
          return Promise.resolve(vtexFound);
        },
        spawn: (cmd, args) => {
          log.push('spawn ' + String(cmd) + ' ' + args.join(' '));
          return fakeProcess();
        },
      },
      permissions: { state: permissionState, request: () => Promise.resolve({}), manage: () => Promise.resolve() },
      ...parts,
    });
  };
  const freshPage = async (bridge: Desktop) => {
    vi.resetModules();
    const [page, state, port, host, process, scheduler] = await Promise.all([
      import('./boot.js'),
      import('./state.js'),
      import('../platform/desktop.js'),
      import('../platform/host.js'),
      import('../platform/process.js'),
      import('./scheduler.js'),
    ]);
    host.bindHost(state.S, state.rt);
    state.S.platform = 'darwin';
    scheduler.setRender(() => log.push('render ' + state.S.phase));
    port.setDesktop(bridge);
    return { boot: page.boot, S: state.S, spawnVtex: process.spawnVtex };
  };
  const after = (from: string): string[] => log.slice(log.indexOf(from));

  beforeEach(() => {
    log.length = 0;
    loginShell = () => Promise.resolve(LOGIN_SHELL);
    vtexFound = FOUND;
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('setInterval', (_run: () => void, ms: number) => {
      log.push('every ' + ms + 'ms');
      return 0;
    });
  });

  it('runs a vtex command started while the CLI is still being found once, with the path found', async () => {
    let shellDone: (result: ExecResult) => void = () => {};
    loginShell = () => new Promise((done) => (shellDone = done));
    const page = await freshPage(fakeBridge());
    const started = page.boot();
    await flush();
    expect(page.S.phase).toBe('ready');
    expect(page.S.vtex).toBe(null);
    const proc = page.spawnVtex(null, ['ls']);
    const closes: (number | null)[] = [];
    proc.on('close', (code) => closes.push(code));
    await flush();
    expect(log.filter((l) => l.startsWith('spawn '))).toEqual([]);
    shellDone(LOGIN_SHELL);
    await started;
    await flush();
    expect(page.S.vtex).toBe('/opt/vtex/bin/vtex');
    expect(log.filter((l) => l.endsWith(' ls'))).toEqual(['spawn /opt/vtex/bin/vtex ls']);
    expect(closes).toEqual([0]);
  });
  it('runs the rest of the start-up after the probe in the same order', async () => {
    const page = await freshPage(fakeBridge());
    await page.boot();
    await flush();
    expect(page.S.phase).toBe('ready');
    expect(after('exec login shell')).toEqual([
      'exec login shell',
      'mkdir /Users/me/.lazyvtex/term',
      'read /Users/me/.lazyvtex/term/preload.cjs',
      'write /Users/me/.lazyvtex/term/preload.cjs',
      'exec command -v git',
      'exec command -v vtex',
      'read ' + SESSION,
      'read /Users/me/.vtex/session/workspace.json',
      'read /Users/me/.vtex/session/tokens.json',
      'permissions all',
      'every 30000ms',
      'every 1000ms',
      'every 3000ms',
      'every 700ms',
      'every 4000ms',
      'spawn /opt/vtex/bin/vtex workspace list',
      'spawn /opt/vtex/bin/vtex list',
    ]);
  });
  it('ends a start-up whose probe fails as before', async () => {
    loginShell = () => {
      throw new Error('no login shell');
    };
    const page = await freshPage(fakeBridge());
    await page.boot();
    expect(page.S.phase).toBe('loading');
    expect(page.S.gate).toEqual({ kind: 'error', text: 'no login shell' });
    expect(log.filter((l) => l.startsWith('render '))).toEqual(['render loading', 'render ready', 'render loading']);
    expect(after('exec login shell')).toEqual(['exec login shell', 'render loading']);
    page.spawnVtex(null, ['ls']);
    expect(log.at(-1)).toBe('spawn null ls');
  });
  it('keeps the start-up going with the not found error when the probe finds no CLI', async () => {
    vtexFound = { stdout: '', stderr: '', code: 1 };
    const page = await freshPage(fakeBridge());
    await page.boot();
    await flush();
    expect(page.S.phase).toBe('ready');
    expect(page.S.vtex).toBe('vtex');
    expect(page.S.vtexError).toBe('The VTEX CLI (vtex) was not found in your PATH.');
    expect(log.filter((l) => l.startsWith('spawn ') || l.startsWith('every '))).toEqual([
      'every 30000ms',
      'every 1000ms',
      'every 3000ms',
      'every 700ms',
      'every 4000ms',
    ]);
  });
  it('leaves no probe to wait for when the start-up fails before it', async () => {
    const page = await freshPage(
      fakeBridge({ os: { ...fakeDesktop().os, homedir: () => Promise.reject(new Error('no home')) } }),
    );
    await page.boot();
    expect(page.S.phase).toBe('loading');
    expect(page.S.gate).toEqual({ kind: 'error', text: 'no home' });
    expect(log.some((l) => l.startsWith('exec '))).toBe(false);
    page.spawnVtex(null, ['ls']);
    expect(log.at(-1)).toBe('spawn null ls');
  });
});
