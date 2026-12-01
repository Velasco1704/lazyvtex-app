import type { QueryValue } from '../../../shared/url.js';
import { queryString } from '../../../shared/url.js';
import { vtexBase } from '../../../shared/vtex.js';
import type { ContentRange } from '../types.js';

export function mdUrl(
  account: string | null | undefined,
  path?: string | null,
  query?: Readonly<Record<string, QueryValue>> | null,
): string {
  return vtexBase(account) + '/api/dataentities' + (path || '') + queryString(query);
}
export function contentRange(h: string | null | undefined): ContentRange | null {
  const m = String(h || '').match(/(\d+)-(\d+)\/(\d+)/);
  return m ? { from: Number(m[1]), to: Number(m[2]), total: Number(m[3]) } : null;
}
export const MD_PAGE = 15;
