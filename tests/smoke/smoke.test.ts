import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole, type DOMWindow } from 'jsdom';
import { afterAll, expect, it } from 'vitest';
import type {
  ChildProcess,
  ExecResult,
  PermissionName,
  PermissionState,
  PermissionStates,
  SpawnOptions,
} from '../../src/platform/desktop';
import { fakeDesktop } from '../../src/platform/fake-desktop';

type ExitListener = (code: number | null, signal: string | null) => void;
type ErrorListener = (error: unknown) => void;
type DataListener = (chunk: string) => void;

interface SpawnRecord {
  readonly args: readonly string[];
  readonly cwd: string | undefined;
  readonly home: string | undefined;
  readonly path: string | undefined;
  readonly nocolor: string | undefined;
  readonly force: string | undefined;
}

const page = process.env.LV_HTML
  ? path.resolve(process.env.LV_HTML)
  : path.join(import.meta.dirname, '..', '..', 'dist', 'index.html');
const HOME = '/Users/dan';
const tok = (exp: number): string => 'x.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.y';
const far = Math.floor(Date.now() / 1000) + 80000;
const files = new Map<string, string>();
const dirs = new Set(['/', '/Users', HOME]);
const put = (p: string, text: string): void => {
  files.set(p, text);
  let d = p;
  while ((d = d.replace(/\/[^/]+$/, '')) && d !== '') dirs.add(d);
};
const readJson = (p: string): unknown => {
  const text = files.get(p);
  if (text === undefined) throw new Error('ENOENT: ' + p);
  return JSON.parse(text);
};
const envCount = (value: unknown): number | null =>
  typeof value === 'object' && value !== null && 'envs' in value && Array.isArray(value.envs)
    ? value.envs.length
    : null;
const found = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error('not found: ' + what);
  return value;
};
const stackOf = (value: unknown): string | undefined =>
  typeof value === 'object' && value !== null && 'stack' in value && typeof value.stack === 'string'
    ? value.stack
    : undefined;

put(HOME + '/.vtex/session/session.json', JSON.stringify({ account: 'acme', login: 'dan@acme.com', token: tok(far) }));
put(HOME + '/.vtex/session/workspace.json', JSON.stringify({ currentWorkspace: 'danielv' }));
put(HOME + '/.vtex/session/tokens.json', JSON.stringify({ acme: tok(far), storebeta: tok(far), old: tok(100) }));
put(HOME + '/.gitconfig', '[user]\nname=dan');
put(
  HOME + '/dev/acme/store-theme/manifest.json',
  JSON.stringify({
    vendor: 'acme',
    name: 'store-theme',
    version: '1.4.2',
    builders: { store: '0.x', styles: '2.x' },
    scripts: { postreleasy: 'vtex publish --verbose' },
  }),
);
put(
  HOME + '/dev/acme/store-theme/CHANGELOG.md',
  '# Changelog\n\n## [Unreleased]\n\n### Fixed\n- Header on mobile\n\n## [1.4.2] - 2026-10-01\n- x\n',
);
put(
  HOME + '/dev/acme/checkout-ui/manifest.json',
  JSON.stringify({ vendor: 'acme', name: 'checkout-ui', version: '0.8.2', builders: { react: '3.x' } }),
);
put(
  HOME + '/dev/acme/apps/reviews-api/manifest.json',
  JSON.stringify({ vendor: 'acme', name: 'reviews-api', version: '2.1.0-beta.0', builders: { node: '6.x' } }),
);
put(
  HOME + '/dev/acme/store-theme/node_modules/x/manifest.json',
  JSON.stringify({ vendor: 'no', name: 'no', version: '1.0.0' }),
);
put(HOME + '/dev/other/readme.md', 'x');

const spawns: SpawnRecord[] = [];
const calls = { tray: 0, notify: [] as string[], trash: [] as string[] };
const sessionOf = (env: Record<string, string> | undefined): string => ((env && env.HOME) || HOME) + '/.vtex/session/';

