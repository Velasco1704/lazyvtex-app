import { describe, expect, it } from 'vitest';
import { ORIGIN_BRANCHES, matchBranches, parseOriginBranches } from './branches.js';

const REFS = [
  'refs/remotes/origin/HEAD',
  'refs/remotes/origin/feature/zoom',
  'refs/remotes/origin/release/2.1',
  'refs/remotes/origin/main',
  'refs/remotes/upstream/develop',
  'refs/heads/main',
  'refs/remotes/origin/fix/minicart',
  '',
].join('\n');

describe('the branches of origin a pull request can go into', () => {
  it('reads only the remote refs of origin the clone knows, newest first, with no fetch', () => {
    expect(ORIGIN_BRANCHES).toBe('for-each-ref --sort=-committerdate "--format=%(refname)" refs/remotes/origin');
  });
  it('puts the default branch first, keeps the order of git for the rest, and leaves out HEAD and the source', () => {
    expect(parseOriginBranches(REFS, 'feature/zoom', 'main')).toEqual(['main', 'release/2.1', 'fix/minicart']);
  });
  it('reads the ref before the first tab, as the Branches dialog prints it, with any line ending', () => {
    expect(
      parseOriginBranches('refs/remotes/origin/main\t2 days ago\t\t\r\nrefs/remotes/origin/dev\r\n', 'x', ''),
    ).toEqual(['main', 'dev']);
  });
  it('still offers a default branch the clone does not know yet', () => {
    expect(parseOriginBranches('refs/remotes/origin/release/2.1\n', 'feature/zoom', 'main')).toEqual([
      'main',
      'release/2.1',
    ]);
  });
  it('never offers the source branch, even when it is the default', () => {
    expect(parseOriginBranches(REFS, 'main', 'main')).toEqual(['feature/zoom', 'release/2.1', 'fix/minicart']);
  });
  it('lists nothing when git printed nothing', () => {
    expect(parseOriginBranches('', 'feature/zoom', '')).toEqual([]);
  });
});

describe('the filter of the list', () => {
  const all = ['main', 'release/2.1', 'Feature/Search', 'fix/search-bar'];
  it('keeps every branch whose name has the words typed, in any case', () => {
    expect(matchBranches(all, 'SEARCH')).toEqual(['Feature/Search', 'fix/search-bar']);
    expect(matchBranches(all, ' fix search ')).toEqual(['fix/search-bar']);
  });
  it('keeps them all when nothing is typed', () => {
    expect(matchBranches(all, '  ')).toEqual(all);
  });
});
