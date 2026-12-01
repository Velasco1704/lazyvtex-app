import type * as Monaco from 'monaco-editor';

declare global {
  interface LazyMonaco {
    readonly api: typeof Monaco;
    readonly worker: string;
  }
  interface Window {
    __lazyMonaco?: () => LazyMonaco;
  }
}
