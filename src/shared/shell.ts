export type EnvMap = Record<string, string>;
export function parseEnvOutput(text: string | null | undefined, startMark = '', endMark = ''): EnvMap | null {
  let body = String(text || '');
  if (startMark) {
    const a = body.lastIndexOf(startMark),
      b = body.lastIndexOf(endMark);
    if (a === -1 || b === -1 || b < a) return null;
    body = body.slice(a + startMark.length, b);
  }
  const env: EnvMap = {};
  let last: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_()]*)=(.*)$/.exec(line);
    if (m) {
      const key = m[1] ?? '';
      env[key] = m[2] ?? '';
      last = key;
    } else if (last && line !== '') env[last] += '\n' + line;
  }
  return Object.keys(env).length ? env : null;
}
export function quoteArg(a: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(a) ? a : "'" + String(a).replace(/'/g, "'\\''") + "'";
}
