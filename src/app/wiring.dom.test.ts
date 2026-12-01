import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as editor from '../features/editor/index.js';
import * as environments from '../features/environments/index.js';
import { removeEnv } from '../features/environments/service.js';
import * as git from '../features/git/index.js';
import * as output from '../features/output/index.js';
import * as pullRequests from '../features/pull-requests/index.js';
import type { ChildProcess, TrayOptions } from '../platform/desktop.js';
import { setDesktop } from '../platform/desktop.js';
import { fakeDesktop } from '../platform/fake-desktop.js';
import { host, runtimeOf } from '../platform/host.js';
import { toast } from '../ui/toast.js';
import { startJob } from './actions.js';
import { emitJobEnd } from './events.js';
import { renderMenu } from './menu.js';
import { renderModal } from './modal.js';
import { branchChip, gitInfo, gitSlot, loadSession, openFile, openNewEnv } from './providers.js';
import { render, setRender } from './scheduler.js';
import { renderMenu as shellMenu } from './shell/menu.js';
import { renderModal as shellModals } from './shell/modals.js';
import { render as shellRender } from './shell/render.js';
import type { EditorTab, Env, Job, JobRefresh, TerminalBackend, TerminalSession } from './state.js';
import { S, rt, tx } from './state.js';
import { wire } from './wiring.js';

const env: Env = { id: 'qa', name: 'QA', color: '#c7eeff', home: '/u/.lazyvtex/envs/qa', folder: null };
const next: Env = { id: 'main', name: 'Main', color: '#a78bfa', home: null, folder: null };
const WATCHED = ['session', 'workspaces', 'wsLoading', 'apps', 'appsLoading', 'stale', 'projects', 'git', 'relc'];

let log: string[] = [];
const watch = (target: object, keys: readonly string[], prefix = ''): void => {
  for (const key of keys) {
    let value: unknown = Reflect.get(target, key);
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      get: () => value,
      set: (v: unknown) => {
        log.push(prefix + key + '=' + JSON.stringify(v));
        value = v;
      },
    });
  }
};
const watchRuntime = (e: Env): void => {
  const r = rt(e);
  const entry = { at: 5, loading: false };
  r.gx = { st: { k: entry }, diff: {}, log: {}, show: {}, rel: {}, files: {} };
  watch(entry, ['at'], 'gx.st.');
  watch(r, WATCHED);
};
const ended = (refresh: JobRefresh): Job => {
  const job = output.startJob(env, { args: ['whoami'], refresh, quiet: true });
  log = [];
  return job;
};
const ALL: JobRefresh = { ws: true, apps: true, projects: true, git: true };
const backend = (name: string): TerminalBackend => {
  const no = (): never => {
    throw new Error('not in this test');
  };
  return {
    open: no,
    start: no,
    fit: no,
    focus: no,
    paste: no,
    notice: no,
    tail: no,
    kill: () => {
      log.push(name + ' kill');
    },
    dispose: () => {
      log.push(name + ' dispose');
    },
  };
};
const session = (id: string): TerminalSession => ({
  id,
  envId: env.id,
  kind: 'shell',
  resume: false,
  resumeId: null,
  claudeId: null,
  title: '',
  cwd: '/u',
  name: 'u',
  state: 'idle',
  exited: false,
  code: null,
  pty: null,
  opened: false,
  started: false,
  lastData: 0,
  lastKey: 0,
  burst: 0,
  tray: [],
  n: 0,
  cols: 80,
  rows: 24,
  host: document.createElement('div'),
  t: backend(id),
});

type Listener = (...args: never[]) => void;
let closers: ((code: number) => void)[] = [];
let trays: TrayOptions[] = [];
const proc = (args: readonly string[]): ChildProcess => {
  const on = new Map<string, Listener[]>();
  closers.push((code) => {
    for (const listener of on.get('close') ?? []) Reflect.apply(listener, undefined, [code, null]);
  });
  return {
    pid: Promise.resolve(1),
    stdout: { on: () => undefined },
    stderr: { on: () => undefined },
    stdin: { write: () => undefined, end: () => undefined },
    on: (event: string, listener: Listener) => {
      on.set(event, [...(on.get(event) ?? []), listener]);
    },
    kill: (signal) => {
      log.push('kill ' + args.join(' ') + ' ' + (signal ?? ''));
    },
  };
};

