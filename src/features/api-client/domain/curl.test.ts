import { describe, expect, it } from 'vitest';
import { curlText } from './curl.js';

describe('curlText', () => {
  it('writes a request as cURL with placeholders instead of the tokens', () => {
    const curl = curlText({
      method: 'post',
      url: "https://acme.vtexcommercestable.com.br/api/dataentities/RV/documents?_where=a%3D'b'",
      auth: true,
      headers: {
        Accept: 'application/json',
        VtexIdclientAutCookie: 'secret.jwt.value',
        'X-VTEX-API-AppToken': 'apptoken-secret',
        Empty: '',
      },
      body: '{"note":"it\'s"}',
    });
    expect(curl).toBe(
      [
        "curl -X POST 'https://acme.vtexcommercestable.com.br/api/dataentities/RV/documents?_where=a%3D'\\''b'\\'''",
        "-H 'Accept: application/json'",
        '-H "X-VTEX-API-AppToken: $VTEX_APP_TOKEN"',
        '-H "VtexIdclientAutCookie: $VTEX_TOKEN"',
        "--data-raw '{\"note\":\"it'\\''s\"}'",
      ].join(' \\\n  '),
    );
    expect(curl).not.toMatch(/secret/);
  });
  it('gives a GET no body and another host no login', () => {
    expect(curlText({ method: 'GET', url: 'https://example.com/a', headers: {}, body: '{"ignored":true}' })).toBe(
      "curl -X GET 'https://example.com/a'",
    );
  });
  it('adds the login placeholder when the request was sent with it, and keeps a header value on one line', () => {
    expect(curlText({ url: 'https://acme.myvtex.com/a', auth: true, headers: { 'X-Note': 'one\r\ntwo' } })).toBe(
      [
        "curl -X GET 'https://acme.myvtex.com/a'",
        "-H 'X-Note: one two'",
        '-H "VtexIdclientAutCookie: $VTEX_TOKEN"',
      ].join(' \\\n  '),
    );
  });
});
