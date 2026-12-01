import { describe, expect, it } from 'vitest';
import { bumpVersion, compareVersions, rangeOk } from './semver.js';

const TAGS = ['stable', 'beta', 'hkignore'] as const;
const BUMPS: Record<string, Record<string, readonly [string, string, string]>> = {
  '1.4.2': {
    patch: ['1.4.3', '1.4.3-beta.0', '1.4.3-hkignore.0'],
    minor: ['1.5.0', '1.5.0-beta.0', '1.5.0-hkignore.0'],
    major: ['2.0.0', '2.0.0-beta.0', '2.0.0-hkignore.0'],
    prerelease: ['1.4.3-0', '1.4.3-0', '1.4.3-0'],
  },
  '0.0.1': {
    patch: ['0.0.2', '0.0.2-beta.0', '0.0.2-hkignore.0'],
    minor: ['0.1.0', '0.1.0-beta.0', '0.1.0-hkignore.0'],
    major: ['1.0.0', '1.0.0-beta.0', '1.0.0-hkignore.0'],
    prerelease: ['0.0.2-0', '0.0.2-0', '0.0.2-0'],
  },
  '2.0.0': {
    patch: ['2.0.1', '2.0.1-beta.0', '2.0.1-hkignore.0'],
    minor: ['2.1.0', '2.1.0-beta.0', '2.1.0-hkignore.0'],
    major: ['3.0.0', '3.0.0-beta.0', '3.0.0-hkignore.0'],
    prerelease: ['2.0.1-0', '2.0.1-0', '2.0.1-0'],
  },
  '1.4.3-beta.0': {
    patch: ['1.4.3', '1.4.4-beta.0', '1.4.4-hkignore.0'],
    minor: ['1.5.0', '1.5.0-beta.0', '1.5.0-hkignore.0'],
    major: ['2.0.0', '2.0.0-beta.0', '2.0.0-hkignore.0'],
    prerelease: ['1.4.3-beta.1', '1.4.3-beta.1', '1.4.3-beta.1'],
  },
  '1.5.0-beta.3': {
    patch: ['1.5.0', '1.5.1-beta.0', '1.5.1-hkignore.0'],
    minor: ['1.5.0', '1.6.0-beta.0', '1.6.0-hkignore.0'],
    major: ['2.0.0', '2.0.0-beta.0', '2.0.0-hkignore.0'],
    prerelease: ['1.5.0-beta.4', '1.5.0-beta.4', '1.5.0-beta.4'],
  },
  '2.0.0-beta.0': {
    patch: ['2.0.0', '2.0.1-beta.0', '2.0.1-hkignore.0'],
    minor: ['2.0.0', '2.1.0-beta.0', '2.1.0-hkignore.0'],
    major: ['2.0.0', '3.0.0-beta.0', '3.0.0-hkignore.0'],
    prerelease: ['2.0.0-beta.1', '2.0.0-beta.1', '2.0.0-beta.1'],
  },
  '1.4.3-0': {
    patch: ['1.4.3', '1.4.4-beta.0', '1.4.4-hkignore.0'],
    minor: ['1.5.0', '1.5.0-beta.0', '1.5.0-hkignore.0'],
    major: ['2.0.0', '2.0.0-beta.0', '2.0.0-hkignore.0'],
    prerelease: ['1.4.3-1', '1.4.3-1', '1.4.3-1'],
  },
  '1.4.3-hkignore.2': {
    patch: ['1.4.3', '1.4.4-beta.0', '1.4.4-hkignore.0'],
    minor: ['1.5.0', '1.5.0-beta.0', '1.5.0-hkignore.0'],
    major: ['2.0.0', '2.0.0-beta.0', '2.0.0-hkignore.0'],
    prerelease: ['1.4.3-hkignore.3', '1.4.3-hkignore.3', '1.4.3-hkignore.3'],
  },
  '3.1.0-beta': {
    patch: ['3.1.0', '3.1.1-beta.0', '3.1.1-hkignore.0'],
    minor: ['3.1.0', '3.2.0-beta.0', '3.2.0-hkignore.0'],
    major: ['4.0.0', '4.0.0-beta.0', '4.0.0-hkignore.0'],
    prerelease: ['3.1.0-beta.0', '3.1.0-beta.0', '3.1.0-beta.0'],
  },
};
const SEMVER_ORDER = [
  '0.0.1',
  '1.4.2',
  '1.4.3-hkignore.0',
  '1.4.10',
  '2.0.0-0',
  '2.0.0-alpha.1',
  '2.0.0-beta',
  '2.0.0-beta.0',
  '2.0.0-beta.1',
  '2.0.0',
  '2.0.178',
  '2.0.180',
];
const VERSIONS = [
  '1.4.2',
  '1.4.10',
  '2.0.0',
  '2.0.0-beta.0',
  '2.0.0-beta.1',
  '2.0.0-beta',
  '2.0.0-0',
  '2.0.0-alpha.1',
  '1.4.3-hkignore.0',
  '0.0.1',
  '2.0.180',
  '2.0.178',
];

describe('bumpVersion', () => {
  it('matches semver.inc for every release type and tag', () => {
    let n = 0;
    for (const [from, byType] of Object.entries(BUMPS))
      for (const [type, expected] of Object.entries(byType))
        TAGS.forEach((tag, i) => {
          expect(bumpVersion(from, type, tag), from + ' ' + type + ' ' + tag).toBe(expected[i]);
          n++;
        });
    expect(n).toBe(108);
  });
});
describe('compareVersions', () => {
  it('orders versions like semver.compare', () => {
    for (const a of VERSIONS)
      for (const b of VERSIONS)
        expect(compareVersions(a, b), a + ' vs ' + b).toBe(
          Math.sign(SEMVER_ORDER.indexOf(a) - SEMVER_ORDER.indexOf(b)),
        );
  });
  it('returns null for something that is not a version', () => {
    expect(compareVersions('x', '1.0.0')).toBe(null);
  });
});
describe('rangeOk', () => {
  it('accepts a version inside the major of the range', () => {
    expect(
      rangeOk('2.x', '2.145.3') &&
        rangeOk('0.x', '0.8.2') &&
        rangeOk('1.4.2', '1.9.0') &&
        !rangeOk('3.x', '2.9.0') &&
        !rangeOk('x', '1.0.0') &&
        !rangeOk('1.x', 'nope'),
    ).toBe(true);
  });
});
