import type { AppListName, AppLists, Workspace } from '../../../app/state.js';
import { stripAnsi } from '../../../shared/ansi.js';

export function parseWorkspaces(output: string): Workspace[] {
  const list: Workspace[] = [];
  for (const line of stripAnsi(output).split('\n')) {
    const parts = line
      .trim()
      .replace(/^\*\s+/, '')
      .split(/\s+/);
    if (parts.length !== 3) continue;
    const [name = '', weight = '', production = ''] = parts;
    if (!/^\d+$/.test(weight)) continue;
    if (production !== 'true' && production !== 'false') continue;
    list.push({ name, weight: Number(weight), production: production === 'true' });
  }
  return list;
}
export function parseApps(output: string): AppLists {
  const lists: AppLists = { edition: [], installed: [], linked: [] };
  let section: AppListName | null = null;
  for (const raw of stripAnsi(output).split('\n')) {
    const line = raw.trim();
    if (line.startsWith('Edition Apps')) {
      section = 'edition';
      continue;
    }
    if (line.startsWith('Installed Apps')) {
      section = 'installed';
      continue;
    }
    if (line.startsWith('Linked Apps')) {
      section = 'linked';
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length !== 2) continue;
    const [name = '', version = ''] = parts;
    if (!/^\d/.test(version) || !section) continue;
    lists[section].push({ name, version });
  }
  return lists;
}
