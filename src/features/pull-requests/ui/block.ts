import type { Env, HostEntry, Project } from '../../../app/state.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { gitBusy, gitInfo, gitRun, gitStatus } from '../../git/index.js';
import { GH_SITE } from '../domain/github.js';
import { CHECK_LABEL, REVIEW_LABEL, STATE_LABEL, checksSummary, countChecks, sortChecks } from '../domain/model.js';
import { hostLabel, isSupported, repoName, unsupportedText } from '../domain/remote.js';
import {
  bitbucketAccount,
  canSignInGithub,
  checksOpen,
  githubAccount,
  openAccounts,
  openCreate,
  pullRequestOf,
  refreshPullRequest,
  remoteOf,
  signInGithub,
  toggleChecks,
} from '../service.js';
import type { BlockPlace, CheckState, PrCheck, PrReview, PrState, PullRequest, SupportedRemote } from '../types.js';

type BlockState =
  | 'loading'
  | 'no-origin'
  | 'unsupported'
  | 'missing'
  | 'signed-out'
  | 'needs-app'
  | 'no-branch'
  | 'none'
  | 'push-first'
  | 'pr'
  | 'failed';
interface Shown {
  readonly state: BlockState;
  readonly host?: Child;
  readonly one: Child;
  readonly two?: Child;
  readonly error?: string | null;
  readonly loading?: boolean;
  readonly below?: Child;
}
const STATE_ICON: Readonly<Record<PrState, string>> = { open: 'pr', draft: 'pen', merged: 'check', closed: 'close' };
const REVIEW_ICON: Readonly<Record<PrReview, string>> = { approved: 'check', changes: 'warn', required: 'eye' };
const CHECK_ICON: Readonly<Record<CheckState, string>> = {
  passed: 'check',
  failed: 'close',
  running: 'clock',
  skipped: 'minus',
};
const waiting = (text: string): HTMLSpanElement =>
  el('span', { class: 'prb-wait' }, el('span', { class: 'spin' }), el('span', { class: 'ell' }, text));
