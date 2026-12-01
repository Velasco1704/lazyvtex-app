import type {
  BitbucketAccount,
  GithubAccount,
  GithubCreate,
  PrDraft,
  PullRequest,
  RemoteRead,
  SupportedRemote,
} from './types.js';

declare module '../../app/state.js' {
  interface HostEntry<T> {
    val?: T;
    error?: string | null;
    at: number;
    loading: boolean;
    done?: boolean;
  }
  interface PullRequestCaches {
    readonly remote: Record<string, HostEntry<RemoteRead>>;
    readonly pr: Record<string, HostEntry<PullRequest | null>>;
    readonly open: Record<string, boolean>;
  }
  interface HostAccounts {
    github?: HostEntry<GithubAccount>;
    bitbucket?: HostEntry<BitbucketAccount>;
  }
  type PullRequestStep = 'edit' | 'confirm';
  type PullRequestBodyView = 'write' | 'preview';
  interface PullRequestModal {
    readonly env: Env;
    readonly p: Project;
    readonly remote: SupportedRemote;
    readonly head: string;
    step: PullRequestStep;
    title: string;
    body: string;
    base: string;
    defaultBase: string;
    branches: readonly string[] | null;
    picking: boolean;
    query: string;
    pointed: number;
    view: PullRequestBodyView;
    draft: boolean;
    loading: boolean;
    touched: boolean;
    busy: boolean;
    error: string | null;
    sending: PrDraft | GithubCreate | null;
    armedAt: number;
  }
  interface ModalRegistry {
    pullRequest: PullRequestModal;
  }
  interface AppState {
    hosts?: HostAccounts;
  }
  interface EnvRuntime {
    pr?: PullRequestCaches;
  }
}
