import { schedule } from '../../app/scheduler.js';
import type { ApiCollection, ApiLibrary, ApiSpecEntry } from '../../app/state.js';
import { S } from '../../app/state.js';
import { bridge } from '../../platform/desktop.js';
import { readText } from '../../platform/fs.js';
import type { HttpResponse } from '../../platform/http.js';
import { httpRequest } from '../../platform/http.js';
import { P } from '../../platform/paths.js';
import { errorText } from '../../shared/error.js';
import type { JsonResult } from '../../shared/json.js';
import { isRecord, parseJson } from '../../shared/json.js';
import { toast } from '../../ui/toast.js';
import { oasCollections, oasOperations } from './domain/openapi.js';

interface SpecJson {
  readonly ok: true;
  readonly value: Record<string, unknown>;
}
const isList = (v: unknown): v is readonly unknown[] => Array.isArray(v);
export const API_LIST = 'https://api.github.com/repos/vtex/openapi-schemas/contents/',
  API_RAW = 'https://raw.githubusercontent.com/vtex/openapi-schemas/master/',
  API_PINNED = 'VTEX - Master Data API - v2.json';
export const apiLib: ApiLibrary = { index: null, state: 'idle', error: null, specs: {} };
const apiDir = (): string => P(S.home, '.lazyvtex', 'openapi');
const apiGet = (url: string): Promise<HttpResponse> =>
  httpRequest({ method: 'GET', url, headers: { Accept: 'application/json', 'User-Agent': 'lazyvtex' } });
const apiFail = (res: HttpResponse): string =>
  res.error || 'GitHub answered ' + res.status + (res.statusText ? ' ' + res.statusText : '');
async function apiSave(file: string, text: string): Promise<boolean> {
  try {
    const d = bridge();
    await d.fs.mkdir(apiDir(), { recursive: true });
    await d.fs.writeFile(file, text, 'utf8');
    return true;
  } catch {
    return false;
  }
}
export async function apiLoadIndex(force: boolean): Promise<void> {
  if (apiLib.state === 'loading') return;
  apiLib.state = 'loading';
  apiLib.error = null;
  schedule();
  const file = P(apiDir(), 'index.json');
  let list: ApiCollection[] | null = null;
  try {
    if (!force) {
      const cached = parseJson((await readText(file)) || '');
      if (cached.ok) list = oasCollections(cached.value);
    }
    if (!list || !list.length) {
      const res = await apiGet(API_LIST),
        parsed = res.ok ? parseJson(res.body) : null;
      list = parsed && parsed.ok ? oasCollections(parsed.value) : [];
      if (list.length)
        await apiSave(
          file,
          JSON.stringify(
            list.map((c) => ({
              name: c.name,
              size: c.size,
              type: 'file',
              download_url: API_RAW + encodeURIComponent(c.name),
            })),
          ),
        );
      else apiLib.error = res.ok ? 'GitHub did not answer with the list of API documents.' : apiFail(res);
    }
  } catch (e) {
    apiLib.error = errorText(e);
    list = null;
  }
  if (list && list.length) apiLib.index = list;
  apiLib.state = apiLib.index ? 'ready' : 'error';
  if (apiLib.index && apiLib.error) toast('Could not download the list of APIs: ' + apiLib.error, true);
  if (apiLib.index && apiLib.index.some((c) => c.name === API_PINNED) && !apiLib.specs[API_PINNED])
    apiLoadSpec(API_PINNED, false);
  schedule();
}
export async function apiLoadSpec(name: string, force?: boolean): Promise<void> {
  const old = apiLib.specs[name];
  if (old && old.state === 'loading') return;
  const entry: ApiSpecEntry = {
    state: 'loading',
    ops: old ? old.ops : null,
    servers: old ? old.servers : null,
    error: null,
  };
  apiLib.specs[name] = entry;
  schedule();
  const file = P(apiDir(), name),
    isSpec = (p: JsonResult | null): p is SpecJson => !!(p && p.ok && isRecord(p.value) && p.value.paths);
  let spec: Record<string, unknown> | null = null,
    error: string | null = null;
  try {
    const cached = force ? null : await readText(file),
      fromCache = cached ? parseJson(cached) : null;
    if (isSpec(fromCache)) spec = fromCache.value;
    else {
      const res = await apiGet(API_RAW + encodeURIComponent(name)),
        parsed = res.ok ? parseJson(res.body) : null;
      if (isSpec(parsed)) {
        spec = parsed.value;
        await apiSave(file, res.body);
      } else error = res.ok ? 'The file is not an OpenAPI document.' : apiFail(res);
    }
    if (spec) {
      entry.ops = oasOperations(spec).map((o) =>
        Object.assign(o, { text: (o.method + ' ' + o.path + ' ' + o.summary).toLowerCase() }),
      );
      entry.servers = isList(spec.servers) ? spec.servers : null;
    }
  } catch (e) {
    error = errorText(e);
  }
  entry.state = entry.ops ? 'ready' : 'error';
  entry.error = error;
  if (entry.ops && error) toast('Could not download ' + name.replace(/\.json$/i, '') + ' again: ' + error, true);
  schedule();
}
export async function apiRefresh(): Promise<void> {
  if (apiLib.state === 'loading') return;
  await apiLoadIndex(true);
  for (const name of Object.keys(apiLib.specs))
    if (apiLib.specs[name]?.state !== 'loading') await apiLoadSpec(name, true);
}
