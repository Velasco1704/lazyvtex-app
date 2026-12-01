import { describe, expect, it } from 'vitest';
import { markTerms, rankFiles } from './fuzzy.js';

const files = [
  'react/Minicart.tsx',
  'react/MinicartTotal.tsx',
  'store/blocks/header.jsonc',
  'store/blocks/pdp/product.jsonc',
  'styles/css/vtex.menu.css',
  'manifest.json',
  'docs/total-cost.md',
];
const names = (q: string): string[] => rankFiles(files, q).list;

describe('rankFiles', () => {
  it('ranks names that start with the word first, then words inside the name', () => {
    expect(names('mini total')).toEqual(['react/MinicartTotal.tsx']);
    expect(names('total')[0]).toBe('docs/total-cost.md');
    expect(names('total')[1]).toBe('react/MinicartTotal.tsx');
    expect(names('menu')[0]).toBe('styles/css/vtex.menu.css');
    expect(names('blocks/pdp')).toEqual(['store/blocks/pdp/product.jsonc']);
  });
  it('still finds letters in order and drops what does not match', () => {
    expect(names('hdr')).toEqual(['store/blocks/header.jsonc']);
    expect(names('zzz')).toEqual([]);
    expect(rankFiles(files, '').total).toBe(files.length);
    expect(rankFiles(files, 'MANIFEST').list[0]).toBe('manifest.json');
  });
  it('ranks a path whose lower-case form is longer than the path', () => {
    expect('İ'.toLowerCase()).toHaveLength(2);
    expect(rankFiles(['İİ/ab', 'x/y'], 'b').list).toEqual(['İİ/ab']);
    expect(rankFiles(['src/İconbar.tsx', 'src/İconBar.tsx', 'İ/foo-bar.ts'], 'bar').list).toEqual([
      'İ/foo-bar.ts',
      'src/İconBar.tsx',
      'src/İconbar.tsx',
    ]);
    expect(rankFiles(['İstanbul/a.md', 'b/İstanbul.md'], 'istanbul').list).toEqual(['b/İstanbul.md', 'İstanbul/a.md']);
  });
});
describe('markTerms', () => {
  it('splits a name into matched and unmatched parts', () => {
    expect(markTerms('MinicartTotal.tsx', ['mini', 'total'])).toEqual([
      ['Mini', true],
      ['cart', false],
      ['Total', true],
      ['.tsx', false],
    ]);
    expect(markTerms('a.css', [])).toEqual([['a.css', false]]);
  });
});
