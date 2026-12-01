import { describe, expect, it } from 'vitest';
import type { MdBlock, MdListItem, MdSpan } from './markdown.js';
import { mdBlocks, mdDocument, mdInline, mdSafeLink } from './markdown.js';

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
const at = (blocks: readonly MdBlock[], i: number): MdBlock => {
  const b = blocks[i];
  if (!b) throw new Error('no block ' + i);
  return b;
};
const p = (t: string): MdBlock => ({ t: 'p', text: t });
const item = (blocks: MdBlock[], task: boolean | null = null): MdListItem => ({ task, blocks });
const plain = (t: string): MdSpan => ({ t: 'text', text: t });

describe('mdBlocks', () => {
  it('splits a document into blocks', () => {
    const blocks = mdBlocks(text);
    expect(blocks.map((b) => b.t)).toEqual(['p', 'h', 'p', 'table', 'quote', 'quote', 'ul', 'ol', 'code', 'hr', 'p']);
    expect(at(blocks, 0)).toEqual(
      p(
        'Retrieves all existing [schemas](https://developers.vtex.com/docs/guides/x) for a **given** data entity.\nSecond line of the same paragraph.',
      ),
    );
    expect(at(blocks, 1)).toEqual(expect.objectContaining({ level: 2, text: 'Permissions' }));
    expect(at(blocks, 3)).toEqual(
      expect.objectContaining({
        head: ['**Product**', '**Category**', '**Resource**'],
        align: [null, null, null],
        rows: [
          ['Dynamic Storage', 'Generic resources', '**Read only documents**'],
          ['Dynamic Storage', 'Generic resources', 'Full access'],
        ],
      }),
    );
    expect(at(blocks, 4)).toEqual(
      expect.objectContaining({
        kind: 'danger',
        alert: null,
        blocks: [p('To prevent problems, read the [best practices](https://help.vtex.com/x).')],
      }),
    );
    const fifth = at(blocks, 5);
    expect(fifth).toEqual(expect.objectContaining({ kind: 'info' }));
    expect(fifth.t === 'quote' ? fifth.blocks[0] : null).toEqual(p('Master Data v2 is *not* compatible.'));
    expect(at(blocks, 6)).toEqual({
      t: 'ul',
      tight: true,
      items: [item([p('first item')]), item([p('second item\ncontinues here')])],
    });
    expect(at(blocks, 7)).toEqual({ t: 'ol', start: 1, tight: true, items: [item([p('one')]), item([p('two')])] });
    expect(at(blocks, 8)).toEqual({ t: 'code', lang: 'json', text: '{ "a": 1 }' });
  });
  it('handles plain quotes, empty input and text that only looks like markup', () => {
    expect(mdBlocks('> plain quote\n> second line')[0]).toEqual({
      t: 'quote',
      kind: 'note',
      alert: null,
      blocks: [p('plain quote\nsecond line')],
    });
    expect(mdBlocks('')).toEqual([]);
    expect(mdBlocks('#nospace\n|not|a table').map((b) => b.t)).toEqual(['p']);
  });
});

describe('mdBlocks headings', () => {
  it('reads ATX headings, their optional closing hashes and a hash that belongs to the text', () => {
    expect(mdBlocks('# One\n###### Six ##\n## C#\n#\n####### seven')).toEqual([
      { t: 'h', level: 1, text: 'One' },
      { t: 'h', level: 6, text: 'Six' },
      { t: 'h', level: 2, text: 'C#' },
      { t: 'h', level: 1, text: '' },
      p('####### seven'),
    ]);
  });
  it('reads setext headings underlined with = and -', () => {
    expect(mdBlocks('Title\n=====\n\nSub title\non two lines\n---\n\ntext')).toEqual([
      { t: 'h', level: 1, text: 'Title' },
      { t: 'h', level: 2, text: 'Sub title\non two lines' },
      p('text'),
    ]);
  });
});

