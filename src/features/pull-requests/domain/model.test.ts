import { describe, expect, it } from 'vitest';
import type { PrCheck } from '../types.js';
import { checksSummary, countChecks, draftProblem, sortChecks } from './model.js';

const check = (name: string, state: PrCheck['state']): PrCheck => ({ name, state, url: null });
const checks = [
  check('a', 'passed'),
  check('b', 'failed'),
  check('c', 'running'),
  check('d', 'skipped'),
  check('e', 'passed'),
];

describe('the checks of a pull request', () => {
  it('are counted as passed, failed and running, leaving the skipped ones out', () => {
    expect(countChecks(checks)).toEqual({ passed: 2, failed: 1, running: 1 });
    expect(countChecks([])).toEqual({ passed: 0, failed: 0, running: 0 });
  });
  it('are said in words for whoever does not see the icons', () => {
    expect(checksSummary(checks)).toBe('Checks: 2 passed, 1 failed, 1 running');
    expect(checksSummary([check('a', 'passed')])).toBe('Checks: 1 passed');
    expect(checksSummary([check('d', 'skipped')])).toBe('Checks: none counted');
  });
  it('list what failed first, then what runs, then the rest, keeping their order', () => {
    expect(sortChecks(checks).map((c) => c.name)).toEqual(['b', 'c', 'a', 'e', 'd']);
    expect(checks.map((c) => c.name)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});
describe('draftProblem', () => {
  it('asks for a title and for two different branches', () => {
    expect(draftProblem('  ', 'main', 'feature/zoom')).toBe('Write a title first');
    expect(draftProblem('Zoom', ' ', 'feature/zoom')).toBe('Choose the branch it goes into');
    expect(draftProblem('Zoom', 'my branch', 'feature/zoom')).toBe('A branch name has no spaces');
    expect(draftProblem('Zoom', 'main', 'main')).toBe('A pull request needs two different branches');
    expect(draftProblem('Zoom', 'main', 'feature/zoom')).toBe(null);
  });
  it('never lets a branch name be read as an option of git or gh', () => {
    expect(draftProblem('Zoom', '--force', 'feature/zoom')).toBe('A branch name cannot start with -');
    expect(draftProblem('Zoom', ' -x', 'feature/zoom')).toBe('A branch name cannot start with -');
    expect(draftProblem('Zoom', 'fix-x', 'feature/zoom')).toBe(null);
  });
});
