import type { Child } from '../ui/dom.js';
import type { Env, EnvRef, GitGlance, NewEnvModal, Project } from './state.js';

export type SessionLoader = (env: Env) => Promise<boolean>;
export type NewEnvOpener = (prefill?: Partial<NewEnvModal> | null) => void;
export type GitInfo = (env: EnvRef, p: Pick<Project, 'dir'>) => GitGlance | null;
export type BranchChip = (env: Env, p: Project) => HTMLElement | null;
export interface FileOpenOptions {
  readonly preview?: boolean;
}
export type FileOpener = (env: Env, root: string, path: string, options?: FileOpenOptions) => Promise<void>;
export type GitSlotPlace = 'pane' | 'panel';
export type GitSlot = (env: Env, p: Project, place: GitSlotPlace) => Child;
export interface GitGlanceProvider {
  readonly gitInfo: GitInfo;
  readonly branchChip: BranchChip;
}

export let loadSession: SessionLoader = () => {
  throw new Error('No session loader is registered');
};
export function setSessionLoader(fn: SessionLoader): void {
  loadSession = fn;
}
export let openNewEnv: NewEnvOpener = () => {
  throw new Error('No new environment dialog is registered');
};
export function setNewEnvOpener(fn: NewEnvOpener): void {
  openNewEnv = fn;
}
export let gitInfo: GitInfo = () => {
  throw new Error('No git glance is registered');
};
export let branchChip: BranchChip = () => {
  throw new Error('No git glance is registered');
};
export function setGitGlance(provider: GitGlanceProvider): void {
  gitInfo = provider.gitInfo;
  branchChip = provider.branchChip;
}
export let openFile: FileOpener = () => {
  throw new Error('No file opener is registered');
};
export function setFileOpener(fn: FileOpener): void {
  openFile = fn;
}
export let gitSlot: GitSlot = () => null;
export function setGitSlot(fn: GitSlot): void {
  gitSlot = fn;
}