describe('mdBlocks paragraphs', () => {
  it('keeps the line breaks of a paragraph, trailing spaces included, for the inline reader', () => {
    expect(mdBlocks('one  \n   two\\\nthree   ')).toEqual([p('one  \ntwo\\\nthree')]);
  });
  it('lets only a list that starts at 1 interrupt a paragraph', () => {
    expect(mdBlocks('In the year\n2024. it rained\n1. first').map((b) => b.t)).toEqual(['p', 'ol']);
    expect(at(mdBlocks('In the year\n2024. it rained'), 0)).toEqual(p('In the year\n2024. it rained'));
  });
});

describe('mdBlocks code', () => {
  it('reads backtick and tilde fences with their language, and keeps the inner indentation', () => {
    expect(mdBlocks('```TypeScript extra words\n  const a = 1\n\n```\n~~~\n```not a close\n~~~')).toEqual([
      { t: 'code', lang: 'typescript', text: '  const a = 1\n' },
      { t: 'code', lang: '', text: '```not a close' },
    ]);
  });
  it('removes the indentation of the fence from the lines and runs an unclosed fence to the end', () => {
    expect(mdBlocks('  ````\n  a\n    b\n c\n````` \nafter\n```\nopen')).toEqual([
      { t: 'code', lang: '', text: 'a\n  b\nc' },
      p('after'),
      { t: 'code', lang: '', text: 'open' },
    ]);
  });
  it('reads indented code, blank lines inside it included', () => {
    expect(mdBlocks('    a <b>\n\n    \tc\n\npara')).toEqual([
      { t: 'code', lang: '', text: 'a <b>\n\n    c' },
      p('para'),
    ]);
  });
});

describe('mdBlocks lists', () => {
  it('nests bulleted and numbered lists to any depth', () => {
    expect(mdBlocks('- a\n  - b\n    1. c\n       - d\n- e')).toEqual([
      {
        t: 'ul',
        tight: true,
        items: [
          item([
            p('a'),
            {
              t: 'ul',
              tight: true,
              items: [
                item([
                  p('b'),
                  {
                    t: 'ol',
                    start: 1,
                    tight: true,
                    items: [item([p('c'), { t: 'ul', tight: true, items: [item([p('d')])] }])],
                  },
                ]),
              ],
            },
          ]),
          item([p('e')]),
        ],
      },
    ]);
  });
  it('keeps the start of a numbered list and the ) delimiter', () => {
    expect(mdBlocks('3. three\n4. four\n\n7) seven')).toEqual([
      { t: 'ol', start: 3, tight: true, items: [item([p('three')]), item([p('four')])] },
      { t: 'ol', start: 7, tight: true, items: [item([p('seven')])] },
    ]);
  });
  it('starts a new list when the bullet changes', () => {
    expect(mdBlocks('- a\n* b\n+ c').map((b) => (b.t === 'ul' ? b.items.length : 0))).toEqual([1, 1, 1]);
  });
  it('reads task items, checked or not, and leaves brackets that are not a task alone', () => {
    expect(mdBlocks('- [ ] todo\n- [x] done\n- [X] Done too\n- [y] no\n- []\n1. [ ] numbered')).toEqual([
      {
        t: 'ul',
        tight: true,
        items: [
          item([p('todo')], false),
          item([p('done')], true),
          item([p('Done too')], true),
          item([p('[y] no')]),
          item([p('[]')]),
        ],
      },
      { t: 'ol', start: 1, tight: true, items: [item([p('numbered')], false)] },
    ]);
  });
  it('marks a list with blank lines between its items as loose and keeps several paragraphs in one item', () => {
    expect(mdBlocks('- a\n\n- b\n\n  more b\n\nafter')).toEqual([
      { t: 'ul', tight: false, items: [item([p('a')]), item([p('b'), p('more b')])] },
      p('after'),
    ]);
  });
  it('takes a lazy line into the item and holds code and quotes inside an item', () => {
    expect(mdBlocks('- one\nlazy\n- two\n  ```\n  x\n  ```\n  > q')).toEqual([
      {
        t: 'ul',
        tight: true,
        items: [
          item([p('one\nlazy')]),
          item([
            p('two'),
            { t: 'code', lang: '', text: 'x' },
            { t: 'quote', kind: 'note', alert: null, blocks: [p('q')] },
          ]),
        ],
      },
    ]);
  });
  it('reads a rule made of bullets as a rule, not as a list', () => {
    expect(mdBlocks('- - -\n* * *\n- a').map((b) => b.t)).toEqual(['hr', 'hr', 'ul']);
  });
});

