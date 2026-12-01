import { describe, expect, it } from 'vitest';
import { escPath, imagePaths, needsReply } from './prompt.js';

describe('escPath', () => {
  it('escapes the characters a shell would split or expand', () => {
    expect(escPath('/var/folders/a b/T/x (1).png')).toBe('/var/folders/a\\ b/T/x\\ \\(1\\).png');
  });
  it('leaves a plain path as it is', () => {
    expect(escPath('/tmp/shot-1_a.b,c:d@e+f=g%h.png')).toBe('/tmp/shot-1_a.b,c:d@e+f=g%h.png');
  });
});

describe('imagePaths', () => {
  it('finds image paths once each, in the order they appear', () => {
    expect(
      imagePaths(
        'saved screenshots/after.png, ./a/b.JPG and /tmp/x.webp but not notes.txt; screenshots/after.png again',
      ),
    ).toEqual(['screenshots/after.png', './a/b.JPG', '/tmp/x.webp']);
  });
  it('knows every image extension and the home folder', () => {
    expect(imagePaths('~/Desktop/a.jpeg ../b.gif c.jpg')).toEqual(['~/Desktop/a.jpeg', '../b.gif', 'c.jpg']);
  });
  it('finds nothing in text without images', () => {
    expect(imagePaths('no pictures here, only notes.txt')).toEqual([]);
  });
});

describe('needsReply', () => {
  it('sees a question Claude Code is waiting on', () => {
    expect(needsReply(['Do you want to proceed?', '❯ 1. Yes'])).toBe(true);
    expect(needsReply(['Overwrite? (y/n)'])).toBe(true);
    expect(needsReply(['● Read(file.ts)', '> '])).toBe(false);
  });
  it('knows the other prompts', () => {
    expect(needsReply(['Continue? [y/N]'])).toBe(true);
    expect(needsReply(['Continue? [Y/n]'])).toBe(true);
    expect(needsReply(['press enter to continue'])).toBe(true);
    expect(needsReply([])).toBe(false);
  });
});
