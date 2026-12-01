import type { CurlRequest } from '../types.js';

export function curlText(req: CurlRequest): string {
  const q = (s: string): string => "'" + String(s).replace(/'/g, "'\\''") + "'",
    method = String(req.method || 'GET').toUpperCase(),
    parts = ['curl -X ' + method + ' ' + q(req.url)];
  let auth = !!req.auth;
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (v == null || v === '') continue;
    const low = k.toLowerCase();
    if (low === 'vtexidclientautcookie') auth = true;
    else if (low === 'x-vtex-api-apptoken') parts.push('-H "' + k + ': $VTEX_APP_TOKEN"');
    else parts.push('-H ' + q(k + ': ' + String(v).replace(/[\r\n]+/g, ' ')));
  }
  if (auth) parts.push('-H "VtexIdclientAutCookie: $VTEX_TOKEN"');
  if (req.body != null && req.body !== '' && method !== 'GET' && method !== 'HEAD')
    parts.push('--data-raw ' + q(req.body));
  return parts.join(' \\\n  ');
}
