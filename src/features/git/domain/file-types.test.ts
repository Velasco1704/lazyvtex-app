import { describe, expect, it } from 'vitest';
import { fileType, folderTint } from './file-types.js';

describe('fileType', () => {
  it('knows special file names before extensions', () => {
    expect(fileType('manifest.json')).toStrictEqual({ label: 'VT', color: '#f71963' });
    expect(fileType('README.md')).toStrictEqual({ label: 'i', color: '#7dd3fc' });
    expect(fileType('Dockerfile').label).toBe('DK');
  });
  it('reads the extension in any case', () => {
    expect(fileType('Minicart.TSX')).toStrictEqual({ label: 'TSX', color: '#5ed3f3' });
    expect(fileType('styles.scss').label).toBe('#');
    expect(fileType('a.b.json').label).toBe('{}');
  });
  it('marks dot files as config and leaves the rest plain', () => {
    expect(fileType('.eslintrc')).toStrictEqual({ label: 'cfg', color: '#7f8a97' });
    expect(fileType('.env').label).toBe('cfg');
    expect(fileType('Makefile')).toStrictEqual({ label: '', color: '#9aa4b2' });
    expect(fileType('notes.unknown')).toStrictEqual({ label: '', color: '#9aa4b2' });
  });
  it('gives files named like built-in object members the type of any other file', () => {
    const names = [
      'constructor',
      '__proto__',
      'toString',
      'hasOwnProperty',
      'src.constructor',
      'a.__proto__',
      'b.toString',
    ];
    expect(names.map((name) => fileType(name))).toStrictEqual(names.map(() => ({ label: '', color: '#9aa4b2' })));
  });
  it('tints known folders in any case', () => {
    expect(folderTint('react')).toBe('#5ed3f3');
    expect(folderTint('.vtex')).toBe('#f71963');
    expect(folderTint('React')).toBe('#5ed3f3');
    expect(folderTint('notes')).toBe(undefined);
  });
  it('tints no folder named like a built-in object member', () => {
    const names = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'Constructor'];
    expect(names.map((name) => folderTint(name))).toStrictEqual(names.map(() => undefined));
  });
});