function fakeProc(args: readonly string[], opts: SpawnOptions): ChildProcess {
  const out: DataListener[] = [];
  const err: DataListener[] = [];
  const listeners: Record<'exit' | 'close' | 'error', ExitListener[]> = { exit: [], close: [], error: [] };
  let dead = false;
  let input: ((data: string) => void) | null = null;
  let inputEnded: (() => void) | null = null;
  const timers: ReturnType<typeof setInterval>[] = [];
  const emit = (code: number | null): void => {
    if (dead) return;
    dead = true;
    timers.forEach(clearInterval);
    listeners.exit.forEach((f) => f(code, null));
    listeners.close.forEach((f) => f(code, null));
  };
  const write = (t: string): void => out.forEach((f) => f(t));
  const later = (fn: () => void, ms = 5): void => {
    setTimeout(() => {
      if (!dead) fn();
    }, ms);
  };
  const proc: ChildProcess = {
    pid: Promise.resolve(1),
    stdout: { on: (_event, f) => out.push(f) },
    stderr: { on: (_event, f) => err.push(f) },
    stdin: {
      write: async (d: string) => {
        if (input) input(d);
      },
      end: async () => {
        if (inputEnded) inputEnded();
      },
    },
    on(event: 'exit' | 'close' | 'error', listener: ExitListener | ErrorListener): void {
      listeners[event].push(listener);
    },
    kill: async () => {
      later(() => emit(null), 3);
    },
  };
  const a = args.join(' '),
    sd = sessionOf(opts.env);
  spawns.push({
    args,
    cwd: opts.cwd,
    home: opts.env && opts.env.HOME,
    path: opts.env && opts.env.PATH,
    nocolor: opts.env && opts.env.NO_COLOR,
    force: opts.env && opts.env.FORCE_COLOR,
  });
  if (a === 'workspace list')
    later(() => {
      write(
        'Name         Weight  Production\n\u001b[32mmaster\u001b[39m   100  true\n\u001b[32m* danielv\u001b[39m  0  false\nfeature-checkout 0 false\nabtest 50 true\n',
      );
      emit(0);
    });
  else if (a === 'list')
    later(() => {
      write(
        'Edition Apps in acme at workspace danielv\nvtex.store  2.130.0\nvtex.admin  4.1.0\n\nInstalled Apps in acme at workspace danielv\nvtex.wish-list  1.18.2\n\nLinked Apps in acme at workspace danielv\nacme.store-theme 1.4.2\n',
      );
      emit(0);
    });
  else if (a === 'link') {
    later(() => write('info: Linking app\ninfo: App linked successfully\n'));
    timers.push(setInterval(() => write('info: Changed file\n'), 40));
  } else if (args[0] === 'release') {
    later(() => write('info: Old version: 1.4.2\n? Are you sure? (y/N) '));
    const failed = (): void => {
      write("\nerror: Command 'vtex publish --verbose' exited with error code: 1\nerror: Failed to release \n");
      inputEnded = null;
      emit(0);
    };
    const published = (d: string): void => {
      input = null;
      if (d.trim() !== 'y') return failed();
      const waits = { output: true, input: true };
      const finish = (): void => {
        if (waits.output || waits.input) return;
        write('info: Post release >  vtex publish --verbose\n');
        emit(0);
      };
      later(() => {
        write('\ninfo: Published acme.store-theme@1.5.0\n');
        waits.output = false;
        finish();
      });
      inputEnded = () => {
        waits.input = false;
        finish();
      };
    };
    inputEnded = () => emit(1);
    input = (d) => {
      if (d.trim() !== 'y') {
        input = null;
        write('\ninfo: Cancelled by user\n');
        inputEnded = () => emit(0);
        return;
      }
      const mp = opts.cwd + '/manifest.json';
      const m = readJson(mp);
      files.set(mp, JSON.stringify({ ...(typeof m === 'object' ? m : {}), version: '1.5.0' }));
      later(() => {
        write('\ninfo: Starting release...\ninfo: Pushed commit and tags >  git push && git push origin v1.5.0\n');
        write('? Are you sure that you want to release version 1.5.0 of acme.store-theme? (y/N) ');
      });
      input = published;
      inputEnded = failed;
    };
  } else if (args[0] === 'switch')
    later(() => {
      const s = readJson(sd + 'session.json');
      files.set(sd + 'session.json', JSON.stringify({ ...(typeof s === 'object' ? s : {}), account: args[1] }));
      if (args[2] === '-w') files.set(sd + 'workspace.json', JSON.stringify({ currentWorkspace: args[3] }));
      emit(0);
    });
  else if (a.startsWith('workspace use'))
    later(() => {
      files.set(sd + 'workspace.json', JSON.stringify({ currentWorkspace: args[2] }));
      emit(0);
    });
  else
    later(() => {
      write('ok\n');
      emit(0);
    });
  return proc;
}

