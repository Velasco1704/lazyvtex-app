import { describe, expect, it } from 'vitest';
import { highlight, langOf } from './highlight.js';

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
