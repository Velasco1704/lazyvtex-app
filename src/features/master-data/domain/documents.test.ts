import { describe, expect, it } from 'vitest';
import type { MdSchema } from '../../../app/state.js';
import type { DocField } from '../types.js';
import {
  cell,
  columns,
  docCheck,
  docDiff,
  docGrid,
  docFieldParse,
  docFieldText,
  docFields,
  docParts,
  docSkeleton,
  docStrip,
  fieldsFor,
  readDoc,
} from './documents.js';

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
};

describe('readDoc', () => {
  it('accepts a JSON object only', () => {
    expect(readDoc('[1]').error).toMatch(/JSON object/);
    expect(readDoc('{').error).toMatch(/^This is not valid JSON: /);
    expect(readDoc('{"a":1}').value).toEqual({ a: 1 });
  });
});
describe('docDiff', () => {
  it('keeps only the changed fields and lists the removed ones', () => {
    expect(
      docDiff(
        { id: '1', a: 1, b: { x: 1 }, c: 'keep', gone: true },
        { id: '1', a: 2, b: { x: 1 }, c: 'keep', d: null },
      ),
    ).toEqual({ patch: { a: 2, d: null }, removed: ['gone'] });
    expect(docDiff(null, { a: 1 })).toEqual({ patch: { a: 1 }, removed: [] });
  });
});
describe('docSkeleton', () => {
  it('starts with the required fields, then the others, with defaults or empty values', () => {
    expect(docSkeleton(schema)).toEqual({ productId: '', rating: 5, approved: false, when: '', origin: {}, tags: '' });
  });
  it('fills at most eight fields beyond the required ones', () => {
    const props: Record<string, { type: string }> = {};
    for (let i = 0; i < 12; i++) props['f' + i] = { type: 'number' };
    expect(Object.keys(docSkeleton({ properties: props, required: ['f11'] }))).toEqual([
      'f11',
      'f0',
      'f1',
      'f2',
      'f3',
      'f4',
      'f5',
      'f6',
    ]);
    expect(docSkeleton(null)).toEqual({});
  });
  it('treats a property defined as true, a number or a text like the empty schema, and leaves false out', () => {
    const made = docSkeleton(
      fromVtex<MdSchema>({
        properties: { a: true, b: 3, c: 'text', d: false, e: { type: 'integer' }, f: {} },
        required: ['d', 'a'],
      }),
    );
    expect([Object.keys(made), made]).toEqual([['a', 'b', 'c', 'e', 'f'], { a: '', b: '', c: '', e: 0, f: '' }]);
  });
  it('still gives a property that is null an empty value', () => {
    expect(docSkeleton(fromVtex<MdSchema>({ properties: { a: null, b: { type: 'boolean' } } }))).toEqual({
      a: '',
      b: false,
    });
  });
});
describe('columns, cell and fieldsFor', () => {
  it('puts id first and cuts at the limit', () => {
    expect(
      columns(
        [
          { b: 1, id: 'x' },
          { c: 2, b: 3 },
        ],
        2,
      ),
    ).toEqual(['id', 'b']);
    expect(columns([{ b: 1 }])).toEqual(['b']);
  });
  it('prints a value for a table cell', () => {
    expect([cell(null), cell({ a: 1 }), cell(false), cell(0)]).toEqual(['', '{"a":1}', 'false', '0']);
  });
  it('asks for the typed fields, the default fields with id first, or everything', () => {
    expect(fieldsFor(schema, '')).toBe('id,productId,rating');
    expect(fieldsFor(schema, ' email ')).toBe('email');
    expect(fieldsFor({}, '')).toBe('_all');
    expect(fieldsFor(fromVtex<MdSchema>({ 'v-default-fields': ['', 7] }), '')).toBe('_all');
  });
});
describe('the document form', () => {
  const sc = fromVtex<MdSchema>({
    properties: {
      email: { type: 'string', title: 'Email', format: 'email', description: 'Who sent it' },
      note: { type: ['null', 'string'], maxLength: 2000 },
      rating: { type: 'integer' },
      price: { type: 'number' },
      finished: { type: 'boolean' },
      size: { type: 'string', enum: ['S', 'M'] },
      createdSKUS: { type: 'array' },
      origin: { type: 'object', properties: {} },
      when: { type: 'string', format: 'date-time' },
      odd: { $ref: '#/x' },
      broken: 5,
    },
    required: ['email', 'rating', 'createdSKUS'],
  });
  const f = docFields(sc);
  const field = (name: string): DocField => {
    const found = f.find((x) => x.name === name);
    if (!found) throw new Error('No field ' + name);
    return found;
  };
  it('turns every property into a field of the right kind', () => {
    expect(f.map((x) => [x.name, x.kind, x.required, x.nullable])).toEqual([
      ['email', 'text', true, false],
      ['note', 'long', false, true],
      ['rating', 'integer', true, false],
      ['price', 'number', false, false],
      ['finished', 'boolean', false, false],
      ['size', 'enum', false, false],
      ['createdSKUS', 'json', true, false],
      ['origin', 'json', false, false],
      ['when', 'text', false, false],
      ['odd', 'json', false, false],
      ['broken', 'json', false, false],
    ]);
    expect([
      f[0]?.label,
      f[0]?.description,
      f[0]?.placeholder,
      f[0]?.type,
      f[5]?.options,
      f[6]?.type,
      f[8]?.placeholder,
      f[8]?.format,
      f[1]?.type,
    ]).toEqual([
      'Email',
      'Who sent it',
      'name@store.com',
      'string · email',
      ['S', 'M'],
      'array',
      '2026-01-31T10:00:00Z',
      'date-time',
      'null | string',
    ]);
    expect(docFields(null)).toEqual([]);
  });
  it('draws the line between short and long text at 240 characters', () => {
    const kinds = docFields({
      properties: { a: { type: 'string', maxLength: 240 }, b: { type: 'string', maxLength: 241 } },
    });
    expect(kinds.map((x) => x.kind)).toEqual(['text', 'long']);
  });
  it('parses what is typed in a field', () => {
    expect([
      docFieldParse(field('email'), ''),
      docFieldParse(field('email'), ' a b '),
      docFieldParse(field('rating'), ' 12 '),
      docFieldParse(field('rating'), '-3'),
      docFieldParse(field('rating'), '1.5'),
      docFieldParse(field('rating'), 'x'),
      docFieldParse(field('rating'), '  '),
      docFieldParse(field('price'), '1.5'),
      docFieldParse(field('price'), '1,5'),
      docFieldParse(field('createdSKUS'), ' ["a", 1] '),
      docFieldParse(field('createdSKUS'), '[1,'),
      docFieldParse(field('origin'), ''),
    ]).toEqual([
      { empty: true },
      { value: ' a b ' },
      { value: 12 },
      { value: -3 },
      { error: 'A whole number goes here' },
      { error: 'A whole number goes here' },
      { empty: true },
      { value: 1.5 },
      { error: 'A number goes here, with a dot for decimals' },
      { value: ['a', 1] },
      { error: 'This is not valid JSON' },
      { empty: true },
    ]);
  });
  it('shows a value as the text of its field', () => {
    expect([
      docFieldText(field('email'), undefined),
      docFieldText(field('email'), null),
      docFieldText(field('rating'), 0),
      docFieldText(field('finished'), false),
      docFieldText(field('createdSKUS'), ['a']),
      docFieldText(field('email'), 'x'),
    ]).toEqual(['', '', '0', 'false', '[\n  "a"\n]', 'x']);
  });
  it('checks a document against the schema before it is sent', () => {
    expect(docCheck(sc, { email: '', rating: null, createdSKUS: [], note: null })).toEqual([
      'email is required',
      'rating is required',
    ]);
    expect(docCheck(sc, { email: 'a@b.co', rating: 0, createdSKUS: [] })).toEqual([]);
    expect(
      docCheck(sc, {
        email: 5,
        rating: '4',
        createdSKUS: {},
        price: 'x',
        finished: 'yes',
        note: null,
        origin: [],
        size: 'L',
        extra: 1,
      }),
    ).toEqual([
      'email must be text',
      'rating must be a whole number',
      'price must be a number',
      'finished must be true or false',
      'size must be one of S, M',
      'createdSKUS must be a list',
      'origin must be an object',
    ]);
    expect(
      docCheck(
        { properties: { a: { type: ['string', 'integer'] }, b: { type: 'string' }, c: { type: 'string' } } },
        { a: 5, b: 7, c: null },
      ),
      'a type the form does not know, and a null, are left to VTEX',
    ).toEqual(['b must be text']);
    expect(docCheck(null, { a: 1 })).toEqual([]);
  });
  it('drops empty text from a new document', () => {
    expect(docStrip({ a: '', b: 'x', c: 0, d: false, e: null, f: [], g: {} })).toEqual({
      b: 'x',
      c: 0,
      d: false,
      e: null,
      f: [],
      g: {},
    });
  });
  it('separates the system fields from the ones the schema does not know', () => {
    expect(docParts(sc, { id: '1', email: 'a', createdIn: 'x', dataEntityId: 'e', zip: 1, rating: 2 })).toEqual({
      system: [
        ['id', '1'],
        ['createdIn', 'x'],
        ['dataEntityId', 'e'],
      ],
      extra: ['zip'],
    });
  });
});

