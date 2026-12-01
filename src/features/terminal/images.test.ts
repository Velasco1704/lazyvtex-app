import { describe, expect, it } from 'vitest';
import type { TerminalImage } from '../../app/state.js';
import { clock, imageMeta } from './images.js';

const image = (o: Partial<TerminalImage>): TerminalImage => ({
  id: 'i1',
  n: 1,
  name: 'shot.png',
  path: '/tmp/shot.png',
  url: 'data:image/png;base64,',
  bytes: 0,
  w: 0,
  h: 0,
  at: 0,
  from: 'you',
  sid: 't1',
  sname: 'app',
  ...o,
});

describe('clock', () => {
  it('shows the local hour and minute with two digits each', () => {
    expect(clock(new Date(2026, 0, 2, 9, 5, 30).getTime())).toBe('09:05');
    expect(clock(new Date(2026, 0, 2, 23, 59).getTime())).toBe('23:59');
  });
});

describe('imageMeta', () => {
  it('shows the size of an image not measured yet', () => {
    expect(imageMeta(image({ bytes: 100 }))).toBe('1 KB');
    expect(imageMeta(image({ bytes: 4096 }))).toBe('4 KB');
    expect(imageMeta(image({ bytes: 3 * 1048576 + 1 }))).toBe('3.0 MB');
  });
  it('adds the dimensions once they are known', () => {
    expect(imageMeta(image({ w: 1280, h: 720, bytes: 204800 }))).toBe('1280 × 720 · 200 KB');
  });
});
