import { isRecord, parseJson } from '../../../shared/json.js';
import { quoteArg } from '../../../shared/shell.js';
import type {
  CheckState,
  Created,
  GithubAccount,
  GithubCreate,
  Outcome,
  PrCheck,
  PrReview,
  PrState,
  ProcessAnswer,
  PullRequest,
} from '../types.js';

export const GH_HOST = 'github.com';
export const GH_SITE = 'https://cli.github.com';
export const GH_LOGIN = 'gh auth login --hostname ' + GH_HOST + ' --web --git-protocol ssh; exit';
const PR_FIELDS =
  'number,title,state,isDraft,url,baseRefName,headRefName,author,reviewDecision,mergeable,statusCheckRollup';
const UNREADABLE = 'gh sent an answer that could not be read';
export const gh = {
  authStatus: 'gh auth status --hostname ' + GH_HOST,
  view: (repo: string, branch: string): string =>
    'gh pr view ' + quoteArg(branch) + ' --repo ' + quoteArg(repo) + ' --json ' + PR_FIELDS,
  create: (d: GithubCreate): string =>
    [
      'gh pr create',
      '--repo',
      quoteArg(d.repo),
      '--base',
      quoteArg(d.base),
      '--head',
      quoteArg(d.head),
      '--title',
      quoteArg(d.title),
      '--body-file',
      quoteArg(d.bodyFile),
      d.draft ? '--draft' : '',
    ]
      .filter(Boolean)
      .join(' '),
} as const;
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const safeUrl = (v: unknown): string | null => (typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v) ? v : null);
const firstLine = (s: string): string =>
  s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean) || '';
export const ghMissing = (res: ProcessAnswer): boolean =>
  res.code === 127 || /(^|\W)gh: (command )?not found|command not found: gh/.test(res.stderr);
export function parseAuthStatus(res: ProcessAnswer): GithubAccount {
  if (ghMissing(res)) return { state: 'missing' };
  if (res.code !== 0) return { state: 'out' };
  const lines = (res.stdout + '\n' + res.stderr).split(/\r?\n/);
  const accounts: { name: string; active: boolean }[] = [];
  for (const line of lines) {
    const m = /Logged in to \S+ (?:account|as) (\S+)/.exec(line);
    if (m) accounts.push({ name: m[1] ?? '', active: false });
    else if (/Active account: true/.test(line)) {
      const last = accounts[accounts.length - 1];
      if (last) last.active = true;
    }
  }
  const chosen = accounts.find((a) => a.active) || accounts[0];
  return { state: 'in', account: chosen ? chosen.name : '' };
}
function stateOf(state: unknown, draft: unknown): PrState {
  if (state === 'MERGED') return 'merged';
  if (state === 'CLOSED') return 'closed';
  return draft === true ? 'draft' : 'open';
}
function reviewOf(decision: unknown): PrReview | null {
  if (decision === 'APPROVED') return 'approved';
  if (decision === 'CHANGES_REQUESTED') return 'changes';
  if (decision === 'REVIEW_REQUIRED') return 'required';
  return null;
}
function runState(status: unknown, conclusion: unknown): CheckState {
  if (status !== 'COMPLETED') return 'running';
  if (conclusion === 'SUCCESS') return 'passed';
  if (conclusion === 'SKIPPED' || conclusion === 'NEUTRAL') return 'skipped';
  return 'failed';
}
function contextState(state: unknown): CheckState {
  if (state === 'SUCCESS') return 'passed';
  if (state === 'PENDING' || state === 'EXPECTED') return 'running';
  return 'failed';
}
function checkOf(raw: unknown): PrCheck | null {
  if (!isRecord(raw)) return null;
  if (raw.__typename === 'StatusContext' || typeof raw.context === 'string')
    return { name: text(raw.context) || 'status', state: contextState(raw.state), url: safeUrl(raw.targetUrl) };
  const name = text(raw.name) || 'check',
    flow = text(raw.workflowName);
  return {
    name: flow ? flow + ' / ' + name : name,
    state: runState(raw.status, raw.conclusion),
    url: safeUrl(raw.detailsUrl),
  };
}
function pullRequestOf(raw: unknown): PullRequest | null {
  if (!isRecord(raw)) return null;
  const url = safeUrl(raw.url);
  if (typeof raw.number !== 'number' || !url) return null;
  const rollup: readonly unknown[] = Array.isArray(raw.statusCheckRollup) ? raw.statusCheckRollup : [];
  return {
    number: raw.number,
    title: text(raw.title),
    state: stateOf(raw.state, raw.isDraft),
    url,
    base: text(raw.baseRefName),
    head: text(raw.headRefName),
    author: isRecord(raw.author) ? text(raw.author.login) : '',
    review: reviewOf(raw.reviewDecision),
    checks: rollup.map(checkOf).filter((c): c is PrCheck => c !== null),
  };
}
function failure(res: ProcessAnswer): Outcome<never> {
  if (ghMissing(res)) return { ok: false, error: 'The GitHub CLI is not installed', auth: true };
  const error = firstLine(res.stderr) || (res.code === null ? 'gh did not answer' : 'gh ended with code ' + res.code);
  return /gh auth login|gh auth refresh|authentication/i.test(res.stderr)
    ? { ok: false, error, auth: true }
    : { ok: false, error };
}
export function parsePrView(res: ProcessAnswer): Outcome<PullRequest | null> {
  if (res.code !== 0) {
    if (!ghMissing(res) && /no pull requests found/i.test(res.stderr)) return { ok: true, value: null };
    return failure(res);
  }
  const json = parseJson(res.stdout),
    value = json.ok ? pullRequestOf(json.value) : null;
  return value ? { ok: true, value } : { ok: false, error: UNREADABLE };
}
export function parseCreated(res: ProcessAnswer): Outcome<Created> {
  if (res.code !== 0) return failure(res);
  const m = /https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/(\d+)/.exec(res.stdout);
  if (!m) return { ok: false, error: 'gh did not say where the pull request is' };
  return { ok: true, value: { number: Number(m[1]), url: m[0] } };
}
