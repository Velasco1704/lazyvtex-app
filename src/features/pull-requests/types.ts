export type HostKind = 'github' | 'bitbucket' | 'azure' | 'other';
export type SupportedHost = 'github' | 'bitbucket';
export interface RemoteInfo {
  readonly kind: HostKind;
  readonly host: string;
  readonly owner: string;
  readonly repo: string;
}
export interface SupportedRemote extends RemoteInfo {
  readonly kind: SupportedHost;
}
export interface RemoteRead {
  readonly remote: RemoteInfo | null;
}
export type PrState = 'open' | 'draft' | 'merged' | 'closed';
export type PrReview = 'approved' | 'changes' | 'required';
export type CheckState = 'passed' | 'failed' | 'running' | 'skipped';
export interface PrCheck {
  readonly name: string;
  readonly state: CheckState;
  readonly url: string | null;
}
export interface PullRequest {
  readonly number: number;
  readonly title: string;
  readonly state: PrState;
  readonly url: string;
  readonly base: string;
  readonly head: string;
  readonly author: string;
  readonly review: PrReview | null;
  readonly checks: readonly PrCheck[];
}
export interface CheckCounts {
  readonly passed: number;
  readonly failed: number;
  readonly running: number;
}
export type GithubAccount =
  { readonly state: 'in'; readonly account: string } | { readonly state: 'out' } | { readonly state: 'missing' };
export type BitbucketAccount =
  { readonly state: 'in'; readonly email: string } | { readonly state: 'out' } | { readonly state: 'unavailable' };
export type Outcome<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string; readonly auth?: boolean };
export interface ProcessAnswer {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number | null;
}
export interface PrDraft {
  readonly title: string;
  readonly body: string;
  readonly base: string;
  readonly head: string;
  readonly draft: boolean;
}
export interface GithubCreate extends PrDraft {
  readonly repo: string;
  readonly bodyFile: string;
}
export interface HostCall {
  readonly method: string;
  readonly url: string;
  readonly body?: string;
}
export interface Created {
  readonly number: number;
  readonly url: string;
}
export type BlockPlace = 'pane' | 'panel';
