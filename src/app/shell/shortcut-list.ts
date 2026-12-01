export interface ShortcutItem {
  readonly label: string;
  readonly keys: readonly string[];
}
export interface ShortcutGroup {
  readonly title: string;
  readonly items: readonly ShortcutItem[];
}
export function shortcutGroups(platform: string): readonly ShortcutGroup[] {
  const mac = platform === 'darwin';
  const mod = (key: string): string => (mac ? '⌘' + key : 'Ctrl ' + key),
    shiftMod = (key: string): string => (mac ? '⇧⌘' + key : 'Ctrl Shift ' + key);
  const blockComment = mac ? '⇧⌥A' : platform === 'linux' ? 'Ctrl Shift A' : 'Shift Alt A';
  return [
    {
      title: 'General',
      items: [
        { label: 'Commands', keys: [mod('K')] },
        { label: 'Go to a file', keys: [mod('P')] },
        { label: 'Settings and shortcuts', keys: [mod(',')] },
        { label: 'List of environments', keys: [mod('B')] },
        { label: 'Side panel', keys: [shiftMod('B')] },
        { label: 'Close a dialog, a menu or a list', keys: ['Esc'] },
      ],
    },
    {
      title: 'Editor',
      items: [
        { label: 'Save the file', keys: [mod('S')] },
        { label: 'Close the tab', keys: [mod('W')] },
        { label: 'Next tab', keys: [shiftMod(']'), mac ? '⌃Tab' : 'Ctrl Tab'] },
        { label: 'Previous tab', keys: [shiftMod('['), mac ? '⌃⇧Tab' : 'Ctrl Shift Tab'] },
        { label: 'Comment or uncomment the lines', keys: [mod('/')] },
        { label: 'Comment or uncomment a block', keys: [blockComment] },
        { label: 'Preview of a Markdown file', keys: [shiftMod('V')] },
        { label: 'Find', keys: [mod('F')] },
        { label: 'Find and replace', keys: [mac ? '⌥⌘F' : 'Ctrl H'] },
        { label: 'Go to a line', keys: [mac ? '⌃G' : 'Ctrl G'] },
        { label: 'Commands of the editor', keys: ['F1'] },
      ],
    },
    {
      title: 'Terminal',
      items: [
        { label: 'Terminal panel', keys: [mod('J')] },
        { label: 'Quick terminal', keys: [mod('T')] },
        { label: 'Restart the quick terminal', keys: [shiftMod('T')] },
      ],
    },
  ];
}