describe('docGrid', () => {
  const docs = [
    {
      id: 'a-1',
      productId: '102',
      rating: 5,
      approved: true,
      state: 'new',
      site: 'https://store.com/p/102',
      contact: 'ana@store.com',
      origin: { account: 'acme' },
    },
    { id: 'a-2', productId: '7', rating: -3, approved: false, state: null, site: '', contact: null, origin: null },
    { productId: 'no id', rating: null },
  ];
  const typed: MdSchema = {
    properties: {
      productId: { type: 'string' },
      rating: { type: 'integer' },
      approved: { type: 'boolean' },
      state: { enum: ['new', 'seen', 'gone', null] },
      site: { type: 'string', format: 'uri' },
      contact: { type: 'string', format: 'email' },
      origin: { type: 'object' },
    },
  };
  const kinds = (schema: MdSchema | null): unknown[] =>
    docGrid(fromVtex(docs), schema, 9).columns.map((c) => [c.key, c.type, c.options ?? null, c.mono ?? false]);
  it('turns the fields shown into columns: the id as title, numbers, tags, links and text', () => {
    expect(kinds(typed)).toEqual([
      ['id', 'title', null, true],
      ['productId', 'text', null, false],
      ['rating', 'number', null, false],
      ['approved', 'tag', ['true', 'false'], false],
      ['state', 'tag', ['new', 'seen', 'gone'], false],
      ['site', 'link', null, false],
      ['contact', 'link', null, false],
      ['origin', 'text', null, false],
    ]);
    expect(docGrid(fromVtex(docs), typed, 9).columns.map((c) => c.label)).toEqual([
      'id',
      'productId',
      'rating',
      'approved',
      'state',
      'site',
      'contact',
      'origin',
    ]);
  });
  it('reads the kind from the values when the schema does not say', () => {
    expect(kinds(null)).toEqual([
      ['id', 'title', null, true],
      ['productId', 'text', null, false],
      ['rating', 'number', null, false],
      ['approved', 'tag', ['true', 'false'], false],
      ['state', 'text', null, false],
      ['site', 'link', null, false],
      ['contact', 'link', null, false],
      ['origin', 'text', null, false],
    ]);
  });
  it('gives every document a row, and says which ones can be opened', () => {
    const grid = docGrid(fromVtex(docs), typed, 9);
    expect(grid.rows).toEqual([
      {
        id: 'a-1',
        values: {
          id: 'a-1',
          productId: '102',
          rating: 5,
          approved: true,
          state: 'new',
          site: 'https://store.com/p/102',
          contact: 'ana@store.com',
          origin: '{"account":"acme"}',
        },
      },
      {
        id: 'a-2',
        values: {
          id: 'a-2',
          productId: '7',
          rating: -3,
          approved: false,
          state: null,
          site: '',
          contact: null,
          origin: null,
        },
      },
      {
        id: '#3',
        values: {
          id: null,
          productId: 'no id',
          rating: null,
          approved: null,
          state: null,
          site: null,
          contact: null,
          origin: null,
        },
      },
    ]);
    expect(grid.opens).toEqual(['a-1', 'a-2']);
  });
  it('colours yes and no, and each option of a list', () => {
    expect(docGrid(fromVtex(docs), typed, 9).tones).toEqual({
      true: 'green',
      false: 'gray',
      new: 'blue',
      seen: 'violet',
      gone: 'pink',
    });
  });
  it('shows the same seven fields as before and survives no documents', () => {
    expect(docGrid(fromVtex(docs), typed).columns.length).toBe(7);
    expect(docGrid(null, null)).toEqual({ columns: [], rows: [], tones: {}, opens: [] });
  });
});
