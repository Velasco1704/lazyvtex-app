import type { MdSchema, MdTrigger } from '../../app/state.js';
import type { HttpHeaders } from '../../platform/http.js';
import type { QueryValue } from '../../shared/url.js';

export type JsonObject = Record<string, unknown>;
export interface JsonProblem {
  readonly index: number;
  readonly line: number;
  readonly col: number;
  readonly message: string;
}
export type ReadResult<T> =
  { readonly value: T; readonly error?: undefined } | { readonly error: string; readonly value?: undefined };
export interface ContentRange {
  readonly from: number;
  readonly to: number;
  readonly total: number;
}
export interface SchemaRow {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly indexed: boolean;
  readonly shown: boolean;
}
export interface SchemaStats {
  readonly props: number;
  readonly indexed: number;
  readonly triggers: number;
  readonly active: number;
}
export interface PropType {
  readonly base: string;
  readonly nullable: boolean;
  readonly custom: boolean;
}
export interface Starter {
  readonly id: string;
  readonly label: string;
  readonly schema: MdSchema;
}
export type MdPropBase = 'string' | 'integer' | 'number' | 'boolean' | 'object' | 'array';
export type MdFlag = 'v-indexed' | 'v-default-fields';
export type MdPublicList = 'publicRead' | 'publicWrite' | 'publicFilter';
export type AccessLevel = 'write' | 'read' | 'closed' | 'unknown';
export interface Access {
  readonly write: string[];
  readonly read: string[];
  readonly filter: string[];
  listAll: boolean;
  readonly checked: boolean;
  readonly legacy: boolean;
  readonly level: AccessLevel;
}
export interface AccessText {
  readonly label: string;
  readonly lines: string[];
}
export interface AccessInfo {
  readonly name?: string | null;
  readonly allowGetAll?: boolean;
}
export interface DocDiff {
  readonly patch: JsonObject;
  readonly removed: string[];
}
export type DocFieldKind = 'json' | 'enum' | 'boolean' | 'integer' | 'number' | 'long' | 'text';
export interface DocField {
  readonly name: string;
  readonly kind: DocFieldKind;
  readonly base: string;
  readonly type: string;
  readonly required: boolean;
  readonly nullable: boolean;
  readonly label: string;
  readonly description: string;
  readonly format: string;
  readonly placeholder: string;
  readonly options: readonly unknown[] | null;
}
export type DocFieldParse =
  | { readonly empty: true; readonly value?: undefined; readonly error?: undefined }
  | { readonly value: unknown; readonly empty?: undefined; readonly error?: undefined }
  | { readonly error: string; readonly empty?: undefined; readonly value?: undefined };
export interface DocParts {
  readonly system: [string, string][];
  readonly extra: string[];
}
export interface TriggerBuild {
  readonly value: MdTrigger;
  readonly errors: string[];
}
export interface MdCallOptions {
  readonly query?: Readonly<Record<string, QueryValue>>;
  readonly headers?: HttpHeaders;
  readonly body?: unknown;
}
export interface MdResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText?: string;
  readonly time?: number;
  readonly headers: Record<string, string>;
  readonly body: string;
  readonly error?: string | null;
  readonly json: unknown;
  readonly message: string;
}
