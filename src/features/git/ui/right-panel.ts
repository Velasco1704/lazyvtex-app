import { schedule } from '../../../app/scheduler.js';
import type { Env, GitFileChange, GitRepoStatus, Project } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { plural } from '../../../shared/text.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { commitFiles, failed, gitBusy, gitInfo, gitLog, gitRun } from '../service.js';
import { fileBadge, fileIcon } from './labels.js';
import { branchChip } from './pane.js';

export function rpanelGit(env: Env, p: Project, st: GitRepoStatus): Child[] {
  const r = rt(env),
    g = gitInfo(env, p),
    busy = gitBusy(env, st),
    up = g && g.ok && g.upstream,
    files = st.files;
  const off = ((r.gitOff ||= {})[st.root] ||= {}),
    picked = files.filter((f) => !off[f.path]),
    msgs = (r.gitMsg ||= {}),
    msg = msgs[st.root] || '',
    conflicts = files.filter((f) => f.kind === 'conflict').length;
  const can = msg.trim() && picked.length && !busy && !conflicts;
  const open = (f: GitFileChange): void => {
    (r.gitSel ||= {})[st.root] = f.path;
    r.gitView = 'changes';
    S.tab = 'git';
    schedule();
  };
  return [
    el(
      'div',
      { class: 'rpbranch' },
      g && g.ok ? branchChip(env, p) : null,
      el('span', { class: 'grow' }),
      g && g.ok && g.ahead
        ? el('span', { class: 'tiny', title: plural(g.ahead, 'commit') + ' to push' }, '↑' + g.ahead)
        : null,
      g && g.ok && g.behind
        ? el('span', { class: 'tiny amber', title: plural(g.behind, 'commit') + ' to pull' }, '↓' + g.behind)
        : null,
      el(
        'button',
        {
          class: 'iconbtn xs',
          'aria-label': 'Fetch',
          'data-tip': 'git fetch --tags --prune',
          disabled: busy,
          onclick: () => gitRun(env, st.root, ['fetch', '--tags', '--prune'], { tag: 'fetch' }),
        },
        ic('refresh', 13),
      ),
      el(
        'button',
        {
          class: 'iconbtn xs',
          'aria-label': 'Pull',
          'data-tip': up ? 'git pull --ff-only' : 'This branch is not on the remote yet',
          disabled: busy || !up,
          onclick: () => gitRun(env, st.root, ['pull', '--ff-only'], { tag: 'pull' }),
        },
        ic('pull', 13),
      ),
      el(
        'button',
        {
          class: 'iconbtn xs',
          'aria-label': 'Push',
          'data-tip': up ? 'git push' : 'git push -u origin ' + (g && g.branch),
          disabled: busy || !(g && g.ok) || (up && !g?.ahead),
          onclick: () =>
            gitRun(env, st.root, up ? ['push'] : ['push', '-u', 'origin', String(g && g.branch)], { tag: 'push' }),
        },
        ic('push', 13),
      ),
    ),
    files.length
      ? el(
          'div',
          { class: 'rpcommit' },
          el(
            'label',
            {},
            el('span', { class: 'sr' }, 'Commit message'),
            el(
              'textarea',
              {
                class: 'msg',
                rows: '3',
                placeholder: 'Message',
                'data-fid': 'rpcommitmsg',
                spellcheck: 'true',
                oninput: (ev: Event) => {
                  if (!(ev.target instanceof HTMLTextAreaElement)) return;
                  const was = !!msg.trim(),
                    now = !!ev.target.value.trim();
                  msgs[st.root] = ev.target.value;
                  if (was !== now) schedule();
                },
                onkeydown: (ev: KeyboardEvent) => {
                  if (
                    (ev.metaKey || ev.ctrlKey) &&
                    ev.key === 'Enter' &&
                    (msgs[st.root] || '').trim() &&
                    picked.length &&
                    !busy &&
                    !conflicts
                  ) {
                    ev.preventDefault();
                    commitFiles(env, p, st, picked, (msgs[st.root] || '').trim());
                  }
                },
              },
              msg,
            ),
          ),
          el(
            'button',
            {
              class: 'btn primary block',
              disabled: !can,
              title: conflicts
                ? 'Fix the conflicts first'
                : !picked.length
                  ? 'Pick at least one file'
                  : !msg.trim()
                    ? 'Write a message first'
                    : 'Commit ' + plural(picked.length, 'file'),
              onclick: () => commitFiles(env, p, st, picked, msg.trim()),
            },
            busy ? el('span', { class: 'spin' }) : ic('check', 13),
            'Commit ' + (picked.length === files.length ? 'all' : picked.length + ' of ' + files.length),
          ),
        )
      : null,
    el(
      'div',
      { class: 'rpsec' },
      el('span', { class: 'grow' }, 'Changes'),
      el('span', { class: 'snum' }, files.length),
    ),
    files.length
      ? el(
          'div',
          { class: 'rplist' },
          files.map((f) => {
            const i = f.path.lastIndexOf('/');
            return el(
              'div',
              { class: 'rprow' },
              el('input', {
                type: 'checkbox',
                checked: !off[f.path],
                'aria-label': 'Include ' + f.path + ' in the commit',
                onchange: (ev: Event) => {
                  if (ev.target instanceof HTMLInputElement) {
                    if (ev.target.checked) delete off[f.path];
                    else off[f.path] = true;
                  }
                  schedule();
                },
              }),
              el(
                'button',
                { title: f.path, onclick: () => open(f) },
                fileIcon(f.path.slice(i + 1)),
                el('span', { class: 'ell' }, f.path.slice(i + 1)),
                i > 0 ? el('span', { class: 'dir ell' }, f.path.slice(0, i)) : null,
              ),
              fileBadge(f),
            );
          }),
        )
      : el('p', { class: 'tiny mute', style: 'padding:4px 6px' }, 'Nothing to commit.'),
  ];
}
export function rpanelHistory(env: Env, p: Project, st: GitRepoStatus): HTMLElement {
  const r = rt(env),
    log = gitLog(env, st);
  if (log === undefined)
    return el(
      'p',
      { class: 'row tiny mute', style: 'padding:6px' },
      el('span', { class: 'spin' }),
      'Reading the history…',
    );
  if (failed(log)) return el('p', { class: 'tiny mute', style: 'padding:6px' }, log.error);
  if (!log.length) return el('p', { class: 'tiny mute', style: 'padding:6px' }, 'No commits yet.');
  const commits = (r.gitCommit ||= {}),
    sel = commits[st.root];
  return el(
    'div',
    { class: 'rplist' },
    log.map((c) =>
      el(
        'button',
        {
          class: 'rpc' + (S.tab === 'git' && r.gitView === 'history' && c.hash === sel ? ' on' : ''),
          title: c.subject,
          onclick: () => {
            commits[st.root] = c.hash;
            r.gitView = 'history';
            S.tab = 'git';
            schedule();
          },
        },
        el('span', { class: 'rpcs ell' }, c.subject),
        el(
          'span',
          { class: 'rpcm' },
          el('code', {}, c.short),
          el('span', { class: 'ell' }, ' · ' + c.author.split(' ')[0] + ' · ' + c.when.replace(' ago', '')),
          c.head ? el('span', { class: 'badge cur' }, 'HEAD') : null,
          c.tags.length ? el('span', { class: 'badge tagb' }, c.tags[0]) : null,
        ),
      ),
    ),
  );
}
