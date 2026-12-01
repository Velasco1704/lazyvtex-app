import { openModal, renderModal } from '../../app/modal.js';
import { schedule } from '../../app/scheduler.js';
import { envOfSession } from '../../app/selectors.js';
import type { Env, TerminalImage, TerminalSession } from '../../app/state.js';
import { S, tx } from '../../app/state.js';
import type { DroppedImage } from '../../platform/desktop.js';
import { bridge } from '../../platform/desktop.js';
import { P, resolvePath } from '../../platform/paths.js';
import { errorText } from '../../shared/error.js';
import { baseName } from '../../shared/path.js';
import { toast } from '../../ui/toast.js';
import { escPath, imagePaths } from './domain/prompt.js';
import { tailLines } from './tail.js';

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
let imgSeq = 0;
export const imageDir = (): string => P(S.tmp || P(S.home, '.lazyvtex'), 'lazyvtex-images');
export async function addImagePaths(env: Env, s: TerminalSession, items: readonly DroppedImage[]): Promise<void> {
  const x = tx(env),
    paths: string[] = [];
  for (const it of items) {
    try {
      const d = bridge();
      const st = await d.fs.stat(it.path).catch(() => null);
      if (!st || !st.isFile) continue;
      if (st.size > MAX_IMAGE_BYTES) {
        toast((it.name || 'That image') + ' is over 20 MB, so it was left out', true);
        continue;
      }
      const b64 = await d.fs.readFile(it.path, 'base64');
      const ext = ((/\.(\w+)$/.exec(it.path) || [])[1] || 'png').toLowerCase();
      const g: TerminalImage = {
        id: 'i' + ++imgSeq,
        n: ++s.n,
        name: it.name || baseName(it.path),
        path: it.path,
        url: 'data:' + (MIME[ext] || 'image/png') + ';base64,' + b64,
        bytes: st.size,
        w: 0,
        h: 0,
        at: Date.now(),
        from: 'you',
        sid: s.id,
        sname: s.name,
      };
      measureImage(g);
      x.images.push(g);
      s.tray.push(g.id);
      x.selImage = g.id;
      paths.push(it.path);
    } catch (e) {
      toast('Could not add ' + (it.name || 'the image') + ': ' + errorText(e), true);
    }
  }
  if (paths.length) sendPaths(s, paths);
  schedule();
}
export const hasFiles = (dt: DataTransfer | null | undefined): boolean =>
  !!dt && [...(dt.types || [])].includes('Files');
