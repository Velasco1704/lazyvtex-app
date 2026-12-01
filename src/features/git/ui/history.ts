import { schedule } from '../../../app/scheduler.js';
import type { Env, GitGlance, GitRepoStatus, Project } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { plural } from '../../../shared/text.js';
import { copyText } from '../../../ui/clipboard.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { failed, gitBusy, gitLog, gitReleases, gitShow, revertCommit } from '../service.js';
import { diffView } from './diff.js';
import { commitRefs } from './labels.js';

export function gitHistory(
  env: Env,
  p: Pick<Project, 'name'>,
  st: GitRepoStatus,
  g: GitGlance | null | undefined,
): Child[] {
  const r = rt(env),
    log = gitLog(env, st),
    rels = gitReleases(env, st),
    busy = gitBusy(env, st);
  if (log === undefined)
    return [
      emptyBox(
        el(
          'span',
          { class: 'row', style: 'justify-content:center' },
          el('span', { class: 'spin' }),
          'Reading the history…',
        ),
      ),
    ];
  if (failed(log)) return [emptyBox(log.error)];
  const first = log[0];
  if (!first) return [emptyBox('This repository has no commits yet.')];
  const commits = (r.gitCommit ||= {});
  const sel = log.find((c) => c.hash === commits[st.root]) || first;
  const branch = g && g.ok ? g.branch : 'your branch';
  const relCard =
    rels === undefined
      ? null
      : failed(rels) || !rels.length
        ? el('div', { class: 'card small soft' }, 'No release yet: there is no v* tag in this repository.')
        : el(
            'div',
            { class: 'card col', style: 'gap:12px' },
            rels.map((x) => {
              const inLog = log.find((c) => c.short === x.short || c.hash.startsWith(x.short));
              return el(
                'div',
                { class: 'row', style: 'align-items:flex-start;gap:12px' },
                el(
                  'div',
                  { class: 'grow col', style: 'gap:5px' },
                  el(
                    'div',
                    { class: 'row', style: 'flex-wrap:wrap' },
                    el('b', { class: 'white' }, x.stable ? 'Last release' : 'Newest test version'),
                    el('span', { class: 'badge tagb' }, x.tag),
                    el('span', { class: 'small mute' }, x.when + ' · ', el('code', {}, x.short)),
                  ),
                  el(
                    'div',
                    { class: 'row small', style: 'flex-wrap:wrap;gap:6px' },
                    el('span', { class: 'mute' }, 'It is in'),
                    x.branches.length
                      ? x.branches.map((b) =>
                          el('span', { class: 'badge' + (b === branch ? ' cur' : '') }, ic('branch', 10), b),
                        )
                      : el('span', { class: 'amber' }, 'no branch: the tag is on a commit no branch has'),
                  ),
                  el(
                    'div',
                    { class: 'small ' + (x.inHead ? 'green' : 'amber') },
                    x.inHead
                      ? x.after
                        ? branch +
                          ' has it, plus ' +
                          plural(x.after, 'commit') +
                          ' after it that ' +
                          (x.after === 1 ? 'is' : 'are') +
                          ' not released.'
                        : branch + ' is exactly at this release.'
                      : branch + ' does not have this release. Merge or rebase before releasing from here.',
                  ),
                ),
                inLog
                  ? el(
                      'button',
                      {
                        class: 'btn sm',
                        onclick: () => {
                          commits[st.root] = inLog.hash;
                          schedule();
                        },
                      },
                      'Show commit',
                    )
                  : null,
              );
            }),
          );
  const list = el(
    'div',
    { class: 'box clist', 'data-scroll': 'clog' },
    log.map((c) =>
      el(
        'button',
        {
          class: 'crow' + (c === sel ? ' on' : ''),
          'aria-pressed': c === sel ? 'true' : 'false',
          onclick: () => {
            commits[st.root] = c.hash;
            schedule();
          },
        },
        el('code', { class: 'chash' }, c.short),
        el('span', { class: 'csub' + (c === sel ? ' white' : ''), title: c.subject }, c.subject),
        commitRefs(c, branch),
        el(
          'span',
          { class: 'cmeta', title: c.author + ' · ' + c.when },
          el('span', { class: 'cwho' }, c.author.split(' ')[0]),
          el('span', { class: 'cwhen' }, c.when.replace(' ago', '')),
        ),
      ),
    ),
  );
  const why = st.reverting
    ? 'Finish or abort the revert that is in progress first'
    : st.files.length
      ? 'Commit or discard your ' + plural(st.files.length, 'change') + ' first'
      : sel.merge
        ? 'A merge commit cannot be reverted from here'
        : busy
          ? 'Git is busy'
          : null;
  const detail = el(
    'div',
    { class: 'diff' },
    el(
      'div',
      { class: 'dhead', style: 'align-items:flex-start' },
      el(
        'div',
        { class: 'grow col', style: 'gap:3px;min-width:0' },
        el('b', { class: 'white', style: 'font-family:var(--sans);font-size:13px;line-height:1.35' }, sel.subject),
        el(
          'span',
          { class: 'tiny mute ell', style: 'font-family:var(--sans)' },
          sel.author + ' · ' + sel.when + ' · ',
          el('code', {}, sel.short),
        ),
      ),
      el('button', { class: 'btn sm', onclick: () => copyText(sel.hash, 'Copied the commit hash') }, 'Copy hash'),
      el(
        'button',
        {
          class: 'btn danger sm',
          disabled: !!why,
          title: why || 'Adds a new commit that undoes this one',
          onclick: () => revertCommit(env, st, sel),
        },
        ic('undo', 12),
        'Revert this commit…',
      ),
    ),
    why && !busy
      ? el(
          'div',
          { class: 'dnote' },
          ic('alert', 13),
          el('span', {}, 'To revert: ' + why.charAt(0).toLowerCase() + why.slice(1) + '.'),
        )
      : null,
    diffView(
      gitShow(env, st, sel),
      sel.merge ? 'A merge commit: it only joins two branches.' : 'This commit changed no text.',
    ),
  );
  return [
    relCard,
    el('div', { class: 'gcols hist' }, el('div', { class: 'gleft' }, list), el('div', { class: 'gright' }, detail)),
  ];
}
