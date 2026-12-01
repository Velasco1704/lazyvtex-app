import type { ApiSent, ApiTab } from '../../app/state.js';

export interface FilledPath {
  readonly path: string;
  readonly missing: string[];
}
export interface CurlRequest {
  readonly method?: string;
  readonly url: string;
  readonly headers?: Readonly<Record<string, string | null | undefined>>;
  readonly body?: string | null;
  readonly auth?: boolean;
}
export interface ApiBuilt extends ApiSent {
  readonly missing: string[];
}
export interface ApiRowOptions {
  readonly on?: boolean;
  readonly required?: boolean;
  readonly description?: string;
}
export type ApiTabSpec = readonly [id: ApiTab, label: string, count: number | string];
