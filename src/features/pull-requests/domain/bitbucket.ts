import { isRecord, parseJson } from '../../../shared/json.js';
import type {
  CheckState,
  Created,
  HostCall,
  Outcome,
  PrCheck,
  PrDraft,
  PrReview,
  PrState,
  PullRequest,
} from '../types.js';

export const BB_SECRET = 'bitbucket';
export const BB_API = 'https://api.bitbucket.org';
export const BB_TOKEN_URL = 'https://id.atlassian.com/manage-profile/security/api-tokens';
export const BB_TOKEN_SCOPES: readonly string[] = [
  'read:pullrequest:bitbucket',
  'write:pullrequest:bitbucket',
  'read:repository:bitbucket',
  'read:user:bitbucket',
];
const UNREADABLE = 'Bitbucket sent an answer that could not be read';
const repoUrl = (workspace: string, repo: string): string =>
  BB_API + '/2.0/repositories/' + encodeURIComponent(workspace) + '/' + encodeURIComponent(repo);
const quoted = (value: string): string => '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
export const bb = {
  user: (): HostCall => ({ method: 'GET', url: BB_API + '/2.0/user' }),
  list: (workspace: string, repo: string, branch: string): HostCall => ({
    method: 'GET',
    url:
      repoUrl(workspace, repo) +
      '/pullrequests?q=' +
      encodeURIComponent('source.branch.name=' + quoted(branch)) +
      '&state=OPEN&state=MERGED&state=DECLINED&sort=-created_on&pagelen=5&fields=' +
      encodeURIComponent('+values.participants'),
  }),
  statuses: (workspace: string, repo: string, id: number): HostCall => ({
    method: 'GET',
    url: repoUrl(workspace, repo) + '/pullrequests/' + Math.trunc(id) + '/statuses?pagelen=50',
  }),
  create: (workspace: string, repo: string, d: PrDraft): HostCall => ({
    method: 'POST',
    url: repoUrl(workspace, repo) + '/pullrequests',
    body: JSON.stringify({
      title: d.title,
      description: d.body,
      source: { branch: { name: d.head } },
      destination: { branch: { name: d.base } },
      ...(d.draft ? { draft: true } : {}),
    }),
  }),
} as const;
export const bbHeaders = (call: HostCall): Record<string, string> => ({
  Accept: 'application/json',
  ...(call.body ? { 'Content-Type': 'application/json' } : {}),
});
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const safeUrl = (v: unknown): string | null => (typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v) ? v : null);
const branchOf = (side: unknown): string => (isRecord(side) && isRecord(side.branch) ? text(side.branch.name) : '');
const linkOf = (raw: Record<string, unknown>): string | null =>
  isRecord(raw.links) && isRecord(raw.links.html) ? safeUrl(raw.links.html.href) : null;
function stateOf(state: unknown, draft: unknown): PrState {
  if (state === 'MERGED') return 'merged';
  if (state === 'OPEN') return draft === true ? 'draft' : 'open';
  return 'closed';
}
function reviewOf(participants: unknown): PrReview | null {
  const people = Array.isArray(participants) ? participants.filter(isRecord) : [];
  if (people.some((p) => p.state === 'changes_requested')) return 'changes';
  if (people.some((p) => p.state === 'approved' || p.approved === true)) return 'approved';
  return people.some((p) => p.role === 'REVIEWER') ? 'required' : null;
}
function pullRequestOf(raw: unknown): PullRequest | null {
  if (!isRecord(raw) || typeof raw.id !== 'number') return null;
  const url = linkOf(raw);
  if (!url) return null;
  return {
    number: raw.id,
    title: text(raw.title),
    state: stateOf(raw.state, raw.draft),
    url,
    base: branchOf(raw.destination),
    head: branchOf(raw.source),
    author: isRecord(raw.author) ? text(raw.author.display_name) || text(raw.author.nickname) : '',
    review: reviewOf(raw.participants),
    checks: [],
  };
}
export function parseBbList(body: string): Outcome<PullRequest | null> {
  const json = parseJson(body);
  if (!json.ok || !isRecord(json.value) || !Array.isArray(json.value.values)) return { ok: false, error: UNREADABLE };
  const first: unknown = json.value.values[0];
  if (first === undefined) return { ok: true, value: null };
  const value = pullRequestOf(first);
  return value ? { ok: true, value } : { ok: false, error: UNREADABLE };
}
function buildState(state: unknown): CheckState {
  if (state === 'SUCCESSFUL') return 'passed';
  if (state === 'INPROGRESS') return 'running';
  return 'failed';
}
export function parseBbStatuses(body: string): PrCheck[] {
  const json = parseJson(body);
  if (!json.ok || !isRecord(json.value) || !Array.isArray(json.value.values)) return [];
  return json.value.values.filter(isRecord).map((s) => ({
    name: text(s.name) || text(s.key) || 'build',
    state: buildState(s.state),
    url: safeUrl(s.url),
  }));
}
export function parseBbCreated(body: string): Outcome<Created> {
  const json = parseJson(body),
    pr = json.ok ? pullRequestOf(json.value) : null;
  return pr ? { ok: true, value: { number: pr.number, url: pr.url } } : { ok: false, error: UNREADABLE };
}
function saidBy(body: string): string {
  const json = parseJson(body);
  if (!json.ok || !isRecord(json.value) || !isRecord(json.value.error)) return '';
  return text(json.value.error.message).replace(/\s+/g, ' ').trim().slice(0, 240);
}
export function bbProblem(status: number, body: string): Outcome<never> {
  const said = saidBy(body),
    tail = said ? ': ' + said : '';
  if (status === 401 || status === 403)
    return { ok: false, error: 'Bitbucket refused the saved email and API token (' + status + ')' + tail, auth: true };
  if (status === 404) return { ok: false, error: 'Bitbucket did not find it (404)' + tail };
  return { ok: false, error: 'Bitbucket answered ' + status + tail };
}
export function bbUnsent(stderr: string | null | undefined, curlError: string | null): Outcome<never> {
  const lines = String(stderr || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
    fromCurl = lines.some((l) => /^curl: \(\d+\)/.test(l)),
    said = (lines[0] ?? '').slice(0, 240);
  if (said && !fromCurl) return { ok: false, error: 'The app did not send the request to Bitbucket: ' + said };
  return { ok: false, error: 'Could not reach Bitbucket: ' + (curlError || 'the request could not be made') };
}
