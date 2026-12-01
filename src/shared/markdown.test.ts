import { describe, expect, it } from 'vitest';
import type { MdBlock } from './markdown.js';
import { mdBlocks, mdInline, mdSafeLink } from './markdown.js';

const text = [
  'Retrieves all existing [schemas](https://developers.vtex.com/docs/guides/x) for a **given** data entity.',
  'Second line of the same paragraph.',
  '',
  '## Permissions',
  '',
  'Any user needs `403`-free access:',
  '',
  '| **Product** | **Category** | **Resource** |',
  '| --------------- | ----------------- | ----------------- |',
  '| Dynamic Storage | Generic resources | **Read only documents** |',
  '| Dynamic Storage | Generic resources | Full access |',
  '',
  '> ❗ To prevent problems, read the [best practices](https://help.vtex.com/x).',
  '',
  '>ℹ️ Master Data v2 is *not* compatible.',
  '',
  '- first item',
  '- second item',
  '  continues here',
  '',
  '1. one',
  '2. two',
  '',
  '```json',
  '{ "a": 1 }',
  '```',
  '',
  '---',
  'Last one.',
].join('\r\n');
const at = (blocks: MdBlock[], i: number): MdBlock => {
  const b = blocks[i];
  if (!b) throw new Error('no block ' + i);
  return b;
};

describe('mdBlocks', () => {
  it('splits a document into blocks', () => {
    const blocks = mdBlocks(text);
    expect(blocks.map((b) => b.t)).toEqual(['p', 'h', 'p', 'table', 'quote', 'quote', 'ul', 'ol', 'code', 'hr', 'p']);
    expect(at(blocks, 0)).toEqual(
      expect.objectContaining({
        text: 'Retrieves all existing [schemas](https://developers.vtex.com/docs/guides/x) for a **given** data entity. Second line of the same paragraph.',
      }),
    );
    expect(at(blocks, 1)).toEqual(expect.objectContaining({ level: 2, text: 'Permissions' }));
    expect(at(blocks, 3)).toEqual(
      expect.objectContaining({
        head: ['**Product**', '**Category**', '**Resource**'],
        rows: [
          ['Dynamic Storage', 'Generic resources', '**Read only documents**'],
          ['Dynamic Storage', 'Generic resources', 'Full access'],
        ],
      }),
    );
    expect(at(blocks, 4)).toEqual(
      expect.objectContaining({
        kind: 'danger',
        blocks: [{ t: 'p', text: 'To prevent problems, read the [best practices](https://help.vtex.com/x).' }],
      }),
    );
    const fifth = at(blocks, 5);
    expect(fifth).toEqual(expect.objectContaining({ kind: 'info' }));
    expect(fifth.t === 'quote' ? fifth.blocks[0] : null).toEqual(
      expect.objectContaining({ text: 'Master Data v2 is *not* compatible.' }),
    );
    expect(at(blocks, 6)).toEqual(expect.objectContaining({ items: ['first item', 'second item continues here'] }));
    expect(at(blocks, 7)).toEqual(expect.objectContaining({ items: ['one', 'two'] }));
    expect(at(blocks, 8)).toEqual(expect.objectContaining({ text: '{ "a": 1 }' }));
  });
  it('handles plain quotes, empty input and text that only looks like markup', () => {
    expect(mdBlocks('> plain quote\n> second line')[0]).toEqual({
      t: 'quote',
      kind: 'note',
      blocks: [{ t: 'p', text: 'plain quote second line' }],
    });
    expect(mdBlocks('')).toEqual([]);
    expect(mdBlocks('#nospace\n|not|a table').map((b) => b.t)).toEqual(['p']);
  });
});
describe('mdInline', () => {
  it('reads links, code, bold, italics and bare URLs', () => {
    expect(
      mdInline(
        'See [the **guide**](https://a.b/c "t"), `code *x*`, **bold `c`** and *soft*; 2 * 3 * 4, <https://x.y/z> or https://plain.link/a.',
      ),
    ).toEqual([
      { t: 'text', text: 'See ' },
      {
        t: 'link',
        href: 'https://a.b/c',
        kids: [
          { t: 'text', text: 'the ' },
          { t: 'b', kids: [{ t: 'text', text: 'guide' }] },
        ],
      },
      { t: 'text', text: ', ' },
      { t: 'code', text: 'code *x*' },
      { t: 'text', text: ', ' },
      {
        t: 'b',
        kids: [
          { t: 'text', text: 'bold ' },
          { t: 'code', text: 'c' },
        ],
      },
      { t: 'text', text: ' and ' },
      { t: 'i', kids: [{ t: 'text', text: 'soft' }] },
      { t: 'text', text: '; 2 * 3 * 4, ' },
      { t: 'link', href: 'https://x.y/z', kids: [{ t: 'text', text: 'https://x.y/z' }] },
      { t: 'text', text: ' or ' },
      { t: 'link', href: 'https://plain.link/a', kids: [{ t: 'text', text: 'https://plain.link/a' }] },
      { t: 'text', text: '.' },
    ]);
  });
  it('unescapes, drops <br> and keeps unsafe hrefs as written', () => {
    expect(mdInline('a<br>b \\_c\\_ [x](javascript:alert(1))')).toEqual([
      { t: 'text', text: 'a b _c_ ' },
      { t: 'link', href: 'javascript:alert(1', kids: [{ t: 'text', text: 'x' }] },
      { t: 'text', text: ')' },
    ]);
  });
});
describe('mdSafeLink', () => {
  it('accepts only http and https URLs', () => {
    expect([
      mdSafeLink('https://a.b/c'),
      mdSafeLink('HTTP://a.b'),
      mdSafeLink('javascript:alert(1'),
      mdSafeLink('#anchor'),
      mdSafeLink('//evil.com'),
      mdSafeLink('data:text/html,x'),
    ]).toEqual([true, true, false, false, false, false]);
  });
});
