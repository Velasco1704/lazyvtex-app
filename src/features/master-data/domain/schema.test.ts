import { describe, expect, it } from 'vitest';
import type { MdSchema, MdSchemaEntry, MdSecurity } from '../../../app/state.js';
import {
  FORMATS,
  PUBLIC,
  STARTERS,
  TYPES,
  access,
  accessText,
  addProp,
  entityNameError,
  hasFlag,
  isRequired,
  propPath,
  propType,
  readSchema,
  removeProp,
  renameProp,
  schemaRows,
  schemaStats,
  setFlag,
  setPropType,
  setRequired,
} from './schema.js';

const fromVtex = <T>(value: unknown): T => value as T;
const schema: MdSchema = {
  properties: {
    productId: { type: 'string' },
    rating: { type: 'integer', default: 5 },
    approved: { type: 'boolean' },
    when: { type: 'string', format: 'date-time' },
    origin: { type: 'object', properties: { account: { type: 'string' } } },
    tags: { type: ['array', 'null'] },
  },
  required: ['productId', 'rating'],
  'v-indexed': ['productId', 'origin.account'],
  'v-default-fields': ['productId', 'id', 'rating'],
  'v-triggers': [
    { name: 'a', active: true },
    { name: 'b', active: false },
  ],
};

describe('schemaRows and schemaStats', () => {
  it('lists every property with its type and flags, nested ones by path', () => {
    expect(schemaRows(schema).map((r) => [r.name, r.type, r.required, r.indexed, r.shown])).toEqual([
      ['productId', 'string', true, true, true],
      ['rating', 'integer', true, false, true],
      ['approved', 'boolean', false, false, false],
      ['when', 'string · date-time', false, false, false],
      ['origin', 'object', false, false, false],
      ['origin.account', 'string', false, true, false],
      ['tags', 'array | null', false, false, false],
    ]);
    expect(schemaRows(fromVtex<MdSchema>({ properties: 'nope' }))).toEqual([]);
  });
  it('names a $ref and an untyped property, and stops two levels down', () => {
    const deep: MdSchema = {
      properties: {
        r: { $ref: '#/x' },
        n: {},
        a: {
          type: 'object',
          properties: { b: { type: 'object', properties: { c: { type: 'object', properties: { d: {} } } } } },
        },
      },
    };
    expect(schemaRows(deep).map((r) => [r.name, r.type])).toEqual([
      ['r', 'ref'],
      ['n', 'any'],
      ['a', 'object'],
      ['a.b', 'object'],
      ['a.b.c', 'object'],
    ]);
  });
  it('counts properties, indexed fields and active triggers', () => {
    expect(schemaStats(schema)).toEqual({ props: 6, indexed: 2, triggers: 2, active: 1 });
    expect(schemaStats(null)).toEqual({ props: 0, indexed: 0, triggers: 0, active: 0 });
  });
});
describe('readSchema', () => {
  it('rejects what is not a schema', () => {
    expect(readSchema('{').error).toMatch(/not valid JSON/);
    expect(readSchema('[]').error).toMatch(/JSON object/);
    expect(readSchema('{"title":"x"}').error).toMatch(/needs a "properties" object/);
    expect(readSchema('{"properties":{},"v-triggers":{}}').error).toMatch(/must be a list/);
  });
  it('returns the parsed schema', () => {
    expect(readSchema('{"properties":{}}').value).toEqual({ properties: {} });
    expect(readSchema('{"properties":{},"v-triggers":null}').error).toBe(undefined);
  });
});
describe('lists', () => {
  it('names the types, formats and public lists of the editor', () => {
    expect(TYPES).toEqual(['string', 'integer', 'number', 'boolean', 'object', 'array']);
    expect(FORMATS).toEqual(['date-time', 'date', 'time', 'email', 'uri', 'hostname', 'ipv4', 'ipv6']);
    expect(PUBLIC).toEqual(['publicRead', 'publicWrite', 'publicFilter']);
  });
});
describe('propType and setPropType', () => {
  it('splits a type into its base and whether it can be null', () => {
    expect([
      propType({ type: 'string' }),
      propType({ type: ['null', 'object'] }),
      propType({ type: ['integer', 'null'] }),
      propType({ $ref: '#/x' }),
      propType({ type: ['string', 'number'] }),
    ]).toEqual([
      { base: 'string', nullable: false, custom: false },
      { base: 'object', nullable: true, custom: false },
      { base: 'integer', nullable: true, custom: false },
      { base: '', nullable: false, custom: true },
      { base: 'string', nullable: false, custom: true },
    ]);
    expect(propType(null)).toEqual({ base: '', nullable: false, custom: true });
    expect(propType({ type: 'date' })).toEqual({ base: 'date', nullable: false, custom: true });
  });
  it('changes a type and drops the keywords that no longer apply', () => {
    const p = { type: ['null', 'string'], format: 'email', title: 'Email' };
    setPropType(p, 'string', false);
    expect(p).toEqual({ type: 'string', format: 'email', title: 'Email' });
    setPropType(p, 'string', true);
    expect(p.type).toEqual(['string', 'null']);
    setPropType(p, 'object', true);
    expect(p).toEqual({ type: ['object', 'null'], title: 'Email', properties: {} });
    setPropType(p, 'array', false);
    expect(p).toEqual({ type: 'array', title: 'Email', items: { type: 'string' } });
    setPropType(p, 'integer', false);
    expect(p).toEqual({ type: 'integer', title: 'Email' });
    const keep = { type: ['null', 'object'], properties: { a: { type: 'string' } } };
    setPropType(keep, 'object', true);
    expect(keep, 'an unchanged type keeps its order and its properties').toEqual({
      type: ['null', 'object'],
      properties: { a: { type: 'string' } },
    });
  });
  it('keeps the keywords it does not know', () => {
    const p = { type: 'string', maxLength: 3, 'x-vendor': { a: 1 } };
    setPropType(p, 'integer', false);
    expect(p).toEqual({ type: 'integer', 'x-vendor': { a: 1 } });
  });
});
describe('editing properties', () => {
  const sample = (): MdSchema => ({
    properties: {
      email: { type: 'string' },
      origin: {
        type: 'object',
        properties: { account: { type: 'string' }, key: { type: 'string' } },
        required: ['account'],
      },
      rating: { type: 'integer' },
    },
    required: ['email', 'rating'],
    'v-indexed': ['email', 'origin.account'],
    'v-default-fields': ['id', 'email', 'origin'],
    'v-security': { publicRead: ['email', 'origin.account'], publicFilter: ['rating'] },
    'v-triggers': [{ name: 't' }],
  });
  it('finds where a property is now, after its owner was renamed, and nothing once it is gone', () => {
    const sc = sample(),
      account = sc.properties?.origin?.properties?.account ?? {};
    expect(propPath(sc, account)).toEqual(['origin', 'account']);
    renameProp(sc, ['origin'], 'place');
    expect(propPath(sc, account)).toEqual(['place', 'account']);
    removeProp(sc, ['place', 'account']);
    expect([propPath(sc, account), propPath(sc, { type: 'string' })]).toEqual([null, null]);
  });
  it('renames, flags, adds and removes properties and keeps every list that names them in step', () => {
    const sc = sample();
    expect(renameProp(sc, ['email'], 'rating')).toBe('There is already a property called rating');
    expect(renameProp(sc, ['email'], '')).toBe('A property needs a name');
    expect(renameProp(sc, ['email'], 'e mail')).toBe('A property name cannot have spaces or dots');
    expect(renameProp(sc, ['email'], 'email')).toBe(null);
    expect(renameProp(sc, ['email'], 'mail')).toBe(null);
    expect(
      [
        Object.keys(sc.properties ?? {}),
        sc.required,
        sc['v-indexed'],
        sc['v-default-fields'],
        sc['v-security']?.publicRead,
      ],
      'renaming keeps the order and every list that names the property',
    ).toEqual([
      ['mail', 'origin', 'rating'],
      ['mail', 'rating'],
      ['mail', 'origin.account'],
      ['id', 'mail', 'origin'],
      ['mail', 'origin.account'],
    ]);
    expect(renameProp(sc, ['origin', 'account'], 'acc')).toBe(null);
    expect([
      Object.keys(sc.properties?.origin?.properties ?? {}),
      sc.properties?.origin?.required,
      sc['v-indexed'],
      sc['v-security']?.publicRead,
    ]).toEqual([['acc', 'key'], ['acc'], ['mail', 'origin.acc'], ['mail', 'origin.acc']]);
    expect(renameProp(sc, ['origin'], 'source')).toBe(null);
    expect([sc['v-indexed'], sc['v-default-fields']], 'renaming an object renames the paths under it').toEqual([
      ['mail', 'source.acc'],
      ['id', 'mail', 'source'],
    ]);
    expect([
      isRequired(sc, ['mail']),
      isRequired(sc, ['source', 'acc']),
      isRequired(sc, ['source', 'key']),
      hasFlag(sc, 'v-indexed', ['source', 'acc']),
      hasFlag(sc, 'v-indexed', ['rating']),
    ]).toEqual([true, true, false, true, false]);
    setRequired(sc, ['source', 'key'], true);
    setRequired(sc, ['mail'], false);
    setFlag(sc, 'v-indexed', ['rating'], true);
    setFlag(sc, 'v-indexed', ['mail'], false);
    setFlag(sc, 'v-default-fields', ['rating'], true);
    expect([sc.required, sc.properties?.source?.required, sc['v-indexed'], sc['v-default-fields']]).toEqual([
      ['rating'],
      ['acc', 'key'],
      ['source.acc', 'rating'],
      ['id', 'mail', 'source', 'rating'],
    ]);
    expect(addProp(sc, [])).toBe('newField');
    expect(addProp(sc, [])).toBe('newField2');
    expect(addProp(sc, ['source'])).toBe('newField');
    expect([
      Object.keys(sc.properties ?? {}),
      sc.properties?.newField,
      Object.keys(sc.properties?.source?.properties ?? {}),
    ]).toEqual([['mail', 'source', 'rating', 'newField', 'newField2'], { type: 'string' }, ['acc', 'key', 'newField']]);
    removeProp(sc, ['source']);
    removeProp(sc, ['rating']);
    expect(
      [
        Object.keys(sc.properties ?? {}),
        sc.required,
        sc['v-indexed'],
        sc['v-default-fields'],
        sc['v-security'],
        sc['v-triggers'],
      ],
      'removing a property removes it from every list and leaves the rest alone',
    ).toEqual([
      ['mail', 'newField', 'newField2'],
      [],
      [],
      ['id', 'mail'],
      { publicRead: ['mail'], publicFilter: [] },
      [{ name: 't' }],
    ]);
  });
  it('does not add empty lists when something is switched off', () => {
    const bare: MdSchema = { properties: { a: { type: 'string' } } };
    setFlag(bare, 'v-indexed', ['a'], false);
    setRequired(bare, ['a'], false);
    expect(bare).toEqual({ properties: { a: { type: 'string' } } });
  });
  it('keeps keywords it does not know through every edit', () => {
    const sc: MdSchema = {
      properties: { a: { type: 'string', 'x-label': 'A' }, b: { type: 'object', properties: {}, 'x-b': true } },
      'x-root': [1, 2],
      'v-security': { publicRead: ['a'], 'x-sec': 'kept' },
    };
    renameProp(sc, ['a'], 'c');
    addProp(sc, ['b']);
    setFlag(sc, 'v-indexed', ['c'], true);
    setRequired(sc, ['c'], true);
    removeProp(sc, ['b', 'newField']);
    expect(sc).toEqual({
      properties: { c: { type: 'string', 'x-label': 'A' }, b: { type: 'object', properties: {}, 'x-b': true } },
      'x-root': [1, 2],
      'v-security': { publicRead: ['c'], 'x-sec': 'kept' },
      'v-indexed': ['c'],
      required: ['c'],
    });
  });
  it('adds a property to an object that had no properties yet', () => {
    const sc: MdSchema = { properties: { o: { type: 'object' } } };
    expect(addProp(sc, ['o'])).toBe('newField');
    expect(sc.properties?.o).toEqual({ type: 'object', properties: { newField: { type: 'string' } } });
  });
  it('throws a TypeError for a path that no longer exists, as the old code did', () => {
    const sc = sample();
    expect(() => removeProp(sc, ['gone', 'x'])).toThrow(TypeError);
    expect(() => setRequired(sc, ['gone', 'x'], true)).toThrow(TypeError);
    expect(() => isRequired(sc, ['gone', 'x'])).toThrow(TypeError);
    expect(() => addProp(sc, ['gone'])).toThrow(TypeError);
    expect(() => renameProp(sc, ['gone', 'x'], 'y')).toThrow(TypeError);
    expect(renameProp(sc, ['gone', 'x'], 'x'), 'the same name returns before the path is read').toBe(null);
  });
});
describe('entityNameError', () => {
  it('checks the name of a new entity', () => {
    expect([
      entityNameError('', []),
      entityNameError('my entity', []),
      entityNameError('1abc', []),
      entityNameError('a-b', []),
      entityNameError('cl', ['CL', 'RV']),
      entityNameError('store_reviews2', ['CL']),
      entityNameError('X', []),
    ]).toEqual([
      'Give the entity a name',
      'Start the name with a letter and use only letters, numbers and "_"',
      'Start the name with a letter and use only letters, numbers and "_"',
      'Start the name with a letter and use only letters, numbers and "_"',
      'This account already has an entity called CL',
      null,
      null,
    ]);
  });
});
describe('STARTERS', () => {
  it('are valid schemas that start private and without triggers', () => {
    expect(STARTERS.map((s) => s.id)).toEqual(['blank', 'form', 'reviews']);
    for (const st of STARTERS) {
      expect(readSchema(JSON.stringify(st.schema)).error, st.id).toBe(undefined);
      const names = new Set(
        schemaRows(st.schema)
          .map((r) => r.name)
          .concat('id'),
      );
      for (const k of ['required', 'v-indexed', 'v-default-fields'] as const)
        for (const f of st.schema[k] || [])
          expect(names.has(f), st.id + ' ' + k + ' names a property that exists: ' + f).toBe(true);
      expect(
        !!st.label && !st.schema['v-triggers'] && st.schema['v-security']?.allowGetAll === false,
        st.id + ' starts private and without triggers',
      ).toBe(true);
    }
  });
});
describe('access and accessText', () => {
  const sec = (v: MdSecurity | undefined): MdSchemaEntry => ({
    name: 'v',
    schema: { properties: {}, 'v-security': v },
  });
  const v2 = { acronym: 'reviews', name: null, allowGetAll: false },
    v1 = { acronym: 'CL', name: 'Customer', allowGetAll: false },
    brands = { acronym: 'BN', name: 'Brands', allowGetAll: true };
  it('is unknown until the schemas are read, unless the entity list already says anyone can list', () => {
    expect(access(v2, null)).toEqual({
      write: [],
      read: [],
      filter: [],
      listAll: false,
      checked: false,
      legacy: false,
      level: 'unknown',
    });
    expect(access(brands, null).level, 'the entity list already says when anyone can list documents').toBe('read');
  });
  it('collects what every schema makes public', () => {
    expect(access(v2, [])).toEqual({
      write: [],
      read: [],
      filter: [],
      listAll: false,
      checked: true,
      legacy: false,
      level: 'closed',
    });
    expect(
      access(
        v2,
        fromVtex<MdSchemaEntry[]>([
          sec({ allowGetAll: false, publicRead: ['a', 'b'] }),
          sec({ publicRead: ['b', 'c'], publicFilter: ['a'] }),
          { name: 'x', schema: { properties: {} } },
          { name: 'bad' },
        ]),
      ),
    ).toEqual({
      write: [],
      read: ['a', 'b', 'c'],
      filter: ['a'],
      listAll: false,
      checked: true,
      legacy: false,
      level: 'read',
    });
    expect(access(v2, [sec(fromVtex<MdSecurity>({ publicWrite: ['email', 7, 'name'], publicRead: [] }))])).toEqual({
      write: ['email', 'name'],
      read: [],
      filter: [],
      listAll: false,
      checked: true,
      legacy: false,
      level: 'write',
    });
    expect(access(v2, [sec({ allowGetAll: true })]).level).toBe('read');
    expect([access(v1, [sec(undefined)]).level, access(v1, [sec(undefined)]).legacy]).toEqual(['closed', true]);
  });
  it('says in words who can do what without a login', () => {
    expect(
      accessText(access(v2, [sec({ publicWrite: ['email', 'name'], publicRead: ['email'], allowGetAll: true })])),
    ).toEqual({
      label: 'Open to write',
      lines: [
        'Without a login anyone can create or change documents, writing: email, name.',
        'Without a login anyone can list every document.',
        'Without a login anyone can read: email.',
      ],
    });
    expect(accessText(access(v2, [sec({ publicFilter: ['sku'] })]))).toEqual({
      label: 'Open to read',
      lines: ['Without a login anyone can filter by: sku.'],
    });
    expect(accessText(access(v2, []))).toEqual({ label: 'Closed', lines: ['Every request needs a login.'] });
    expect(accessText(access(v1, []))).toEqual({
      label: 'Closed',
      lines: [
        'Nothing public shows up here.',
        'Fields made public in the old Master Data v1 admin cannot be read through this API, so check there too.',
      ],
    });
    expect(accessText(access(v2, null))).toEqual({
      label: 'Not checked yet',
      lines: ['Its schemas have not been read yet.'],
    });
  });
});
