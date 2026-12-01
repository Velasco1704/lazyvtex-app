import { describe, expect, it } from 'vitest';
import { changelogStatus } from './changelog.js';

describe('changelogStatus', () => {
  it('reports a missing file', () => {
    expect(changelogStatus(null)).toEqual({ state: 'nofile', entries: 0 });
    expect(changelogStatus(undefined)).toEqual({ state: 'nofile', entries: 0 });
  });
  it('needs the exact "## [Unreleased]" heading', () => {
    expect(changelogStatus('# Changelog\n\n## [1.0.0] - 2026-01-01\n- first\n')).toEqual({
      state: 'nosection',
      entries: 0,
    });
    expect(changelogStatus('## [unreleased]\n- x')).toEqual({ state: 'nosection', entries: 0 });
  });
  it('sees an empty Unreleased section, with LF or CRLF line ends', () => {
    expect(changelogStatus('# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n- first\n')).toEqual({
      state: 'empty',
      entries: 0,
    });
    expect(changelogStatus('## [Unreleased]\r\n\r\n### Fixed\r\n\r\n## [1.0.0]\r\n- x')).toEqual({
      state: 'empty',
      entries: 0,
    });
  });
  it('counts the list items under Unreleased, else its lines of text', () => {
    expect(
      changelogStatus(
        '## [Unreleased]\n\n### Fixed\n- Minicart total\n- Header on mobile\n\n### Added\n* Gallery zoom\n\n## [1.0.0]\n- x',
      ),
    ).toEqual({ state: 'ok', entries: 3 });
    expect(changelogStatus('## [Unreleased]\nFixes the header.\n')).toEqual({ state: 'ok', entries: 1 });
  });
  it('ignores HTML comments under the heading', () => {
    expect(changelogStatus('## [Unreleased]\n<!-- write here -->\n\n## [1.0.0]')).toEqual({
      state: 'empty',
      entries: 0,
    });
  });
});
