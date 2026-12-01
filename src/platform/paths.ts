import { joinPath } from '../shared/path.js';
import { host } from './host.js';

export const win = (): boolean => host().platform === 'win32';
export const P = (...parts: readonly (string | null | undefined)[]): string => joinPath(host().sep, ...parts);
export const parentDir = (path: string): string | null => {
  const up = path.replace(/[\\/][^\\/]+[\\/]?$/, '');
  return up === path ? null : up || host().sep;
};
export function resolvePath(base: string, rel: string): string {
  if (/^([\\/]|[A-Za-z]:[\\/])/.test(rel)) return rel.replace(/[\\/]+$/, '');
  const parts = base.split(/[\\/]/);
  for (const seg of rel.split(/[\\/]/)) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join(host().sep);
}
