import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env, TerminalBackend, TerminalImage, TerminalSession } from '../../../app/state.js';
import { setMenuRenderer } from '../../../app/menu.js';
import { S, rt, tx } from '../../../app/state.js';
import { setDesktop } from '../../../platform/desktop.js';
import { fakeDesktop } from '../../../platform/fake-desktop.js';
import { bindHost } from '../../../platform/host.js';
import { el } from '../../../ui/dom.js';
import { closeSession } from '../sessions.js';
import { imageModal } from './images.js';
import { quickView } from './quick.js';
import { terminalView } from './terminal.js';

const env: Env = { id: 'qa', name: 'QA', color: '#c7eeff', home: null, folder: '/Users/test/work' };
const backend = (): TerminalBackend => ({
  open: vi.fn(),
  start: vi.fn(),
  fit: vi.fn(),
  focus: vi.fn(),
  paste: vi.fn(),
  notice: vi.fn(),
  tail: vi.fn(() => Promise.resolve([])),
  kill: vi.fn(),
  dispose: vi.fn(),
});
let seq = 0;
const session = (o: Partial<TerminalSession>): TerminalSession => ({
  id: 't' + ++seq,
  envId: env.id,
  kind: 'shell',
  resume: false,
  resumeId: null,
  claudeId: null,
  title: '',
  cwd: '/Users/test/work/checkout-ui',
  name: 'checkout-ui',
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
  host: el('div', { class: 'xhost' }),
  t: backend(),
  ...o,
});
const image = (id: string, o: Partial<TerminalImage> = {}): TerminalImage => ({
  id,
  n: 1,
  name: 'shot.png',
  path: '/tmp/lazyvtex-images/shot.png',
  url: 'data:image/png;base64,',
  bytes: 2048,
  w: 0,
  h: 0,
  at: new Date(2026, 0, 2, 9, 5).getTime(),
  from: 'you',
  sid: 't0',
  sname: 'checkout-ui',
  ...o,
});
const find = (sel: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(sel);
  if (!node) throw new Error('Nothing matches ' + sel);
  return node;
};
const labels = (sel: string): string[] => [...document.querySelectorAll(sel)].map((n) => n.textContent ?? '');

beforeEach(() => {
  document.body.replaceChildren(
    ...['thead', 'tmount', 'ttray', 'tstatus', 'timgs', 'quick-root'].map((id) => el('div', { id })),
  );
  S.home = '/Users/test';
  S.platform = 'darwin';
  S.sep = '/';
  S.config.envs = [env];
  S.config.selected = env.id;
  S.rt = {};
  S.quickOpen = false;
  S.modal = null;
  bindHost(S, rt);
  setDesktop(null);
  vi.stubGlobal('requestAnimationFrame', () => 0);
});
afterEach(() => {
  setDesktop(null);
  vi.unstubAllGlobals();
});

