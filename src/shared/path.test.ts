import { describe, expect, it } from 'vitest';
import { joinPath, tildify } from './path.js';

describe('paths', () => {
  it('joins parts with one separator', () => {
    expect(joinPath('/', '/Users/d/', '.vtex', 'session')).toBe('/Users/d/.vtex/session');
  });
  it('shortens the home folder to ~', () => {
    expect(tildify('/Users/d/dev/x', '/Users/d')).toBe('~/dev/x');
  });
});
