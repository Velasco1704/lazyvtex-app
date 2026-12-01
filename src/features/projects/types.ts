import type { Project, WorktreeOrigin } from '../../app/state.js';

export type GitRoot =
  | { readonly worktree: true; readonly root: string; readonly mainRoot: string; readonly gitdir: string }
  | { readonly worktree: false; readonly root: string };
export interface ScanEntry {
  readonly dir: string;
  readonly depth: number;
}
export interface RegisteredWorktree {
  readonly name: string;
  readonly root: string;
  readonly gitdir: string;
}
export type WorktreeProject = Project & { readonly wt: WorktreeOrigin };
