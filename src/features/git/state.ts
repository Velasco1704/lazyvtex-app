export {};
declare module '../../app/state.js' {
  interface GitGlance {
    readonly ok?: boolean;
    readonly branch?: string | null;
    readonly changes?: number;
    readonly ahead?: number;
    readonly behind?: number;
    readonly upstream?: string | null;
    readonly gone?: boolean;
    readonly tag?: string | null;
    readonly since?: number;
    readonly at: number;
    readonly loading: boolean;
  }
  type GitFileKind = 'conflict' | 'untracked' | 'renamed' | 'added' | 'deleted' | 'modified';
  type GitFileCode = '!' | 'U' | 'R' | 'A' | 'D' | 'M';
  interface GitFileChange {
    readonly path: string;
    readonly orig: string | null;
    readonly kind: GitFileKind;
    readonly xy: string;
    readonly code: GitFileCode;
  }
  type GitNumstat = Record<string, readonly [added: number, deleted: number]>;
  interface GitRepoStatus {
    readonly ok: true;
    readonly root: string;
    readonly files: GitFileChange[];
    readonly num: GitNumstat;
    readonly reverting: boolean;
  }
  interface GitNoRepo {
    readonly ok?: false;
    readonly error?: string;
  }
  type GitStatus = GitRepoStatus | GitNoRepo;
  type DiffLineKind = 'h' | '+' | '-' | ' ';
  interface DiffLine {
    readonly t: DiffLineKind;
    readonly s: string;
    readonly a?: number;
    readonly b?: number;
  }
  interface DiffFile {
    readonly path: string;
    readonly lines: DiffLine[];
    readonly binary: boolean;
    readonly add: number;
    readonly del: number;
  }
  interface ParsedDiff {
    readonly files: DiffFile[];
    readonly cut: boolean;
  }
  interface GitCommit {
    readonly hash: string;
    readonly short: string;
    readonly merge: boolean;
    readonly author: string;
    readonly when: string;
    readonly tags: string[];
    readonly refs: string[];
    readonly head: boolean;
    readonly subject: string;
  }
  interface GitRelease {
    readonly tag: string;
    readonly when: string;
    readonly stable: boolean;
    readonly short: string;
    readonly branches: string[];
    readonly inHead: boolean;
    readonly after: number;
  }
  interface LoadFailure {
    readonly error: string;
  }
  type Loaded<T> = T | LoadFailure;
  interface GitCacheEntry<T> {
    readonly val?: T;
    at: number;
    readonly loading: boolean;
    readonly done?: boolean;
  }
  interface GitCaches {
    readonly st: Record<string, GitCacheEntry<GitStatus>>;
    readonly diff: Record<string, GitCacheEntry<Loaded<ParsedDiff>>>;
    readonly log: Record<string, GitCacheEntry<Loaded<GitCommit[]>>>;
    readonly show: Record<string, GitCacheEntry<Loaded<ParsedDiff>>>;
    readonly rel: Record<string, GitCacheEntry<Loaded<GitRelease[]>>>;
    readonly files: Record<string, GitCacheEntry<Loaded<string[]>>>;
  }
  interface LocalBranch {
    readonly name: string;
    readonly date: string | undefined;
    readonly upstream: string | undefined;
    readonly track: string;
  }
  interface RemoteBranch {
    readonly full: string;
    readonly name: string;
    readonly date: string | undefined;
  }
  interface BranchesModal {
    readonly env: Env;
    readonly p: Project;
    loading: boolean;
    error: string | null;
    root: string | null;
    current: string;
    local: LocalBranch[];
    remote: RemoteBranch[];
    worktreeOf: Record<string, string>;
    changes: number;
    q: string;
    stash: boolean;
    creating: boolean;
    newName: string;
  }
  interface ModalRegistry {
    branches: BranchesModal;
  }
  interface FinderFile {
    readonly key: string;
    readonly path: string;
    readonly p: Project;
  }
  interface FinderState {
    readonly env: Env;
    q: string;
    i: number;
    files: FinderFile[] | null;
    recent?: number;
  }
  type GitView = 'changes' | 'history' | 'files';
  interface AppState {
    finder?: FinderState | null;
  }
  interface EnvRuntime {
    git?: Record<string, GitGlance>;
    gx?: GitCaches;
    gitMsg?: Record<string, string>;
    gitView?: GitView;
    gitFind?: string;
    gitSel?: Record<string, string>;
    gitOff?: Record<string, Record<string, boolean>>;
    gitCommit?: Record<string, string>;
    gitTree?: Record<string, Set<string>>;
    recentFiles?: string[];
    finderFiles?: FinderFile[];
  }
}
