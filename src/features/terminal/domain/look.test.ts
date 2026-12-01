import { describe, expect, it } from 'vitest';
import type { GhosttyReport } from './look.js';
import {
  DEFAULT_LOOK,
  NO_GHOSTTY,
  TERM_SIZE_MAX,
  TERM_SIZE_MIN,
  fontChoices,
  ghosttyHint,
  inherits,
  lookOf,
  reportOf,
  sameLook,
  sameReport,
  xtermFamily,
} from './look.js';

const FOUND: GhosttyReport = {
  found: true,
  theme: 'catppuccin-mocha',
  font: 'JetBrainsMono Nerd Font',
  fontSize: 14,
  background: '#1e1e2e',
  missingTheme: '',
};

describe('lookOf', () => {
  it('gives the defaults when nothing is saved', () => {
    expect(lookOf(undefined)).toEqual({ font: '', fontSize: 13, thicker: true, inherit: true });
    expect(lookOf(null)).toEqual(DEFAULT_LOOK);
    expect(lookOf('big')).toEqual(DEFAULT_LOOK);
  });
  it('keeps what is valid and takes the default for the rest', () => {
    expect(lookOf({ font: '  Menlo ', fontSize: 15, thicker: 'no', other: 1 })).toEqual({
      font: 'Menlo',
      fontSize: 15,
      thicker: true,
      inherit: true,
    });
    expect(lookOf({ thicker: false }).thicker).toBe(false);
  });
  it('takes the look of Ghostty unless it was switched off', () => {
    expect(lookOf({ font: 'Menlo', fontSize: 15, thicker: false }).inherit).toBe(true);
    expect(lookOf({ inherit: false }).inherit).toBe(false);
    expect(lookOf({ inherit: 'no' }).inherit).toBe(true);
  });
  it('keeps the size of the text between its limits', () => {
    expect([TERM_SIZE_MIN, TERM_SIZE_MAX]).toEqual([10, 20]);
    expect(lookOf({ fontSize: 400 }).fontSize).toBe(20);
    expect(lookOf({ fontSize: 2 }).fontSize).toBe(10);
    expect(lookOf({ fontSize: Number.NaN }).fontSize).toBe(13);
    expect(lookOf({ fontSize: '14' }).fontSize).toBe(13);
  });
  it('drops a font name that could break the terminal configuration', () => {
    for (const font of ['Menlo\ncommand = sh', 'A"B', "A'B", 'A\\B', 'x'.repeat(65), 42])
      expect(lookOf({ font }).font).toBe('');
    expect(lookOf({ font: 'JetBrainsMono Nerd Font' }).font).toBe('JetBrainsMono Nerd Font');
  });
});
describe('sameLook', () => {
  it('compares every field', () => {
    expect(sameLook(DEFAULT_LOOK, lookOf({}))).toBe(true);
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK, font: 'Menlo' })).toBe(false);
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK, fontSize: 14 })).toBe(false);
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK, thicker: false })).toBe(false);
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK, inherit: false })).toBe(false);
  });
});
describe('xtermFamily', () => {
  it('puts the chosen font first and keeps the fallbacks', () => {
    expect(xtermFamily('')).toBe(
      "ui-monospace, 'SF Mono', SFMono-Regular, 'JetBrains Mono', Menlo, Consolas, monospace",
    );
    expect(xtermFamily('Fira Code')).toBe(
      "'Fira Code', ui-monospace, 'SF Mono', SFMono-Regular, 'JetBrains Mono', Menlo, Consolas, monospace",
    );
  });
});
describe('fontChoices', () => {
  it('lists the installed fonts once and in order', () => {
    expect(fontChoices(['Menlo', 'Fira Code', 'Menlo', 'Andale Mono'], '')).toEqual([
      'Andale Mono',
      'Fira Code',
      'Menlo',
    ]);
  });
  it('offers common monospace fonts when the host cannot list them', () => {
    expect(fontChoices(null, '')).toContain('Menlo');
    expect(fontChoices(null, '')).toContain('SF Mono');
  });
  it('keeps the saved font even when it is no longer listed', () => {
    expect(fontChoices(['Menlo'], 'Gone Mono')).toEqual(['Gone Mono', 'Menlo']);
  });
});
describe('reportOf', () => {
  it('reads what the host found of the Ghostty configuration', () => {
    expect(reportOf({ ...FOUND, ok: true, themeFound: true })).toEqual(FOUND);
    expect(reportOf({ found: true, theme: '', font: '', fontSize: 13, background: '#ABCDEF' })).toEqual({
      found: true,
      theme: '',
      font: '',
      fontSize: 13,
      background: '#abcdef',
      missingTheme: '',
    });
    expect(reportOf({ found: true, missingTheme: ' nowhere ' }).missingTheme).toBe('nowhere');
    expect(reportOf({ found: false, missingTheme: 'nowhere', theme: 'x', font: 'Menlo', fontSize: 14 })).toEqual({
      ...NO_GHOSTTY,
      missingTheme: 'nowhere',
    });
  });
  it('finds nothing in the answer of a host that cannot read it', () => {
    for (const answer of [true, false, null, undefined, 'yes', 3, [], {}, { found: 'true' }, { found: false }])
      expect(reportOf(answer)).toEqual(NO_GHOSTTY);
    expect(NO_GHOSTTY).toEqual({ found: false, theme: '', font: '', fontSize: 0, background: '', missingTheme: '' });
  });
  it('drops what is not a name, a size or a colour', () => {
    expect(
      reportOf({
        found: true,
        theme: 'a\nb',
        font: 'x'.repeat(200),
        fontSize: Number.NaN,
        background: 'red; --x: url(evil)',
        missingTheme: 'a\tb',
      }),
    ).toEqual({ found: true, theme: '', font: '', fontSize: 0, background: '', missingTheme: '' });
    expect(reportOf({ found: true, theme: 7, font: null, fontSize: '14', background: '#12345' })).toEqual({
      found: true,
      theme: '',
      font: '',
      fontSize: 0,
      background: '',
      missingTheme: '',
    });
    expect(reportOf({ found: true, fontSize: -2 }).fontSize).toBe(0);
  });
});
describe('sameReport', () => {
  it('compares every field', () => {
    expect(sameReport(FOUND, { ...FOUND })).toBe(true);
    expect(sameReport(FOUND, NO_GHOSTTY)).toBe(false);
    expect(sameReport(FOUND, { ...FOUND, theme: 'nord' })).toBe(false);
    expect(sameReport(FOUND, { ...FOUND, font: 'Menlo' })).toBe(false);
    expect(sameReport(FOUND, { ...FOUND, fontSize: 15 })).toBe(false);
    expect(sameReport(FOUND, { ...FOUND, background: '#000000' })).toBe(false);
    expect(sameReport(FOUND, { ...FOUND, missingTheme: 'nowhere' })).toBe(false);
  });
});
describe('inherits', () => {
  it('needs the switch and a configuration that was found', () => {
    expect(inherits(DEFAULT_LOOK, FOUND)).toBe(true);
    expect(inherits({ ...DEFAULT_LOOK, inherit: false }, FOUND)).toBe(false);
    expect(inherits(DEFAULT_LOOK, NO_GHOSTTY)).toBe(false);
  });
});
describe('ghosttyHint', () => {
  it('says that no configuration was found', () => {
    expect(ghosttyHint(DEFAULT_LOOK, NO_GHOSTTY)).toBe(
      'No Ghostty configuration was found on this computer, so the terminals keep the look of LazyVtex.',
    );
  });
  it('names the theme and the font in use', () => {
    expect(ghosttyHint(DEFAULT_LOOK, FOUND)).toBe(
      'The terminals use the theme catppuccin-mocha and the font JetBrainsMono Nerd Font at 14 px of your Ghostty configuration.',
    );
    expect(ghosttyHint(DEFAULT_LOOK, { ...FOUND, theme: '', font: '' })).toBe(
      'The terminals use the colours and the text at 14 px of your Ghostty configuration.',
    );
  });
  it('says which theme it could not find', () => {
    expect(ghosttyHint(DEFAULT_LOOK, { ...FOUND, theme: '', missingTheme: 'nowhere' })).toBe(
      'The terminals use the colours and the font JetBrainsMono Nerd Font at 14 px of your Ghostty configuration. Its theme nowhere was not found.',
    );
    expect(ghosttyHint(DEFAULT_LOOK, { ...NO_GHOSTTY, missingTheme: 'nowhere' })).toBe(
      'The theme nowhere of your Ghostty configuration was not found, so the terminals keep the look of LazyVtex.',
    );
  });
  it('names what was found while it is off', () => {
    expect(ghosttyHint({ ...DEFAULT_LOOK, inherit: false }, FOUND)).toBe(
      'Found the theme catppuccin-mocha and the font JetBrainsMono Nerd Font at 14 px in your Ghostty configuration. The terminals keep the look of LazyVtex.',
    );
  });
});
