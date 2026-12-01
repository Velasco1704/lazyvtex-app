import { afterEach, describe, expect, it, vi } from 'vitest';
import { schedule, setRender } from './scheduler.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('schedule', () => {
  it('renders once per frame with the registered renderer', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    const render = vi.fn();
    setRender(render);
    schedule();
    schedule();
    schedule();
    expect(frames.length).toBe(1);
    expect(render).not.toHaveBeenCalled();
    frames[0]?.(0);
    expect(render).toHaveBeenCalledTimes(1);
    schedule();
    expect(frames.length).toBe(2);
    frames[1]?.(16);
    expect(render).toHaveBeenCalledTimes(2);
  });
  it('uses the renderer registered last', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    const first = vi.fn(),
      second = vi.fn();
    setRender(first);
    setRender(second);
    schedule();
    frames[0]?.(0);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
