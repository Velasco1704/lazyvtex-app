export type Renderer = () => void;
export let render: Renderer = () => {
  throw new Error('No renderer is registered');
};
export function setRender(fn: Renderer): void {
  render = fn;
}
let rafId: number | ReturnType<typeof setTimeout> = 0;
const nextFrame = (fn: () => void): number | ReturnType<typeof setTimeout> =>
  window.requestAnimationFrame ? window.requestAnimationFrame(fn) : setTimeout(fn, 16);
export function schedule(): void {
  if (rafId) return;
  rafId = nextFrame(() => {
    rafId = 0;
    render();
  });
}
