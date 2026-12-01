import { closeModal, openModal, renderModal } from '../../../app/modal.js';
import { linkJob } from '../../../app/selectors.js';
import type { Env, JobRefresh, LocalBranch, ModalOf, Project, RemoteBranch, WorktreeRef } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { gitExec } from '../../../platform/process.js';
import { errorText } from '../../../shared/error.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { toast } from '../../../ui/toast.js';
import { startJob } from '../../output/index.js';
import { workOnCopy } from '../../projects/index.js';

type BranchesModalView = ModalOf<'branches'>;
interface Place {
  readonly state: 'current' | 'elsewhere' | 'copy';
  readonly tag: string;
  readonly title: string | null;
}
export function openBranches(env: Env, p: Project): void {
  const m: BranchesModalView = {
    type: 'branches',
    env,
    p,
    loading: true,
    error: null,
    root: null,
    current: '',
    local: [],
    remote: [],
    worktreeOf: {},
    changes: 0,
    q: '',
    stash: false,
    creating: false,
    newName: '',
  };
  openModal(m);
  loadBranches(m);
}
async function loadBranches(m: BranchesModalView): Promise<void> {
  m.loading = true;
  if (S.modal === m) renderModal();
  try {
    const fmt = '"--format=%(refname)%09%(committerdate:relative)%09%(upstream:short)%09%(upstream:track)"';
    const [top, cur, refs, wts, st] = await Promise.all([
      gitExec(m.p.dir, 'rev-parse --show-toplevel'),
      gitExec(m.p.dir, 'branch --show-current'),
      gitExec(m.p.dir, 'for-each-ref --sort=-committerdate ' + fmt + ' refs/heads refs/remotes'),
      gitExec(m.p.dir, 'worktree list --porcelain').catch(() => ({ stdout: '' })),
      gitExec(m.p.dir, 'status --porcelain'),
    ]);
    if (top.code !== 0) throw new Error((top.stderr || '').trim() || 'This app is not inside a git repository.');
    m.root = top.stdout.trim();
    m.current = cur.stdout.trim();
    m.changes = String(st.stdout || '')
      .split(/\r?\n/)
      .filter(Boolean).length;
    const local: LocalBranch[] = [],
      remote: RemoteBranch[] = [];
    for (const line of String(refs.stdout || '').split(/\r?\n/)) {
      const [ref, date, upstream, track] = line.split('\t');
      if (!ref) continue;
      if (ref.startsWith('refs/heads/')) local.push({ name: ref.slice(11), date, upstream, track: track || '' });
      else if (ref.startsWith('refs/remotes/') && !ref.endsWith('/HEAD')) {
        const full = ref.slice(13),
          cut = full.indexOf('/');
        remote.push({ full, name: full.slice(cut + 1), date });
      }
    }
    m.local = local;
    m.remote = remote.filter((r) => !local.some((l) => l.name === r.name));
    m.worktreeOf = {};
    let path: string | null = null;
    for (const line of String(wts.stdout || '').split(/\r?\n/)) {
      if (line.startsWith('worktree ')) path = line.slice(9).trim();
      else if (line.startsWith('branch refs/heads/') && path && path !== m.root)
        m.worktreeOf[line.slice(18).trim()] = path;
    }
    m.error = null;
  } catch (e) {
    m.error = errorText(e);
  }
  m.loading = false;
  if (S.modal === m) renderModal();
}
function switchBranch(m: BranchesModalView, args: readonly string[], label: string): void {
  const env = m.env,
    cwd = m.root || m.p.dir,
    refresh: JobRefresh = { projects: true, git: true };
  const go = () =>
    startJob(env, {
      program: 'git',
      args,
      cwd,
      kind: 'git',
      key: cwd,
      tagName: label,
      refresh,
      onDone: (j) => {
        if (j.state === 'done') toast('Now on ' + label);
      },
    });
  closeModal();
  if (m.stash && m.changes)
    startJob(env, {
      program: 'git',
      args: ['stash', 'push', '--include-untracked', '-m', 'LazyVtex: before switching to ' + label],
      cwd,
      kind: 'git',
      key: cwd,
      tagName: 'stash',
      onDone: (j) => {
        if (j.state === 'done') go();
        else toast('The stash failed, so the branch was not switched', true);
      },
    });
  else go();
}
const lastPart = (path: string): string => path.split(/[\\/]/).pop() ?? path;
function copyAt(p: Project, root: string): WorktreeRef | undefined {
  return p.worktrees.find((w) => w.dir === root || w.dir.startsWith(root + S.sep));
}
function goToCopy(m: BranchesModalView, copy: WorktreeRef): void {
  const where = copy.main ? 'the main copy' : 'the worktree ' + lastPart(copy.dir);
  closeModal();
  workOnCopy(m.env, m.p, copy.dir).then(
    () => toast(m.p.name + ' is now on ' + where),
    (e: unknown) => toast('Could not go to ' + where + ': ' + errorText(e), true),
  );
}
function placeOf(m: BranchesModalView, name: string): Place | null {
  if (name === m.current) return { state: 'current', tag: 'current', title: null };
  const root = m.worktreeOf[name];
  if (!root) return null;
  const copy = copyAt(m.p, root),
    tag = copy?.main ? 'in the main copy' : 'in worktree ' + lastPart(root);
  return copy
    ? { state: 'copy', tag, title: 'Checked out in ' + root + '. Click to work on that copy.' }
    : { state: 'elsewhere', tag, title: 'Checked out in ' + root };
}
export function branchesModal(m: BranchesModalView): HTMLDivElement {
  const env = m.env,
    r = rt(env);
  const repoName = m.root ? m.root.split(/[\\/]/).pop() : m.p.name;
  const inRepo = (r.projects || []).filter((x) => m.root && (x.dir === m.root || x.dir.startsWith(m.root + S.sep)));
  const linking = inRepo.filter((x) => linkJob(env, x));
  const q = m.q.trim().toLowerCase(),
    match = (n: string): boolean => !q || n.toLowerCase().includes(q);
  const row = (name: string, meta: Child, onPick: () => void, place: Place | null = null): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'line brow' + (place?.state === 'current' ? ' cur' : ''),
        disabled: place?.state === 'current' || place?.state === 'elsewhere',
        title: place ? place.title : null,
        onclick: onPick,
      },
      ic('branch', 13),
      el('span', { class: 'lab mono ell', style: 'font-weight:400' }, name),
      place
        ? el(
            'span',
            { class: 'tag', style: place.state === 'current' ? 'border-color:#2f6b45;color:var(--green)' : null },
            place.tag,
          )
        : null,
      el('span', { class: 'tiny mute nowrap' }, meta),
    );
  const pick = (name: string): (() => void) => {
    const root = m.worktreeOf[name],
      copy = root ? copyAt(m.p, root) : undefined;
    return copy ? () => goToCopy(m, copy) : () => switchBranch(m, ['switch', name], name);
  };
  const track = (t: string): string =>
    t.replace(/[[\]]/g, '').replace('ahead ', '↑').replace('behind ', '↓').replace(', ', ' ');
  const local = m.local.filter((b) => match(b.name)),
    remote = m.remote.filter((b) => match(b.full));
  const list = m.loading
    ? el('div', { class: 'line mute' }, el('span', { class: 'spin' }), 'Reading branches…')
    : m.error
      ? el('div', { class: 'line red' }, m.error)
      : [
          local.length ? el('div', { class: 'caps', style: 'padding:8px 10px 4px' }, 'Local') : null,
          local.map((b) =>
            row(b.name, [b.track ? track(b.track) + ' · ' : '', b.date].join(''), pick(b.name), placeOf(m, b.name)),
          ),
          remote.length ? el('div', { class: 'caps', style: 'padding:10px 10px 4px' }, 'Only on the remote') : null,
          remote.map((b) => row(b.full, b.date, () => switchBranch(m, ['switch', '--track', b.full], b.name))),
          !local.length && !remote.length
            ? el('div', { class: 'line mute' }, q ? 'No branch matches “' + m.q + '”.' : 'No branches.')
            : null,
        ];
  const fetchBtn = el(
    'button',
    {
      class: 'btn',
      title: 'git fetch --all --prune',
      onclick: () => {
        const cwd = m.root || m.p.dir;
        m.loading = true;
        renderModal();
        startJob(env, {
          program: 'git',
          args: ['fetch', '--all', '--prune'],
          cwd,
          kind: 'git',
          key: cwd,
          tagName: 'fetch',
          onDone: () => {
            if (S.modal === m) loadBranches(m);
          },
        });
      },
    },
    ic('refresh', 13),
    'Fetch',
  );
  const nameOk = () => /^[^\s~^:?*\[\\]+$/.test(m.newName.trim()) && !m.newName.includes('..');
  const createBtn = el(
    'button',
    {
      class: 'btn primary',
      disabled: !nameOk(),
      onclick: () => {
        if (nameOk()) switchBranch(m, ['switch', '-c', m.newName.trim()], m.newName.trim());
      },
    },
    'Create and switch',
  );
  return el(
    'div',
    { class: 'dialog', style: 'width:620px', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Branches' },
    el('h2', {}, 'Branches of ' + repoName),
    el(
      'p',
      { class: 'soft small', style: 'line-height:19px' },
      'On ',
      el('code', { class: 'white' }, m.current || 'detached HEAD'),
      '. Click a branch to switch to it; the command shows up in Output.',
      inRepo.length > 1 ? ' Switching changes the files of ' + inRepo.map((x) => x.name).join(', ') + '.' : '',
      m.local.some((b) => placeOf(m, b.name)?.state === 'copy')
        ? ' A branch that another copy of this app has checked out takes you to that copy.'
        : '',
    ),
    linking.length
      ? el(
          'p',
          { class: 'small amber', style: 'margin-top:8px;line-height:18px' },
          linking.map((x) => x.name).join(', ') +
            (linking.length > 1 ? ' are' : ' is') +
            ' linking: the files of the new branch will be sent to ' +
            (r.session.workspace || 'the workspace') +
            ' right away.',
        )
      : null,
    m.changes
      ? el(
          'label',
          { class: 'check', style: 'border-color:#7a5b12' },
          el('input', {
            type: 'checkbox',
            checked: m.stash,
            onchange: (ev: Event) => {
              if (ev.target instanceof HTMLInputElement) m.stash = ev.target.checked;
            },
          }),
          el(
            'span',
            { class: 'grow small' },
            el('b', { class: 'amber' }, m.changes + ' uncommitted change' + (m.changes > 1 ? 's' : '') + '. '),
            'Stash them before switching (get them back later with git stash pop). Without this, git keeps them when it can and refuses if they clash.',
          ),
          el('code', { class: 'tiny soft' }, 'stash -u'),
        )
      : null,
    el(
      'div',
      { class: 'row', style: 'margin-top:14px' },
      el(
        'label',
        { class: 'field grow' },
        ic('search', 13),
        el('span', { class: 'sr' }, 'Filter branches'),
        el('input', {
          type: 'search',
          placeholder: 'Filter branches…',
          value: m.q,
          'data-fid': 'branchq',
          'data-autofocus': '1',
          spellcheck: 'false',
          oninput: (ev: Event) => {
            if (ev.target instanceof HTMLInputElement) m.q = ev.target.value;
            renderModal();
          },
        }),
      ),
      fetchBtn,
      el(
        'button',
        {
          class: 'btn',
          onclick: () => {
            m.creating = !m.creating;
            renderModal();
          },
        },
        ic('plus', 12),
        'New branch',
      ),
    ),
    m.creating
      ? el(
          'div',
          { class: 'row', style: 'margin-top:8px' },
          el('input', {
            class: 't grow mono',
            style: 'height:32px;font-size:12px',
            type: 'text',
            placeholder: 'new-branch-name',
            value: m.newName,
            'aria-label': 'New branch name',
            'data-fid': 'newbranch',
            spellcheck: 'false',
            autocapitalize: 'off',
            oninput: (ev: Event) => {
              if (ev.target instanceof HTMLInputElement) m.newName = ev.target.value;
              createBtn.disabled = !nameOk();
            },
            onkeydown: (ev: KeyboardEvent) => {
              if (ev.key === 'Enter' && nameOk()) switchBranch(m, ['switch', '-c', m.newName.trim()], m.newName.trim());
            },
          }),
          el('span', { class: 'tiny mute nowrap' }, 'from ' + (m.current || 'HEAD')),
          createBtn,
        )
      : null,
    el('div', { class: 'browser', style: 'max-height:320px' }, list),
    el(
      'div',
      { class: 'dfoot' },
      el('button', { class: 'btn solid', style: 'height:36px', onclick: closeModal }, 'Close'),
    ),
  );
}
