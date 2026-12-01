import type { editor } from 'monaco-editor';

export type CssVariables = Readonly<Record<string, string | undefined>>;

const FALLBACK: Readonly<Record<string, string>> = {
  '--bg': '#141619',
  '--deep': '#101214',
  '--pop': '#1f2328',
  '--sel': '#343a42',
  '--fg': '#e6e8eb',
  '--soft': '#b5bac1',
  '--mute': '#878d96',
  '--white': '#f5f6f7',
  '--accent': '#c7eeff',
  '--line': '#ffffff12',
  '--glassline': '#ffffff1a',
  '--hover': '#ffffff0d',
  '--tint': '#c7eeff14',
  '--tintline': '#c7eeff59',
  '--green': '#4ade9a',
  '--amber': '#fbbf24',
  '--red': '#ff8a94',
  '--blue': '#8fd0ff',
};
const CLEAR = '#00000000';
const pair = (n: number): string =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
export function hexColor(value: string | undefined, fallback = '#000000'): string {
  const text = (value ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(text)) return text;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short)
    return (
      '#' +
      short
        .slice(1)
        .map((c) => c + c)
        .join('')
    );
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(text);
  if (!rgb) return fallback;
  const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
  return (
    '#' + pair(Number(rgb[1])) + pair(Number(rgb[2])) + pair(Number(rgb[3])) + (alpha < 1 ? pair(alpha * 255) : '')
  );
}
export function themeOf(vars: CssVariables): editor.IStandaloneThemeData {
  const c = (name: string): string => hexColor(vars[name], FALLBACK[name]);
  const token = (name: string): string => c(name).slice(1, 7);
  return {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: '', foreground: token('--fg') },
      { token: 'comment', foreground: '7f8a97' },
      { token: 'keyword', foreground: token('--accent') },
      { token: 'type', foreground: token('--accent') },
      { token: 'tag', foreground: token('--accent') },
      { token: 'string.key', foreground: token('--accent') },
      { token: 'string.key.json', foreground: token('--accent') },
      { token: 'string.value.json', foreground: '9ee6c3' },
      { token: 'attribute.name', foreground: token('--blue') },
      { token: 'variable', foreground: token('--blue') },
      { token: 'string', foreground: '9ee6c3' },
      { token: 'attribute.value', foreground: '9ee6c3' },
      { token: 'number', foreground: token('--amber') },
      { token: 'regexp', foreground: token('--amber') },
      { token: 'delimiter', foreground: token('--mute') },
      { token: 'operator', foreground: token('--soft') },
      { token: 'invalid', foreground: token('--red') },
    ],
    colors: {
      'editor.background': c('--deep'),
      'editor.foreground': c('--fg'),
      'editorCursor.foreground': c('--accent'),
      'editor.lineHighlightBackground': '#c7eeff0f',
      'editor.lineHighlightBorder': CLEAR,
      'editor.selectionBackground': '#c7eeff47',
      'editor.inactiveSelectionBackground': '#c7eeff24',
      'editor.selectionHighlightBackground': '#c7eeff1f',
      'editor.findMatchBackground': '#fbbf2459',
      'editor.findMatchHighlightBackground': '#fbbf2426',
      'editorLineNumber.foreground': '#56616f',
      'editorLineNumber.activeForeground': c('--soft'),
      'editorIndentGuide.background1': c('--line'),
      'editorIndentGuide.activeBackground1': c('--glassline'),
      'editorWhitespace.foreground': c('--glassline'),
      'editorBracketMatch.background': c('--tint'),
      'editorBracketMatch.border': c('--tintline'),
      'editorGutter.background': c('--deep'),
      'editorWidget.background': c('--pop'),
      'editorWidget.foreground': c('--fg'),
      'editorWidget.border': c('--glassline'),
      'editorHoverWidget.background': c('--pop'),
      'editorHoverWidget.border': c('--glassline'),
      'editorSuggestWidget.background': c('--pop'),
      'editorSuggestWidget.border': c('--glassline'),
      'editorSuggestWidget.selectedBackground': c('--sel'),
      'editorStickyScroll.background': c('--deep'),
      'editorStickyScroll.border': c('--line'),
      'editorOverviewRuler.border': CLEAR,
      'minimap.background': c('--deep'),
      'minimapSlider.background': '#ffffff14',
      'minimapSlider.hoverBackground': '#ffffff1f',
      'minimapSlider.activeBackground': '#ffffff2e',
      'scrollbar.shadow': CLEAR,
      'scrollbarSlider.background': '#ffffff24',
      'scrollbarSlider.hoverBackground': '#ffffff38',
      'scrollbarSlider.activeBackground': '#ffffff52',
      'widget.shadow': CLEAR,
      'widget.border': c('--glassline'),
      'input.background': c('--bg'),
      'input.foreground': c('--fg'),
      'input.border': c('--glassline'),
      'inputOption.activeBackground': c('--tint'),
      'inputOption.activeBorder': c('--tintline'),
      'inputOption.activeForeground': c('--white'),
      focusBorder: c('--tintline'),
      'menu.background': c('--pop'),
      'menu.foreground': c('--fg'),
      'menu.selectionBackground': c('--sel'),
      'menu.selectionForeground': c('--white'),
      'menu.separatorBackground': c('--line'),
      'menu.border': c('--glassline'),
      'quickInput.background': c('--pop'),
      'quickInput.foreground': c('--fg'),
      'quickInputList.focusBackground': c('--sel'),
      'quickInputList.focusForeground': c('--white'),
      'quickInputTitle.background': c('--pop'),
      'list.hoverBackground': c('--hover'),
      'list.activeSelectionBackground': c('--sel'),
      'list.activeSelectionForeground': c('--white'),
      'list.focusBackground': c('--sel'),
      'list.highlightForeground': c('--accent'),
      'pickerGroup.border': c('--line'),
      'pickerGroup.foreground': c('--accent'),
      'keybindingLabel.background': '#ffffff14',
      'keybindingLabel.foreground': c('--soft'),
      'keybindingLabel.border': c('--glassline'),
      'keybindingLabel.bottomBorder': c('--glassline'),
      'textLink.foreground': c('--accent'),
      foreground: c('--fg'),
      descriptionForeground: c('--mute'),
      'icon.foreground': c('--soft'),
    },
  };
}