describe('mdBlocks quotes', () => {
  it('nests quotes and takes lazy lines in', () => {
    expect(mdBlocks('> outer\n>> inner\nlazy\n\n> again')).toEqual([
      {
        t: 'quote',
        kind: 'note',
        alert: null,
        blocks: [p('outer'), { t: 'quote', kind: 'note', alert: null, blocks: [p('inner\nlazy')] }],
      },
      { t: 'quote', kind: 'note', alert: null, blocks: [p('again')] },
    ]);
  });
  it('reads the GitHub alerts and names them', () => {
    const kinds = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'].map((k) => {
      const b = at(mdBlocks('> [!' + k + ']\n> Body of ' + k.toLowerCase()), 0);
      return b.t === 'quote' ? [b.kind, b.alert, b.blocks] : null;
    });
    expect(kinds).toEqual([
      ['info', 'Note', [p('Body of note')]],
      ['tip', 'Tip', [p('Body of tip')]],
      ['important', 'Important', [p('Body of important')]],
      ['warn', 'Warning', [p('Body of warning')]],
      ['danger', 'Caution', [p('Body of caution')]],
    ]);
    expect(at(mdBlocks('> [!note]\n> lower case'), 0)).toEqual(expect.objectContaining({ alert: 'Note' }));
    expect(at(mdBlocks('> [!OTHER]\n> x'), 0)).toEqual(expect.objectContaining({ kind: 'note', alert: null }));
  });
});

describe('mdBlocks tables', () => {
  it('reads the alignment of each column and pads or cuts rows to the head', () => {
    expect(mdBlocks('| a | b | c | d |\n|:--|:-:|--:|-|\n| 1 | 2 |\n| 1 | 2 | 3 | 4 | 5 |')).toEqual([
      {
        t: 'table',
        head: ['a', 'b', 'c', 'd'],
        align: ['left', 'center', 'right', null],
        rows: [
          ['1', '2', '', ''],
          ['1', '2', '3', '4'],
        ],
      },
    ]);
  });
  it('splits cells on pipes that are not escaped and reads tables without outer pipes', () => {
    expect(mdBlocks('a | b\n--- | ---\n`x \\| y` | z\nno pipe row')).toEqual([
      {
        t: 'table',
        head: ['a', 'b'],
        align: [null, null],
        rows: [
          ['`x | y`', 'z'],
          ['no pipe row', ''],
        ],
      },
    ]);
  });
  it('is not a table when the delimiter row has another number of cells', () => {
    expect(mdBlocks('a | b\n--').map((b) => b.t)).toEqual(['h']);
  });
});

describe('mdBlocks raw HTML and depth', () => {
  it('keeps raw HTML as text of a paragraph', () => {
    expect(mdBlocks('<script>alert(1)</script>\n<img src=x onerror=alert(1)>')).toEqual([
      p('<script>alert(1)</script>\n<img src=x onerror=alert(1)>'),
    ]);
  });
  it('stops nesting quotes and lists past a safe depth instead of overflowing the stack', () => {
    const deep = mdBlocks('>'.repeat(5000) + ' bottom');
    let depth = 0,
      b: MdBlock | undefined = deep[0];
    while (b && b.t === 'quote') {
      depth++;
      b = b.blocks[0];
    }
    expect(depth).toBeLessThanOrEqual(32);
    expect(b?.t).toBe('p');
    const lines = Array.from({ length: 3000 }, (_, n) => ' '.repeat(n * 2) + '- x').join('\n');
    expect(() => mdBlocks(lines)).not.toThrow();
  });
});

