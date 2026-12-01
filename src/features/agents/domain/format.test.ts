import { describe, expect, it } from 'vitest';
import { addTokens, compactTokens, cutText, modelName, runningTime, tokenBreakdown, totalTokens } from './format.js';

describe('compactTokens', () => {
  it('writes small counts in full and large ones with one decimal and a unit', () => {
    expect([0, 7, 999].map(compactTokens)).toEqual(['0', '7', '999']);
    expect([1000, 1249, 12_449, 99_949].map(compactTokens)).toEqual(['1k', '1.2k', '12.4k', '99.9k']);
    expect([99_950, 124_600, 999_499].map(compactTokens)).toEqual(['100k', '125k', '999k']);
    expect([999_500, 1_240_000, 48_310_000, 123_400_000].map(compactTokens)).toEqual(['1M', '1.2M', '48.3M', '123M']);
    expect(compactTokens(2_500_000_000)).toBe('2.5B');
  });
  it('reads a number that is not a count as zero', () => {
    expect([-4, Number.NaN, Number.POSITIVE_INFINITY].map(compactTokens)).toEqual(['0', '0', '0']);
  });
});

describe('totalTokens, addTokens and tokenBreakdown', () => {
  const a = { input: 10, output: 200, cacheRead: 3000, cacheWrite: 40_000 };
  it('sums the four kinds Claude Code records', () => {
    expect(totalTokens(a)).toBe(43_210);
    expect(addTokens(a, { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 })).toEqual({
      input: 11,
      output: 202,
      cacheRead: 3003,
      cacheWrite: 40_004,
    });
  });
  it('spells each kind out for the hint of a card', () => {
    expect(tokenBreakdown(a)).toBe('10 in · 200 out · 3k cache read · 40k cache written');
  });
});

describe('runningTime', () => {
  it('is seconds, then minutes with two-digit seconds, hours and days', () => {
    expect([0, 999, 42_000].map(runningTime)).toEqual(['0s', '0s', '42s']);
    expect([60_000, 185_000].map(runningTime)).toEqual(['1m 00s', '3m 05s']);
    expect([3_600_000, 4_320_000].map(runningTime)).toEqual(['1h 00m', '1h 12m']);
    expect(runningTime(183_600_000)).toBe('2d 3h');
  });
  it('never goes below zero', () => {
    expect(runningTime(-5000)).toBe('0s');
  });
});

describe('modelName', () => {
  it('turns the id Claude Code writes into the name people use', () => {
    expect(modelName('claude-fable-5-2')).toBe('Fable 5.2');
    expect(modelName('claude-opus-4-5-20251101')).toBe('Opus 4.5');
    expect(modelName('claude-sonnet-4-20250514')).toBe('Sonnet 4');
    expect(modelName('claude-3-5-haiku-20241022')).toBe('Haiku 3.5');
  });
  it('keeps what it does not know and has no name for nothing', () => {
    expect(modelName('gpt-x')).toBe('gpt-x');
    expect(modelName('')).toBe('');
  });
});

describe('cutText', () => {
  it('decodes a piece of a JSON string that was cut in the middle of an escape', () => {
    expect(cutText('Run the \\"tests\\"\\nnow \\u00e9 \\u00')).toBe('Run the "tests" now é');
    expect(cutText('ends with \\')).toBe('ends with');
  });
  it('keeps text that is not valid JSON as it was written, in one line', () => {
    expect(cutText('bad \\x  escape')).toBe('bad \\x escape');
  });
  it('shortens long text with an ellipsis', () => {
    expect(cutText('abcdefghij', 6)).toBe('abcde…');
  });
});
