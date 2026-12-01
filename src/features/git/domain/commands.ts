import type { GitFileChange } from '../../../app/state.js';
import { quoteArg } from '../../../shared/shell.js';

type PathPair = Pick<GitFileChange, 'orig' | 'path'>;
const named = (paths: readonly (string | null)[]): string[] => paths.filter((x): x is string => Boolean(x));

export const git = {
  top: 'rev-parse --show-toplevel',
  status: '-c core.quotePath=false status --porcelain --untracked-files=all',
  numstat: '-c core.quotePath=false diff --numstat HEAD',
  reverting: 'rev-parse -q --verify REVERT_HEAD',
  diff: (f: PathPair): string =>
    '-c core.quotePath=false diff HEAD -- ' + named([f.orig, f.path]).map(quoteArg).join(' '),
  log: (n: number): string => 'log -n ' + n + ' --pretty=format:"%H%x09%h%x09%P%x09%an%x09%ar%x09%D%x09%s"',
  show: (hash: string): string => '-c core.quotePath=false show --format= --patch --no-color ' + quoteArg(hash),
  tags: 'for-each-ref --sort=-creatordate --count=40 --format="%(refname:short)%09%(creatordate:relative)" "refs/tags/v[0-9]*"',
  contains: (tag: string): string => 'branch -a --contains ' + quoteArg(tag) + ' --format="%(refname:short)"',
  short: (tag: string): string => 'rev-parse --short ' + quoteArg(tag + '^{commit}'),
  after: (tag: string): string => 'rev-list --count ' + quoteArg(tag + '..HEAD'),
  inHead: (tag: string): string => 'merge-base --is-ancestor ' + quoteArg(tag) + ' HEAD',
  files: '-c core.quotePath=false ls-files --cached --others --exclude-standard',
  stage: (paths: readonly string[]): string[] => ['add', '-A', '--', ...paths],
  commit: (msg: string, paths: readonly string[]): string[] => ['commit', '-m', msg, '--', ...paths],
  discard: (paths: readonly string[]): string[] => [
    'restore',
    '--source=HEAD',
    '--staged',
    '--worktree',
    '--',
    ...paths,
  ],
  revert: (hash: string): string[] => ['revert', '--no-edit', hash],
  revertContinue: ['-c', 'core.editor=true', 'revert', '--continue'],
  revertAbort: ['revert', '--abort'],
} as const;
export const pathsOf = (files: readonly PathPair[]): string[] => files.flatMap((f) => named([f.orig, f.path]));
export const stagePaths = (files: readonly Pick<GitFileChange, 'xy' | 'path'>[]): string[] =>
  files.filter((f) => f.xy !== 'D ').map((f) => f.path);
