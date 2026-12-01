import { describe, expect, it } from 'vitest';
import { parseHttp } from '../../../platform/http.js';
import { MD_PAGE, contentRange, mdUrl } from './api.js';

describe('contentRange', () => {
  it('reads the range VTEX sends with a search', () => {
    const ok = parseHttp(
      'HTTP/1.1 100 Continue\r\n\r\nHTTP/2 200 \r\nContent-Type: application/json\r\nREST-Content-Range: resources 0-2/342\r\n\r\n[{"a":"x\\n@@LV"}]\n@@LV 200 0,352\n',
      '',
      0,
    );
    expect(contentRange(ok.headers['rest-content-range'])).toEqual({ from: 0, to: 2, total: 342 });
  });
  it('is null when there is no range', () => {
    expect([contentRange(undefined), contentRange(null), contentRange('resources */0')]).toEqual([null, null, null]);
  });
});
describe('mdUrl', () => {
  it('builds the dataentities URL of the account and drops empty query values', () => {
    expect(mdUrl('Acme', '/RV/search', { _where: 'a=b AND c=d', _fields: '', skip: null, n: 0 })).toBe(
      'https://acme.vtexcommercestable.com.br/api/dataentities/RV/search?_where=a%3Db%20AND%20c%3Dd&n=0',
    );
    expect(mdUrl('acme', '')).toBe('https://acme.vtexcommercestable.com.br/api/dataentities');
  });
  it('refuses an account name that is not one', () => {
    expect(() => mdUrl('evil.com/x', '')).toThrow(/not logged in/);
    expect(() => mdUrl('', '')).toThrow(/not logged in/);
  });
});
describe('MD_PAGE', () => {
  it('is the page size of a search', () => {
    expect(MD_PAGE).toBe(15);
  });
});
