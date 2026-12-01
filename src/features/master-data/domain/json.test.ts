import { describe, expect, it } from 'vitest';
import { readSchema } from './schema.js';
import { clone, failed, isList, isObj, jsonCheck, list, mdJsonProblem, must, oneOf, pretty } from './json.js';

describe('jsonCheck', () => {
  it('accepts valid JSON', () => {
    expect(jsonCheck('{"a": [1, 2.5e3, true, null, "x\\n\\u00e1"], "b": {}}\n')).toBe(null);
    for (const good of ['0', '-1.5E+10', '"\\""', '[]', '[[],{}]', ' {"a":{"b":[{"c":null}]}} '])
      expect(jsonCheck(good), good).toBe(null);
  });
  it('points at the line and column of the first problem', () => {
    expect(jsonCheck('{\n  "a": 1,\n  "b": tru\n}')).toEqual({
      index: 19,
      line: 3,
      col: 8,
      message: 'A value goes here',
    });
    expect(jsonCheck('{\n  "a": 1,\n}')).toEqual({
      index: 12,
      line: 3,
      col: 1,
      message: 'Remove the comma before }',
    });
  });
  it('says what is wrong in plain words', () => {
    expect(
      [
        jsonCheck('{"a" 1}'),
        jsonCheck('[1, ]'),
        jsonCheck("{'a': 1}"),
        jsonCheck('{"a": "x'),
        jsonCheck('{"a": 1'),
        jsonCheck('[1 2]'),
        jsonCheck('{} x'),
        jsonCheck(''),
        jsonCheck('"a\\q"'),
        jsonCheck('[01]'),
      ].map((p) => p && p.message),
    ).toEqual([
      'A ":" goes after the property name',
      'Remove the comma before ]',
      'A property name in double quotes goes here',
      'This text is missing its closing quote',
      'A "}" is missing',
      'A "," or "]" goes here',
      'Nothing can follow the JSON value',
      'The JSON ends too early',
      '"\\q" is not a valid escape',
      'A "," or "]" goes here',
    ]);
  });
  it('reports the escapes, control characters and closers the legacy checks did not reach', () => {
    expect(
      [
        jsonCheck('"\\u12"'),
        jsonCheck('"a\tb"'),
        jsonCheck('[1'),
        jsonCheck('{"a": 1 "b": 2}'),
        jsonCheck('{'),
        jsonCheck('"ab\ncd"'),
      ].map((p) => p && p.message),
    ).toEqual([
      'A \\u escape needs four hex digits',
      'Control characters inside a text must be escaped',
      'A "]" is missing',
      'A "," or "}" goes here',
      'A "}" is missing',
      'This text is missing its closing quote',
    ]);
    expect(jsonCheck('"ab\ncd"')).toMatchObject({ index: 0, line: 1, col: 1 });
  });
  it('lets errors that are not its own through', () => {
    expect(() => jsonCheck('['.repeat(200000))).toThrow(RangeError);
  });
});
describe('mdJsonProblem', () => {
  it('turns a problem into one sentence', () => {
    expect(mdJsonProblem({ index: 19, line: 3, col: 8, message: 'A value goes here' })).toBe(
      'Line 3, column 8: A value goes here',
    );
  });
});
describe('clone, pretty and list', () => {
  it('copies a JSON value deeply and passes undefined through', () => {
    const v = { a: [1, { b: 2 }], c: null };
    const c = clone(v);
    expect(c).toEqual(v);
    expect(c).not.toBe(v);
    expect(c.a).not.toBe(v.a);
    expect(clone(undefined)).toBe(undefined);
  });
  it('prints with two spaces', () => {
    expect(pretty({ a: [1] })).toBe('{\n  "a": [\n    1\n  ]\n}');
  });
  it('splits on commas and new lines and drops empty parts', () => {
    expect(list(' a, b\n c,, ')).toEqual(['a', 'b', 'c']);
    expect(list('')).toEqual([]);
    expect(list(null)).toEqual([]);
  });
});
describe('type guards', () => {
  it('isObj accepts plain objects only', () => {
    expect([isObj({}), isObj([]), isObj(null), isObj('x'), isObj(0)]).toEqual([true, false, false, false, false]);
  });
  it('isList accepts arrays only', () => {
    expect([isList([]), isList({}), isList('ab')]).toEqual([true, false, false]);
  });
  it('oneOf checks membership like includes', () => {
    const units: readonly string[] = ['a', 'b'];
    expect([oneOf(units, 'a'), oneOf(units, 'c'), oneOf(units, undefined)]).toEqual([true, false, false]);
  });
  it('must returns the value and throws a TypeError for null or undefined', () => {
    expect(must(0)).toBe(0);
    expect(must('')).toBe('');
    expect(() => must(null)).toThrow(TypeError);
    expect(() => must(undefined)).toThrow(TypeError);
  });
  it('failed is true exactly when a read result carries an error', () => {
    expect(failed(readSchema('{'))).toBe(true);
    expect(failed(readSchema('{"properties":{}}'))).toBe(false);
  });
});
