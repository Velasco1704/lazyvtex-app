export function joinPath(sep: string, ...parts: readonly (string | null | undefined)[]): string {
  return parts
    .filter((p) => p !== '' && p != null)
    .map((p, i) =>
      i === 0 ? String(p).replace(/[\\/]+$/, '') || String(p) : String(p).replace(/^[\\/]+|[\\/]+$/g, ''),
    )
    .join(sep);
}
export function tildify<T extends string | null | undefined>(path: T, home: string | null | undefined): T | string {
  return home && path && (path === home || path.startsWith(home + '/') || path.startsWith(home + '\\'))
    ? '~' + path.slice(home.length)
    : path;
}
export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
