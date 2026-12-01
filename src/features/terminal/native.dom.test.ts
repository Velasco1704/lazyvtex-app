import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env, TerminalBackend, TerminalSession } from '../../app/state.js';
import { S, rt, tx } from '../../app/state.js';
import type { NativeTerminal, OccluderRect, TerminalRect } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { bindHost } from '../../platform/host.js';
import { el } from '../../ui/dom.js';
import { nativeFrame } from './native.js';
import { watchTerminalSize } from './ui/terminal.js';

const env: Env = { id: 'qa', name: 'QA', color: '#c7eeff', home: null, folder: '/Users/test/work' };
const occluders: (readonly OccluderRect[])[] = [];
const rect = (x: number, y: number, w: number, h: number): DOMRect => ({
  x,
  y,
  left: x,
  top: y,
  width: w,
  height: h,
  right: x + w,
  bottom: y + h,
  toJSON: () => ({ x, y, w, h }),
});
const placed = <T extends Element>(node: T, r: DOMRect): T => {
  node.getBoundingClientRect = (): DOMRect => r;
  return node;
};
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
const nativeTerminal = (id: string, rects: TerminalRect[]): NativeTerminal => ({
  id,
  ready: Promise.resolve(null),
  on: vi.fn(),
  setRect: (r) => {
    rects.push(r);
    return Promise.resolve();
  },
  show: vi.fn(() => Promise.resolve()),
  hide: vi.fn(() => Promise.resolve()),
  focus: vi.fn(() => Promise.resolve()),
  blur: vi.fn(() => Promise.resolve()),
  text: vi.fn(() => Promise.resolve()),
  paste: vi.fn(() => Promise.resolve()),
  pressReturn: vi.fn(() => Promise.resolve()),
  readText: vi.fn(() => Promise.resolve('')),
  close: vi.fn(() => Promise.resolve()),
});
const session = (host: HTMLDivElement, native: NativeTerminal): TerminalSession => ({
  id: 't1',
  envId: env.id,
  kind: 'shell',
  resume: false,
  resumeId: null,
  claudeId: null,
  title: '',
  cwd: '/Users/test/work',
  name: 'work',
  state: 'idle',
  exited: false,
  code: null,
  pty: null,
  opened: true,
  started: true,
  lastData: 0,
  lastKey: 0,
  burst: 0,
  tray: [],
  n: 1,
  cols: 80,
  rows: 24,
  host,
  t: backend(),
  native,
});

beforeEach(() => {
  occluders.length = 0;
  document.body.replaceChildren(
    ...['over', 'palette-root', 'menu-root', 'toast-root', 'quick-root'].map((id) => el('div', { id })),
  );
  S.config.envs = [env];
  S.config.selected = env.id;
  S.rt = {};
  bindHost(S, rt);
  setDesktop(
    fakeDesktop({
      native: true,
      terminal: {
        create: () => {
          throw new Error('no native terminal is created in this test');
        },
        setOccluders: (rects) => {
          occluders.push(rects);
          return Promise.resolve();
        },
      },
    }),
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
});
afterEach(() => {
  setDesktop(null);
  vi.unstubAllGlobals();
});

const settled = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
const root = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error('No #' + id);
  return found;
};

