import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../../app/modal.js';
import type { FileOpener } from '../../app/providers.js';
import { setFileOpener } from '../../app/providers.js';
import { setRender } from '../../app/scheduler.js';
import type { Env, GitRepoStatus, Project } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import type { ChildProcess, ExecResult } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { registerFeatures } from '../../app/wiring.js';
import { bindHost } from '../../platform/host.js';
import { fill } from '../../ui/dom.js';
import { openFile as openInEditor } from '../editor/index.js';
import { git } from './domain/commands.js';
import { branchesModal, openBranches } from './ui/branches.js';
import { paneGit } from './ui/pane.js';
import { rpanelHistory } from './ui/right-panel.js';

interface FakeRun {
  readonly args: readonly string[];
  readonly close: (code: number) => void;
}
const ROOT = '/home/u/repo';
registerFeatures();
const env: Env = { id: 'e1', name: 'Acme', color: '#c7eeff', home: null, folder: '/home/u' };
const project: Project = {
  vendor: 'acme',
  name: 'store-theme',
  version: '1.2.0',
  title: 'Store',
  builders: ['store'],
  autoPublish: false,
  postScript: '',
  deps: [],
  peers: [],
  dir: ROOT,
  rel: 'repo',
  id: 'acme.store-theme',
  worktrees: [],
};
const ok = (stdout: string): ExecResult => ({ stdout, stderr: '', code: 0 });
const DIFF = [
  'diff --git a/react/Minicart.tsx b/react/Minicart.tsx',
  '--- a/react/Minicart.tsx',
  '+++ b/react/Minicart.tsx',
  '@@ -1,2 +1,3 @@',
  ' one',
  '-two',
  '+TWO',
  '+three',
].join('\n');
const LOG = [
  ['h2', 'b2', 'h1', 'Dani Velasco', '2 hours ago', 'HEAD -> main, origin/main', 'Fix the minicart'],
  ['h1', 'b1', '', 'Ana', '3 days ago', 'tag: v1.2.0', 'First'],
]
  .map((p) => p.join('\t'))
  .join('\n');
const repo = (): Record<string, ExecResult> => ({
  'git status --porcelain --branch --untracked-files=all': ok(
    '## main...origin/main [ahead 1]\n M react/Minicart.tsx\n?? docs/new.md\n',
  ),
  'git describe --tags --long --match "v[0-9]*"': ok('v1.2.0-1-gabcdef1\n'),
  ['git ' + git.top]: ok(ROOT + '\n'),
  ['git ' + git.status]: ok(' M react/Minicart.tsx\n?? docs/new.md\n'),
  ['git ' + git.numstat]: ok('2\t1\treact/Minicart.tsx\n'),
  ['git ' + git.diff({ orig: null, path: 'react/Minicart.tsx' })]: ok(DIFF),
  ['git ' + git.log(80)]: ok(LOG),
  ['git ' + git.tags]: ok('v1.2.0\t3 days ago\n'),
  ['git ' + git.contains('v1.2.0')]: ok('main\norigin/main\n'),
  ['git ' + git.short('v1.2.0')]: ok('b1\n'),
  ['git ' + git.after('v1.2.0')]: ok('1\n'),
  ['git ' + git.inHead('v1.2.0')]: ok(''),
  ['git ' + git.show('h2')]: ok(DIFF),
  ['git ' + git.files]: ok('docs/new.md\nmanifest.json\nreact/Minicart.tsx\n'),
});
let answers: Record<string, ExecResult> = {};
let runs: FakeRun[] = [];
type Listener = (...args: never[]) => void;
const fakeRun = (args: readonly string[]): ChildProcess => {
  const listeners = new Map<string, Listener[]>();
  const add = (event: string, listener: Listener): void => {
    listeners.set(event, [...(listeners.get(event) ?? []), listener]);
  };
  runs.push({
    args,
    close: (code) => {
      for (const listener of listeners.get('close') ?? []) Reflect.apply(listener, undefined, [code, null]);
    },
  });
  return {
    pid: Promise.resolve(7),
    stdout: { on: (_event, listener) => add('stdout', listener) },
    stderr: { on: (_event, listener) => add('stderr', listener) },
    stdin: { write: () => undefined, end: () => undefined },
    on: (event: string, listener: Listener) => add(event, listener),
    kill: () => undefined,
  };
};
const lastRun = (): FakeRun => {
  const run = runs.at(-1);
  if (!run) throw new Error('Nothing ran');
  return run;
};
const pane = (): HTMLElement => {
  const root = document.createElement('div');
  fill(root, paneGit(env));
  document.body.replaceChildren(root);
  return root;
};
const buttons = (root: ParentNode, sel = 'button'): HTMLButtonElement[] => [
  ...root.querySelectorAll<HTMLButtonElement>(sel),
];
const button = (root: ParentNode, label: string): HTMLButtonElement => {
  const found = buttons(root).find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};
