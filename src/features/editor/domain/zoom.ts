export type Zoom = 'fit' | number;

const STEPS: readonly number[] = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
const SMALLEST = 0.1,
  LARGEST = 8;
export function nextZoom(scale: number, direction: 1 | -1): number {
  if (direction > 0) return STEPS.find((step) => step > scale + 0.001) ?? LARGEST;
  return [...STEPS].reverse().find((step) => step < scale - 0.001) ?? SMALLEST;
}
export const zoomLabel = (zoom: Zoom): string => (zoom === 'fit' ? 'Fit' : Math.round(zoom * 100) + '%');
