import { describe, expect, it } from 'vitest';
import type { ProcessAnswer } from '../types.js';
import { GH_LOGIN, gh, parseAuthStatus, parseCreated, parsePrView } from './github.js';

const answer = (code: number | null, stdout = '', stderr = ''): ProcessAnswer => ({ code, stdout, stderr });
const SIGNED_IN = [
  'github.com',
  '  ✓ Logged in to github.com account acme-dev (keyring)',
  '  - Active account: true',
  '  - Git operations protocol: ssh',
  '  - Token: gho_************************************',
  "  - Token scopes: 'gist', 'read:org', 'repo'",
  '',
].join('\n');
const view = (extra: Record<string, unknown> = {}): string =>
  JSON.stringify({
    number: 12,
    title: 'Add zoom to the PDP gallery',
    state: 'OPEN',
    isDraft: false,
    url: 'https://github.com/acme/store-theme/pull/12',
    baseRefName: 'main',
    headRefName: 'feature/zoom',
    author: { login: 'acme-dev' },
    reviewDecision: 'APPROVED',
    mergeable: 'MERGEABLE',
    statusCheckRollup: [],
    ...extra,
  });

describe('the commands for gh', () => {
  it('asks for the state of the login of github.com only, and never for the token', () => {
    expect(gh.authStatus).toBe('gh auth status --hostname github.com');
    const all = [gh.authStatus, GH_LOGIN, gh.view('acme/store-theme', 'main'), gh.create(create())].join('\n');
    expect(all).not.toMatch(/auth token|--show-token|GH_TOKEN|GITHUB_TOKEN/);
  });
  it('signs in with the web login of gh over ssh, and ends the session when gh ends', () => {
    expect(GH_LOGIN).toBe('gh auth login --hostname github.com --web --git-protocol ssh; exit');
  });
  it('reads the pull request of a branch as JSON with the fields the block shows', () => {
    expect(gh.view('acme/store-theme', 'feature/zoom')).toBe(
      'gh pr view feature/zoom --repo acme/store-theme --json number,title,state,isDraft,url,baseRefName,headRefName,author,reviewDecision,mergeable,statusCheckRollup',
    );
  });
  it('quotes a branch the shell would read as something else', () => {
    expect(gh.view('acme/store-theme', "fix/it's; rm -rf ~")).toContain("gh pr view 'fix/it'\\''s; rm -rf ~' --repo");
    expect(gh.view('acme/store-theme', 'a$(whoami)')).toContain("'a$(whoami)'");
  });
  it('creates with the body in a file, quoting every argument', () => {
    expect(gh.create(create())).toBe(
      "gh pr create --repo acme/store-theme --base main --head feature/zoom --title 'Add zoom; $(rm -rf ~) `x`' --body-file '/tmp/lazy vtex/body-1.md'",
    );
    expect(gh.create(create({ draft: true, title: 'Zoom', bodyFile: '/tmp/b.md' }))).toBe(
      'gh pr create --repo acme/store-theme --base main --head feature/zoom --title Zoom --body-file /tmp/b.md --draft',
    );
  });
  it('never puts the description in the command', () => {
    expect(gh.create(create({ body: 'A long description with $(secrets)' }))).not.toContain('A long description');
  });
});
function create(extra: Partial<Parameters<typeof gh.create>[0]> = {}): Parameters<typeof gh.create>[0] {
  return {
    repo: 'acme/store-theme',
    base: 'main',
    head: 'feature/zoom',
    title: 'Add zoom; $(rm -rf ~) `x`',
    body: 'Body',
    bodyFile: '/tmp/lazy vtex/body-1.md',
    draft: false,
    ...extra,
  };
}

describe('parseAuthStatus', () => {
  it('reads the account gh is signed in to', () => {
    expect(parseAuthStatus(answer(0, SIGNED_IN))).toEqual({ state: 'in', account: 'acme-dev' });
    expect(parseAuthStatus(answer(0, '', SIGNED_IN))).toEqual({ state: 'in', account: 'acme-dev' });
  });
  it('reads the older wording too', () => {
    expect(
      parseAuthStatus(answer(0, '', 'github.com\n  ✓ Logged in to github.com as acme-dev (oauth_token)\n')),
    ).toEqual({ state: 'in', account: 'acme-dev' });
  });
  it('takes the active account when gh knows more than one', () => {
    const two = [
      'github.com',
      '  ✓ Logged in to github.com account acme-bot (keyring)',
      '  - Active account: false',
      '  ✓ Logged in to github.com account acme-dev (keyring)',
      '  - Active account: true',
    ].join('\n');
    expect(parseAuthStatus(answer(0, two))).toEqual({ state: 'in', account: 'acme-dev' });
  });
  it('never carries the line of the token', () => {
    expect(JSON.stringify(parseAuthStatus(answer(0, SIGNED_IN)))).not.toMatch(/gho_|Token/);
  });
  it('is signed out when gh says so with its exit code', () => {
    expect(
      parseAuthStatus(answer(1, '', 'You are not logged into any GitHub hosts. To log in, run: gh auth login\n')),
    ).toEqual({ state: 'out' });
    const invalid =
      'github.com\n  X Failed to log in to github.com account acme-dev (keyring)\n  - The token in keyring is invalid.\n';
    expect(parseAuthStatus(answer(1, invalid))).toEqual({ state: 'out' });
  });
  it('knows when gh is not installed', () => {
    expect(parseAuthStatus(answer(127, '', 'zsh:1: command not found: gh\n'))).toEqual({ state: 'missing' });
    expect(parseAuthStatus(answer(127, '', '/bin/sh: gh: not found\n'))).toEqual({ state: 'missing' });
    expect(parseAuthStatus(answer(1, '', '/bin/sh: gh: command not found\n'))).toEqual({ state: 'missing' });
  });
});

