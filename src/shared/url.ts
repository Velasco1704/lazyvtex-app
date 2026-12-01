export type QueryValue = string | number | boolean | null | undefined;
export function queryString(o: Readonly<Record<string, QueryValue>> | null | undefined): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(o || {})) {
    if (v == null || v === '') continue;
    out.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
  }
  return out.length ? '?' + out.join('&') : '';
}
