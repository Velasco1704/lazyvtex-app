export function slug(name: string | null | undefined): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}
export const plural = (n: number, w: string): string => n + ' ' + w + (n === 1 ? '' : 's');
