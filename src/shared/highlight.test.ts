import { describe, expect, it } from 'vitest';
import { highlight, highlightTokens, langNamed, langOf } from './highlight.js';

describe('langOf', () => {
  it('names the language of a file', () => {
    expect(langOf('store/blocks/header.jsonc').name).toBe('JSON with Comments');
    expect(langOf('react/A.tsx').name).toBe('TypeScript JSX');
    expect(langOf('LICENSE').rules).toBe(null);
  });
});
describe('highlight', () => {
  it('colours JSON and escapes HTML', () => {
    expect(highlight('{ "a": "<b>&", "n": -1.5e3, "t": null } // x', langOf('a.jsonc'))).toBe(
      '{ <span class="tk">"a"</span><span class="tp">:</span> <span class="ts">"&lt;b&gt;&amp;"</span><span class="tp">,</span> <span class="tk">"n"</span><span class="tp">:</span> <span class="tn">-1.5e3</span><span class="tp">,</span> <span class="tk">"t"</span><span class="tp">:</span> <span class="tl">null</span> } <span class="tc">// x</span>',
    );
    expect(highlight('<script>&', langOf('x.txt'))).toBe('&lt;script&gt;&amp;');
  });
  it.each([
    ['a.ts', 'const s = `a ${b}`; /* c */ return 1'],
    ['a.css', '@media (max-width:10px){.a{color:#fff}} /* c */'],
    ['a.graphql', 'type Query { a(id: ID!): String @cacheControl } # c'],
    ['a.yml', 'name: x # c\n- item: "y"\n'],
    ['a.md', '# Title\n`code` [l](u)\n'],
    ['a.html', '<!-- c --><a href="x">y</a>'],
  ])('%s: colouring never changes the text', (file, src) => {
    const out = highlight(src, langOf(file));
    expect(
      out
        .replace(/<span class="t\w">|<\/span>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&'),
    ).toBe(src);
    expect(out).toMatch(/<span class="t\w">/);
  });
});
describe('langNamed', () => {
  it('finds a language by the name a fenced block gives it, aliases included', () => {
    expect(
      ['json', 'TypeScript', 'javascript', 'ts', 'yml', 'markdown', 'graphql', 'html', 'bash', '', 'constructor'].map(
        (n) => langNamed(n).name,
      ),
    ).toEqual([
      'JSON',
      'TypeScript',
      'JavaScript',
      'TypeScript',
      'YAML',
      'Markdown',
      'GraphQL',
      'HTML',
      'Plain text',
      'Plain text',
      'Plain text',
    ]);
  });
});
describe('highlightTokens', () => {
  it('splits text into class and text pairs that cover all of it, with no HTML escaping', () => {
    const src = '{ "a": "<b>&" } // x';
    const tokens = highlightTokens(src, langOf('a.json'));
    expect(tokens.map(([, t]) => t).join('')).toBe(src);
    expect(tokens).toEqual([
      ['', '{ '],
      ['k', '"a"'],
      ['p', ':'],
      ['', ' '],
      ['s', '"<b>&"'],
      ['', ' } '],
      ['c', '// x'],
    ]);
    expect(highlightTokens('<script>', langNamed('nope'))).toEqual([['', '<script>']]);
  });
  it('gives the same colours as the HTML highlighter', () => {
    const src = 'const a = `x` // c';
    const html = highlightTokens(src, langOf('a.ts'))
      .map(([c, t]) => (c ? '<span class="t' + c + '">' + t + '</span>' : t))
      .join('');
    expect(html).toBe(highlight(src, langOf('a.ts')));
  });
});

describe('highlightTokens on ordinary code', () => {
  it.each([
    [
      'json',
      '{\n  "name": "a \\"b\\"",\n  "n": [1, -2.5e3],\n  "ok": true // c\n}',
      [
        ['', '{\n  '],
        ['k', '"name"'],
        ['p', ':'],
        ['', ' '],
        ['s', '"a \\"b\\""'],
        ['p', ','],
        ['', '\n  '],
        ['k', '"n"'],
        ['p', ':'],
        ['', ' ['],
        ['n', '1'],
        ['p', ','],
        ['', ' '],
        ['n', '-2.5e3'],
        ['', ']'],
        ['p', ','],
        ['', '\n  '],
        ['k', '"ok"'],
        ['p', ':'],
        ['', ' '],
        ['l', 'true'],
        ['', ' '],
        ['c', '// c'],
        ['', '\n}'],
      ],
    ],
    [
      'ts',
      "import { a } from './a';\nconst s = 'it\\'s', t = `x ${a}\n y`; /* c\n d */\nexport default 42;",
      [
        ['w', 'import'],
        ['', ' { a } '],
        ['w', 'from'],
        ['', ' '],
        ['s', "'./a'"],
        ['', ';\n'],
        ['w', 'const'],
        ['', ' s = '],
        ['s', "'it\\'s'"],
        ['', ', t = '],
        ['s', '`x ${a}\n y`'],
        ['', '; '],
        ['c', '/* c\n d */'],
        ['', '\n'],
        ['w', 'export'],
        ['', ' '],
        ['w', 'default'],
        ['', ' '],
        ['n', '42'],
        ['', ';'],
      ],
    ],
    [
      'css',
      '@media (max-width: 10px) {\n  a:hover, b:focus {\n    color: #fff;\n    margin: -1.5rem 0;\n    content: "x;y";\n  }\n}',
      [
        ['w', '@media'],
        ['', ' (max-width: '],
        ['n', '10px'],
        ['', ') {\n  a:hover, b:focus {\n    '],
        ['k', 'color'],
        ['p', ':'],
        ['', ' '],
        ['n', '#fff'],
        ['', ';\n    '],
        ['k', 'margin'],
        ['p', ':'],
        ['', ' '],
        ['n', '-1.5rem'],
        ['', ' '],
        ['n', '0'],
        ['', ';\n    '],
        ['k', 'content'],
        ['p', ':'],
        ['', ' '],
        ['s', '"x;y"'],
        ['', ';\n  }\n}'],
      ],
    ],
    [
      'graphql',
      'query Q($id: ID!) {\n  a(id: $id) @cached { b }\n}\n"""doc"""\n# c',
      [
        ['w', 'query'],
        ['', ' Q('],
        ['l', '$id'],
        ['', ': ID!) {\n  a(id: '],
        ['l', '$id'],
        ['', ') '],
        ['l', '@cached'],
        ['', ' { b }\n}\n'],
        ['s', '"""doc"""'],
        ['', '\n'],
        ['c', '# c'],
      ],
    ],
    [
      'yaml',
      'name: app\n\n  - item: "y"\nflag: yes # c\nn: 12',
      [
        ['k', 'name'],
        ['p', ':'],
        ['', ' app\n\n  - '],
        ['k', 'item'],
        ['p', ':'],
        ['', ' '],
        ['s', '"y"'],
        ['', '\n'],
        ['k', 'flag'],
        ['p', ':'],
        ['', ' '],
        ['l', 'yes'],
        ['', ' '],
        ['c', '# c'],
        ['', '\n'],
        ['k', 'n'],
        ['p', ':'],
        ['', ' '],
        ['n', '12'],
      ],
    ],
    [
      'md',
      '# Title\n\nSee `code` and [link](https://x.y/(a)) here.\n',
      [
        ['k', '# Title'],
        ['', '\n\nSee '],
        ['s', '`code`'],
        ['', ' and '],
        ['l', '[link](https://x.y/(a)'],
        ['', ') here.\n'],
      ],
    ],
    [
      'html',
      '<!-- c -->\n<a href="x" class=\'y\'>z</a><br/>',
      [
        ['c', '<!-- c -->'],
        ['', '\n'],
        ['w', '<a'],
        ['', ' href='],
        ['s', '"x"'],
        ['', ' class='],
        ['s', "'y'"],
        ['w', '>'],
        ['', 'z'],
        ['w', '</a'],
        ['w', '>'],
        ['w', '<br'],
        ['w', '/>'],
      ],
    ],
  ])('%s keeps its colours', (lang, src, tokens) => {
    expect(highlightTokens(src, langNamed(lang))).toEqual(tokens);
  });
});

const elapsed = (run: () => void): number => {
  const started = performance.now();
  run();
  return performance.now() - started;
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
describe('highlightTokens grows linearly with hostile input', () => {
  it.each([
    ['css', 'dashes', (n: number) => '-'.repeat(n)],
    ['css', 'properties with no end', (n: number) => 'a:'.repeat(n)],
    ['css', 'unclosed strings', (n: number) => '"\\'.repeat(n)],
    ['css', 'unclosed comments', (n: number) => '/*a'.repeat(n)],
    ['json', 'escaped quotes', (n: number) => '"\\'.repeat(n)],
    ['json', 'unclosed comments on many lines', (n: number) => '/*\n'.repeat(n)],
    ['ts', 'unclosed single quotes', (n: number) => "'\\".repeat(n)],
    ['ts', 'unclosed template literals', (n: number) => '`\\`'.repeat(n)],
    ['ts', 'unclosed comments', (n: number) => '/*a'.repeat(n)],
    ['graphql', 'unclosed block strings', (n: number) => '"""a'.repeat(n)],
    ['yaml', 'blank lines', (n: number) => ' \n'.repeat(n)],
    ['yaml', 'unclosed strings', (n: number) => '"\\'.repeat(n)],
    ['md', 'unclosed links', (n: number) => '[a]('.repeat(n)],
    ['md', 'open brackets', (n: number) => '['.repeat(n)],
    ['html', 'unclosed comments', (n: number) => '<!--a'.repeat(n)],
    ['html', 'unclosed strings', (n: number) => "'\\".repeat(n)],
  ])('%s: %s', (lang, _, make) => scalesLinearly(make, 4000, (src) => highlightTokens(src, langNamed(lang))));
});
