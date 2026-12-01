export interface Version {
  major: number;
  minor: number;
  patch: number;
  pre: (string | number)[];
}
export type Comparison = -1 | 0 | 1;
export function parseVersion(v: string | null | undefined): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(v || '').trim());
  if (!m) return null;
  const pre = m[4];
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: pre ? pre.split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p)) : [],
  };
}
function formatVersion(v: Version): string {
  return v.major + '.' + v.minor + '.' + v.patch + (v.pre.length ? '-' + v.pre.join('.') : '');
}
function incVersion(v: Version, release: string, identifier?: string): Version | null {
  switch (release) {
    case 'premajor':
      v.pre = [];
      v.patch = 0;
      v.minor = 0;
      v.major++;
      incVersion(v, 'pre', identifier);
      break;
    case 'preminor':
      v.pre = [];
      v.patch = 0;
      v.minor++;
      incVersion(v, 'pre', identifier);
      break;
    case 'prepatch':
      v.pre = [];
      incVersion(v, 'patch', identifier);
      incVersion(v, 'pre', identifier);
      break;
    case 'prerelease':
      if (v.pre.length === 0) incVersion(v, 'patch', identifier);
      incVersion(v, 'pre', identifier);
      break;
    case 'major':
      if (v.minor !== 0 || v.patch !== 0 || v.pre.length === 0) v.major++;
      v.minor = 0;
      v.patch = 0;
      v.pre = [];
      break;
    case 'minor':
      if (v.patch !== 0 || v.pre.length === 0) v.minor++;
      v.patch = 0;
      v.pre = [];
      break;
    case 'patch':
      if (v.pre.length === 0) v.patch++;
      v.pre = [];
      break;
    case 'pre':
      if (v.pre.length === 0) v.pre = [0];
      else {
        let i = v.pre.length;
        while (--i >= 0) {
          const part = v.pre[i];
          if (typeof part === 'number') {
            v.pre[i] = part + 1;
            i = -2;
          }
        }
        if (i === -1) v.pre.push(0);
      }
      if (identifier) {
        if (v.pre[0] === identifier) {
          if (typeof v.pre[1] !== 'number') v.pre = [identifier, 0];
        } else v.pre = [identifier, 0];
      }
      break;
    default:
      return null;
  }
  return v;
}
export function bumpVersion(
  oldVersion: string | null | undefined,
  releaseType: string,
  tagName: string,
): string | null {
  const v = parseVersion(oldVersion);
  if (!v) return null;
  const out =
    tagName !== 'stable' && releaseType !== 'prerelease'
      ? incVersion(v, 'pre' + releaseType, tagName)
      : incVersion(v, releaseType);
  return out ? formatVersion(out) : null;
}
const PARTS = ['major', 'minor', 'patch'] as const;
export function compareVersions(a: string | null | undefined, b: string | null | undefined): Comparison | null {
  const x = parseVersion(a),
    y = parseVersion(b);
  if (!x || !y) return null;
  for (const k of PARTS) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i],
      q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = typeof p === 'number',
      qn = typeof q === 'number';
    if (pn !== qn) return pn ? -1 : 1;
    if (typeof p === 'number' && typeof q === 'number') return p < q ? -1 : 1;
    return String(p) < String(q) ? -1 : 1;
  }
  return 0;
}
export function isStableVersion(v: string | null | undefined): boolean {
  const p = parseVersion(v);
  return !!p && p.pre.length === 0;
}
export function rangeOk(range: string, version: string | null | undefined): boolean {
  const a = /^\D*(\d+)/.exec(String(range)),
    b = parseVersion(version);
  return !!a && !!b && Number(a[1]) === b.major;
}