beforeAll(() => wire());
beforeEach(() => {
  log = [];
  closers = [];
  trays = [];
  S.home = '/u';
  S.sep = '/';
  S.vtex = '/usr/local/bin/vtex';
  S.vtexError = null;
  S.rt = {};
  S.config.envs = [env, next];
  S.config.selected = env.id;
  S.can.tray = false;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  setDesktop(
    fakeDesktop({
      fs: {
        ...fakeDesktop().fs,
        mkdir: async () => undefined,
        writeFile: async () => undefined,
      },
      shell: {
        trashItem: async (path) => {
          log.push('trash ' + path);
        },
        openPath: async () => undefined,
        showItemInFolder: async () => undefined,
      },
      tray: {
        set: async (options) => {
          trays.push(options);
        },
      },
      childProcess: {
        exec: () => Promise.reject(new Error('no exec here')),
        spawn: (_command, args) => proc(args),
      },
    }),
  );
});
afterEach(() => {
  setDesktop(null);
  vi.restoreAllMocks();
});

const openTab = (path: string): EditorTab => ({
  id: path,
  env,
  root: '/w/theme',
  path,
  full: '/w/theme/' + path,
  kind: 'text',
  image: null,
  card: null,
  view: 'source',
  zoom: 'fit',
  preview: false,
  doc: {
    text: () => '',
    load: () => undefined,
    dirty: () => false,
    markSaved: () => undefined,
    language: () => ({ id: 'json', name: 'JSON' }),
    setLanguage: () => undefined,
    lineEnding: () => 'LF',
    indentation: () => 'Spaces: 2',
    dispose: () => log.push(path + ' dispose'),
  },
  disk: '',
  conflict: null,
  deleted: false,
});

describe('wire', () => {
  it('registers the shell and the features behind every kernel seam', () => {
    setRender(shellRender);
    expect(host()).toBe(S);
    expect(runtimeOf(env)).toBe(rt(env));
    toast('Saved');
    expect(S.toast).toStrictEqual({ text: 'Saved', err: false });
    expect(render).toBe(shellRender);
    expect(renderModal).toBe(shellModals);
    expect(renderMenu).toBe(shellMenu);
    expect(startJob).toBe(output.startJob);
    expect(loadSession).toBe(environments.loadSession);
    expect(openNewEnv).toBe(environments.openNewEnv);
    expect(gitInfo).toBe(git.gitInfo);
    expect(branchChip).toBe(git.branchChip);
    expect(openFile).toBe(editor.openFile);
  });
  it('fills the slot of the git views with the pull request block', () => {
    expect(gitSlot).toBe(pullRequests.pullRequestBlock);
  });
});

