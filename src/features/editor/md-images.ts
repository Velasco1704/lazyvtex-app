import { schedule } from '../../app/scheduler.js';
import type { EditorTab } from '../../app/state.js';
import { bridge } from '../../platform/desktop.js';
import { P } from '../../platform/paths.js';
import { IMAGE_LIMIT, extOf, imageMime } from './domain/kind.js';
import { imageInProject } from './domain/md-image.js';

interface TabImages {
  readonly loaded: Map<string, string | null>;
  readonly loading: Set<string>;
  bytes: number;
  version: number;
}
const MOST_IMAGES = 64,
  MOST_BYTES = 64 * 1024 * 1024;
const byTab = new WeakMap<EditorTab, TabImages>();

export const projectImagesVersion = (tab: EditorTab): number => byTab.get(tab)?.version ?? 0;

function inside(path: string, root: string): boolean {
  const base = root.replace(/[\\/]+$/, '');
  return !!base && (path.startsWith(base + '/') || path.startsWith(base + '\\'));
}
async function readImage(root: string, full: string, images: TabImages): Promise<string | null> {
  const fs = bridge().fs;
  const [realRoot, real] = await Promise.all([fs.realpath(root), fs.realpath(full)]);
  if (!inside(real, realRoot)) return null;
  const stat = await fs.stat(real);
  if (!stat.isFile || stat.size > IMAGE_LIMIT || images.bytes + stat.size > MOST_BYTES) return null;
  images.bytes += stat.size;
  const data = (await fs.readFile(real, 'base64')).replace(/\s+/g, '');
  return /^[A-Za-z0-9+/]*={0,2}$/.test(data) ? 'data:' + imageMime(extOf(full)) + ';base64,' + data : null;
}
export function projectImage(tab: EditorTab, src: string): string | null {
  const path = imageInProject(tab.path, src);
  if (path == null) return null;
  const full = P(tab.root, path),
    images = byTab.get(tab) ?? { loaded: new Map(), loading: new Set(), bytes: 0, version: 0 };
  byTab.set(tab, images);
  if (images.loaded.has(full)) return images.loaded.get(full) ?? null;
  const spent = images.loaded.size + images.loading.size >= MOST_IMAGES || images.bytes >= MOST_BYTES;
  if (!spent && !images.loading.has(full)) {
    images.loading.add(full);
    void readImage(tab.root, full, images)
      .catch(() => null)
      .then((url) => {
        images.loading.delete(full);
        images.loaded.set(full, url);
        if (images.loading.size) return;
        images.version++;
        schedule();
      });
  }
  return null;
}
