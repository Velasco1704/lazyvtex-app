import { describe, expect, it } from 'vitest';
import { git, pathsOf, stagePaths } from './commands.js';

describe('git commands', () => {
  it('quotes the paths of a diff, the old name of a rename first', () => {
    expect(git.diff({ orig: null, path: 'react/Minicart.tsx' })).toBe(
      '-c core.quotePath=false diff HEAD -- react/Minicart.tsx',
    );
    expect(git.diff({ orig: 'react/Old Name.tsx', path: "react/it's.tsx" })).toBe(
      "-c core.quotePath=false diff HEAD -- 'react/Old Name.tsx' 'react/it'\\''s.tsx'",
    );
  });
  it('quotes refs and builds argument lists without a shell', () => {
    expect(git.log(80)).toBe('log -n 80 --pretty=format:"%H%x09%h%x09%P%x09%an%x09%ar%x09%D%x09%s"');
    expect(git.show('abc123')).toBe('-c core.quotePath=false show --format= --patch --no-color abc123');
    expect(git.contains('v1.0.0')).toBe('branch -a --contains v1.0.0 --format="%(refname:short)"');
    expect(git.short('v1.0.0')).toBe("rev-parse --short 'v1.0.0^{commit}'");
    expect(git.after('v1.0.0')).toBe('rev-list --count v1.0.0..HEAD');
    expect(git.inHead('v1.0.0')).toBe('merge-base --is-ancestor v1.0.0 HEAD');
    expect(git.stage(['a b.ts'])).toStrictEqual(['add', '-A', '--', 'a b.ts']);
    expect(git.commit('Fix it\n\nmore', ['a.ts'])).toStrictEqual(['commit', '-m', 'Fix it\n\nmore', '--', 'a.ts']);
    expect(git.discard(['a.ts'])).toStrictEqual(['restore', '--source=HEAD', '--staged', '--worktree', '--', 'a.ts']);
    expect(git.revert('abc')).toStrictEqual(['revert', '--no-edit', 'abc']);
    expect(git.revertContinue).toStrictEqual(['-c', 'core.editor=true', 'revert', '--continue']);
    expect(git.revertAbort).toStrictEqual(['revert', '--abort']);
  });
});

describe('pathsOf and stagePaths', () => {
  const files = [
    { orig: 'old.ts', path: 'new.ts', xy: 'R ' },
    { orig: null, path: 'gone.ts', xy: 'D ' },
    { orig: null, path: 'edit.ts', xy: ' M' },
  ];
  it('lists both names of a rename', () => {
    expect(pathsOf(files)).toStrictEqual(['old.ts', 'new.ts', 'gone.ts', 'edit.ts']);
  });
  it('stages everything except a deletion that is already staged', () => {
    expect(stagePaths(files)).toStrictEqual(['new.ts', 'edit.ts']);
  });
});