function permissionState(): Promise<PermissionStates>;
function permissionState(name: PermissionName): Promise<PermissionState>;
async function permissionState(name?: PermissionName): Promise<PermissionStates | PermissionState> {
  return name
    ? 'granted'
    : {
        'full-access': 'granted',
        notifications: 'granted',
        'menu-bar': 'granted',
        shortcuts: 'granted',
        overlay: 'unavailable',
      };
}

const execResult = (stdout: string, code = 0): ExecResult => ({ stdout, stderr: '', code });

const desktop = fakeDesktop({
  install: { state: async () => 'installed', request: async () => 'installed' },
  permissions: {
    state: permissionState,
    request: async () => ({ 'full-access': 'granted' }),
    manage: async () => {},
  },
  window: { setOptions: async () => ({ applied: 'now', reloading: false, options: {} }), show: async () => {} },
  app: { dock: { setIcon: async () => ({ written: true }) } },
  os: {
    platform: async () => 'darwin',
    homedir: async () => HOME,
    tmpdir: () => Promise.reject(new Error('The smoke desktop has no os.tmpdir')),
  },
  fs: {
    readFile: async (p) => {
      const text = files.get(p);
      if (text === undefined) throw new Error('ENOENT: ' + p);
      return text;
    },
    writeFile: async (p, d) => {
      put(p, typeof d === 'string' ? d : Buffer.from(d).toString('utf8'));
    },
    exists: async (p) => files.has(p) || dirs.has(p),
    mkdir: async (p) => {
      let d = p;
      do {
        dirs.add(d);
      } while ((d = d.replace(/\/[^/]+$/, '')) && d !== '');
    },
    stat: () => Promise.reject(new Error('The smoke desktop has no fs.stat')),
    readdir: async (p) => {
      if (!dirs.has(p)) throw new Error('ENOENT: ' + p);
      const names = new Map<string, boolean>();
      for (const d of dirs)
        if (d.startsWith(p + '/') && !d.slice(p.length + 1).includes('/')) names.set(d.slice(p.length + 1), true);
      for (const f of files.keys())
        if (f.startsWith(p + '/') && !f.slice(p.length + 1).includes('/')) names.set(f.slice(p.length + 1), false);
      return [...names].map(([name, dir]) => ({ name, isFile: !dir, isDirectory: dir, isSymbolicLink: false }));
    },
    copyFile: async (a, b) => {
      const text = files.get(a);
      if (text === undefined) throw new Error('ENOENT: ' + a);
      put(b, text);
    },
    realpath: async (p) => p,
  },
  childProcess: {
    exec: async (cmd) => {
      if (cmd.includes('__LV_S__'))
        return execResult(
          'welcome\n__LV_S__\nPATH=/usr/local/bin:/usr/bin\nHOME=' +
            HOME +
            '\nSHELL=/bin/zsh\nFORCE_COLOR=1\n__LV_E__\n',
        );
      if (cmd.startsWith('command -v git')) return execResult('/usr/bin/git\n');
      if (cmd.startsWith('command -v')) return execResult('/usr/local/bin/vtex\n');
      if (cmd.startsWith('/usr/bin/git status')) return execResult('## main...origin/main\n');
      if (cmd.startsWith('/usr/bin/git fetch')) return execResult('');
      if (cmd.startsWith('/usr/bin/git symbolic-ref')) return execResult('origin/main\n');
      if (cmd.startsWith('/usr/bin/git branch --list')) return execResult('main\n');
      return execResult('', 1);
    },
    spawn: (cmd, args, opts) => {
      expect(cmd === '/usr/local/bin/vtex' || cmd === '/usr/bin/git', String(cmd)).toBe(true);
      return fakeProc(args, opts || {});
    },
  },
  shell: {
    showItemInFolder: async () => {},
    trashItem: async (p) => {
      calls.trash.push(p);
    },
    openPath: async () => {},
  },
  tray: {
    set: async () => {
      calls.tray++;
      return true;
    },
    remove: async () => {},
  },
  notification: {
    show: async (o) => {
      calls.notify.push(o.body);
    },
  },
  globalShortcut: { register: async () => true, unregister: async () => {}, unregisterAll: async () => {} },
});

