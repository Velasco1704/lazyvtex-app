import type { ChangelogStatus } from '../../../app/state.js';

export function changelogStatus(text: string | null | undefined): ChangelogStatus {
  if (text == null) return { state: 'nofile', entries: 0 };
  const mark = '## [Unreleased]',
    at = String(text).indexOf(mark);
  if (at < 0) return { state: 'nosection', entries: 0 };
  const rest = String(text).slice(at + mark.length),
    end = rest.search(/\n##\s/);
  const lines = (end < 0 ? rest : rest.slice(0, end))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !/^<!--.*-->$/.test(l));
  const entries = lines.filter((l) => /^[-*+]\s+\S/.test(l)).length || lines.length;
  return { state: entries ? 'ok' : 'empty', entries };
}
