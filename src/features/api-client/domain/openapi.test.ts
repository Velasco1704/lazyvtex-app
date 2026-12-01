import { describe, expect, it } from 'vitest';
import type { ApiOperation } from '../../../app/state.js';
import { fillPath, oasCollections, oasExample, oasOperations, oasServer } from './openapi.js';

const entity = { $ref: '#/components/parameters/dataEntityName' };
const spec = {
  openapi: '3.0.0',
  servers: [
    {
      url: 'https://{accountName}.{environment}.com.br/',
      variables: {
        accountName: { default: 'apiexamples' },
        environment: { enum: ['vtexcommercestable'], default: 'vtexcommercestable' },
      },
    },
  ],
  paths: {
    '/api/dataentities/{dataEntityName}/search': {
      parameters: [
        entity,
        { name: '_size', in: 'query', description: 'page level', schema: { type: 'integer', default: 5 } },
      ],
      get: {
        tags: ['Search', 'Extra'],
        summary: 'Search documents',
        description: 'Finds documents.',
        parameters: [
          { $ref: '#/components/parameters/Accept' },
          { $ref: '#/components/parameters/_where' },
          { name: '_size', in: 'query', description: 'operation level', schema: { type: 'integer', default: 10 } },
          { name: 'REST-Range', in: 'header', required: true, example: 'resources=0-10' },
          { name: 'sid', in: 'cookie' },
          { $ref: '#/components/parameters/missing' },
          { name: 'tpl', in: 'query', schema: { type: 'string', example: '{{schema}}' } },
          { name: 'ids', in: 'query', schema: { type: 'array', example: [1, 2] } },
        ],
      },
    },
    '/api/dataentities/{dataEntityName}/documents': {
      post: {
        tags: ['Documents'],
        summary: 'Create new document',
        parameters: [entity],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/Node' }, example: { email: 'a@b.co' } },
          },
        },
      },
      patch: {
        operationId: 'Patchdocument',
        deprecated: true,
        parameters: [entity],
        requestBody: { $ref: '#/components/requestBodies/Partial' },
      },
      put: {
        summary: 'Put document',
        parameters: [entity],
        requestBody: {
          content: {
            'application/json': {
              examples: { one: { $ref: '#/components/examples/One' }, two: { value: { id: 'x2' } } },
            },
          },
        },
      },
      delete: {
        summary: 'Delete documents',
        parameters: [entity],
        requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Tagged' } } } },
      },
      head: { summary: 'Check', parameters: [entity] },
      'x-note': { summary: 'not an operation' },
    },
  },
  components: {
    parameters: {
      dataEntityName: {
        name: 'dataEntityName',
        in: 'path',
        required: true,
        description: 'Name of the data entity.',
        schema: { type: 'string', example: 'Newsletter' },
      },
      Accept: {
        name: 'Accept',
        in: 'header',
        required: true,
        schema: { type: 'string', example: 'application/json' },
      },
      _where: {
        name: '_where',
        in: 'query',
        required: false,
        description: 'A condition.',
        schema: { type: 'string', example: 'firstName is not null' },
      },
    },
    requestBodies: {
      Partial: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Node' } } } },
    },
    examples: { One: { value: { id: 'x1' } } },
    schemas: {
      Node: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'integer' },
          ok: { type: 'boolean' },
          kind: { type: 'string', enum: ['a', 'b'] },
          when: { type: 'string', default: 'now' },
          tags: { type: 'array', items: { type: 'string', example: 't' } },
          child: { $ref: '#/components/schemas/Node' },
          loop: { $ref: '#/components/schemas/Loop' },
          twin: { $ref: '#/components/schemas/Leaf' },
          other: { $ref: '#/components/schemas/Leaf' },
        },
      },
      Loop: { $ref: '#/components/schemas/Loop' },
      Leaf: { type: 'object', properties: { v: { type: 'number' } } },
      Tagged: {
        example: { ids: ['d1'] },
        type: 'object',
        properties: { ids: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
};

describe('oasOperations', () => {
  const ops = oasOperations(spec);
  const by = (id: string): ApiOperation => {
    const op = ops.find((o) => o.id === id);
    if (!op) throw new Error('No operation ' + id);
    return op;
  };
  it('lists every operation of every path in the order of the methods', () => {
    expect(ops.map((o) => o.id)).toEqual([
      'GET /api/dataentities/{dataEntityName}/search',
      'POST /api/dataentities/{dataEntityName}/documents',
      'PUT /api/dataentities/{dataEntityName}/documents',
      'PATCH /api/dataentities/{dataEntityName}/documents',
      'DELETE /api/dataentities/{dataEntityName}/documents',
      'HEAD /api/dataentities/{dataEntityName}/documents',
    ]);
  });
  it('describes an operation', () => {
    const search = by('GET /api/dataentities/{dataEntityName}/search');
    expect({
      method: search.method,
      path: search.path,
      summary: search.summary,
      description: search.description,
      tag: search.tag,
      body: search.body,
      deprecated: search.deprecated,
    }).toEqual({
      method: 'GET',
      path: '/api/dataentities/{dataEntityName}/search',
      summary: 'Search documents',
      description: 'Finds documents.',
      tag: 'Search',
      body: null,
      deprecated: false,
    });
  });
  it('resolves referenced parameters, the operation wins over the path, cookies and broken references are left out', () => {
    expect(by('GET /api/dataentities/{dataEntityName}/search').params).toEqual([
      {
        name: 'dataEntityName',
        in: 'path',
        required: true,
        description: 'Name of the data entity.',
        value: 'Newsletter',
      },
      { name: '_size', in: 'query', required: false, description: 'operation level', value: '10' },
      { name: 'Accept', in: 'header', required: true, description: '', value: 'application/json' },
      { name: '_where', in: 'query', required: false, description: 'A condition.', value: 'firstName is not null' },
      { name: 'REST-Range', in: 'header', required: true, description: '', value: 'resources=0-10' },
      { name: 'tpl', in: 'query', required: false, description: '', value: '' },
      { name: 'ids', in: 'query', required: false, description: '', value: '1,2' },
    ]);
  });
  it('uses the example of the body first', () => {
    expect(by('POST /api/dataentities/{dataEntityName}/documents').body).toBe(
      JSON.stringify({ email: 'a@b.co' }, null, 2),
    );
  });
  it('gives a body with only a schema a skeleton, and a cycle ends in null', () => {
    const patch = by('PATCH /api/dataentities/{dataEntityName}/documents');
    expect([patch.summary, patch.tag, patch.deprecated]).toEqual(['Patchdocument', 'Other', true]);
    expect(JSON.parse(patch.body ?? '')).toEqual({
      name: '',
      age: 0,
      ok: false,
      kind: 'a',
      when: 'now',
      tags: ['t'],
      child: null,
      loop: null,
      twin: { v: 0 },
      other: { v: 0 },
    });
  });
  it('uses the first named example', () => {
    expect(JSON.parse(by('PUT /api/dataentities/{dataEntityName}/documents').body ?? '')).toEqual({ id: 'x1' });
  });
  it('uses the example of the schema', () => {
    expect(JSON.parse(by('DELETE /api/dataentities/{dataEntityName}/documents').body ?? '')).toEqual({ ids: ['d1'] });
  });
  it('gives no body to an operation without one', () => {
    expect(by('HEAD /api/dataentities/{dataEntityName}/documents').body).toBe(null);
  });
  it('lists nothing for documents that are not specs', () => {
    expect([
      oasOperations(null),
      oasOperations({}),
      oasOperations({ paths: { '/a': null, '/b': { get: 'x' } } }),
    ]).toEqual([[], [], []]);
  });
});

describe('oasExample', () => {
  it('ends a reference cycle and an outside reference in null', () => {
    expect(oasExample({ $ref: '#/components/schemas/Loop' }, spec)).toEqual(null);
    expect(oasExample({ $ref: 'other.json#/x' }, spec)).toEqual(null);
  });
  it('merges allOf', () => {
    expect(
      oasExample(
        {
          allOf: [{ $ref: '#/components/schemas/Leaf' }, { properties: { extra: { type: 'string', nullable: true } } }],
        },
        spec,
      ),
    ).toEqual({ v: 0, extra: '' });
  });
  it('takes the first of oneOf and the first type that is not null', () => {
    expect(oasExample({ oneOf: [{ type: 'integer' }, { type: 'string' }] }, spec)).toEqual(0);
    expect(oasExample({ type: ['null', 'array'], items: {} }, spec)).toEqual([null]);
    expect(oasExample(null, spec)).toEqual(null);
  });
  it('stops a deep schema after a few levels', () => {
    let deep: Record<string, unknown> = { type: 'string' };
    for (let i = 0; i < 30; i++) deep = { type: 'object', properties: { next: deep } };
    let levels = 0;
    for (
      let v = oasExample(deep, spec);
      v && typeof v === 'object' && 'next' in v && v.next !== undefined;
      v = 'next' in v ? v.next : undefined
    )
      levels++;
    expect(levels).toBeGreaterThan(2);
    expect(levels).toBeLessThan(10);
  });
});

describe('oasServer', () => {
  it('puts the account in the server of the document', () => {
    expect(oasServer(spec, 'Acme')).toBe('https://acme.vtexcommercestable.com.br');
    expect(oasServer(spec, '')).toBe('https://apiexamples.vtexcommercestable.com.br');
  });
  it('never places an account that is not a plain name in the URL', () => {
    expect(oasServer(spec, 'evil.com/x')).toBe('https://apiexamples.vtexcommercestable.com.br');
  });
  it('fills an account variable without a default', () => {
    expect(oasServer({ servers: [{ url: 'https://api.vtex.com/{account}/pricing' }] }, 'acme')).toBe(
      'https://api.vtex.com/acme/pricing',
    );
  });
  it('leaves a variable without a default visible', () => {
    expect(oasServer({ servers: [{ url: 'https://{region}.vtex.com' }] }, 'acme')).toBe('https://{region}.vtex.com');
  });
  it('falls back to the account host, or to nothing without an account', () => {
    expect(oasServer({}, 'acme')).toBe('https://acme.vtexcommercestable.com.br');
    expect(oasServer({ servers: [{ url: '/' }] }, 'acme')).toBe('https://acme.vtexcommercestable.com.br');
    expect(oasServer({}, '')).toBe('');
  });
});

describe('fillPath', () => {
  it('encodes the values it fills in', () => {
    expect(
      fillPath('/api/dataentities/{dataEntityName}/documents/{id}', { dataEntityName: 'RV', id: 'a b/c?d' }),
    ).toEqual({ path: '/api/dataentities/RV/documents/a%20b%2Fc%3Fd', missing: [] });
  });
  it('lists each missing or blank variable once and leaves it in place', () => {
    expect(fillPath('https://acme.myvtex.com/{a}/{b}/{a}?x={c}', { b: ' ', c: 0 })).toEqual({
      path: 'https://acme.myvtex.com/{a}/{b}/{a}?x=0',
      missing: ['a', 'b'],
    });
  });
  it('reads only own values', () => {
    expect(fillPath('/plain', null)).toEqual({ path: '/plain', missing: [] });
    expect(fillPath('/x/{toString}', {})).toEqual({ path: '/x/{toString}', missing: ['toString'] });
  });
});

describe('oasCollections', () => {
  it('keeps only API documents, Master Data v2 first', () => {
    expect(
      oasCollections([
        { name: 'VTEX - Catalog API.json', size: 30, type: 'file' },
        { name: 'config.json', size: 1, type: 'file' },
        { name: 'package.json', size: 1, type: 'file' },
        { name: 'package-lock.json', size: 1, type: 'file' },
        { name: 'rating-config.json', size: 1, type: 'file' },
        { name: 'README.md', size: 1, type: 'file' },
        { name: 'docs', size: 0, type: 'dir' },
        { name: 'folder.json', size: 0, type: 'dir' },
        { name: '../evil.json', size: 1, type: 'file' },
        { name: '.hidden.json', size: 1, type: 'file' },
        null,
        { name: 'VTEX - Master Data API - v2.json', size: 20, type: 'file' },
        { name: 'VTEX - Ads API.json', size: 10 },
      ]),
    ).toEqual([
      { name: 'VTEX - Master Data API - v2.json', title: 'Master Data API - v2', size: 20 },
      { name: 'VTEX - Ads API.json', title: 'Ads API', size: 10 },
      { name: 'VTEX - Catalog API.json', title: 'Catalog API', size: 30 },
    ]);
  });
  it('lists nothing for an answer that is not a list', () => {
    expect(oasCollections({ message: 'rate limited' })).toEqual([]);
  });
});