const settled = async (check: (root: HTMLElement) => void): Promise<HTMLElement> => {
  let root = pane();
  await vi.waitFor(() => {
    root = pane();
    check(root);
  });
  return root;
};

beforeEach(() => {
  answers = repo();
  runs = [];
  S.home = '/home/u';
  S.sep = '/';
  S.git = 'git';
  S.platform = 'darwin';
  S.rt = {};
  S.modal = null;
  S.tab = 'git';
  S.config.envs = [env];
  S.config.selected = env.id;
  bindHost(S, rt);
  setRender(() => {});
  const r = rt(env);
  r.projects = [project];
  r.selProject = ROOT;
  setDesktop(
    fakeDesktop({
      childProcess: {
        exec: (command) => Promise.resolve(answers[command] ?? { stdout: '', stderr: 'unknown', code: 1 }),
        spawn: (_command, args) => fakeRun(args),
      },
    }),
  );
});
afterEach(() => {
  setDesktop(null);
  setFileOpener(openInEditor);
  document.body.replaceChildren();
});

describe('the Git tab', () => {
  it('shows the changes of the app with their diff and the commit form', async () => {
    expect(pane().textContent).toContain('Reading git…');
    const root = await settled((r) => expect(r.querySelector('.dl.add')).not.toBe(null));
    const seg = root.querySelector('[aria-label="What to see"]');
    expect(seg ? buttons(seg).map((b) => [b.textContent, b.getAttribute('aria-pressed')]) : null).toStrictEqual([
      ['Changes 2', 'true'],
      ['History', 'false'],
      ['Files', 'false'],
    ]);
    expect(root.querySelector('.branchbtn')?.getAttribute('aria-label')).toBe('Branch main, switch branch');
    expect(button(root, 'Fetch').title).toBe('git fetch --tags --prune');
    expect(button(root, 'Pull').title).toBe('git pull --ff-only');
    expect(button(root, 'Push↑1').title).toBe('git push');
    const rows = [...root.querySelectorAll('.frow')];
    expect(rows.map((r) => r.querySelector('input')?.getAttribute('aria-label'))).toStrictEqual([
      'Include react/Minicart.tsx in the commit',
      'Include docs/new.md in the commit',
    ]);
    expect(rows.map((r) => r.querySelector('.fcode')?.className)).toStrictEqual([
      'fcode kmodified',
      'fcode kuntracked',
    ]);
    expect(rows[0]?.textContent).toContain('+2 −1');
    expect(root.querySelector('textarea[data-fid="commitmsg"]')).not.toBe(null);
    expect(button(root, 'Commit 2 files').disabled).toBe(true);
    expect(root.textContent).toContain('Write a message to commit.');
    expect(root.querySelector('.gright .dhead')?.textContent).toContain('Edit file');
    expect([...root.querySelectorAll('.dl')].map((l) => l.className)).toStrictEqual([
      'dl hunk',
      'dl ',
      'dl del',
      'dl add',
      'dl add',
    ]);
  });

  it('opens the file of a change in the editor, to edit', async () => {
    const opened = vi.fn<FileOpener>(() => Promise.resolve());
    setFileOpener(opened);
    const root = await settled((r) => expect(r.querySelector('.dl.add')).not.toBe(null));
    button(root, 'Edit file').click();
    root.querySelector<HTMLButtonElement>('button[aria-label="Edit docs/new.md"]')?.click();
    expect(opened.mock.calls).toStrictEqual([
      [env, ROOT, 'react/Minicart.tsx'],
      [env, ROOT, 'docs/new.md'],
    ]);
  });
  it('opens a file of the tree as a preview on one click and to keep on a double click', async () => {
    const opened = vi.fn<FileOpener>(() => Promise.resolve());
    setFileOpener(opened);
    rt(env).gitView = 'files';
    const root = await settled((r) => expect(r.querySelector('[data-fid="ft:manifest.json"]')).not.toBe(null));
    const row = root.querySelector('[data-fid="ft:manifest.json"]');
    row?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    row?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    expect(opened.mock.calls).toStrictEqual([
      [env, ROOT, 'manifest.json', { preview: true }],
      [env, ROOT, 'manifest.json', { preview: false }],
    ]);
  });
  it('opens the first match of the file search with Enter and a match as a preview with a click', async () => {
    const opened = vi.fn<FileOpener>(() => Promise.resolve());
    setFileOpener(opened);
    const r = rt(env);
    r.gitView = 'files';
    r.gitFind = 'mini';
    const root = await settled((shown) => expect(shown.querySelector('.box .line')).not.toBe(null));
    root
      .querySelector('input[data-fid="gitfind"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    root.querySelector('.box .line')?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(opened.mock.calls).toStrictEqual([
      [env, ROOT, 'react/Minicart.tsx'],
      [env, ROOT, 'react/Minicart.tsx', { preview: true }],
    ]);
  });
  it('opens a file in a tab of the Editor section through the editor that is registered', async () => {
    setDesktop(
      fakeDesktop({
        fs: { ...fakeDesktop().fs, readFile: () => Promise.resolve('export const Minicart = () => null\n') },
        childProcess: {
          exec: (command) => Promise.resolve(answers[command] ?? { stdout: '', stderr: 'unknown', code: 1 }),
          spawn: (_command, args) => fakeRun(args),
        },
      }),
    );
    const root = await settled((r) => expect(r.querySelector('.dl.add')).not.toBe(null));
    button(root, 'Edit file').click();
    await vi.waitFor(() => expect(S.tab).toBe('editor'));
    expect(rt(env).editor?.tabs.map((t) => [t.path, t.preview])).toStrictEqual([['react/Minicart.tsx', false]]);
    expect(rt(env).recentFiles).toStrictEqual([ROOT + '/react/Minicart.tsx']);
    expect(S.modal).toBe(null);
  });
  it('stages the picked files, then commits them and clears the message', async () => {
    let root = await settled((r) => expect(r.querySelectorAll('.frow').length).toBe(2));
    const untracked = root.querySelectorAll<HTMLInputElement>('.frow input')[1];
    if (!untracked) throw new Error('no checkbox');
    untracked.checked = false;
    untracked.dispatchEvent(new Event('change'));
    const msg = root.querySelector<HTMLTextAreaElement>('textarea[data-fid="commitmsg"]');
    if (!msg) throw new Error('no message box');
    msg.value = 'Fix the minicart';
    msg.dispatchEvent(new Event('input'));
    root = pane();
    expect(root.textContent).toContain('2 changed files · 1 picked');
    button(root, 'Commit 1 file').click();
    expect(lastRun().args).toStrictEqual(['add', '-A', '--', 'react/Minicart.tsx']);
    lastRun().close(0);
    expect(lastRun().args).toStrictEqual(['commit', '-m', 'Fix the minicart', '--', 'react/Minicart.tsx']);
    lastRun().close(0);
    expect(rt(env).gitMsg?.[ROOT]).toBe('');
    expect(runs.length).toBe(2);
  });

  it('commits nothing when staging fails', async () => {
    await settled((r) => expect(r.querySelectorAll('.frow').length).toBe(2));
    rt(env).gitMsg = { [ROOT]: 'Try' };
    button(pane(), 'Commit 2 files').click();
    lastRun().close(1);
    expect(runs.map((r) => r.args[0])).toStrictEqual(['add']);
  });

  it('does nothing on Cmd or Ctrl+Enter before a message is typed', async () => {
    const root = await settled((r) => expect(r.querySelectorAll('.frow').length).toBe(2));
    const msg = root.querySelector<HTMLTextAreaElement>('textarea[data-fid="commitmsg"]');
    if (!msg) throw new Error('no message box');
    const thrown: unknown[] = [];
    const onError = (ev: ErrorEvent): void => {
      thrown.push(ev.error);
      ev.preventDefault();
    };
    window.addEventListener('error', onError);
    const keys = [
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, cancelable: true }),
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true }),
    ];
    for (const key of keys) msg.dispatchEvent(key);
    window.removeEventListener('error', onError);
    expect(thrown).toStrictEqual([]);
    expect(keys.map((k) => k.defaultPrevented)).toStrictEqual([false, false]);
    expect(runs).toStrictEqual([]);
    expect(rt(env).gitMsg?.[ROOT]).toBe(undefined);
  });

  it('commits the picked files on Cmd+Enter once a message is typed', async () => {
    const root = await settled((r) => expect(r.querySelectorAll('.frow').length).toBe(2));
    const msg = root.querySelector<HTMLTextAreaElement>('textarea[data-fid="commitmsg"]');
    if (!msg) throw new Error('no message box');
    msg.value = '  Fix the minicart  ';
    msg.dispatchEvent(new Event('input'));
    const key = new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, cancelable: true });
    msg.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    expect(lastRun().args).toStrictEqual(['add', '-A', '--', 'react/Minicart.tsx', 'docs/new.md']);
    lastRun().close(0);
    expect(lastRun().args).toStrictEqual([
      'commit',
      '-m',
      'Fix the minicart',
      '--',
      'react/Minicart.tsx',
      'docs/new.md',
    ]);
    expect(runs.length).toBe(2);
  });

  it('shows the history with the last release and why a revert is not possible yet', async () => {
    rt(env).gitView = 'history';
    const root = await settled((r) => expect(r.querySelector('.dl.add')).not.toBe(null));
    const rows = [...root.querySelectorAll('.crow')];
    expect(rows.map((r) => r.querySelector('.chash')?.textContent)).toStrictEqual(['b2', 'b1']);
    expect(rows.map((r) => r.classList.contains('on'))).toStrictEqual([true, false]);
    expect(rows[0]?.querySelector('.badge.cur')?.textContent).toBe('you are here');
    expect(root.textContent).toContain('Last release');
    expect(root.querySelector('.badge.tagb')?.textContent).toBe('v1.2.0');
    expect(root.textContent).toContain('main has it, plus 1 commit after it that is not released.');
    const revert = button(root, 'Revert this commit…');
    expect(revert.disabled).toBe(true);
    expect(revert.title).toBe('Commit or discard your 2 changes first');
    expect(root.querySelector('.dnote')?.textContent).toBe('To revert: commit or discard your 2 changes first.');
  });

  it('says when the app is not inside a git repository', async () => {
    answers = {};
    const root = await settled((r) => expect(r.textContent).toContain('is not in a git repository'));
    expect(root.textContent).toContain('store-theme is not in a git repository');
    expect(root.textContent).toContain('Run git init in ~/repo to see changes and history here.');
  });

  it('asks for an app first', () => {
    rt(env).projects = [];
    expect(pane().textContent).toBe('No app yetChoose a folder with a manifest.json in the Projects tab.');
  });
});

