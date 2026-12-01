import { describe, expect, it } from 'vitest';
import { sizeClass } from './viewport.js';

describe('sizeClass', () => {
  it('maps widths to the four layouts', () => {
    expect([559, 859, 860, 1179, 1180, 1699, 1700, 3000].map(sizeClass)).toEqual([
      'compact',
      'compact',
      'medium',
      'medium',
      'regular',
      'regular',
      'wide',
      'wide',
    ]);
  });
});
