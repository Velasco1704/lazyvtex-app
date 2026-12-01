const ORIGIN = 'refs/remotes/origin/';

export const ORIGIN_BRANCHES = 'for-each-ref --sort=-committerdate "--format=%(refname)" refs/remotes/origin';
export function parseOriginBranches(stdout: string, head: string, preferred: string): string[] {
  const names: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const ref = (line.split('\t')[0] ?? '').trim();
    if (!ref.startsWith(ORIGIN)) continue;
    const name = ref.slice(ORIGIN.length);
    if (name && name !== 'HEAD' && name !== head && !names.includes(name)) names.push(name);
  }
  const first = preferred.trim();
  if (!first || first === head) return names;
  return [first, ...names.filter((name) => name !== first)];
}
export function matchBranches(names: readonly string[], query: string): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return names.filter((name) => {
    const lower = name.toLowerCase();
    return words.every((word) => lower.includes(word));
  });
}
