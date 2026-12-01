import { describe, expect, it } from 'vitest';
import { hexColor, themeOf } from './theme.js';

describe('hexColor', () => {
  it('keeps a six digit colour and widens a three digit one', () => {
    expect(hexColor('#141619')).toBe('#141619');
    expect(hexColor(' #C7EEFF ')).toBe('#c7eeff');
    expect(hexColor('#fff')).toBe('#ffffff');
  });
  it('writes rgb and rgba with their alpha', () => {
    expect(hexColor('rgb(20, 22, 25)')).toBe('#141619');
    expect(hexColor('rgba(255, 255, 255, 0.07)')).toBe('#ffffff12');
    expect(hexColor('rgba(199,238,255,.35)')).toBe('#c7eeff59');
    expect(hexColor('rgba(0, 0, 0, 1)')).toBe('#000000');
  });
  it('falls back when the text is not a colour', () => {
    expect(hexColor('', '#101214')).toBe('#101214');
    expect(hexColor('var(--bg)', '#101214')).toBe('#101214');
  });
});

describe('themeOf', () => {
  const theme = themeOf({ '--deep': '#101214', '--fg': 'rgb(230, 232, 235)', '--accent': '#c7eeff' });
  it('builds on the dark theme with the colours of the app', () => {
    expect(theme.base).toBe('vs-dark');
    expect(theme.inherit).toBe(true);
    expect(theme.colors['editor.background']).toBe('#101214');
    expect(theme.colors['editor.foreground']).toBe('#e6e8eb');
    expect(theme.colors['editorCursor.foreground']).toBe('#c7eeff');
  });
  it('writes token colours without the hash, as the editor wants them', () => {
    const keyword = theme.rules.find((r) => r.token === 'keyword');
    expect(keyword?.foreground).toBe('c7eeff');
    expect(theme.rules.every((r) => !r.foreground || /^[0-9a-f]{6}$/.test(r.foreground))).toBe(true);
  });
  it('has no shadow under its widgets', () => {
    expect(theme.colors['widget.shadow']).toBe('#00000000');
    expect(theme.colors['scrollbar.shadow']).toBe('#00000000');
  });
});
