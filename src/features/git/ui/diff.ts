import type { DiffLineKind, Loaded, ParsedDiff } from '../../../app/state.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { failed } from '../service.js';

const DL: Readonly<Record<DiffLineKind, string>> = { '+': 'add', '-': 'del', h: 'hunk', ' ': '' };
export function diffView(d: Loaded<ParsedDiff> | undefined, empty?: string | null): Child {
  if (d === undefined)
    return el(
      'div',
      { class: 'row mute', style: 'padding:14px' },
      el('span', { class: 'spin' }),
      'Reading the changes…',
    );
  if (failed(d)) return el('p', { class: 'red', style: 'padding:14px' }, d.error);
  if (!d.files.length) return el('p', { class: 'mute dempty' }, empty || 'No text changed here.');
  return [
    d.files.map((f) => [
      d.files.length > 1
        ? el(
            'div',
            { class: 'dfile' },
            el('code', { class: 'grow ell white' }, f.path),
            el('span', { class: 'green tiny' }, '+' + f.add),
            el('span', { class: 'red tiny' }, '−' + f.del),
          )
        : null,
      f.binary
        ? el('p', { class: 'mute', style: 'padding:10px 14px' }, 'Binary file: nothing to show as text.')
        : !f.lines.length
          ? el('p', { class: 'mute', style: 'padding:10px 14px' }, 'Only the name or the permissions changed.')
          : el(
              'div',
              { class: 'dbody' },
              f.lines.map((l) =>
                el(
                  'div',
                  { class: 'dl ' + DL[l.t] },
                  el('span', { class: 'ln', 'aria-hidden': 'true' }, l.a || ''),
                  el('span', { class: 'ln', 'aria-hidden': 'true' }, l.b || ''),
                  el(
                    'span',
                    { class: 'tx' },
                    l.t === 'h'
                      ? l.s
                      : [el('span', { class: 'sg' }, l.t === ' ' ? ' ' : l.t === '+' ? '+' : '−'), l.s || ' '],
                  ),
                ),
              ),
            ),
    ]),
    d.cut
      ? el(
          'p',
          { class: 'amber small', style: 'padding:8px 14px' },
          'This is a long one: only the first 1,500 lines are shown.',
        )
      : null,
  ];
}
