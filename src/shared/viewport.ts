export type SizeClass = 'compact' | 'medium' | 'regular' | 'wide';
export function sizeClass(w: number): SizeClass {
  return w < 860 ? 'compact' : w < 1180 ? 'medium' : w < 1700 ? 'regular' : 'wide';
}
