import { describe, expect, it } from 'vitest';
import type { AnsiState } from './ansi.js';
import { ansiLine, cleanLine } from './ansi.js';

const E = '\u001b[';

describe('cleanLine', () => {
  it('keeps the last carriage-return segment', () => {
    expect(cleanLine('abc\rprogress 50%\rprogress 100%\n')).toBe('progress 100%');
  });
});
describe('ansiLine', () => {
  it('turns SGR codes into styled segments and keeps the state between lines', () => {
    const st: AnsiState = {};
    const a = ansiLine(E + '32minfo' + E + '39m: Linking app ' + E + '1macme.store' + E + '22m  \r\n', st);
    expect(a.t).toBe('info: Linking app acme.store');
    expect(a.t).toBe(cleanLine(E + '32minfo' + E + '39m: Linking app ' + E + '1macme.store' + E + '22m  \r\n'));
    expect((a.s ?? []).map((x) => [x.t, x.f, x.b])).toEqual([
      ['info', '#4ade9a', false],
      [': Linking app ', null, false],
      ['acme.store', null, true],
    ]);
    expect(ansiLine('plain line', st).s).toBe(null);
    const b = ansiLine(
      E + '38;2;255;71;133mvtex' + E + '0m ' + E + '38;5;208mx' + E + '0m ' + E + '41mERR' + E + '49m ' + E + '33mopen',
      st,
    );
    expect((b.s ?? []).map((x) => [x.t, x.f, x.g])).toEqual([
      ['vtex', 'rgb(255,71,133)', null],
      [' ', null, null],
      ['x', 'rgb(255,135,0)', null],
      [' ', null, null],
      ['ERR', null, '#ff8a94'],
      [' ', null, null],
      ['open', '#fbbf24', null],
    ]);
    expect(ansiLine('still yellow' + E + '39m', st).s?.[0]?.f).toBe('#fbbf24');
  });
  it('keeps the last visible segment of a progress line', () => {
    const c = ansiLine('10%\r' + E + '2K' + E + '36m100%' + E + '39m\tdone', {});
    expect(c.t).toBe('100%    done');
    expect(c.s?.[0]?.f).toBe('#5eead4');
    expect(ansiLine('   ' + E + '0m', {})).toEqual({ t: '', s: null });
  });
});
