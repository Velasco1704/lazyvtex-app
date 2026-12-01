import { bridge } from '../platform/desktop.js';
import { readText } from '../platform/fs.js';
import { P } from '../platform/paths.js';
import { isRecord } from '../shared/json.js';
import { looseParents } from '../shared/tree.js';
import { messageOf } from '../shared/error.js';
import { toast } from '../ui/toast.js';
import type { AppConfig, Env, Group } from './state.js';
import { COLORS, S } from './state.js';

const configPath = (): string => P(S.home, '.lazyvtex', 'config.json');
let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function saveConfig(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const fs = bridge().fs;
      await fs.mkdir(P(S.home, '.lazyvtex'), { recursive: true });
      await fs.writeFile(configPath(), JSON.stringify(S.config, null, 2), 'utf8');
    } catch (e) {
      toast('Could not save settings: ' + messageOf(e), true);
    }
  }, 250);
}
const isEnv = (e: unknown): e is Env => isRecord(e) && typeof e.id === 'string' && typeof e.name === 'string';
const isGroup = (g: unknown): g is Group => isRecord(g) && typeof g.id === 'string' && typeof g.name === 'string';
export async function loadConfig(): Promise<void> {
  const raw = await readText(configPath());
  let cfg: unknown = null;
  try {
    cfg = raw ? JSON.parse(raw) : null;
  } catch {
    cfg = null;
  }
  if (isRecord(cfg) && Array.isArray(cfg.envs) && cfg.envs.length) {
    const envs: unknown[] = cfg.envs;
    S.config = {
      v: 1,
      bin: 'vtex',
      releases: {},
      groups: [],
      dock: 'output',
      drawerOpen: false,
      outOpen: false,
      ...(cfg as Partial<AppConfig>),
      envs: envs.filter(isEnv),
    };
  }
  if (!S.config.envs.length) {
    S.config.envs = [{ id: 'main', name: 'main', color: COLORS[0] ?? '', home: null, folder: null }];
    S.config.selected = 'main';
    saveConfig();
  }
  const first = S.config.envs[0];
  if (first && !S.config.envs.some((e) => e.id === S.config.selected)) S.config.selected = first.id;
  S.config.releases ||= {};
  const groups: unknown = S.config.groups;
  S.config.groups = Array.isArray(groups) ? groups.filter(isGroup) : [];
  for (const g of looseParents(S.config.groups)) g.parent = null;
  for (const e of S.config.envs) if (e.group && !S.config.groups.some((g) => g.id === e.group)) e.group = null;
}
