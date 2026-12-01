import type { Dependency, Manifest } from '../../../app/state.js';
import { isRecord } from '../../../shared/json.js';

const depList = (o: unknown): Dependency[] =>
  isRecord(o)
    ? Object.entries(o)
        .filter((e): e is [string, string] => typeof e[1] === 'string')
        .map(([name, range]) => ({ name, range }))
    : [];
export function parseManifest(text: string): Manifest | null {
  try {
    const m: unknown = JSON.parse(text);
    if (!isRecord(m) || typeof m.vendor !== 'string' || typeof m.name !== 'string') return null;
    const scripts: Record<string, unknown> = isRecord(m.scripts) ? m.scripts : {};
    const post = String(scripts.postrelease || scripts.postreleasy || '');
    return {
      vendor: m.vendor,
      name: m.name,
      version: typeof m.version === 'string' ? m.version : '0.0.0',
      title: typeof m.title === 'string' ? m.title : '',
      builders: isRecord(m.builders) ? Object.keys(m.builders) : [],
      autoPublish: /\bvtex\s+publish\b/.test(post),
      postScript: post,
      deps: depList(m.dependencies),
      peers: depList(m.peerDependencies),
    };
  } catch {
    return null;
  }
}