describe('the job-end listeners', () => {
  beforeEach(() => setRender(() => {}));
  it('run in the order endJob always used: workspaces, apps, projects, then git', () => {
    const job = ended(ALL);
    watchRuntime(env);
    emitJobEnd(env, job, true);
    expect(log).toStrictEqual([
      'workspaces=null',
      'wsLoading=false',
      'apps=null',
      'appsLoading=false',
      'projects=null',
      'git={}',
      'relc={}',
      'gx.st.at=0',
    ]);
  });
  it('only mark the workspaces and apps stale when the environment is not the selected one', () => {
    const job = ended(ALL);
    watchRuntime(env);
    emitJobEnd(env, job, false);
    expect(log).toStrictEqual(['stale=true', 'projects=null', 'git={}', 'relc={}', 'gx.st.at=0']);
  });
  it('touch only what the job asked to refresh', () => {
    const apps = ended({ apps: true });
    watchRuntime(env);
    emitJobEnd(env, apps, true);
    expect(log).toStrictEqual(['apps=null', 'appsLoading=false']);
    log = [];
    emitJobEnd(env, ended({}), true);
    emitJobEnd(env, ended({}), false);
    expect(log).toStrictEqual([]);
  });
  it('run after a real job ends and its session is read again, and the tray follows', async () => {
    S.can.tray = true;
    const job = output.startJob(env, { args: ['workspace', 'use', 'dev'], refresh: ALL });
    watchRuntime(env);
    log = [];
    const close = closers.at(-1);
    if (!close) throw new Error('Nothing was spawned');
    close(0);
    expect(job.state).toBe('done');
    expect(log).toStrictEqual([]);
    await vi.waitFor(() => expect(log.at(-1)).toBe('gx.st.at=0'));
    expect(log).toStrictEqual([
      'session={"account":null,"login":null,"lastAccount":null,"token":null,"workspace":null}',
      'workspaces=null',
      'wsLoading=false',
      'apps=null',
      'appsLoading=false',
      'projects=null',
      'git={}',
      'relc={}',
      'gx.st.at=0',
    ]);
    await vi.waitFor(() => expect(trays).toHaveLength(1));
    expect(trays[0]?.toolTip).toBe('Nothing is linking');
    expect(trays[0]?.menu.map((m) => m.label)).toStrictEqual([
      '○ QA · not logged in',
      '○ Main · not logged in',
      undefined,
      'Show LazyVtex',
    ]);
  });
});

describe('the pull request of an app after a job', () => {
  const entries = (): Record<string, { at: number; loading: boolean }> => {
    const pr = { 'a\nmain': { at: 7, loading: false }, 'b\nmain': { at: 9, loading: false } };
    rt(env).pr = { remote: { a: { at: 3, loading: false } }, pr, open: {} };
    return pr;
  };
  const gitJob = (args: readonly string[]): Job =>
    output.startJob(env, { program: 'git', kind: 'git', args, refresh: { git: true }, quiet: true });
  it('is read again right after a push ends, and only then', () => {
    const pr = entries();
    emitJobEnd(env, gitJob(['fetch', '--tags', '--prune']), true);
    expect(Object.values(pr).map((e) => e.at)).toEqual([7, 9]);
    emitJobEnd(env, ended({ git: true }), true);
    expect(Object.values(pr).map((e) => e.at)).toEqual([7, 9]);
    emitJobEnd(env, gitJob(['push', '-u', 'origin', 'feature/zoom']), true);
    expect(Object.values(pr).map((e) => e.at)).toEqual([0, 0]);
    expect(rt(env).pr?.remote.a?.at).toBe(3);
  });
  it('leaves the pull requests of another environment alone', () => {
    const pr = entries();
    emitJobEnd(next, gitJob(['push']), true);
    expect(Object.values(pr).map((e) => e.at)).toEqual([7, 9]);
  });
});

describe('removing an environment', () => {
  beforeEach(() => setRender(() => {}));
  it('stops its commands, then closes its terminals, the quick terminal and its open files, then forgets it', async () => {
    const job = output.startJob(env, { args: ['link'], kind: 'link', quiet: true });
    const x = tx(env);
    x.sessions = [session('t1'), session('t2')];
    x.quick = session('quick');
    rt(env).editor = { tabs: [openTab('manifest.json')], active: 'manifest.json' };
    log = [];
    await removeEnv(env);
    expect(log).toStrictEqual([
      'kill link SIGINT',
      't1 kill',
      't1 dispose',
      't2 kill',
      't2 dispose',
      'quick kill',
      'quick dispose',
      'manifest.json dispose',
      'trash /u/.lazyvtex/envs/qa',
    ]);
    expect(job.stopRequested).toBe(true);
    expect(x.sessions).toStrictEqual([]);
    expect(x.quick).toBe(null);
    expect(S.config.envs).toStrictEqual([next]);
    expect(S.config.selected).toBe('main');
  });
});
