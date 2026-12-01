import { agentsExec } from './agents';
import { HOME, fsBridge, seedFiles } from './fs';
import { gitExec } from './git';
import { ghExec, secretsBridge } from './hosts';
import { httpExec } from './http';
import { fakeProc } from './processes';
import { fakePty, nativeTerminal } from './terminal';
import type { DesktopBridge, ExecOptions, ExecResult, Grants } from './types';

seedFiles();

const grant: Grants = {
  'full-access': 'granted',
  notifications: 'granted',
  'menu-bar': 'granted',
  shortcuts: 'granted',
  overlay: 'unavailable',
};

const claudeHistory = (cmd: string): ExecResult => {
  const dir = (cmd.match(/\/\.claude\/projects\/([^'\s]+)/) || [])[1] || '';
  (window.__histReads ||= []).push(dir);
  const list = (window.__claudeHist || {})[dir] || [];
  return {
    stdout: list
      .map(
        (i) =>
          '@@\t' +
          i.id +
          '\t' +
          Math.round(i.at / 1000) +
          '\n"type":"ai-title","aiTitle":' +
          JSON.stringify(i.title) +
          '\n',
      )
      .join(''),
    stderr: '',
    code: 0,
  };
};

const exec = async (cmd: string, o?: ExecOptions): Promise<ExecResult> => {
  const http = httpExec(cmd, o);
  if (http) return http;
  if (cmd.startsWith('/usr/bin/open ')) {
    (window.__opened ||= []).push(cmd);
    return { stdout: '', stderr: '', code: 0 };
  }
  const agents = agentsExec(cmd);
  if (agents) return agents;
  if (cmd.includes('/.claude/projects/')) return claudeHistory(cmd);
  const gh = ghExec(cmd, o);
  if (gh) return gh;
  const git = gitExec(cmd, o);
  if (git) return git;
  if (cmd.includes('__LV_S__'))
    return {
      stdout: '__LV_S__\nPATH=/usr/local/bin:/usr/bin\nHOME=' + HOME + '\nPWD=/somewhere/else\nOLDPWD=/old\n__LV_E__\n',
      stderr: '',
      code: 0,
    };
  if (cmd.startsWith('command -v git')) return { stdout: '/usr/bin/git\n', stderr: '', code: 0 };
  if (cmd.startsWith('command -v')) return { stdout: '/usr/local/bin/vtex\n', stderr: '', code: 0 };
  if (cmd.startsWith('git status')) return { stdout: '## main...origin/main\n', stderr: '', code: 0 };
  return { stdout: '', stderr: '', code: 1 };
};

const desktop: DesktopBridge = {
  install: { state: async () => 'installed', request: async () => 'installed' },
  permissions: { state: async (n) => (n ? grant[n] : grant), request: async () => grant, manage: async () => {} },
  window: { setOptions: async () => ({ applied: 'now', reloading: false, options: {} }), show: async () => {} },
  app: { dock: { setIcon: async () => ({ written: true }) } },
  os: { platform: async () => 'darwin', homedir: async () => HOME, tmpdir: async () => '/var/folders/zz/T' },
  pty: { spawn: (file, args, opts) => fakePty(file, args, opts || {}) },
  fs: fsBridge,
  childProcess: {
    exec,
    spawn: (cmd, args, opts) => {
      (window.__argv ||= []).push(args.slice());
      (window.__where ||= []).push({
        cmd: args.join(' '),
        cwd: opts && opts.cwd,
        pwd: opts && opts.env && opts.env.PWD,
        oldpwd: opts && opts.env && opts.env.OLDPWD,
        force: opts && opts.env && opts.env.FORCE_COLOR,
        nocolor: opts && opts.env && opts.env.NO_COLOR,
      });
      return fakeProc(args, opts || {});
    },
  },
  shell: {
    showItemInFolder: async () => {},
    trashItem: async (path) => {
      (window.__trashed ||= []).push(path);
    },
    openPath: async () => {},
  },
  tray: { set: async () => true, remove: async () => {} },
  notification: { show: async () => {} },
  globalShortcut: { register: async () => true, unregister: async () => {}, unregisterAll: async () => {} },
};

if (window.__NATIVE) {
  desktop.native = true;
  delete desktop.pty;
  desktop.terminal = nativeTerminal();
  desktop.secrets = secretsBridge();
}

window.claude = {
  use: async (n) =>
    n === 'desktop'
      ? window.__NO_DESKTOP
        ? { install: { state: async () => 'available', request: async () => 'installed' } }
        : desktop
      : null,
};
