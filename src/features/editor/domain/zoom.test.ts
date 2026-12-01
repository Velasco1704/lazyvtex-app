import { describe, expect, it } from 'vitest';
import { nextZoom, zoomLabel } from './zoom.js';

describe('nextZoom', () => {
  it('goes to the next step up or down from any scale', () => {
    expect(nextZoom(1, 1)).toBe(1.5);
    expect(nextZoom(1, -1)).toBe(0.75);
    expect(nextZoom(0.4, 1)).toBe(0.5);
    expect(nextZoom(0.4, -1)).toBe(0.25);
    expect(nextZoom(2, 1)).toBe(3);
  });
  it('stops at the smallest and the largest step', () => {
    expect(nextZoom(8, 1)).toBe(8);
    expect(nextZoom(20, 1)).toBe(8);
    expect(nextZoom(0.1, -1)).toBe(0.1);
    expect(nextZoom(0.01, -1)).toBe(0.1);
  });
});

describe('zoomLabel', () => {
  it('names the fitted size and writes a scale as a percentage', () => {
    expect(zoomLabel('fit')).toBe('Fit');
    expect(zoomLabel(1)).toBe('100%');
    expect(zoomLabel(0.75)).toBe('75%');
    expect(zoomLabel(1.5)).toBe('150%');
  });
});