const errors: string[] = [];
let dom: JSDOM | null = null;

afterAll(() => {
  if (dom) dom.window.close();
});

it('starts against a fake desktop, runs the main flows and updates the tray', { timeout: 60_000 }, async () => {
  if (!fs.existsSync(page)) throw new Error('No built page at ' + page + ': run npm run build first or set LV_HTML');
  const html = fs.readFileSync(page, 'utf8');
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => {
    if (!/Not implemented/.test(e.message))
      errors.push('jsdom: ' + e.message + (e.detail ? ' ' + (stackOf(e.detail) || String(e.detail)) : ''));
  });
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    url: 'https://example.test/',
    beforeParse(win: DOMWindow) {
      Object.defineProperty(win, 'innerWidth', { value: 1440, configurable: true });
      Object.defineProperty(win, 'innerHeight', { value: 900, configurable: true });
      Object.assign(win, { claude: { use: async (n: string) => (n === 'desktop' ? desktop : null) } });
      Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: async () => {} } });
      win.addEventListener('error', (e) => errors.push('window error: ' + (stackOf(e.error) || e.message)));
      win.addEventListener('unhandledrejection', (e) =>
        errors.push('rejection: ' + (stackOf(e.reason) || String(e.reason))),
      );
    },
  });
  const w = dom.window,
    d = w.document;
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const until = async <T>(fn: () => T, what: string, ms = 3000): Promise<T> => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      try {
        const v = fn();
        if (v) return v;
      } catch {}
      await sleep(15);
    }
    throw new Error('timeout: ' + what + '\n' + errors.join('\n'));
  };
  const text = (sel: string): string => d.querySelector(sel)?.textContent ?? '';
  const byText = (sel: string, t: string, root: ParentNode = d): Element | undefined =>
    [...root.querySelectorAll(sel)].find((n) => (n.textContent ?? '').trim().replace(/\s+/g, ' ').includes(t));
  const click = (n: Element | null | undefined, what: string): void => {
    expect(n, 'missing element: ' + what).toBeTruthy();
    if (!n) return;
    expect(!('disabled' in n && n.disabled), 'disabled: ' + what).toBe(true);
    n.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  };
  const typeInto = (sel: string, value: string): void => {
    const field = d.querySelector(sel);
    if (!(field instanceof w.HTMLInputElement)) throw new Error('missing input: ' + sel);
    field.value = value;
    field.dispatchEvent(new w.Event('input', { bubbles: true }));
  };

  await until(() => d.querySelector('#side .env'), 'app ready');
  await until(() => /Workspace\s*4/.test(text('#tabs')), 'workspaces loaded');
  await until(() => /Installed apps\s*1/.test(text('#tabs')), 'apps loaded');
  expect(text('#side')).toMatch(/main/);
  expect(text('#side')).toMatch(/main.*danielv.*dev/s);
  expect(text('#head')).toMatch(/Login valid/);
  const s0 = found(
    spawns.find((s) => s.args.join(' ') === 'workspace list'),
    'workspace list',
  );
  expect(s0.home).toBe(undefined === s0.home ? undefined : HOME);
  expect(s0.path).toBe('/usr/local/bin:/usr/bin');
  expect(s0.nocolor).toBe(undefined);
  expect(s0.force).toBe('0');
  expect(text('#pane')).toMatch(/Where are your VTEX apps/);
  click(byText('#pane button', 'Choose a folder'), 'choose folder');
  await until(() => byText('#over .browser button', 'dev'), 'folder list');
  click(byText('#over .browser button', 'dev'), 'dev');
  await until(() => byText('#over .browser button', 'acme'), 'acme folder');
  click(byText('#over .browser button', 'acme'), 'acme');
  await until(() => /Found 3 apps/.test(text('#over')), 'found apps');
  click(byText('#over button', 'Use this folder'), 'use folder');
  await until(() => /3 apps in ~\/dev\/acme/.test(text('#pane')), 'projects listed');
  expect(!/no\.no/.test(text('#pane')), 'node_modules skipped').toBe(true);
  expect(text('#pane')).toMatch(/acme\.reviews-api/);
  click(byText('#pane .arow', 'acme.store-theme')?.querySelector('.linkpair button'), 'link');
  await until(() => /linked ·/.test(byText('#pane .arow', 'acme.store-theme')?.textContent ?? ''), 'linking row');
  const link = found(
    spawns.find((s) => s.args[0] === 'link'),
    'link',
  );
  expect(link.cwd).toBe(HOME + '/dev/acme/store-theme');
  await until(() => /App linked successfully/.test(text('#log')), 'log streamed');
  click(byText('#pane button', 'Link all'), 'link all');
  await until(() => /Linking 3\/3/.test(text('#side')), 'sidebar count');
  expect(spawns.filter((s) => s.args[0] === 'link').length).toBe(3);
  click(byText('#pane button', 'Stop all'), 'stop all');
  await until(() => !/Linking/.test(text('#side .env')), 'all stopped');
  click(byText('#tabs button', 'Release'), 'release tab');
  await until(() => d.querySelector('#pane .apppick'), 'release app picker');
  click(d.querySelector('#pane .apppick'), 'open the app picker');
  await until(() => byText('#menu-root .mi', 'store-theme'), 'app menu');
  click(byText('#menu-root .mi', 'store-theme'), 'pick store-theme');
  await until(() => /current version 1\.4\.2/.test(text('#pane')), 'store-theme selected');
  await until(
    () => /Nothing left to commit/.test(text('#pane')) && /main/.test(text('#pane .branchbtn')),
    'git status',
  );
  await until(() => /everything is ready/.test(text('#pane .checks')), 'release checklist: ' + text('#pane .checks'));
  const cells = [...d.querySelectorAll('#pane .rgrid .cell')].map((c) => (c.textContent ?? '').trim().split(' ')[0]);
  expect(cells).toEqual([
    '1.4.3',
    '1.4.3-beta.0',
    '1.4.3-hkignore.0',
    '1.5.0',
    '1.5.0-beta.0',
    '1.5.0-hkignore.0',
    '2.0.0',
    '2.0.0-beta.0',
    '2.0.0-hkignore.0',
    '1.4.3-0',
  ]);
  click(byText('#pane .rgrid .cell', '1.5.0'), 'minor stable');
  await until(() => byText('#pane button', 'Release 1.5.0'), 'release button');
  expect(text('#pane')).toMatch(/Automatic/);
  click(byText('#pane button', 'Release 1.5.0'), 'release');
  await until(() => d.querySelector('#over .dialog.danger'), 'release modal');
  expect(d.activeElement?.textContent, 'cancel focused').toBe('Cancel');
  click(byText('#over button', 'Yes, release 1.5.0'), 'confirm release');
  await until(() => /asking you something/.test(text('#composer')), 'prompt detected');
  expect(
    JSON.stringify(
      found(
        spawns.find((s) => s.args[0] === 'release'),
        'release',
      ).args,
    ),
  ).toBe(JSON.stringify(['release', 'minor', 'stable']));
  click(byText('#composer button', 'Yes'), 'answer yes');
  await until(
    () => /want to release version 1\.5\.0/.test(text('#log')),
    'the publish of the post-release script asks',
  );
  await until(() => /asking you something/.test(text('#composer')), 'second prompt detected');
  click(byText('#composer button', 'Yes'), 'answer yes to the publish');
  await until(() => /Post release/.test(text('#log')), 'the release ended by itself');
  expect(text('#log')).not.toMatch(/Failed to release/);
  await until(() => /current version 1\.5\.0/.test(text('#pane')), 'version bumped');
  await until(() => /1\.5\.0 was published/.test(text('#pane')), 'auto publish noted');
  expect(!spawns.some((s) => s.args[0] === 'deploy'), 'no deploy yet').toBe(true);
  click(byText('#pane button', 'Deploy 1.5.0'), 'deploy button');
  await until(() => /Deploy store-theme 1\.5\.0\?/.test(text('#over')), 'deploy modal');
  expect(d.activeElement?.textContent).toBe('Cancel');
  click(byText('#over button', 'Cancel'), 'cancel deploy');
  await sleep(40);
  expect(!spawns.some((s) => s.args[0] === 'deploy'), 'cancel does not deploy').toBe(true);
  click(byText('#pane button', 'Deploy 1.5.0'), 'deploy button again');
  await until(() => byText('#over button', 'Yes, deploy 1.5.0'), 'deploy modal 2');
  click(byText('#over button', 'Yes, deploy 1.5.0'), 'confirm deploy');
  await until(() => /is the stable version/.test(text('#pane')), 'deployed');
  expect(
    JSON.stringify(
      found(
        spawns.find((s) => s.args[0] === 'deploy'),
        'deploy',
      ).args,
    ),
  ).toBe(JSON.stringify(['deploy', '--yes']));
  click(byText('#pane button', 'Undo deploy'), 'undo');
  await until(() => byText('#over button', 'Yes, undo deploy'), 'undo modal');
  click(byText('#over button', 'Yes, undo deploy'), 'confirm undo');
  await until(() => /Deploy undone/.test(text('#pane')), 'undone');
  expect(
    JSON.stringify(
      found(
        spawns.find((s) => s.args[0] === 'deprecate'),
        'deprecate',
      ).args,
    ),
  ).toBe(JSON.stringify(['deprecate', 'acme.store-theme@1.5.0', '--yes']));
  click(d.querySelector('#pane .apppick'), 'open the app picker');
  await until(() => byText('#menu-root .mi', 'reviews-api'), 'app menu');
  click(byText('#menu-root .mi', 'reviews-api'), 'pick beta app');
  await until(() => /is a test version/.test(text('#pane')), 'beta no deploy');
  expect(text('#pane')).toMatch(/By hand/);
  click(byText('#tabs button', 'Workspace'), 'ws tab');
  await until(() => /Danger zone/.test(text('#pane')), 'workspace tab');
  expect(text('#pane')).toMatch(/abtest.*prod.*50% of traffic/s);
  expect(text('#pane')).toMatch(/master.*live/s);
  click(byText('#tabs button', 'Installed apps'), 'apps tab');
  await until(() => /vtex\.wish-list/.test(text('#pane')), 'apps tab');
  click(byText('#tabs button', 'Tools'), 'tools tab');
  await until(() => /A\/B testing/.test(text('#pane')), 'tools tab');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
  await until(() => d.querySelector('#palette-root .palette'), 'palette');
  expect(
    !/deploy/i.test(text('#palette-root .list').replace(/Deploy is only in the Release tab/, '')),
    'palette has no deploy',
  ).toBe(true);
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  click(byText('#side button', 'New environment'), 'new env');
  await until(() => d.querySelector('#over input.t'), 'new env modal');
  typeInto('#over input.t', 'Checkout 2');
  typeInto('#over input.mono', 'feature-checkout');
  click(byText('#over button', 'Create environment'), 'create env');
  const envHome = HOME + '/.lazyvtex/envs/checkout-2';
  await until(
    () => spawns.some((s) => s.home === envHome && s.args.join(' ') === 'workspace use feature-checkout'),
    'env command with own HOME',
  );
  expect(files.has(envHome + '/.vtex/session/tokens.json'), 'login copied').toBe(true);
  await until(
    () => /feature-checkout/.test(byText('#side .env', 'Checkout 2')?.textContent ?? ''),
    'env workspace shown',
  );
  expect(readJson(HOME + '/.vtex/session/workspace.json'), 'terminal session untouched').toHaveProperty(
    'currentWorkspace',
    'danielv',
  );
  await until(
    () => spawns.some((s) => s.home === envHome && s.args.join(' ') === 'workspace list'),
    'env refresh with own HOME',
  );
  await until(() => envCount(readJson(HOME + '/.lazyvtex/config.json')) === 2, 'config saved');
  expect(calls.tray > 0, 'tray updated').toBe(true);
  await sleep(100);
  expect(errors, 'no runtime errors').toEqual([]);
  console.log('smoke ok ·', spawns.length, 'commands spawned · tray updates', calls.tray);
});
