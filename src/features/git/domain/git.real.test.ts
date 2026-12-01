import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { GitCommit, GitFileChange } from '../../../app/state.js';
import { git as G, pathsOf, stagePaths } from './commands.js';
import { parseDiff, parseLog, parseNumstat, parseStatus } from './parse.js';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lv-git-')));
const env: NodeJS.ProcessEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Dani',
  GIT_AUTHOR_EMAIL: 'd@x.co',
  GIT_COMMITTER_NAME: 'Dani',
  GIT_COMMITTER_EMAIL: 'd@x.co',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  LANG: 'C',
};
const sh = (cmd: string): { stdout: string; code: number | null } => {
  const r = spawnSync('git ' + cmd, { cwd: root, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  return { stdout: String(r.stdout), code: r.status };
};
const run = (args: readonly string[]): { code: number | null; out: string } => {
  const r = spawnSync('git', args, { cwd: root, env });
  return { code: r.status, out: String(r.stdout) + String(r.stderr) };
};
const w = (f: string, t: string): void => {
  fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
  fs.writeFileSync(path.join(root, f), t);
};
const ok = (r: { code: number | null; out: string }, what: string): void => expect(r.code, what + ': ' + r.out).toBe(0);
const pick = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error('Missing ' + what);
  return value;
};
const kinds = (): string[] =>
  parseStatus(sh(G.status).stdout)
    .map((f) => f.path + ':' + f.kind)
    .sort();
let by: Record<string, GitFileChange> = {};
let log: GitCommit[] = [];

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('git commands and parsers against the real git binary', { timeout: 60000 }, () => {
  it('starts clean after the first commit', () => {
    ok(run(['init', '-q', '-b', 'main']), 'init');
    w('manifest.json', '{"version":"1.0.0"}\n');
    w('react/Minicart.tsx', 'one\ntwo\nthree\n');
    w('react/Old Name.tsx', 'a\nb\nc\nd\ne\nf\ng\nh\n');
    w('styles/gone.css', '.a{}\n');
    w('docs/keep.md', 'x\n');
    ok(run(['add', '-A']), 'add');
    ok(run(['commit', '-qm', 'first']), 'commit');
    ok(run(['tag', 'v1.0.0']), 'tag');
    expect(sh(G.top).stdout.trim()).toBe(root);
    expect(parseStatus(sh(G.status).stdout), 'clean').toStrictEqual([]);
  });

  it('reads every kind of change, the numbers and the diffs', () => {
    w('react/Minicart.tsx', 'one\nTWO\nthree\nfour\n');
    fs.unlinkSync(path.join(root, 'styles/gone.css'));
    w('react/new file ñ.tsx', 'hi\nthere\n');
    w('react/staged.ts', 'export {}\n');
    ok(run(['add', 'react/staged.ts']), 'stage new');
    ok(run(['mv', 'react/Old Name.tsx', 'react/NewName.tsx']), 'mv');
    const files = parseStatus(sh(G.status).stdout);
    by = Object.fromEntries(files.map((f) => [f.path, f]));
    expect(Object.fromEntries(files.map((f) => [f.path, f.kind]))).toStrictEqual({
      'react/Minicart.tsx': 'modified',
      'styles/gone.css': 'deleted',
      'react/new file ñ.tsx': 'untracked',
      'react/staged.ts': 'added',
      'react/NewName.tsx': 'renamed',
    });
    expect(by['react/NewName.tsx']?.orig).toBe('react/Old Name.tsx');
    const num = parseNumstat(sh(G.numstat).stdout);
    expect(num['react/Minicart.tsx']).toStrictEqual([2, 1]);
    const d = parseDiff(sh(G.diff(pick(by['react/Minicart.tsx'], 'Minicart'))).stdout);
    expect(d.files.length).toBe(1);
    expect(d.files[0]?.path).toBe('react/Minicart.tsx');
    expect([d.files[0]?.add, d.files[0]?.del]).toStrictEqual([2, 1]);
    expect(d.files[0]?.lines.map((l) => l.t + (l.a || '') + ':' + (l.b || '') + l.s)).toStrictEqual([
      'h:@@ -1,3 +1,4 @@',
      ' 1:1one',
      '-2:two',
      '+:2TWO',
      ' 3:3three',
      '+:4four',
    ]);
    expect(parseDiff(sh(G.diff(pick(by['styles/gone.css'], 'gone.css'))).stdout).files[0]?.del).toBe(1);
    expect(parseDiff(sh(G.diff(pick(by['react/NewName.tsx'], 'NewName'))).stdout).files.length, 'rename diff').toBe(1);
    expect(
      sh(G.files).stdout.split('\n').includes('react/new file ñ.tsx'),
      'ls-files lists untracked with real characters',
    ).toBe(true);
  });

  it('commits only the picked files, staged deletions included', () => {
    const picked = [pick(by['react/Minicart.tsx'], 'Minicart'), pick(by['react/NewName.tsx'], 'NewName')],
      paths = pathsOf(picked);
    ok(run(G.stage(stagePaths(picked))), 'stage');
    ok(run(G.commit('Fix minicart\n\nlonger text', paths)), 'commit picked');
    expect(kinds()).toStrictEqual([
      'react/new file ñ.tsx:untracked',
      'react/staged.ts:added',
      'styles/gone.css:deleted',
    ]);
    ok(run(['rm', '-q', 'docs/keep.md']), 'git rm');
    w('docs/extra.md', 'e\n');
    const now = parseStatus(sh(G.status).stdout);
    const pick2 = now.filter((f) => f.path === 'docs/keep.md' || f.path === 'docs/extra.md');
    expect(pick2.length).toBe(2);
    expect(stagePaths(pick2)).toStrictEqual(['docs/extra.md']);
    ok(run(G.stage(stagePaths(pick2))), 'stage 2');
    ok(run(G.commit('Swap docs', pathsOf(pick2))), 'commit staged deletion + new file');
    expect(kinds()).toStrictEqual([
      'react/new file ñ.tsx:untracked',
      'react/staged.ts:added',
      'styles/gone.css:deleted',
    ]);
  });

  it('discards deletions, staged new files and renames', () => {
    ok(run(['mv', 'docs/extra.md', 'docs/keep.md']), 'put it back');
    ok(run(['commit', '-qm', 'docs back', '--', 'docs/extra.md', 'docs/keep.md']), 'c');
    ok(run(G.discard(['styles/gone.css'])), 'restore deleted');
    expect(fs.existsSync(path.join(root, 'styles/gone.css'))).toBe(true);
    ok(run(G.discard(['react/staged.ts'])), 'discard added');
    expect(fs.existsSync(path.join(root, 'react/staged.ts')), 'a staged new file is removed').toBe(false);
    fs.unlinkSync(path.join(root, 'react/new file ñ.tsx'));
    expect(parseStatus(sh(G.status).stdout)).toStrictEqual([]);
    ok(run(['mv', 'docs/keep.md', 'docs/moved.md']), 'mv2');
    const rn = pick(parseStatus(sh(G.status).stdout)[0], 'rename');
    expect(rn.kind).toBe('renamed');
    ok(run(G.discard(pathsOf([rn]))), 'discard rename');
    expect(fs.existsSync(path.join(root, 'docs/keep.md')) && !fs.existsSync(path.join(root, 'docs/moved.md'))).toBe(
      true,
    );
  });

  it('reads the log, a commit and the release tags', () => {
    ok(run(['switch', '-qc', 'feature/x']), 'branch');
    w('docs/keep.md', 'x\ny\n');
    ok(run(['commit', '-qam', 'docs\twith tab']), 'c3');
    log = parseLog(sh(G.log(80)).stdout);
    expect(log.map((c) => c.subject)).toStrictEqual([
      'docs\twith tab',
      'docs back',
      'Swap docs',
      'Fix minicart',
      'first',
    ]);
    const [newest, , , , oldest] = log;
    expect(
      !!newest &&
        newest.head &&
        newest.refs.includes('feature/x') &&
        !!oldest &&
        oldest.tags.includes('v1.0.0') &&
        !!log[1]?.refs.includes('main') &&
        !newest.merge &&
        newest.author === 'Dani' &&
        /ago|now/.test(newest.when),
      JSON.stringify(log),
    ).toBe(true);
    const fix = pick(log[3], 'Fix minicart');
    const shown = parseDiff(sh(G.show(fix.hash)).stdout);
    expect(shown.files.map((f) => f.path).sort()).toStrictEqual(['react/Minicart.tsx', 'react/NewName.tsx']);
    const tags = sh(G.tags)
      .stdout.trim()
      .split('\n')
      .map((l) => l.split('\t'));
    expect(tags[0]?.[0]).toBe('v1.0.0');
    expect(tags[0]?.[1]).toBeTruthy();
    expect(
      sh(G.contains('v1.0.0'))
        .stdout.trim()
        .split('\n')
        .map((x) => x.trim())
        .sort(),
    ).toStrictEqual(['feature/x', 'main']);
    expect(sh(G.short('v1.0.0')).stdout.trim()).toBe(oldest?.short);
    expect(sh(G.after('v1.0.0')).stdout.trim()).toBe('4');
    expect(sh(G.inHead('v1.0.0')).code).toBe(0);
    ok(run(['switch', '-q', 'main']), 'main');
    ok(run(['tag', 'v1.1.0']), 'tag2');
    ok(run(['switch', '-q', 'feature/x']), 'back');
    expect(sh(G.inHead('v1.1.0')).code).not.toBe(127);
    expect(sh(G.inHead('v1.1.0')).code, 'feature/x was cut after that commit').toBe(0);
  });

  it('reverts a commit, detects a revert in progress, aborts and continues it', () => {
    const fix = pick(log[3], 'Fix minicart'),
      newest = pick(log[0], 'newest commit');
    expect(sh(G.reverting).code).not.toBe(0);
    ok(run(G.revert(fix.hash)), 'revert');
    expect(fs.readFileSync(path.join(root, 'react/Old Name.tsx'), 'utf8').length > 0, 'the rename was undone').toBe(
      true,
    );
    expect(fs.readFileSync(path.join(root, 'react/Minicart.tsx'), 'utf8')).toBe('one\ntwo\nthree\n');
    expect(/^Revert "Fix minicart"/.test(parseLog(sh(G.log(5)).stdout)[0]?.subject ?? '')).toBe(true);
    w('docs/keep.md', 'x\nz\n');
    ok(run(['commit', '-qam', 'docs again']), 'c5');
    const bad = run(G.revert(newest.hash));
    expect(bad.code, 'conflict expected').not.toBe(0);
    expect(sh(G.reverting).code, 'revert in progress is detected').toBe(0);
    expect(parseStatus(sh(G.status).stdout).some((f) => f.kind === 'conflict')).toBe(true);
    ok(run(G.revertAbort), 'abort');
    expect(sh(G.reverting).code).not.toBe(0);
    expect(parseStatus(sh(G.status).stdout)).toStrictEqual([]);
    run(G.revert(newest.hash));
    w('docs/keep.md', 'x\n');
    ok(run(G.stage(['docs/keep.md'])), 'stage fix');
    ok(run(G.revertContinue), 'continue');
    expect(sh(G.reverting).code).not.toBe(0);
    expect(/^Revert "docs/.test(parseLog(sh(G.log(1)).stdout)[0]?.subject ?? '')).toBe(true);
    expect(execSync('git --version', { env }).toString()).toMatch(/^git version /);
  });
});
