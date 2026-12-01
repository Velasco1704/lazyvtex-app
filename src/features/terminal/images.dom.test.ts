import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../../app/modal.js';
import { setRender } from '../../app/scheduler.js';
import type { Env, TerminalImage, TerminalSession } from '../../app/state.js';
import { S, rt, tx } from '../../app/state.js';
import type { FileStat } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { bindHost } from '../../platform/host.js';
import { el } from '../../ui/dom.js';
import type { ToastShown } from '../../ui/toast.js';
import { onToast } from '../../ui/toast.js';
import { copyImage, openImagePath } from './images.js';

const fromBrowser = <T>(value: unknown): T => value as T;
const image: TerminalImage = {
  id: 'i1',
  n: 1,
  name: 'shot.png',
  path: '/tmp/shot.png',
  url: 'data:image/png;base64,AAAA',
  bytes: 4,
  w: 0,
  h: 0,
  at: 0,
  from: 'you',
  sid: 't1',
  sname: 'app',
};
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 4;
  naturalHeight = 2;
  set src(url: string) {
    queueMicrotask(() => (url ? this.onload : this.onerror)?.());
  }
}
class FakeClipboardItem {
  constructor(readonly items: Record<string, unknown>) {}
}
const toasts: ToastShown[] = [];
const written: unknown[][] = [];
const drawImage = vi.fn();
let accept = true;
let blob: Blob | null = null;

beforeEach(() => {
  toasts.length = 0;
  written.length = 0;
  drawImage.mockClear();
  accept = true;
  blob = new Blob(['png'], { type: 'image/png' });
  onToast((shown) => toasts.push(shown));
  vi.stubGlobal('Image', FakeImage);
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  vi.stubGlobal('navigator', {
    clipboard: {
      write: (items: unknown[]) => {
        written.push(items);
        return accept ? Promise.resolve() : Promise.reject(new Error('denied'));
      },
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    fromBrowser<CanvasRenderingContext2D>({ drawImage }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(blob));
});
afterEach(() => {
  onToast(null);
  setDesktop(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('copyImage', () => {
  it('copies the image as a PNG', async () => {
    copyImage(image);
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(written).toEqual([[new FakeClipboardItem({ 'image/png': blob })]]);
    expect(toasts).toEqual([{ text: 'Image copied', err: false }]);
  });
  it('writes nothing and says the copy failed when the canvas yields no image', async () => {
    blob = null;
    copyImage(image);
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(written).toEqual([]);
    expect(toasts).toEqual([{ text: 'The image could not be copied here. Copy its path instead.', err: true }]);
  });
  it('says the copy failed when the clipboard refuses the image', async () => {
    accept = false;
    copyImage(image);
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(written).toHaveLength(1);
    expect(toasts).toEqual([{ text: 'The image could not be copied here. Copy its path instead.', err: true }]);
  });
  it('says the copy failed when the canvas has no 2D context', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    copyImage(image);
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    expect(written).toEqual([]);
    expect(toasts).toEqual([{ text: 'The image could not be copied here. Copy its path instead.', err: true }]);
  });
});

describe('openImagePath', () => {
  const env: Env = { id: 'qa', name: 'QA', color: '#c7eeff', home: null, folder: null };
  const session = (): TerminalSession => ({
    id: 't1',
    envId: env.id,
    kind: 'claude',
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
    host: el('div', {}),
    t: {
      open: vi.fn(),
      start: vi.fn(),
      fit: vi.fn(),
      focus: vi.fn(),
      paste: vi.fn(),
      notice: vi.fn(),
      tail: vi.fn(() => Promise.resolve([])),
      kill: vi.fn(),
      dispose: vi.fn(),
    },
  });
  const reads: string[] = [];
  let file: FileStat = { isFile: true, isDirectory: false, size: 3, mtimeMs: 1000 };

  beforeEach(() => {
    reads.length = 0;
    file = { isFile: true, isDirectory: false, size: 3, mtimeMs: 1000 };
    S.home = '/Users/test';
    S.sep = '/';
    S.modal = null;
    S.rt = {};
    bindHost(S, rt);
    setRender(() => {});
    setModalRenderer(() => {});
    setDesktop(
      fakeDesktop({
        fs: {
          ...fakeDesktop().fs,
          stat: () => Promise.resolve(file),
          readFile: (path) => {
            reads.push(path);
            return Promise.resolve('AAAA');
          },
        },
      }),
    );
  });

  it('adds an image Claude printed once, even when it is opened twice at the same time', async () => {
    const s = session();
    await Promise.all([openImagePath(env, s, 'shots/a.png'), openImagePath(env, s, 'shots/a.png')]);
    const images = tx(env).images;
    expect(images.map((g) => [g.path, g.name, g.url, g.from, g.at])).toEqual([
      ['/Users/test/work/shots/a.png', 'a.png', 'data:image/png;base64,AAAA', 'claude', 1000],
    ]);
    expect(reads).toEqual(['/Users/test/work/shots/a.png', '/Users/test/work/shots/a.png']);
    expect(S.modal).toEqual({ type: 'image', env, id: images[0]?.id, zoom: 'fit' });
    await openImagePath(env, s, '/Users/test/work/shots/a.png');
    expect(tx(env).images).toHaveLength(1);
    expect(reads).toHaveLength(2);
  });
  it('says it cannot open a path that is not an image file', async () => {
    file = { isFile: false, isDirectory: true, size: 0 };
    await openImagePath(env, session(), '~/shots');
    expect(tx(env).images).toEqual([]);
    expect(S.modal).toBe(null);
    expect(toasts).toEqual([{ text: 'Could not open ~/shots as an image', err: true }]);
  });
});
