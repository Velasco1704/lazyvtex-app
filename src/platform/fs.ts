import type { DirEntry } from './desktop.js';
import { bridge } from './desktop.js';
import { P } from './paths.js';

export const readText = (path: string): Promise<string | null> =>
  bridge()
    .fs.readFile(path, 'utf8')
    .catch(() => null);
const SKIP_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.git',
  '.vtex',
  '.yarn',
  '.cache',
]);
export async function listDirs(path: string, skip: ReadonlySet<string> = SKIP_DIRS): Promise<string[]> {
  const fs = bridge().fs;
  const entries = await fs.readdir(path);
  const checks = entries
    .filter((e) => !e.name.startsWith('.') && !skip.has(e.name))
    .map(async (e): Promise<string | null> => {
      if (e.isDirectory) return e.name;
      if (!e.isSymbolicLink) return null;
      const st = await fs.stat(P(path, e.name)).catch(() => null);
      return st && st.isDirectory ? e.name : null;
    });
  return (await Promise.all(checks)).filter((name): name is string => Boolean(name)).sort((a, b) => a.localeCompare(b));
}
export async function walkFiles(dir: string, max = 4000): Promise<string[]> {
  const fs = bridge().fs;
  const out: string[] = [],
    queue: [string, number][] = [['', 0]];
  let next: [string, number] | undefined;
  while (out.length < max && (next = queue.shift())) {
    const [rel, depth] = next;
    const entries = await fs.readdir(rel ? P(dir, rel) : dir).catch((): DirEntry[] => []);
    for (const e of entries) {
      const path = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory) {
        if (!SKIP_DIRS.has(e.name) && depth < 8) queue.push([path, depth + 1]);
      } else if (e.name !== '.DS_Store') out.push(path);
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}