describe('the history in the side panel', () => {
  const st: GitRepoStatus = { ok: true, root: ROOT, files: [], num: {}, reverting: false };
  it('says when the app has no commits yet', async () => {
    answers['git ' + git.log(80)] = ok('');
    expect(rpanelHistory(env, project, st).textContent).toBe('Reading the history…');
    await vi.waitFor(() => expect(rpanelHistory(env, project, st).textContent).toBe('No commits yet.'));
    expect(rpanelHistory(env, project, st).className).toBe('tiny mute');
  });
});

describe('the branches dialog', () => {
  const branchAnswers = (): Record<string, ExecResult> => ({
    'git rev-parse --show-toplevel': ok(ROOT + '\n'),
    'git branch --show-current': ok('main\n'),
    'git for-each-ref --sort=-committerdate "--format=%(refname)%09%(committerdate:relative)%09%(upstream:short)%09%(upstream:track)" refs/heads refs/remotes':
      ok(
        [
          'refs/heads/main\t1 hour ago\torigin/main\t[ahead 1]',
          'refs/heads/feature/x\t2 days ago\t\t',
          'refs/heads/hotfix\t3 days ago\t\t',
          'refs/remotes/origin/HEAD\t1 hour ago\t\t',
          'refs/remotes/origin/main\t1 hour ago\t\t',
          'refs/remotes/origin/release\t5 days ago\t\t',
        ].join('\n'),
      ),
    'git worktree list --porcelain': ok(
      'worktree /home/u/repo\nbranch refs/heads/main\n\nworktree /home/u/repo-hotfix\nbranch refs/heads/hotfix\n',
    ),
    'git status --porcelain': ok(' M a.ts\n?? b.ts\n'),
  });
  const dialog = (): HTMLElement => {
    const root = document.createElement('div');
    if (S.modal && S.modal.type === 'branches') root.append(branchesModal(S.modal));
    document.body.replaceChildren(root);
    return root;
  };

  it('lists local and remote branches, the current one and the ones in a worktree', async () => {
    answers = branchAnswers();
    setModalRenderer(() => void dialog());
    openBranches(env, project);
    await vi.waitFor(() => expect(S.modal?.type === 'branches' && !S.modal.loading).toBe(true));
    const root = dialog();
    expect(root.querySelector('h2')?.textContent).toBe('Branches of repo');
    const rows = buttons(root, '.brow');
    expect(rows.map((b) => [b.querySelector('.lab')?.textContent, b.disabled])).toStrictEqual([
      ['main', true],
      ['feature/x', false],
      ['hotfix', true],
      ['origin/release', false],
    ]);
    expect(rows[0]?.querySelector('.tag')?.textContent).toBe('current');
    expect(rows[0]?.textContent).toContain('↑1 · 1 hour ago');
    expect(rows[2]?.querySelector('.tag')?.textContent).toBe('in worktree repo-hotfix');
    expect(rows[2]?.title).toBe('Checked out in /home/u/repo-hotfix');
    expect(root.textContent).toContain('Only on the remote');
    expect(root.textContent).toContain('2 uncommitted changes.');
    expect(root.querySelector('input[data-fid="branchq"]')).not.toBe(null);
  });

  it('goes to the worktree of this app that has the branch, instead of refusing it', async () => {
    answers = branchAnswers();
    setModalRenderer(() => void dialog());
    const withCopy: Project = {
      ...project,
      worktrees: [{ dir: '/home/u/repo-hotfix', rel: 'repo-hotfix', branch: 'hotfix', version: '1.2.0' }],
    };
    delete env.copies;
    openBranches(env, withCopy);
    await vi.waitFor(() => expect(S.modal?.type === 'branches' && !S.modal.loading).toBe(true));
    const root = dialog();
    const rows = buttons(root, '.brow');
    expect(rows.map((b) => [b.querySelector('.lab')?.textContent, b.disabled])).toStrictEqual([
      ['main', true],
      ['feature/x', false],
      ['hotfix', false],
      ['origin/release', false],
    ]);
    expect(rows[2]?.querySelector('.tag')?.textContent).toBe('in worktree repo-hotfix');
    expect(rows[2]?.title).toBe('Checked out in /home/u/repo-hotfix. Click to work on that copy.');
    expect(root.textContent).toContain(
      'A branch that another copy of this app has checked out takes you to that copy.',
    );
    rows[2]?.click();
    expect(S.modal).toBe(null);
    expect(runs).toHaveLength(0);
    expect(env.copies).toStrictEqual({ [ROOT]: '/home/u/repo-hotfix' });
  });

  it('goes back to the main copy from a worktree when its branch is picked', async () => {
    answers = {
      ...branchAnswers(),
      'git rev-parse --show-toplevel': ok('/home/u/repo-hotfix\n'),
      'git branch --show-current': ok('hotfix\n'),
    };
    setModalRenderer(() => void dialog());
    const onCopy: Project = {
      ...project,
      dir: '/home/u/repo-hotfix',
      home: ROOT,
      wt: { branch: 'hotfix', mainDir: ROOT, mainReal: ROOT },
      worktrees: [{ dir: ROOT, rel: 'repo', branch: 'main', version: '1.2.0', main: true }],
    };
    env.copies = { [ROOT]: '/home/u/repo-hotfix' };
    openBranches(env, onCopy);
    await vi.waitFor(() => expect(S.modal?.type === 'branches' && !S.modal.loading).toBe(true));
    const rows = buttons(dialog(), '.brow');
    expect(rows.map((b) => [b.querySelector('.lab')?.textContent, b.disabled])).toStrictEqual([
      ['main', false],
      ['feature/x', false],
      ['hotfix', true],
      ['origin/release', false],
    ]);
    expect(rows[0]?.querySelector('.tag')?.textContent).toBe('in the main copy');
    expect(rows[2]?.querySelector('.tag')?.textContent).toBe('current');
    rows[0]?.click();
    expect(S.modal).toBe(null);
    expect(runs).toHaveLength(0);
    expect(env.copies).toStrictEqual({});
  });

  it('stashes first when asked and then switches the branch', async () => {
    answers = branchAnswers();
    setModalRenderer(() => void dialog());
    openBranches(env, project);
    await vi.waitFor(() => expect(S.modal?.type === 'branches' && !S.modal.loading).toBe(true));
    const stash = dialog().querySelector<HTMLInputElement>('label.check input');
    if (!stash) throw new Error('no stash box');
    stash.checked = true;
    stash.dispatchEvent(new Event('change'));
    const row = buttons(dialog(), '.brow').find((b) => b.querySelector('.lab')?.textContent === 'origin/release');
    row?.click();
    expect(S.modal).toBe(null);
    expect(lastRun().args).toStrictEqual([
      'stash',
      'push',
      '--include-untracked',
      '-m',
      'LazyVtex: before switching to release',
    ]);
    lastRun().close(0);
    expect(lastRun().args).toStrictEqual(['switch', '--track', 'origin/release']);
  });
});
