import type { Job } from '../../app/state.js';

export interface BranchHead {
  readonly branch: string;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly gone: boolean;
}
export interface DescribedTag {
  readonly tag: string;
  readonly version: string;
  readonly since: number;
}
export interface TreeFile {
  readonly name: string;
  readonly path: string;
}
export interface TreeKids {
  readonly dirs: TreeNode[];
  readonly files: TreeFile[];
}
export interface TreeNode {
  readonly name: string;
  readonly path: string;
  readonly dirs: Map<string, TreeNode>;
  readonly files: TreeFile[];
  count: number;
  sorted: TreeKids | null;
}
export interface CompactDir {
  readonly n: TreeNode;
  readonly label: string[];
}
export interface FileType {
  readonly label: string;
  readonly color: string;
}
export interface GitRunOptions {
  readonly tag?: string;
  readonly onDone?: ((job: Job) => void) | null;
}
export interface BranchChipOptions {
  readonly always?: boolean;
  readonly big?: boolean;
}