describe('terminalView', () => {
  it('says the app is too old when there is no terminal to open', () => {
    terminalView(env);
    expect(find('#tmount').textContent).toContain('The terminal needs a newer Claude desktop app');
    expect(document.querySelector('#thead button[aria-label="New session"]')).toBe(null);
    expect(find('#tstatus').style.display).toBe('none');
    expect(find('#ttray').style.display).toBe('none');
    expect(find('#timgs').style.display).toBe('none');
  });
  it('offers Claude Code and a shell when the desktop app has a terminal', () => {
    setDesktop(
      fakeDesktop({
        pty: {
          spawn: () => {
            throw new Error('no pty in tests');
          },
        },
      }),
    );
    vi.stubGlobal('Terminal', class {});
    terminalView(env);
    expect(labels('#tmount .tempty button')).toEqual(['Start Claude Code', 'Open a shell']);
    expect(find('#tmount .tempty').textContent).toContain('A real terminal in ~/work, using the VTEX login of QA.');
    expect(document.querySelector('#thead button[aria-label="New session"]')).not.toBe(null);
    expect(find('#thead .imgbtn').getAttribute('aria-pressed')).toBe('false');
    expect(find('#thead .stabs').getAttribute('role')).toBe('tablist');
  });
  it('offers the folders of the groups the environment is in when starting a session', () => {
    setDesktop(
      fakeDesktop({
        pty: {
          spawn: () => {
            throw new Error('no pty in tests');
          },
        },
      }),
    );
    vi.stubGlobal('Terminal', class {});
    setMenuRenderer(() => {});
    S.config.groups = [{ id: 'globex', name: 'Globex', folder: '/Users/test/globex' }];
    S.config.envs = [{ ...env, group: 'globex' }];
    terminalView(S.config.envs[0] ?? env);
    find('#thead button[aria-label="New session"]').click();
    const caps = (S.menu && 'items' in S.menu ? S.menu.items : []).flatMap((it) =>
      it && it.cap ? [String(it.cap)] : [],
    );
    expect(caps).toEqual(['In the whole folder · work', 'In the folder of Globex · ~/globex']);
    S.menu = null;
    S.config.groups = [];
  });
  it('shows the active session, opens and starts it once, with its status bar and the images in its prompt', () => {
    const s = session({ kind: 'claude', state: 'working', tray: ['i1'] });
    const x = tx(env);
    x.sessions.push(s);
    x.active = s.id;
    x.images.push(image('i1'));
    rt(env).session = { account: 'acme', workspace: 'master' };
    terminalView(env);
    terminalView(env);
    expect(document.querySelectorAll('#thead .stab')).toHaveLength(1);
    const tab = find('#thead .stab.on');
    expect(tab.querySelector('.nm')?.textContent).toBe('checkout-ui');
    expect(tab.textContent).toContain('Working');
    expect(tab.querySelector('button[aria-label="Close the session in checkout-ui"]')).not.toBe(null);
    expect(find('#tmount').firstChild).toBe(s.host);
    expect(s.t.open).toHaveBeenCalledTimes(1);
    expect(s.t.open).toHaveBeenCalledWith(s.host);
    expect(s.t.start).toHaveBeenCalledTimes(1);
    expect(s.opened && s.started).toBe(true);
    const status = find('#tstatus');
    expect(status.style.display).toBe('');
    expect(status.textContent).toContain('~/work/checkout-ui');
    expect(status.textContent).toContain('VTEX session');
    expect(status.textContent).toContain('acme / master');
    expect(find('#tsize').textContent).toBe('80 × 24');
    const tray = find('#ttray');
    expect(tray.style.display).toBe('');
    expect(tray.textContent).toContain('In this prompt');
    expect(tray.textContent).toContain('1 image, pasted with ⌘V');
    expect(find('#ttray .titem').getAttribute('aria-label')).toBe('Open shot.png');
    expect(find('#ttray .titem').textContent).toContain('Image #1');
    expect(find('#thead .imgbtn .n').textContent).toBe('1');
  });
  it('names a shell tab after its folder and marks a session that ended', () => {
    const shell = session({});
    const ended = session({ kind: 'claude', name: 'store-theme', exited: true });
    tx(env).sessions.push(shell, ended);
    tx(env).active = shell.id;
    terminalView(env);
    expect(labels('#thead .stab .nm')).toEqual(['shell · checkout-ui', 'store-theme']);
    expect(document.querySelectorAll('#thead .stab')[1]?.textContent).toContain('Ended');
    expect(document.querySelectorAll('#thead .stab .x')).toHaveLength(1);
  });
  it('lists the images of the environment when asked', () => {
    const s = session({});
    const x = tx(env);
    x.sessions.push(s);
    x.active = s.id;
    x.images.push(image('i1'), image('i2', { name: 'chart.png', from: 'claude', n: 0 }));
    x.selImage = 'i1';
    x.showImages = true;
    terminalView(env);
    expect(find('#timgs').style.display).toBe('');
    expect(find('#timgs .ipreview').getAttribute('aria-label')).toBe('Open shot.png large');
    expect(find('#timgs').textContent).toContain('2 in this environment');
    expect(labels('#timgs .caps')).toEqual(['Images', 'You pasted', 'From Claude']);
    expect(labels('#timgs .btn')).toEqual(['Open', 'Send again', 'Copy path']);
    expect(document.querySelectorAll('#timgs .irow')).toHaveLength(2);
    expect(find('#timgs .irow.on').textContent).toContain('Image #1 · shot.png');
  });
});