describe('mdDocument reference links', () => {
  it('collects link definitions, removes them from the text and leaves code alone', () => {
    const doc = mdDocument(
      '[Docs]: https://a.test/docs "Title"\n[img]: <./pic.png>\n\nSee [the docs][docs].\n\n```\n[no]: https://b.test\n```',
    );
    expect([...doc.refs.entries()]).toEqual([
      ['docs', 'https://a.test/docs'],
      ['img', './pic.png'],
    ]);
    expect(doc.blocks).toEqual([p('See [the docs][docs].'), { t: 'code', lang: '', text: '[no]: https://b.test' }]);
  });
  it('does not take a definition out of the middle of a paragraph', () => {
    expect(mdDocument('text\n[x]: https://a.test').refs.size).toBe(0);
  });
  it('keeps a footnote and its definition as text instead of dropping them', () => {
    const doc = mdDocument('Text[^1].\n\n[^1]: note\n\n[^2]: https://a.test');
    expect(doc.refs.size).toBe(0);
    expect(doc.blocks).toEqual([p('Text[^1].'), p('[^1]: note'), p('[^2]: https://a.test')]);
    expect(mdInline('Text[^1].', doc.refs)).toEqual([{ t: 'text', text: 'Text[^1].' }]);
  });
});

describe('mdInline', () => {
  it('reads links, code, bold, italics and bare URLs', () => {
    expect(
      mdInline(
        'See [the **guide**](https://a.b/c "t"), `code *x*`, **bold `c`** and *soft*; 2 * 3 * 4, <https://x.y/z> or https://plain.link/a.',
      ),
    ).toEqual([
      plain('See '),
      { t: 'link', href: 'https://a.b/c', kids: [plain('the '), { t: 'b', kids: [plain('guide')] }] },
      plain(', '),
      { t: 'code', text: 'code *x*' },
      plain(', '),
      { t: 'b', kids: [plain('bold '), { t: 'code', text: 'c' }] },
      plain(' and '),
      { t: 'i', kids: [plain('soft')] },
      plain('; 2 * 3 * 4, '),
      { t: 'link', href: 'https://x.y/z', kids: [plain('https://x.y/z')] },
      plain(' or '),
      { t: 'link', href: 'https://plain.link/a', kids: [plain('https://plain.link/a')] },
      plain('.'),
    ]);
  });
  it('unescapes, breaks at <br> and keeps unsafe hrefs as written', () => {
    expect(mdInline('a<br>b \\_c\\_ [x](javascript:alert(1))')).toEqual([
      plain('a'),
      { t: 'br' },
      plain('b _c_ '),
      { t: 'link', href: 'javascript:alert(1', kids: [plain('x')] },
      plain(')'),
    ]);
  });
  it('reads underscores, bold italics and strikethrough, and leaves underscores inside words', () => {
    expect(mdInline('_it_ __bold__ ***both*** ~~gone~~ ~one~ snake_case_name')).toEqual([
      { t: 'i', kids: [plain('it')] },
      plain(' '),
      { t: 'b', kids: [plain('bold')] },
      plain(' '),
      { t: 'b', kids: [{ t: 'i', kids: [plain('both')] }] },
      plain(' '),
      { t: 's', kids: [plain('gone')] },
      plain(' '),
      { t: 's', kids: [plain('one')] },
      plain(' snake_case_name'),
    ]);
  });
  it('nests emphasis and reads italics inside a word with stars', () => {
    expect(mdInline('**a *b* c** un*frigging*believable')).toEqual([
      { t: 'b', kids: [plain('a '), { t: 'i', kids: [plain('b')] }, plain(' c')] },
      plain(' un'),
      { t: 'i', kids: [plain('frigging')] },
      plain('believable'),
    ]);
  });
  it('leaves delimiters with no partner as text', () => {
    expect(mdInline('**open and *half ~~x')).toEqual([plain('**open and *half ~~x')]);
  });
  it('turns two trailing spaces or a backslash at the end of a line into a break, and other line ends into spaces', () => {
    expect(mdInline('one  \ntwo\\\nthree\nfour')).toEqual([
      plain('one'),
      { t: 'br' },
      plain('two'),
      { t: 'br' },
      plain('three four'),
    ]);
  });
  it('reads code spans with longer fences, trims one space and keeps a lone backtick', () => {
    expect(mdInline('``a ` b`` and ` `` ` and `open')).toEqual([
      { t: 'code', text: 'a ` b' },
      plain(' and '),
      { t: 'code', text: '``' },
      plain(' and `open'),
    ]);
  });
  it('reads reference links, collapsed and shortcut ones, and leaves unknown labels as text', () => {
    const refs = new Map([
      ['docs', 'https://a.test/docs'],
      ['the site', 'https://a.test'],
    ]);
    expect(mdInline('[Read][DOCS], [docs][], [the  site] and [missing][nope]', refs)).toEqual([
      { t: 'link', href: 'https://a.test/docs', kids: [plain('Read')] },
      plain(', '),
      { t: 'link', href: 'https://a.test/docs', kids: [plain('docs')] },
      plain(', '),
      { t: 'link', href: 'https://a.test', kids: [plain('the  site')] },
      plain(' and [missing][nope]'),
    ]);
  });
  it('reads images, inline and by reference, with their alt text in plain words', () => {
    const refs = new Map([['logo', 'img/logo.png']]);
    expect(mdInline('![The *app*](./shot.png "Shot") ![logo] ![x](<a b.png>)', refs)).toEqual([
      { t: 'img', src: './shot.png', alt: 'The app' },
      plain(' '),
      { t: 'img', src: 'img/logo.png', alt: 'logo' },
      plain(' '),
      { t: 'img', src: 'a b.png', alt: 'x' },
    ]);
  });
  it('balances parentheses in a web address and stops an unsafe one at the first parenthesis', () => {
    expect(mdInline('[w](https://en.wikipedia.org/wiki/Foo_(bar)) [j](javascript:void(0))')).toEqual([
      { t: 'link', href: 'https://en.wikipedia.org/wiki/Foo_(bar)', kids: [plain('w')] },
      plain(' '),
      { t: 'link', href: 'javascript:void(0', kids: [plain('j')] },
      plain(')'),
    ]);
  });
  it('reads autolinks of any scheme, bare www addresses and trims trailing punctuation', () => {
    expect(mdInline('<vtex:x> www.vtex.com, (see https://a.test/b_(c)) and https://a.test/x?y=1!')).toEqual([
      { t: 'link', href: 'vtex:x', kids: [plain('vtex:x')] },
      plain(' '),
      { t: 'link', href: 'http://www.vtex.com', kids: [plain('www.vtex.com')] },
      plain(', (see '),
      { t: 'link', href: 'https://a.test/b_(c)', kids: [plain('https://a.test/b_(c)')] },
      plain(') and '),
      { t: 'link', href: 'https://a.test/x?y=1', kids: [plain('https://a.test/x?y=1')] },
      plain('!'),
    ]);
  });
  it('shows raw HTML as text and decodes entities into text', () => {
    expect(mdInline('<b onclick="x">hi</b> &lt;i&gt; &amp; &copy; &#65;&#x42; &bogus; &#0;')).toEqual([
      plain('<b onclick="x">hi</b> <i> & © AB &bogus; �'),
    ]);
  });
  it('keeps a bracket with no link after it as text', () => {
    expect(mdInline('[a] [b](not closed and ![c]')).toEqual([plain('[a] [b](not closed and ![c]')]);
  });
  it('stays fast on input made to make a parser backtrack', () => {
    const started = Date.now();
    mdInline('*a '.repeat(20000) + '[x'.repeat(20000) + '`'.repeat(5000) + '_b '.repeat(20000));
    mdBlocks(('> - ' + '*x '.repeat(200) + '\n').repeat(500));
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it('stops nesting emphasis past a safe depth', () => {
    expect(() => mdInline('*_'.repeat(5000) + 'x' + '_*'.repeat(5000))).not.toThrow();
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
      mdSafeLink('file:///etc/passwd'),
      mdSafeLink('vtex:x'),
      mdSafeLink(' https://a.b'),
    ]).toEqual([true, true, false, false, false, false, false, false, false]);
  });
});
describe('mdInline brackets and code', () => {
  it('does not end a link text at a bracket inside a code span', () => {
    expect(mdInline('[a `b]` c](https://a.test)')).toEqual([
      { t: 'link', href: 'https://a.test', kids: [plain('a '), { t: 'code', text: 'b]' }, plain(' c')] },
    ]);
  });
  it('stays fast on many lone backticks', () => {
    const started = Date.now();
    mdInline('` a ['.repeat(30000));
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
describe('mdInline on hostile input', () => {
  it.each([
    ['open link destinations', '[a]('.repeat(100000)],
    ['deeply nested brackets', '['.repeat(100000) + ']'.repeat(100000)],
    ['open titles', '[a](b "'.repeat(20000)],
    ['open reference labels', '[a]['.repeat(20000)],
    ['open angle destinations', '[a](<'.repeat(20000)],
    ['open autolinks', '<a:'.repeat(20000)],
    ['long bare addresses', ('https://' + 'a'.repeat(3000) + ' ').repeat(50)],
    ['open entities', '&amp'.repeat(20000)],
    ['a long paragraph of words that start like addresses', 'hello world '.repeat(60000)],
  ])('reads %s in linear time', (_, src) => {
    const started = Date.now();
    mdInline(src);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
const elapsed = (run: () => void): number => {
  const started = performance.now();
  run();
  return performance.now() - started;
};
const renderAll = (src: string): void => {
  const doc = mdDocument(src);
  const walk = (b: MdBlock): void => {
    if (b.t === 'p' || b.t === 'h') mdInline(b.text, doc.refs);
    if (b.t === 'table') for (const cell of [...b.head, ...b.rows.flat()]) mdInline(cell, doc.refs);
    if (b.t === 'quote') b.blocks.forEach(walk);
    if (b.t === 'ul' || b.t === 'ol') for (const it of b.items) it.blocks.forEach(walk);
  };
  doc.blocks.forEach(walk);
};
const scalesLinearly = (make: (n: number) => string, n: number, run: (src: string) => void): void => {
  const small = make(n),
    big = make(n * 4);
  run(small);
  const a = Math.min(
      elapsed(() => run(small)),
      elapsed(() => run(small)),
    ),
    b = Math.min(
      elapsed(() => run(big)),
      elapsed(() => run(big)),
    );
  expect(b, 'took ' + Math.round(b) + ' ms for 4× the input').toBeLessThan(1500);
  expect(b, 'grew from ' + a.toFixed(1) + ' ms to ' + b.toFixed(1) + ' ms for 4× the input').toBeLessThan(
    Math.max(8 * a, 40),
  );
};
describe('mdDocument and mdInline grow linearly with hostile input', () => {
  it.each<readonly [string, (n: number) => string]>([
    ['emphasis that never closes', (n) => '*a '.repeat(n) + 'a*'],
    ['strong emphasis that never closes', (n) => '**a '.repeat(n) + 'a**'],
    ['underscores that never close', (n) => '_a '.repeat(n) + 'a_'],
    ['tildes that never close', (n) => '~a '.repeat(n) + 'a~'],
    ['a link text full of stars', (n) => '[' + '*a '.repeat(n) + 'a*](https://a.test)'],
    ['a link text of bare stars', (n) => '[' + '*'.repeat(n * 3) + '](https://a.test)'],
    ['many short lines', (n) => 'word\n'.repeat(n)],
    ['many lines with trailing spaces', (n) => 'word  \n'.repeat(n)],
    ['alert quotes', (n) => '> [!NOTE]\n'.repeat(n)],
    ['nested quotes', (n) => '> > > a\n'.repeat(n)],
    ['a quote with lazy lines', (n) => '> a\n' + 'b\n'.repeat(n)],
    ['long lists', (n) => '- a\n  - b\n'.repeat(n)],
    ['a huge table', (n) => 'a|b\n-|-\n' + 'x|*y*\n'.repeat(n)],
    ['code spans', (n) => '`a'.repeat(n)],
    ['brackets', (n) => '[a]('.repeat(n)],
  ])('%s', (_, make) => scalesLinearly(make, 4000, renderAll));
  it.each<readonly [string, (n: number) => string]>([
    ['a paragraph of many short lines', (n) => 'word\n'.repeat(n)],
    ['a paragraph of lines with one trailing space', (n) => 'word \n'.repeat(n)],
    ['a megabyte of alert lines', (n) => '> [!NOTE]\n'.repeat(n)],
  ])('%s, at the size of a large file', (_, make) => scalesLinearly(make, 25000, renderAll));
});
