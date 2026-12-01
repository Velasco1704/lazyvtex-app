import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, FONT_MAX, FONT_MIN, lineHeightOf, prefsOf } from './prefs.js';

describe('prefsOf', () => {
  it('gives the defaults when nothing is saved', () => {
    expect(prefsOf(undefined)).toEqual({ fontSize: 12.5, wordWrap: false, minimap: true, lineNumbers: true });
    expect(prefsOf(null)).toEqual(DEFAULT_PREFS);
    expect(prefsOf('big')).toEqual(DEFAULT_PREFS);
  });
  it('keeps what is valid and takes the default for the rest', () => {
    expect(prefsOf({ fontSize: 15, wordWrap: true, minimap: 'no', lineNumbers: false, other: 1 })).toEqual({
      fontSize: 15,
      wordWrap: true,
      minimap: true,
      lineNumbers: false,
    });
  });
  it('keeps the size of the text between its limits', () => {
    expect([FONT_MIN, FONT_MAX]).toEqual([9.5, 21.5]);
    expect(prefsOf({ fontSize: 400 }).fontSize).toBe(21.5);
    expect(prefsOf({ fontSize: 2 }).fontSize).toBe(9.5);
    expect(prefsOf({ fontSize: Number.NaN }).fontSize).toBe(12.5);
    expect(prefsOf({ fontSize: '14' }).fontSize).toBe(12.5);
  });
});
describe('lineHeightOf', () => {
  it('keeps the proportion of the default text', () => {
    expect([12.5, 15, 9.5, 21.5].map(lineHeightOf)).toEqual([19, 23, 14, 33]);
  });
});