describe('closeSession', () => {
  it('stops the session and makes the last one left active', () => {
    const a = session({}),
      b = session({ kind: 'claude' });
    const x = tx(env);
    x.sessions.push(a, b);
    x.active = b.id;
    closeSession(env, b);
    expect(b.t.kill).toHaveBeenCalledTimes(1);
    expect(b.t.dispose).toHaveBeenCalledTimes(1);
    expect(b.exited).toBe(true);
    expect(x.sessions).toEqual([a]);
    expect(x.active).toBe(a.id);
    closeSession(env, a);
    expect(x.active).toBe(null);
  });
  it('keeps the active session when another one closes', () => {
    const a = session({}),
      b = session({});
    tx(env).sessions.push(a, b);
    tx(env).active = b.id;
    closeSession(env, a);
    expect(tx(env).active).toBe(b.id);
  });
});

describe('imageModal', () => {
  it('shows one image of the environment with its navigation and zoom', () => {
    tx(env).images.push(image('i1'), image('i2', { name: 'chart.png', from: 'claude', n: 0 }));
    document.body.append(imageModal({ env, id: 'i1', zoom: 'fit' }));
    const dialog = find('.dialog.wide.viewer');
    expect(dialog.getAttribute('aria-label')).toBe('shot.png');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(find('.viewer .ehead .caps').textContent).toBe('Image 1 of 2');
    expect(dialog.querySelector('button[aria-label="Previous image"]')).not.toBe(null);
    expect(dialog.querySelector('button[aria-label="Next image"]')).not.toBe(null);
    expect(find('.vzoom .pct').textContent).toBe('Fit');
    expect(find('.vzoom .txt.on').textContent).toBe('Fit');
    expect(document.querySelectorAll('.vfilm .film')).toHaveLength(2);
    expect(find('.vfilm .film.on').textContent).toContain('Image #1 · shot.png');
  });
  it('shows the zoom in percent and no navigation for a single image', () => {
    tx(env).images.push(image('i1'));
    document.body.append(imageModal({ env, id: 'i1', zoom: 1 }));
    expect(find('.vzoom .pct').textContent).toBe('100%');
    expect(find('.vzoom .txt.on').textContent).toBe('100%');
    expect(document.querySelector('button[aria-label="Next image"]')).toBe(null);
  });
  it('says when the image is gone', () => {
    document.body.append(imageModal({ env, id: 'missing', zoom: 'fit' }));
    expect(find('.dialog h2').textContent).toBe('That image is gone');
    expect(labels('.dialog .actions button')).toEqual(['Close']);
  });
});

describe('quickView', () => {
  it('shows the quick terminal while it is open and starts its shell once', () => {
    const q = session({ quick: true });
    tx(env).quick = q;
    S.quickOpen = true;
    quickView(env);
    quickView(env);
    const panel = find('#quick-root .qterm');
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-label')).toBe('Quick terminal');
    expect(find('.qterm .qhead').textContent).toContain('Quick terminal');
    expect(find('.qterm .qhead').textContent).toContain('QA');
    expect(find('.qterm .qhead kbd').textContent).toBe('⌘T');
    expect(panel.querySelector('button[aria-label="Restart the quick terminal"]')).not.toBe(null);
    expect(panel.querySelector('button[aria-label="Hide the quick terminal"]')).not.toBe(null);
    expect(find('.qterm .qbody').firstChild).toBe(q.host);
    expect(q.t.start).toHaveBeenCalledTimes(1);
    S.quickOpen = false;
    quickView(env);
    expect(find('#quick-root').childNodes).toHaveLength(0);
  });
});
