import { describe, expect, it } from 'vitest';
import { cursorAt, firstLineOf, indentationOf, lineEndingOf, withLineEnding } from './text.js';

describe('lineEndingOf', () => {
  it('finds the line ending a file uses', () => {
    expect(lineEndingOf('a\nb\n')).toBe('LF');
    expect(lineEndingOf('a\r\nb\r\n')).toBe('CRLF');
    expect(lineEndingOf('one line')).toBe('LF');
  });
});

describe('withLineEnding', () => {
  it('writes the text back with the line ending it had', () => {
    expect(withLineEnding('a\nb\n', 'CRLF')).toBe('a\r\nb\r\n');
    expect(withLineEnding('a\nb\n', 'LF')).toBe('a\nb\n');
  });
});

describe('indentationOf', () => {
  it('names the indentation found in the file', () => {
    expect(indentationOf('{\n  "a": 1\n}\n')).toBe('Spaces: 2');
    expect(indentationOf('def f():\n    return 1\n')).toBe('Spaces: 4');
    expect(indentationOf('all:\n\tgo build\n')).toBe('Tab Size: 4');
  });
  it('says two spaces for a file with no indented line', () => {
    expect(indentationOf('one\ntwo\n')).toBe('Spaces: 2');
  });
});

describe('cursorAt', () => {
  it('turns an offset into a line and a column that start at one', () => {
    expect(cursorAt('one\ntwo\n', 0)).toEqual({ line: 1, column: 1 });
    expect(cursorAt('one\ntwo\n', 5)).toEqual({ line: 2, column: 2 });
    expect(cursorAt('one\ntwo\n', 8)).toEqual({ line: 3, column: 1 });
  });
});

describe('firstLineOf', () => {
  it('reads the first line without its line ending', () => {
    expect(firstLineOf('#!/bin/sh\r\necho hi\n')).toBe('#!/bin/sh');
    expect(firstLineOf('')).toBe('');
  });
});