export function clipImages(dt: DataTransfer | null | undefined): File[] {
  const out: File[] = [];
  if (!dt) return out;
  for (const f of dt.files || []) if (/^image\//.test(f.type)) out.push(f);
  if (!out.length)
    for (const it of dt.items || [])
      if (it.kind === 'file' && /^image\//.test(it.type)) {
        const f = it.getAsFile();
        if (f) out.push(f);
      }
  return out;
}
const kb = (n: number): string =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
export const clock = (ts: number): string => {
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
export const imageMeta = (g: TerminalImage): string =>
  [g.w ? g.w + ' × ' + g.h : null, kb(g.bytes)].filter(Boolean).join(' · ');
function measureImage(g: TerminalImage): void {
  const im = new Image();
  im.onload = () => {
    g.w = im.naturalWidth;
    g.h = im.naturalHeight;
    schedule();
    if (S.modal && S.modal.type === 'image') renderModal();
  };
  im.src = g.url;
}
export async function addImages(env: Env, s: TerminalSession, files: readonly File[]): Promise<void> {
  const x = tx(env),
    dir = imageDir(),
    paths: string[] = [];
  try {
    await bridge().fs.mkdir(dir, { recursive: true });
  } catch {}
  for (const f of files) {
    try {
      if (f.size > MAX_IMAGE_BYTES) {
        toast((f.name || 'That image') + ' is over 20 MB, so it was left out', true);
        continue;
      }
      const bytes = new Uint8Array(await f.arrayBuffer());
      const ext = (
        (/\.(png|jpe?g|gif|webp)$/i.exec(f.name || '') || [])[1] ||
        (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')
      ).toLowerCase();
      const given = f.name && !/^image\.\w+$/i.test(f.name) ? f.name.replace(/[^\w.\-]+/g, '-') : null;
      const now = new Date(),
        name =
          given ||
          'pasted-' +
            [now.getHours(), now.getMinutes(), now.getSeconds()].map((v) => String(v).padStart(2, '0')).join('') +
            '.' +
            ext;
      const path = P(dir, Date.now().toString(36) + ++imgSeq + '-' + name);
      await bridge().fs.writeFile(path, bytes);
      const g: TerminalImage = {
        id: 'i' + imgSeq,
        n: ++s.n,
        name,
        path,
        url: URL.createObjectURL(f),
        bytes: bytes.length,
        w: 0,
        h: 0,
        at: Date.now(),
        from: 'you',
        sid: s.id,
        sname: s.name,
      };
      measureImage(g);
      x.images.push(g);
      s.tray.push(g.id);
      x.selImage = g.id;
      paths.push(path);
    } catch (e) {
      toast('Could not add ' + (f.name || 'the image') + ': ' + errorText(e), true);
    }
  }
  if (paths.length) sendPaths(s, paths);
  schedule();
}
export function sendPaths(s: TerminalSession, paths: readonly string[]): void {
  if (s.exited) return toast('That session has ended', true);
  const env = envOfSession(s),
    now = Date.now();
  if (env) for (const g of tx(env).images) if (paths.includes(g.path)) g.sentAt = now;
  s.t.paste(paths.map(escPath).join(' ') + ' ');
  s.t.focus();
}
const MIME: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
function absImagePath(s: TerminalSession, text: string): string {
  return text.startsWith('~/')
    ? P(S.home, text.slice(2))
    : /^(\/|[A-Za-z]:[\\/])/.test(text)
      ? text
      : resolvePath(s.cwd, text);
}
async function addFoundImage(env: Env, s: TerminalSession, text: string): Promise<TerminalImage | null> {
  const x = tx(env),
    path = absImagePath(s, text);
  const known = x.images.find((g) => g.path === path);
  if (known) return known;
  const d = bridge();
  const st = await d.fs.stat(path).catch(() => null);
  if (!st || !st.isFile || st.size > MAX_IMAGE_BYTES) return null;
  const b64 = await d.fs.readFile(path, 'base64').catch(() => null);
  if (!b64) return null;
  const added = x.images.find((g) => g.path === path);
  if (added) return added;
  const ext = (/\.(\w+)$/.exec(path) || [])[1] || 'png';
  const g: TerminalImage = {
    id: 'i' + ++imgSeq,
    n: 0,
    name: baseName(path),
    path,
    url: 'data:' + (MIME[ext.toLowerCase()] || 'image/png') + ';base64,' + b64,
    bytes: st.size,
    w: 0,
    h: 0,
    at: st.mtimeMs || Date.now(),
    from: 'claude',
    sid: s.id,
    sname: s.name,
  };
  measureImage(g);
  x.images.push(g);
  if (x.images.filter((v) => v.from === 'claude').length > 40)
    x.images.splice(
      x.images.findIndex((v) => v.from === 'claude'),
      1,
    );
  schedule();
  return g;
}
export async function scanImages(env: Env, s: TerminalSession): Promise<void> {
  for (const t of imagePaths((await tailLines(s, 80)).join('\n')).slice(0, 12))
    await addFoundImage(env, s, t).catch(() => null);
}
export async function openImagePath(env: Env, s: TerminalSession, text: string): Promise<void> {
  const g = await addFoundImage(env, s, text).catch(() => null);
  if (!g) return toast('Could not open ' + text + ' as an image', true);
  openImage(env, g.id);
}
export function openImage(env: Env, id: string): void {
  tx(env).selImage = id;
  openModal({ type: 'image', env, id, zoom: 'fit' });
}
export function copyImage(g: TerminalImage): void {
  const im = new Image(),
    failed = (): void => toast('The image could not be copied here. Copy its path instead.', true);
  im.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = im.naturalWidth;
      c.height = im.naturalHeight;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('This canvas has no 2D context');
      ctx.drawImage(im, 0, 0);
      c.toBlob((blob) => {
        if (!blob) return failed();
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => toast('Image copied'), failed);
      }, 'image/png');
    } catch {
      failed();
    }
  };
  im.onerror = () => toast('The image could not be read', true);
  im.src = g.url;
}
