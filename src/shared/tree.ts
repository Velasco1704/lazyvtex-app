export interface TreeItem {
  readonly id: string;
  readonly parent?: string | null;
}
export function ancestors<T extends TreeItem>(items: readonly T[], item: TreeItem): T[] {
  const out: T[] = [],
    seen = new Set<string>([item.id]);
  let at = item.parent;
  while (at) {
    const id = at,
      parent = items.find((x) => x.id === id);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    out.push(parent);
    at = parent.parent;
  }
  return out;
}
export function descendants<T extends TreeItem>(items: readonly T[], item: TreeItem): T[] {
  const out: T[] = [],
    seen = new Set<string>([item.id]);
  let layer = [item.id];
  while (layer.length) {
    const above = layer,
      next = items.filter((x) => !!x.parent && above.includes(x.parent) && !seen.has(x.id));
    for (const x of next) seen.add(x.id);
    out.push(...next);
    layer = next.map((x) => x.id);
  }
  return out;
}
export function looseParents<T extends TreeItem>(items: readonly T[]): T[] {
  return items.filter((x) => {
    if (!x.parent) return false;
    const seen = new Set<string>();
    let at: string | null | undefined = x.parent;
    while (at) {
      if (at === x.id) return true;
      if (seen.has(at)) return false;
      seen.add(at);
      const id: string = at,
        parent: T | undefined = items.find((y) => y.id === id);
      if (!parent) return seen.size === 1;
      at = parent.parent;
    }
    return false;
  });
}
