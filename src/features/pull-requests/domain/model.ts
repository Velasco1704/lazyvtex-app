import type { CheckCounts, CheckState, PrCheck, PrReview, PrState } from '../types.js';

export const STATE_LABEL: Readonly<Record<PrState, string>> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
};
export const REVIEW_LABEL: Readonly<Record<PrReview, string>> = {
  approved: 'Approved',
  changes: 'Changes requested',
  required: 'Review required',
};
export const CHECK_LABEL: Readonly<Record<CheckState, string>> = {
  passed: 'Passed',
  failed: 'Failed',
  running: 'Running',
  skipped: 'Skipped',
};
export function countChecks(checks: readonly PrCheck[]): CheckCounts {
  const of = (state: CheckState): number => checks.filter((c) => c.state === state).length;
  return { passed: of('passed'), failed: of('failed'), running: of('running') };
}
export function checksSummary(checks: readonly PrCheck[]): string {
  const n = countChecks(checks);
  const parts = [
    n.passed ? n.passed + ' passed' : '',
    n.failed ? n.failed + ' failed' : '',
    n.running ? n.running + ' running' : '',
  ].filter(Boolean);
  return parts.length ? 'Checks: ' + parts.join(', ') : 'Checks: none counted';
}
const ORDER: Readonly<Record<CheckState, number>> = { failed: 0, running: 1, passed: 2, skipped: 3 };
export const sortChecks = (checks: readonly PrCheck[]): PrCheck[] =>
  [...checks].sort((a, b) => ORDER[a.state] - ORDER[b.state]);
export function draftProblem(title: string, base: string, head: string): string | null {
  if (!title.trim()) return 'Write a title first';
  if (!base.trim()) return 'Choose the branch it goes into';
  if (/\s/.test(base.trim())) return 'A branch name has no spaces';
  if (base.trim().startsWith('-')) return 'A branch name cannot start with -';
  if (base.trim() === head) return 'A pull request needs two different branches';
  return null;
}
