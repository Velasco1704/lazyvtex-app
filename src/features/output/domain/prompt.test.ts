import { describe, expect, it } from 'vitest';
import { looksLikePrompt } from './prompt.js';

describe('looksLikePrompt', () => {
  it('spots a CLI question and ignores log lines', () => {
    expect(looksLikePrompt('? Are you sure? (y/N)')).toBe(true);
    expect(looksLikePrompt('info: Linking app')).toBe(false);
  });
  it('accepts inquirer hints and the usual yes or no suffixes', () => {
    expect(looksLikePrompt('? Which workspace? › master')).toBe(true);
    expect(looksLikePrompt('? Choose a workspace › master')).toBe(false);
    expect(looksLikePrompt('Continue? (Y/n)')).toBe(true);
    expect(looksLikePrompt('Overwrite [y/N]')).toBe(true);
    expect(looksLikePrompt('Delete it (y/n)')).toBe(true);
    expect(looksLikePrompt('Done.')).toBe(false);
  });
});