describe('parsePrView', () => {
  it('reads a pull request into the one model of the block', () => {
    expect(parsePrView(answer(0, view()))).toEqual({
      ok: true,
      value: {
        number: 12,
        title: 'Add zoom to the PDP gallery',
        state: 'open',
        url: 'https://github.com/acme/store-theme/pull/12',
        base: 'main',
        head: 'feature/zoom',
        author: 'acme-dev',
        review: 'approved',
        checks: [],
      },
    });
  });
  it('tells draft, merged and closed apart', () => {
    const state = (extra: Record<string, unknown>): unknown => {
      const read = parsePrView(answer(0, view(extra)));
      return read.ok && read.value ? read.value.state : read;
    };
    expect(state({ isDraft: true })).toBe('draft');
    expect(state({ state: 'MERGED' })).toBe('merged');
    expect(state({ state: 'MERGED', isDraft: true })).toBe('merged');
    expect(state({ state: 'CLOSED' })).toBe('closed');
  });
  it('reads the review, or none', () => {
    const review = (reviewDecision: unknown): unknown => {
      const read = parsePrView(answer(0, view({ reviewDecision })));
      return read.ok && read.value ? read.value.review : read;
    };
    expect(review('CHANGES_REQUESTED')).toBe('changes');
    expect(review('REVIEW_REQUIRED')).toBe('required');
    expect(review('')).toBe(null);
    expect(review(null)).toBe(null);
  });
  it('reads check runs and commit statuses, each with its state and a link', () => {
    const statusCheckRollup = [
      {
        __typename: 'CheckRun',
        name: 'build',
        workflowName: 'CI',
        status: 'COMPLETED',
        conclusion: 'SUCCESS',
        detailsUrl: 'https://github.com/acme/store-theme/actions/runs/1',
      },
      { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: '' },
      { __typename: 'CheckRun', name: 'e2e', status: 'IN_PROGRESS', conclusion: '' },
      { __typename: 'CheckRun', name: 'docs', status: 'COMPLETED', conclusion: 'SKIPPED' },
      { __typename: 'CheckRun', name: 'deploy', status: 'COMPLETED', conclusion: 'CANCELLED' },
      { __typename: 'StatusContext', context: 'vtex/preview', state: 'PENDING', targetUrl: 'https://ci.acme.test/9' },
      { __typename: 'StatusContext', context: 'sonar', state: 'ERROR', targetUrl: 'javascript:alert(1)' },
      { __typename: 'StatusContext', context: 'license', state: 'SUCCESS' },
    ];
    const read = parsePrView(answer(0, view({ statusCheckRollup })));
    expect(read.ok && read.value && read.value.checks).toEqual([
      { name: 'CI / build', state: 'passed', url: 'https://github.com/acme/store-theme/actions/runs/1' },
      { name: 'lint', state: 'failed', url: null },
      { name: 'e2e', state: 'running', url: null },
      { name: 'docs', state: 'skipped', url: null },
      { name: 'deploy', state: 'failed', url: null },
      { name: 'vtex/preview', state: 'running', url: 'https://ci.acme.test/9' },
      { name: 'sonar', state: 'failed', url: null },
      { name: 'license', state: 'passed', url: null },
    ]);
  });
  it('takes no pull request for the branch as a normal answer', () => {
    expect(parsePrView(answer(1, '', 'no pull requests found for branch "feature/zoom"\n'))).toEqual({
      ok: true,
      value: null,
    });
  });
  it('gives the reason of a failure in one line', () => {
    expect(
      parsePrView(answer(1, '', 'GraphQL: Could not resolve to a Repository with the name acme/x.\nmore\n')),
    ).toEqual({ ok: false, error: 'GraphQL: Could not resolve to a Repository with the name acme/x.' });
    expect(parsePrView(answer(null, '', ''))).toEqual({ ok: false, error: 'gh did not answer' });
    expect(parsePrView(answer(0, 'not json'))).toEqual({
      ok: false,
      error: 'gh sent an answer that could not be read',
    });
    expect(parsePrView(answer(0, view({ url: 'http://github.com/acme/x/pull/1' })))).toEqual({
      ok: false,
      error: 'gh sent an answer that could not be read',
    });
  });
  it('marks a failure that asks to sign in again', () => {
    expect(parsePrView(answer(4, '', 'To get started with GitHub CLI, please run:  gh auth login\n'))).toEqual({
      ok: false,
      error: 'To get started with GitHub CLI, please run:  gh auth login',
      auth: true,
    });
    expect(parsePrView(answer(127, '', 'zsh:1: command not found: gh\n'))).toEqual({
      ok: false,
      error: 'The GitHub CLI is not installed',
      auth: true,
    });
  });
});

describe('parseCreated', () => {
  it('reads the address and the number gh prints', () => {
    expect(
      parseCreated(
        answer(0, 'Creating pull request for feature/zoom into main\n\nhttps://github.com/acme/store-theme/pull/13\n'),
      ),
    ).toEqual({ ok: true, value: { number: 13, url: 'https://github.com/acme/store-theme/pull/13' } });
  });
  it('gives the reason gh printed when it did not create it', () => {
    expect(
      parseCreated(
        answer(
          1,
          '',
          'a pull request for branch "feature/zoom" into branch "main" already exists:\nhttps://github.com/acme/store-theme/pull/12\n',
        ),
      ),
    ).toEqual({ ok: false, error: 'a pull request for branch "feature/zoom" into branch "main" already exists:' });
    expect(parseCreated(answer(0, 'done\n'))).toEqual({
      ok: false,
      error: 'gh did not say where the pull request is',
    });
  });
});