const line = (...kids: Child[]): HTMLSpanElement => el('span', { class: 'prb-text ell' }, kids);
const busyOf = (...entries: readonly (HostEntry<unknown> | null)[]): boolean => entries.some((e) => !!e && e.loading);
const failedTo = (what: string, entry: HostEntry<unknown>): Shown => ({
  state: 'failed',
  one: line(what),
  error: entry.error,
  loading: entry.loading,
});
function stateBadge(state: PrState): HTMLSpanElement {
  return el('span', { class: 'badge prb-state', 'data-state': state }, ic(STATE_ICON[state], 11), STATE_LABEL[state]);
}
function reviewNote(review: PrReview | null): HTMLSpanElement | null {
  return review
    ? el(
        'span',
        { class: 'prb-review', 'data-review': review, title: REVIEW_LABEL[review] },
        ic(REVIEW_ICON[review], 12),
        el('span', { class: 'prb-reviewtext' }, REVIEW_LABEL[review]),
      )
    : null;
}
function checksButton(env: Env, p: Project, pr: PullRequest, listId: string): HTMLButtonElement | null {
  if (!pr.checks.length) return null;
  const n = countChecks(pr.checks),
    open = checksOpen(env, p),
    summary = checksSummary(pr.checks);
  const count = (state: CheckState, value: number): HTMLSpanElement | null =>
    value ? el('span', { class: 'prb-count', 'data-check': state }, ic(CHECK_ICON[state], 11), value) : null;
  return el(
    'button',
    {
      class: 'prb-checksbtn',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': listId,
      'aria-label': summary + '. ' + (open ? 'Hide the list' : 'Show the list'),
      title: summary,
      onclick: () => toggleChecks(env, p),
    },
    count('passed', n.passed),
    count('failed', n.failed),
    count('running', n.running),
    n.passed + n.failed + n.running ? null : el('span', { class: 'prb-count' }, pr.checks.length + ' skipped'),
    ic(open ? 'chevup' : 'chev', 10),
  );
}
function checkRow(check: PrCheck): HTMLLIElement {
  return el(
    'li',
    { class: 'prb-check', 'data-check': check.state },
    ic(CHECK_ICON[check.state], 12),
    el('span', { class: 'prb-checkname ell', title: check.name }, check.name),
    el('span', { class: 'prb-checkstate' }, CHECK_LABEL[check.state]),
    check.url
      ? el(
          'a',
          {
            class: 'prb-checklink',
            href: check.url,
            target: '_blank',
            rel: 'noopener',
            'aria-label': 'Open the check ' + check.name + ' in the browser',
            title: check.url,
          },
          ic('ext', 12),
        )
      : el('span', { class: 'prb-checklink' }),
  );
}
function withPullRequest(env: Env, p: Project, pr: PullRequest, listId: string): Pick<Shown, 'one' | 'two' | 'below'> {
  const open = checksOpen(env, p) && pr.checks.length > 0;
  return {
    one: el(
      'span',
      { class: 'prb-title', title: pr.title },
      el('code', { class: 'prb-num' }, '#' + pr.number),
      el('span', { class: 'ell' }, pr.title),
    ),
    two: [
      stateBadge(pr.state),
      el('span', { class: 'prb-into ell', title: 'Goes into ' + pr.base }, 'into ', el('code', {}, pr.base)),
      reviewNote(pr.review),
      checksButton(env, p, pr, listId),
      el('span', { class: 'grow' }),
      el(
        'a',
        {
          class: 'btn sm prb-open',
          href: pr.url,
          target: '_blank',
          rel: 'noopener',
          title: pr.url,
          'aria-label': 'Open pull request #' + pr.number + ' in the browser',
        },
        ic('ext', 12),
        el('span', { class: 'prb-wide' }, 'Open in the browser'),
      ),
    ],
    below: open
      ? el(
          'ul',
          { class: 'prb-checks', id: listId, 'aria-label': 'Checks of pull request #' + pr.number },
          sortChecks(pr.checks).map(checkRow),
        )
      : null,
  };
}
function forBranch(env: Env, p: Project, remote: SupportedRemote, place: BlockPlace): Shown {
  const g = gitInfo(env, p);
  if (!g || g.ok === undefined) return { state: 'loading', one: waiting('Reading the branch…') };
  const branch = g.ok ? g.branch : null;
  if (!branch || branch === 'detached HEAD') return { state: 'no-branch', one: line('No branch is checked out.') };
  const entry = pullRequestOf(env, p, remote, branch),
    pr = entry.val;
  if (!entry.done) return { state: 'loading', one: waiting('Looking for a pull request…'), loading: true };
  if (pr)
    return {
      state: 'pr',
      ...withPullRequest(env, p, pr, 'prb-checks-' + place),
      error: entry.error,
      loading: entry.loading,
    };
  if (pr === undefined) return failedTo('Could not read the pull request.', entry);
  const up = g.upstream && !g.gone,
    name = el('code', {}, branch);
  if (!up || g.ahead) {
    const st = gitStatus(env, p),
      root = st && st.ok ? st.root : p.dir,
      args = up ? ['push'] : ['push', '-u', 'origin', branch];
    return {
      state: 'push-first',
      one: line('No pull request for ', name),
      two: [
        el('span', { class: 'prb-hint ell' }, up ? 'Push your commits first' : 'Push the branch first'),
        el('span', { class: 'grow' }),
        el(
          'button',
          {
            class: 'btn sm solid',
            'data-fid': 'prb-push-' + place,
            disabled: gitBusy(env, { root }),
            title: 'git ' + args.join(' '),
            onclick: () => gitRun(env, root, args, { tag: 'push' }),
          },
          ic('push', 13),
          'Push',
        ),
      ],
      error: entry.error,
      loading: entry.loading,
    };
  }
  return {
    state: 'none',
    one: line('No pull request for ', name),
    two: [
      el('span', { class: 'grow' }),
      el(
        'button',
        {
          class: 'btn sm solid',
          'data-fid': 'prb-create-' + place,
          onclick: () => openCreate(env, p, remote, branch),
        },
        ic('plus', 13),
        'Create pull request…',
      ),
    ],
    error: entry.error,
    loading: entry.loading,
  };
}
function forGithub(env: Env, p: Project, remote: SupportedRemote, place: BlockPlace): Shown {
  const entry = githubAccount(),
    account = entry.val;
  if (!account)
    return entry.done
      ? failedTo('Could not ask the GitHub CLI.', entry)
      : { state: 'loading', one: waiting('Checking the GitHub CLI…'), loading: true };
  if (account.state === 'missing')
    return {
      state: 'missing',
      one: line('The GitHub CLI is not installed.'),
      two: [
        el('span', { class: 'grow' }),
        el(
          'a',
          { class: 'btn sm', href: GH_SITE, target: '_blank', rel: 'noopener', title: GH_SITE },
          'cli.github.com',
          ic('ext', 12),
        ),
      ],
      loading: entry.loading,
    };
  if (account.state === 'out')
    return {
      state: 'signed-out',
      one: line('Not signed in to GitHub.'),
      two: [
        el('span', { class: 'grow' }),
        el(
          'button',
          {
            class: 'btn sm solid',
            'data-fid': 'prb-signin-' + place,
            disabled: !canSignInGithub(),
            title: 'gh auth login --hostname github.com --web --git-protocol ssh',
            onclick: () => signInGithub(env),
          },
          ic('key', 13),
          'Sign in with GitHub',
        ),
      ],
      loading: entry.loading,
    };
  const shown = forBranch(env, p, remote, place);
  return { ...shown, loading: shown.loading || entry.loading };
}
function forBitbucket(env: Env, p: Project, remote: SupportedRemote, place: BlockPlace): Shown {
  const entry = bitbucketAccount(),
    account = entry.val;
  if (!account)
    return entry.done
      ? failedTo('Could not ask the Keychain.', entry)
      : { state: 'loading', one: waiting('Checking the Bitbucket account…'), loading: true };
  if (account.state === 'unavailable')
    return { state: 'needs-app', one: line('Signing in to Bitbucket needs the macOS app.') };
  if (account.state === 'out')
    return {
      state: 'signed-out',
      one: line('Not signed in to Bitbucket.'),
      two: [
        el('span', { class: 'grow' }),
        el(
          'button',
          { class: 'btn sm solid', 'data-fid': 'prb-signin-' + place, onclick: () => openAccounts() },
          ic('key', 13),
          'Sign in to Bitbucket…',
        ),
      ],
      error: entry.error,
      loading: entry.loading,
    };
  const shown = forBranch(env, p, remote, place);
  return { ...shown, loading: shown.loading || entry.loading };
}
function shownFor(env: Env, p: Project, place: BlockPlace): Shown {
  const entry = remoteOf(env, p),
    read = entry.val;
  if (!read)
    return entry.done
      ? failedTo('Could not read the remote.', entry)
      : { state: 'loading', one: waiting('Reading the remote…'), loading: true };
  const remote = read.remote;
  if (!remote)
    return {
      state: 'no-origin',
      one: line('This app has no ', el('code', {}, 'origin'), ' remote.'),
      loading: entry.loading,
    };
  if (!isSupported(remote))
    return {
      state: 'unsupported',
      host: hostLabel(remote),
      one: line(unsupportedText(remote) + '.'),
      loading: entry.loading,
    };
  const host = [
      hostLabel(remote),
      el('span', { class: 'prb-repo' }, el('span', { class: 'prb-sep' }, ' · '), repoName(remote)),
    ],
    shown = remote.kind === 'github' ? forGithub(env, p, remote, place) : forBitbucket(env, p, remote, place);
  return { ...shown, host, loading: busyOf(entry) || shown.loading };
}
export function pullRequestBlock(env: Env, p: Project, place: BlockPlace): HTMLElement {
  const shown = shownFor(env, p, place);
  return el(
    'section',
    { class: 'prb', 'data-place': place, 'data-state': shown.state, 'aria-label': 'Pull request' },
    el(
      'div',
      { class: 'prb-grid' },
      el(
        'div',
        { class: 'prb-head' },
        ic('pr', 13),
        el('span', { class: 'prb-label' }, 'Pull request'),
        shown.host ? el('span', { class: 'prb-host ell' }, shown.host) : null,
      ),
      el('div', { class: 'prb-one' }, shown.one),
      el('div', { class: 'prb-two' }, shown.two),
      el(
        'div',
        { class: 'prb-tools' },
        el(
          'button',
          {
            class: 'iconbtn xs',
            'aria-label': 'Refresh the pull request',
            'data-tip': 'Refresh the pull request',
            'data-fid': 'prb-refresh-' + place,
            'aria-busy': shown.loading ? 'true' : null,
            disabled: !!shown.loading,
            onclick: () => refreshPullRequest(env, p),
          },
          shown.loading ? el('span', { class: 'spin' }) : ic('refresh', 13),
        ),
      ),
    ),
    shown.error
      ? el('p', { class: 'prb-err', role: 'status', title: shown.error }, ic('warn', 12), el('span', {}, shown.error))
      : null,
    shown.below,
  );
}
