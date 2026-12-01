import { describe, expect, it } from 'vitest';
import { shortcutGroups } from './shortcut-list.js';

const keysOf = (platform: string): Map<string, readonly string[]> =>
  new Map(shortcutGroups(platform).flatMap((g) => g.items.map((it) => [it.label, it.keys] as const)));

describe('shortcutGroups', () => {
  it('groups the shortcuts of the app, the editor and the terminal', () => {
    expect(shortcutGroups('darwin').map((g) => [g.title, g.items.length])).toEqual([
      ['General', 6],
      ['Editor', 11],
      ['Terminal', 3],
    ]);
  });
  it('writes the keys of macOS', () => {
    const keys = keysOf('darwin');
    expect(keys.get('Settings and shortcuts')).toEqual(['⌘,']);
    expect(keys.get('Commands')).toEqual(['⌘K']);
    expect(keys.get('Go to a file')).toEqual(['⌘P']);
    expect(keys.get('Next tab')).toEqual(['⇧⌘]', '⌃Tab']);
    expect(keys.get('Previous tab')).toEqual(['⇧⌘[', '⌃⇧Tab']);
    expect(keys.get('Comment or uncomment the lines')).toEqual(['⌘/']);
    expect(keys.get('Comment or uncomment a block')).toEqual(['⇧⌥A']);
    expect(keys.get('Preview of a Markdown file')).toEqual(['⇧⌘V']);
    expect(keys.get('Find and replace')).toEqual(['⌥⌘F']);
    expect(keys.get('Go to a line')).toEqual(['⌃G']);
    expect(keys.get('Side panel')).toEqual(['⇧⌘B']);
  });
  it('writes Ctrl outside macOS, and the block comment of Linux', () => {
    const windows = keysOf('win32'),
      linux = keysOf('linux');
    expect(windows.get('Settings and shortcuts')).toEqual(['Ctrl ,']);
    expect(windows.get('Next tab')).toEqual(['Ctrl Shift ]', 'Ctrl Tab']);
    expect(windows.get('Find and replace')).toEqual(['Ctrl H']);
    expect(windows.get('Go to a line')).toEqual(['Ctrl G']);
    expect(windows.get('Comment or uncomment a block')).toEqual(['Shift Alt A']);
    expect(linux.get('Comment or uncomment a block')).toEqual(['Ctrl Shift A']);
    expect(linux.get('Quick terminal')).toEqual(['Ctrl T']);
  });
});
