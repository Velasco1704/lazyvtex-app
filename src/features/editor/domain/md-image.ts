import { extOf, kindOf } from './kind.js';

const decoded = (src: string): string | null => {
  try {
    return decodeURIComponent(src);
  } catch {
    return null;
  }
};

export function imageInProject(docPath: string, src: string): string | null {
  const bare = src.replace(/[?#].*$/, '');
  if (!bare || /^[a-z][a-z0-9+.-]*:/i.test(bare) || /^[/\\~]/.test(bare)) return null;
  const path = decoded(bare);
  if (path == null || !path || /[\\\0]/.test(path) || /^[/~]/.test(path) || /^[a-z][a-z0-9+.-]*:/i.test(path))
    return null;
  const parts = docPath.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  const out = parts.join('/');
  if (!out || path.endsWith('/')) return null;
  const kind = kindOf(out);
  return (kind === 'image' || kind === 'svg') && extOf(out) ? out : null;
}
