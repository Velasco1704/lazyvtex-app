import { describe, expect, it } from 'vitest';
import type { ComposeAction, Composed } from './compose.js';
import { compose, spliceOf } from './compose.js';

const run = (marked: string, action: ComposeAction): string => {
  const start = marked.indexOf('«'),
    end = marked.indexOf('»') - 1,
    text = marked.replace('«', '').replace('»', '');
  return show(compose(text, start, end, action));
};
const show = (c: Composed): string =>
  c.text.slice(0, c.selectionStart) +
  '«' +
  c.text.slice(c.selectionStart, c.selectionEnd) +
  '»' +
  c.text.slice(c.selectionEnd);

describe('bold, italic and inline code', () => {
  it('wrap the selection and keep the inner text selected', () => {
    expect(run('make it «fast» now', 'bold')).toBe('make it **«fast»** now');
    expect(run('make it «fast» now', 'italic')).toBe('make it _«fast»_ now');
    expect(run('run «npm test» first', 'code')).toBe('run `«npm test»` first');
  });
  it('insert the markers with the caret between them when nothing is selected', () => {
    expect(run('a «»b', 'bold')).toBe('a **«»**b');
    expect(run('a «»b', 'italic')).toBe('a _«»_b');
    expect(run('a «»b', 'code')).toBe('a `«»`b');
  });
  it('unwrap text that is already wrapped, whether the markers are outside or inside the selection', () => {
    expect(run('make it **«fast»** now', 'bold')).toBe('make it «fast» now');
    expect(run('make it «**fast**» now', 'bold')).toBe('make it «fast» now');
    expect(run('make it _«fast»_ now', 'italic')).toBe('make it «fast» now');
    expect(run('run `«npm test»` first', 'code')).toBe('run «npm test» first');
  });
  it('leave the spaces around a selection outside the markers', () => {
    expect(run('make it« fast »now', 'bold')).toBe('make it **«fast»** now');
  });
  it('does not take the stars of bold for the underscore of italic', () => {
    expect(run('**«fast»**', 'italic')).toBe('**_«fast»_**');
  });
  it('turn a selection of several lines into a fenced code block on its own lines', () => {
    expect(run('Steps:«npm ci\nnpm test»\nDone', 'code')).toBe('Steps:\n```\n«npm ci\nnpm test»\n```\nDone');
    expect(run('«npm ci\nnpm test»', 'code')).toBe('```\n«npm ci\nnpm test»\n```');
    expect(run('```\n«npm ci\nnpm test»\n```', 'code')).toBe('«npm ci\nnpm test»');
  });
});

describe('links', () => {
  it('turn the selection into the text of a link with the url selected', () => {
    expect(run('see «the docs» here', 'link')).toBe('see [the docs](«url») here');
  });
  it('take a selected address as the target and select the text to write', () => {
    expect(run('see «https://vtex.io/docs» here', 'link')).toBe('see [«text»](https://vtex.io/docs) here');
    expect(run('«http://a.test/x?y=1»', 'link')).toBe('[«text»](http://a.test/x?y=1)');
  });
  it('insert an empty link with the url selected when nothing is selected', () => {
    expect(run('see «»', 'link')).toBe('see [](«url»)');
  });
});

describe('heading, quote and lists', () => {
  it('prefix the line of the caret and move the caret with it', () => {
    expect(run('Sum«»mary', 'heading')).toBe('### Sum«»mary');
    expect(run('one\nt«»wo', 'quote')).toBe('one\n> t«»wo');
    expect(run('«»item', 'bullet')).toBe('- «»item');
    expect(run('«»item', 'task')).toBe('- [ ] «»item');
    expect(run('«»item', 'number')).toBe('1. «»item');
  });
  it('prefix every selected line and keep those lines selected', () => {
    expect(run('Intro\n«one\ntwo\nthree»\nEnd', 'bullet')).toBe('Intro\n«- one\n- two\n- three»\nEnd');
    expect(run('Intro\non«e\ntw»o\nEnd', 'quote')).toBe('Intro\n«> one\n> two»\nEnd');
    expect(run('«one\ntwo»', 'task')).toBe('«- [ ] one\n- [ ] two»');
    expect(run('«a\nb»', 'heading')).toBe('«### a\n### b»');
  });
  it('number the lines of a numbered list from one', () => {
    expect(run('«first\nsecond\nthird»', 'number')).toBe('«1. first\n2. second\n3. third»');
  });
  it('leave out the line after a selection that ends right after a line break', () => {
    expect(run('«one\ntwo\n»three', 'bullet')).toBe('«- one\n- two»\nthree');
  });
  it('remove the prefix again when every selected line already has it', () => {
    expect(run('«- one\n- two»', 'bullet')).toBe('«one\ntwo»');
    expect(run('«1. one\n2. two»', 'number')).toBe('«one\ntwo»');
    expect(run('«- [ ] one\n- [ ] two»', 'task')).toBe('«one\ntwo»');
    expect(run('«> one\n> two»', 'quote')).toBe('«one\ntwo»');
    expect(run('### Sum«»mary', 'heading')).toBe('Sum«»mary');
  });
  it('swap one kind of list for another instead of stacking them', () => {
    expect(run('«- one\n- two»', 'number')).toBe('«1. one\n2. two»');
    expect(run('«1. one\n2. two»', 'task')).toBe('«- [ ] one\n- [ ] two»');
  });
});

describe('the part of the text an edit replaces', () => {
  it('is the smallest range between what stays the same at both ends', () => {
    expect(spliceOf('make it fast now', 'make it **fast** now')).toEqual({ from: 8, to: 12, insert: '**fast**' });
    expect(spliceOf('a **b** c', 'a b c')).toEqual({ from: 2, to: 7, insert: 'b' });
    expect(spliceOf('same', 'same')).toEqual({ from: 4, to: 4, insert: '' });
    expect(spliceOf('', 'abc')).toEqual({ from: 0, to: 0, insert: 'abc' });
  });
  it('rebuilds the new text when applied to the old one', () => {
    const before = 'one\ntwo\nthree',
      after = compose(before, 0, before.length, 'number').text,
      s = spliceOf(before, after);
    expect(before.slice(0, s.from) + s.insert + before.slice(s.to)).toBe(after);
  });
});
