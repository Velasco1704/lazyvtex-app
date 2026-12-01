import { describe, expect, it } from 'vitest';
import { commentLines } from './check-no-comments.js';

describe('commentLines', () => {
  it('finds line and block comments in TypeScript and JavaScript', () => {
    expect(commentLines('a.ts', 'const a = 1; // why\n/* what */\nconst b = 2;\n')).toEqual([1, 2]);
    expect(commentLines('a.mjs', 'export default {};\n/** doc */\n')).toEqual([2]);
  });
  it('ignores // inside strings, templates and regular expressions', () => {
    const text = "const url = 'https://x.test';\nconst t = `a // b`;\nconst r = /\\/\\//;\n";
    expect(commentLines('a.ts', text)).toEqual([]);
  });
  it('finds CSS comments but not /* inside a string', () => {
    expect(commentLines('a.css', 'a { color: red; }\n/* note */\n')).toEqual([2]);
    expect(commentLines('a.css', 'a::after { content: "/* no */"; }\n')).toEqual([]);
  });
  it('finds YAML comments on their own line and after a value', () => {
    expect(commentLines('ci.yml', '# top\non: push\njobs: {} # trailing\n')).toEqual([1, 3]);
    expect(commentLines('ci.yaml', 'steps:\n  - run: npm ci\n    # indented\n')).toEqual([3]);
  });
  it('keeps # that is not a YAML comment', () => {
    const text = [
      'a: "x # y"',
      "b: 'it''s # here'",
      'c: echo a#b',
      'd: echo "$#" done',
      "e: it's plain text # and this is a comment",
    ].join('\n');
    expect(commentLines('ci.yml', text)).toEqual([5]);
  });
});
