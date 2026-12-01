export {};
declare module '../../app/state.js' {
  type ApiParamIn = 'path' | 'query' | 'header';
  type ApiLoadState = 'idle' | 'loading' | 'ready' | 'error';
  type ApiView = 'collections' | 'history';
  type ApiTab = 'query' | 'headers' | 'body' | 'docs';
  type ApiResTab = 'body' | 'headers';
  interface ApiCollection {
    readonly name: string;
    readonly title: string;
    readonly size: number;
  }
  interface ApiParam {
    readonly name: string;
    readonly in: ApiParamIn;
    readonly required: boolean;
    readonly description: string;
    readonly value: string;
  }
  interface ApiOperation {
    readonly id: string;
    readonly method: string;
    readonly path: string;
    readonly summary: string;
    readonly description: string;
    readonly tag: string;
    readonly params: ApiParam[];
    readonly body: string | null;
    readonly deprecated: boolean;
  }
  interface ApiListedOperation extends ApiOperation {
    readonly text: string;
  }
  interface ApiSpecEntry {
    state: Exclude<ApiLoadState, 'idle'>;
    ops: ApiListedOperation[] | null;
    servers: readonly unknown[] | null;
    error: string | null;
  }
  interface ApiLibrary {
    index: ApiCollection[] | null;
    state: ApiLoadState;
    error: string | null;
    readonly specs: Record<string, ApiSpecEntry>;
  }
  interface ApiRow {
    readonly id: number;
    readonly kind: ApiParamIn;
    name: string;
    value: string;
    on: boolean;
    readonly required: boolean;
    readonly description: string;
  }
  interface ApiSource {
    readonly name: string;
    readonly title: string;
    readonly id: string;
  }
  interface ApiDocParam {
    readonly name: string;
    readonly where: ApiParamIn;
    readonly description: string;
  }
  interface ApiDocs {
    readonly summary: string;
    readonly description: string;
    readonly line: string;
    readonly deprecated: boolean;
    readonly params: ApiDocParam[];
  }
  interface ApiDraft {
    readonly title: string;
    readonly source: ApiSource | null;
    method: string;
    url: string;
    rows: ApiRow[];
    body: string;
    readonly docs: ApiDocs | null;
  }
  interface ApiSent {
    readonly method: string;
    readonly url: string;
    readonly headers: Record<string, string>;
    readonly body: string;
    readonly vtex: boolean;
    readonly account: string;
  }
  interface ApiResult {
    readonly ok: boolean;
    readonly status: number;
    readonly statusText: string;
    readonly headers: Record<string, string>;
    readonly error: string | null;
    readonly ms: number;
    readonly size: number;
    readonly text: string;
    readonly json: boolean;
    html: string | null;
    readonly sent: ApiSent;
  }
  interface ApiHistoryItem {
    readonly id: number;
    readonly method: string;
    readonly url: string;
    readonly status: number;
    readonly error: string | null;
    readonly ms: number;
    readonly at: number;
    readonly snap: ApiDraft;
  }
  interface ApiState {
    view: ApiView;
    filter: string;
    open: Record<string, boolean>;
    tab: ApiTab;
    resTab: ApiResTab;
    account: string | null | undefined;
    req: ApiDraft;
    res: ApiResult | null;
    sending: boolean;
    notice: string | null;
    focusUrl: boolean;
    history: ApiHistoryItem[];
    seq: number;
  }
  interface EnvRuntime {
    api?: ApiState;
  }
}
