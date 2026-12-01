export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const clock = (): number => performance.now();
const still = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const canAnimate = (node: Element): boolean => typeof node.animate === 'function' && !still();