describe('nativeFrame', () => {
  it('tells the native terminals what covers them: dialogs, the palette, menus, toasts and tooltips', () => {
    root('over').append(placed(el('div', { class: 'modal' }), rect(100, 80, 400, 300)));
    root('palette-root').append(placed(el('div', { class: 'palette' }), rect(200, 40, 500, 360)));
    root('menu-root').append(placed(el('div', { class: 'menu' }), rect(30, 60, 180, 120)));
    root('toast-root').append(
      placed(el('div', { class: 'toast' }), rect(900, 700, 280, 44)),
      placed(el('div', { class: 'toast' }), rect(0, 0, 0, 0)),
    );
    document.body.append(placed(el('div', { class: 'tip' }), rect(12, 14, 90, 24)));
    nativeFrame();
    expect(occluders).toStrictEqual([
      [
        { x: 100, y: 80, w: 400, h: 300 },
        { x: 200, y: 40, w: 500, h: 360 },
        { x: 30, y: 60, w: 180, h: 120 },
        { x: 900, y: 700, w: 280, h: 44 },
        { x: 12, y: 14, w: 90, h: 24 },
      ],
    ]);
  });
  it('moves a native terminal only when its rounded rectangle changes', async () => {
    const rects: TerminalRect[] = [];
    const host = el('div', { class: 'xhost' });
    document.body.append(host);
    tx(env).sessions = [session(host, nativeTerminal('n1', rects))];
    for (const left of [10.4, 10.6, 10.9, 11.2]) {
      placed(host, rect(left, 50.2, 640.5, 400.4));
      nativeFrame();
      await settled();
    }
    expect(rects).toStrictEqual([
      { x: 10.4, y: 50.2, w: 640.5, h: 400.4 },
      { x: 10.6, y: 50.2, w: 640.5, h: 400.4 },
    ]);
  });
  it('sends only the newest rectangle while a move is still on its way', async () => {
    const rects: TerminalRect[] = [];
    const arrived: (() => void)[] = [];
    const native = nativeTerminal('n1', rects);
    native.setRect = (r) => {
      rects.push(r);
      return new Promise<void>((done) => arrived.push(done));
    };
    const host = el('div', { class: 'xhost' });
    document.body.append(host);
    tx(env).sessions = [session(host, native)];
    for (const width of [600, 580, 560]) {
      placed(host, rect(10, 50, width, 400));
      nativeFrame();
      await settled();
    }
    expect(rects.map((r) => r.w)).toStrictEqual([600]);
    arrived[0]?.();
    await settled();
    expect(rects.map((r) => r.w)).toStrictEqual([600, 560]);
  });
});
describe('watchTerminalSize', () => {
  const resized: (() => void)[] = [];
  const observed: string[] = [];
  const watched = (native: NativeTerminal | null): TerminalSession => {
    const host = placed(el('div', { class: 'xhost' }), rect(700, 60, 500, 400));
    Object.defineProperty(host, 'clientWidth', { value: 500 });
    Object.defineProperty(host, 'clientHeight', { value: 400 });
    document.body.append(el('div', { id: 'tmount' }, host));
    const s = session(host, native ?? nativeTerminal('unused', []));
    if (!native) delete s.native;
    tx(env).sessions = [s];
    tx(env).active = s.id;
    return s;
  };
  beforeEach(() => {
    resized.length = 0;
    observed.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run: () => void) {
          resized.push(run);
        }
        observe(node: Element): void {
          observed.push(node.id);
        }
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('moves a native terminal in the same frame its panel changes size', () => {
    const rects: TerminalRect[] = [];
    watched(nativeTerminal('n1', rects));
    watchTerminalSize();
    resized[0]?.();
    expect(rects).toStrictEqual([{ x: 700, y: 60, w: 500, h: 400 }]);
  });
  it('also watches the side panel, whose size moves the terminal without resizing it', () => {
    watched(nativeTerminal('n1', []));
    document.body.append(el('aside', { id: 'rpanel' }));
    watchTerminalSize();
    expect(observed).toStrictEqual(['tmount', 'rpanel']);
  });
  it('fits an xterm terminal during a drag, not only when the pointer pauses', () => {
    setDesktop(fakeDesktop({}));
    const s = watched(null);
    watchTerminalSize();
    for (let i = 0; i < 10; i++) {
      resized[0]?.();
      vi.advanceTimersByTime(20);
    }
    expect(s.t.fit).toHaveBeenCalledTimes(5);
    vi.advanceTimersByTime(60);
    expect(s.t.fit).toHaveBeenCalledTimes(5);
  });
});
