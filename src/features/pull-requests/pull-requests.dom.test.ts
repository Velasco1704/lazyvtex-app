import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../../app/modal.js';
import { fakeEnv, fakeProject, resetState } from '../../app/shell/fake-state.js';
import type { Env, Job, Project } from '../../app/state.js';
import { S, rt, tx } from '../../app/state.js';
import type { ExecOptions, ExecResult, SecretRequest, SecretValue } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { onToast } from '../../ui/toast.js';
import { gitRun } from '../git/index.js';
import { pullRequestCommands } from './commands.js';
import { GH_LOGIN } from './domain/github.js';
import { afterJob, hostReads, resetPullRequests } from './service.js';
import { accountsSection, resetAccountsForm } from './ui/accounts.js';
import { pullRequestBlock } from './ui/block.js';
import { pullRequestModal } from './ui/create.js';

vi.mock('../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../app/scheduler.js', () => ({ schedule: vi.fn(), render: vi.fn() }));
vi.mock('../git/index.js', async (original) => ({
  ...(await original<typeof import('../git/index.js')>()),
  gitRun: vi.fn(),
}));

const TOKEN = 'ATATT-made-up-token-1234567890';
const DIR = '/Users/me/apps/store-theme';
const GITHUB = 'git@github.com:acme/store-theme.git';
const BITBUCKET = 'git@bitbucket.org:acme/store-theme.git';
const env: Env = fakeEnv('main', { folder: '/Users/me/apps' });
const p: Project = fakeProject(DIR, 'store-theme');
interface Call {
  readonly cmd: string;
  readonly cwd: string | undefined;
  readonly env: Readonly<Record<string, string>> | undefined;
}
interface World {
  origin: string | null;
  branch: string;
  github: 'in' | 'out' | 'missing';
  view: ExecResult;
  created: ExecResult;
  bitbucket: boolean;
  accepts: string;
  statuses: number;
  list: readonly unknown[];
  listStatus: number;
  refuse: string | null;
  refs: string;
  originHead: string;
}
let world: World;
let calls: Call[] = [];
let asked: SecretRequest[] = [];
let kept: SecretValue | null = null;
let written: Record<string, string> = {};
let removed: string[] = [];
let toasts: string[] = [];
let opened: string[] = [];
let clock = 1_000_000;

const ok = (stdout = '', code: number | null = 0, stderr = ''): ExecResult => ({ stdout, stderr, code });
const PR = {
  number: 12,
  title: 'Add zoom to the PDP gallery',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/acme/store-theme/pull/12',
  baseRefName: 'main',
  headRefName: 'feature/zoom',
  author: { login: 'acme-dev' },
  reviewDecision: 'APPROVED',
  mergeable: 'MERGEABLE',
  statusCheckRollup: [
    {
      __typename: 'CheckRun',
      name: 'build',
      status: 'COMPLETED',
      conclusion: 'SUCCESS',
      detailsUrl: 'https://ci.acme.test/1',
    },
    { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: '' },
    { __typename: 'CheckRun', name: 'e2e', status: 'IN_PROGRESS', conclusion: '' },
  ],
};
const BB_PR = {
  id: 12,
  title: 'Add zoom to the PDP gallery',
  state: 'OPEN',
  draft: false,
  links: { html: { href: 'https://bitbucket.org/acme/store-theme/pull-requests/12' } },
  source: { branch: { name: 'feature/zoom' } },
  destination: { branch: { name: 'main' } },
  author: { display_name: 'Ana Dev' },
  participants: [{ role: 'REVIEWER', state: 'approved', approved: true }],
};
const BB_STATUSES = [
  { name: 'build', state: 'SUCCESSFUL', url: 'https://ci.acme.test/1' },
  { name: 'lint', state: 'FAILED' },
  { name: 'e2e', state: 'INPROGRESS' },
];
const NONE = ok('', 1, 'no pull requests found for branch "feature/zoom"\n');
const http = (status: number, body: unknown): ExecResult =>
  ok(
    'HTTP/2 ' +
      status +
      ' \r\ncontent-type: application/json\r\n\r\n' +
      JSON.stringify(body) +
      '\n@@LV ' +
      status +
      ' 0.04\n',
  );
function answer(cmd: string): ExecResult {
  if (cmd.startsWith('git remote get-url origin'))
    return world.origin ? ok(world.origin + '\n') : ok('', 2, "error: No such remote 'origin'\n");
  if (cmd.startsWith('git status --porcelain --branch')) return ok(world.branch + '\n');
  if (cmd.startsWith('git describe')) return ok('', 128);
  if (cmd.startsWith('git rev-parse --show-toplevel')) return ok(DIR + '\n');
  if (cmd.startsWith('git log -1')) return ok('Add zoom to the PDP gallery\n');
  if (cmd.startsWith('git symbolic-ref')) return ok(world.originHead + '\n');
  if (cmd.startsWith('git for-each-ref')) return ok(world.refs);
  if (cmd.startsWith('git ')) return ok('', 1);
  if (cmd.startsWith('gh ') && world.github === 'missing') return ok('', 127, 'zsh:1: command not found: gh\n');
  if (cmd === 'gh auth status --hostname github.com')
    return world.github === 'in'
      ? ok('github.com\n  ✓ Logged in to github.com account acme-dev (keyring)\n  - Active account: true\n')
      : ok('', 1, 'You are not logged into any GitHub hosts. To log in, run: gh auth login\n');
  if (cmd.startsWith('gh pr view ')) return world.view;
  if (cmd.startsWith('gh pr create ')) return world.created;
  return ok('', 1, 'unexpected: ' + cmd);
}
function secretAnswer(r: SecretRequest): ExecResult {
  if (world.refuse) return ok('', world.refuse.startsWith('curl:') ? 6 : 2, world.refuse + '\n');
  const using = r.unsaved ?? kept;
  if (!using) return ok('', 1, 'No credential is saved for bitbucket');
  const u = new URL(r.url);
  if (u.pathname === '/2.0/user') return using.secret === world.accepts ? http(200, {}) : http(401, {});
  if (r.method === 'POST')
    return http(201, {
      ...BB_PR,
      id: 13,
      links: { html: { href: 'https://bitbucket.org/acme/store-theme/pull-requests/13' } },
    });
  if (u.pathname.endsWith('/statuses')) return http(world.statuses, { values: BB_STATUSES });
  return http(
    world.listStatus,
    world.listStatus === 200 ? { values: world.list } : { error: { message: 'Token is invalid' } },
  );
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await new Promise((done) => setTimeout(done, 0));
};
const ran = (start: string): Call[] => calls.filter((c) => c.cmd.startsWith(start));
const text = (sel: string): string => document.querySelector(sel)?.textContent ?? '';
const button = (label: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find(
    (b) => b.textContent === label || b.getAttribute('aria-label') === label,
  );
  if (!found) throw new Error('No button ' + label);
  return found;
};
const confirmNow = (): void => {
  clock += 700;
  button('Yes, create it').click();
};
const buttons = (): string[] =>
  [...document.querySelectorAll('.prb button, .prb a')].map((b) => b.getAttribute('aria-label') || b.textContent || '');
async function show(place: 'pane' | 'panel' = 'pane'): Promise<HTMLElement> {
  document.body.replaceChildren(pullRequestBlock(env, p, place));
  for (let i = 0; i < 4; i++) {
    await settle();
    document.body.replaceChildren(pullRequestBlock(env, p, place));
  }
  const block = document.querySelector<HTMLElement>('.prb');
  if (!block) throw new Error('No block');
  return block;
}
function drawModal(): void {
  const m = S.modal;
  const view = !m
    ? null
    : m.type === 'pullRequest'
      ? pullRequestModal(m)
      : m.type === 'settings'
        ? accountsSection()
        : null;
  const old = document.querySelector('#over');
  const root = document.createElement('div');
  root.id = 'over';
  if (view) root.append(view);
  if (old) old.replaceWith(root);
  else document.body.append(root);
}
const type = (fid: string, value: string): void => {
  const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-fid="' + fid + '"]');
  if (!input) throw new Error('No field ' + fid);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const into = (): HTMLButtonElement => {
  const found = document.querySelector<HTMLButtonElement>('button[data-fid="pr:base"]');
  if (!found) throw new Error('No branch picker');
  return found;
};
const options = (): string[] =>
  [...document.querySelectorAll('.prd-bases [role="option"]')].map((o) => o.querySelector('.ell')?.textContent ?? '');
const pick = (name: string): void => {
  if (into().getAttribute('aria-expanded') !== 'true') into().click();
  const row = [...document.querySelectorAll<HTMLElement>('.prd-bases [role="option"]')].find(
    (o) => o.querySelector('.ell')?.textContent === name,
  );
  if (!row) throw new Error('No branch ' + name);
  row.click();
};
const field = (fid: string): HTMLInputElement => {
  const input = document.querySelector<HTMLInputElement>('input[data-fid="' + fid + '"]');
  if (!input) throw new Error('No field ' + fid);
  return input;
};
function useDesktop(native: boolean): void {
  const base = fakeDesktop();
  setDesktop(
    fakeDesktop({
      ...(native
        ? {
            native: true,
            terminal: {
              create: () => {
                throw new Error('no native terminal is created in this test');
              },
              setOccluders: () => Promise.resolve(),
            },
            secrets: {
              status: () => Promise.resolve({ saved: !!kept, label: kept ? kept.label : '' }),
              save: (_name, value) => {
                kept = value;
                return Promise.resolve();
              },
              remove: () => {
                kept = null;
                return Promise.resolve();
              },
              request: (r) => {
                asked.push(r);
                return Promise.resolve(secretAnswer(r));
              },
            },
          }
        : {}),
      shell: {
        ...base.shell,
        openExternal: (url: string) => {
          opened.push(url);
          return Promise.resolve();
        },
      },
      fs: {
        ...base.fs,
        mkdir: () => Promise.resolve(),
        writeFile: (path, data) => {
          written[path] = String(data);
          return Promise.resolve();
        },
        rm: (path) => {
          removed.push(path);
          return Promise.resolve();
        },
      },
      childProcess: {
        exec: (cmd: string, o?: ExecOptions) => {
          calls.push({ cmd, cwd: o?.cwd, env: o?.env });
          return Promise.resolve(answer(cmd));
        },
        spawn: base.childProcess.spawn,
      },
    }),
  );
}

beforeEach(() => {
  resetState([env]);
  resetPullRequests();
  resetAccountsForm();
  rt(env).projects = [p];
  rt(env).selProject = p.dir;
  S.baseEnv = { PATH: '/opt/homebrew/bin:/usr/bin', SHELL: '/bin/zsh' };
  S.tmp = '/tmp';
  world = {
    origin: GITHUB,
    branch: '## feature/zoom...origin/feature/zoom',
    github: 'in',
    view: NONE,
    created: ok('https://github.com/acme/store-theme/pull/13\n'),
    bitbucket: true,
    accepts: TOKEN,
    statuses: 200,
    list: [BB_PR],
    listStatus: 200,
    refuse: null,
    refs: [
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/feature/zoom',
      'refs/remotes/origin/release/2.1',
      'refs/remotes/origin/main',
      'refs/remotes/origin/fix/minicart',
      '',
    ].join('\n'),
    originHead: 'origin/main',
  };
  calls = [];
  opened = [];
  asked = [];
  kept = null;
  written = {};
  removed = [];
  toasts = [];
  clock = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.mocked(gitRun).mockClear();
  onToast((shown) => toasts.push(String(shown.text)));
  setModalRenderer(drawModal);
  document.body.replaceChildren();
  useDesktop(true);
});
afterEach(() => {
  onToast(null);
  setDesktop(null);
  vi.restoreAllMocks();
});

describe('which host an app is on', () => {
  it('says the app has no origin and offers nothing', async () => {
    world.origin = null;
    const block = await show();
    expect(block.dataset.state).toBe('no-origin');
    expect(text('.prb-one')).toBe('This app has no origin remote.');
    expect(buttons()).toEqual(['Refresh the pull request']);
    expect(ran('gh ')).toEqual([]);
    expect(asked).toEqual([]);
  });
  it('names a host it does not support and offers nothing', async () => {
    world.origin = 'git@ssh.dev.azure.com:v3/acme/Store/store-theme';
    let block = await show();
    expect([block.dataset.state, text('.prb-host'), text('.prb-one')]).toEqual([
      'unsupported',
      'Azure DevOps',
      'Azure DevOps is not supported yet.',
    ]);
    world.origin = 'https://gitlab.com/acme/store-theme.git';
    clock += 61_000;
    block = await show();
    expect([text('.prb-host'), text('.prb-one')]).toEqual(['gitlab.com', 'This host is not supported yet.']);
    expect(buttons()).toEqual(['Refresh the pull request']);
    expect(ran('gh ')).toEqual([]);
    expect(asked).toEqual([]);
  });
  it('reads origin with git in the folder of the app', async () => {
    await show();
    expect(ran('git remote').map((c) => [c.cmd, c.cwd])).toEqual([['git remote get-url origin', DIR]]);
    expect(text('.prb-host')).toBe('GitHub · acme/store-theme');
  });
});

describe('GitHub through gh', () => {
  it('asks gh who is signed in, with the PATH of the user, and never for the token', async () => {
    world.view = ok(JSON.stringify(PR));
    await show();
    const gh = ran('gh ');
    expect(gh.map((c) => c.cmd)).toEqual([
      'gh auth status --hostname github.com',
      'gh pr view feature/zoom --repo acme/store-theme --json number,title,state,isDraft,url,baseRefName,headRefName,author,reviewDecision,mergeable,statusCheckRollup',
    ]);
    expect(gh[1]?.cwd).toBe(DIR);
    expect(gh[1]?.env).toMatchObject({ PATH: '/opt/homebrew/bin:/usr/bin', PWD: DIR, GH_PROMPT_DISABLED: '1' });
    expect(calls.some((c) => /auth token|--show-token/.test(c.cmd))).toBe(false);
    expect(calls.some((c) => Object.keys(c.env ?? {}).some((k) => /TOKEN/.test(k)))).toBe(false);
  });
  it('says gh is missing and links to where it is', async () => {
    world.github = 'missing';
    const block = await show();
    expect([block.dataset.state, text('.prb-one')]).toEqual(['missing', 'The GitHub CLI is not installed.']);
    expect(block.querySelector('a')?.getAttribute('href')).toBe('https://cli.github.com');
    expect(ran('gh pr')).toEqual([]);
  });
  it('offers the sign-in when gh is signed out, and reads nothing else', async () => {
    world.github = 'out';
    const block = await show();
    expect([block.dataset.state, text('.prb-one')]).toEqual(['signed-out', 'Not signed in to GitHub.']);
    expect(buttons()).toEqual(['Sign in with GitHub', 'Refresh the pull request']);
    expect(ran('gh pr')).toEqual([]);
  });
  it('signs in with the web login of gh in a shell session, and reads the state again when it ends', async () => {
    world.github = 'out';
    await show();
    button('Sign in with GitHub').click();
    const session = tx(env).sessions[0];
    expect(session && [session.kind, session.command, session.title]).toEqual(['shell', GH_LOGIN, 'Sign in to GitHub']);
    expect(GH_LOGIN.startsWith('gh auth login --hostname github.com --web --git-protocol ssh')).toBe(true);
    await show();
    expect(ran('gh auth status').length).toBe(1);
    world.github = 'in';
    if (session) session.exited = true;
    const block = await show();
    expect(ran('gh auth status').length).toBe(2);
    expect(block.dataset.state).toBe('none');
  });
  it('takes no pull request as a normal answer and offers to create one', async () => {
    const block = await show();
    expect([block.dataset.state, text('.prb-one')]).toEqual(['none', 'No pull request for feature/zoom']);
    expect(buttons()).toEqual(['Create pull request…', 'Refresh the pull request']);
    expect(block.querySelector('.prb-err')).toBe(null);
  });
  it('asks to push first when the branch is not on the remote, with the push of the Git tab', async () => {
    world.branch = '## feature/zoom';
    const block = await show();
    expect([block.dataset.state, text('.prb-hint')]).toEqual(['push-first', 'Push the branch first']);
    expect(buttons()).toEqual(['Push', 'Refresh the pull request']);
    button('Push').click();
    expect(vi.mocked(gitRun).mock.calls.map((c) => [c[1], c[2], c[3]])).toEqual([
      [DIR, ['push', '-u', 'origin', 'feature/zoom'], { tag: 'push' }],
    ]);
  });
  it('asks to push first when the branch is ahead of the remote', async () => {
    world.branch = '## feature/zoom...origin/feature/zoom [ahead 2]';
    await show();
    expect(text('.prb-hint')).toBe('Push your commits first');
    button('Push').click();
    expect(vi.mocked(gitRun).mock.calls[0]?.[2]).toEqual(['push']);
  });
  it('shows the pull request with its state, where it goes, its review and its checks', async () => {
    world.view = ok(JSON.stringify(PR));
    const block = await show();
    expect(block.dataset.state).toBe('pr');
    expect([
      text('.prb-num'),
      text('.prb-title .ell'),
      text('.prb-state'),
      text('.prb-into'),
      text('.prb-review'),
    ]).toEqual(['#12', 'Add zoom to the PDP gallery', 'Open', 'into main', 'Approved']);
    const checks = button('Checks: 1 passed, 1 failed, 1 running. Show the list');
    expect(checks.getAttribute('aria-expanded')).toBe('false');
    expect(
      [...checks.querySelectorAll('.prb-count')].map((c) => [c.getAttribute('data-check'), c.textContent]),
    ).toEqual([
      ['passed', '1'],
      ['failed', '1'],
      ['running', '1'],
    ]);
    const open = block.querySelector('a.prb-open');
    expect([open?.getAttribute('href'), open?.textContent]).toEqual([
      'https://github.com/acme/store-theme/pull/12',
      'Open in the browser',
    ]);
    expect(block.querySelector('.prb-checks')).toBe(null);
  });
  it('opens the counts into the list of checks, each with its state and a link', async () => {
    world.view = ok(JSON.stringify(PR));
    await show();
    button('Checks: 1 passed, 1 failed, 1 running. Show the list').click();
    const block = await show();
    expect(button('Checks: 1 passed, 1 failed, 1 running. Hide the list').getAttribute('aria-expanded')).toBe('true');
    const rows = [...block.querySelectorAll('.prb-check')].map((row) => [
      row.querySelector('.prb-checkname')?.textContent,
      row.querySelector('.prb-checkstate')?.textContent,
      row.querySelector('a')?.getAttribute('href') ?? null,
    ]);
    expect(rows).toEqual([
      ['lint', 'Failed', null],
      ['e2e', 'Running', null],
      ['build', 'Passed', 'https://ci.acme.test/1'],
    ]);
  });
  it('shows a draft, a merged and a closed pull request with words, not only a colour', async () => {
    const stateOf = async (extra: object): Promise<string> => {
      world.view = ok(JSON.stringify({ ...PR, ...extra }));
      clock += 61_000;
      await show();
      return text('.prb-state');
    };
    expect(await stateOf({ isDraft: true })).toBe('Draft');
    expect(await stateOf({ state: 'MERGED' })).toBe('Merged');
    expect(await stateOf({ state: 'CLOSED' })).toBe('Closed');
    expect(document.querySelector('.prb-state svg')).not.toBe(null);
  });
});

describe('when the pull request is read', () => {
  it('is read at most once a minute per app and branch, however often it is drawn', async () => {
    world.view = ok(JSON.stringify(PR));
    await show();
    await show('panel');
    clock += 59_000;
    await show();
    expect(ran('gh pr view').length).toBe(1);
    clock += 2_000;
    await show();
    expect(ran('gh pr view').length).toBe(2);
  });
  it('is read again for another branch', async () => {
    await show();
    world.branch = '## fix/minicart...origin/fix/minicart';
    rt(env).git = {};
    await show();
    expect(ran('gh pr view').map((c) => c.cmd.split(' ')[3])).toEqual(['feature/zoom', 'fix/minicart']);
  });
  it('is read again right after a push ends', async () => {
    await show();
    const job = { kind: 'git', args: ['push'], refresh: { git: true } } as unknown as Job;
    afterJob(env, job);
    world.view = ok(JSON.stringify(PR));
    const block = await show();
    expect(ran('gh pr view').length).toBe(2);
    expect(block.dataset.state).toBe('pr');
  });
  it('is read again with the manual control, the account too', async () => {
    await show();
    const before = hostReads();
    button('Refresh the pull request').click();
    await show();
    expect(ran('gh pr view').length).toBe(2);
    expect(ran('gh auth status').length).toBe(2);
    expect(ran('git remote').length).toBe(2);
    expect(hostReads() - before).toBe(3);
  });
  it('keeps the last good data when a read fails, with the reason in one line', async () => {
    world.view = ok(JSON.stringify(PR));
    await show();
    world.view = ok('', 1, 'error connecting to api.github.com\ncheck your internet connection\n');
    clock += 61_000;
    const block = await show();
    expect(block.dataset.state).toBe('pr');
    expect(text('.prb-title .ell')).toBe('Add zoom to the PDP gallery');
    expect(text('.prb-err')).toBe('error connecting to api.github.com');
    expect(block.querySelector('.prb-err')?.getAttribute('role')).toBe('status');
    world.view = ok(JSON.stringify({ ...PR, title: 'Zoom, again' }));
    clock += 61_000;
    await show();
    expect([text('.prb-title .ell'), document.querySelector('.prb-err')]).toEqual(['Zoom, again', null]);
  });
  it('says so when the very first read fails', async () => {
    world.view = ok('', 1, 'GraphQL: Could not resolve to a Repository\n');
    const block = await show();
    expect([block.dataset.state, text('.prb-one'), text('.prb-err')]).toEqual([
      'failed',
      'Could not read the pull request.',
      'GraphQL: Could not resolve to a Repository',
    ]);
  });
  it('asks gh who is signed in again when gh answers that the login is gone', async () => {
    await show();
    world.view = ok('', 4, 'To get started with GitHub CLI, please run:  gh auth login\n');
    world.github = 'out';
    clock += 61_000;
    const block = await show();
    expect(ran('gh auth status').length).toBe(2);
    expect(block.dataset.state).toBe('signed-out');
  });
});

describe('Bitbucket through the secrets of the native app', () => {
  beforeEach(() => {
    world.origin = BITBUCKET;
    kept = { label: 'ana@acme.test', secret: TOKEN };
  });
  it('says it needs the macOS app where the bridge has no secrets', async () => {
    useDesktop(false);
    const block = await show();
    expect([block.dataset.state, text('.prb-one')]).toEqual([
      'needs-app',
      'Signing in to Bitbucket needs the macOS app.',
    ]);
    expect(buttons()).toEqual(['Refresh the pull request']);
  });
  it('offers the sign-in, which is in Settings, when nothing is saved', async () => {
    kept = null;
    const block = await show();
    expect([block.dataset.state, text('.prb-one')]).toEqual(['signed-out', 'Not signed in to Bitbucket.']);
    button('Sign in to Bitbucket…').click();
    expect(S.modal?.type).toBe('settings');
    expect(asked).toEqual([]);
  });
  it('asks the native app for the pull request and its builds, and never adds the credential itself', async () => {
    const block = await show();
    expect(block.dataset.state).toBe('pr');
    expect(asked.map((r) => [r.name, r.method, new URL(r.url).pathname])).toEqual([
      ['bitbucket', 'GET', '/2.0/repositories/acme/store-theme/pullrequests'],
      ['bitbucket', 'GET', '/2.0/repositories/acme/store-theme/pullrequests/12/statuses'],
    ]);
    expect(new URL(asked[0]?.url ?? '').searchParams.get('q')).toBe('source.branch.name="feature/zoom"');
    for (const r of asked) {
      expect(new URL(r.url).origin).toBe('https://api.bitbucket.org');
      expect(Object.keys(r.headers ?? {}).map((k) => k.toLowerCase())).toEqual(['accept']);
      expect(r.unsaved).toBe(undefined);
      expect(JSON.stringify(r)).not.toContain(TOKEN);
    }
    expect(calls.some((c) => /curl|api\.bitbucket/.test(c.cmd) || !!c.env?.LV_URL)).toBe(false);
  });
  it('reads the Keychain and the pull request again with the manual control, and leaves gh alone', async () => {
    await show();
    (S.hosts ||= {}).github = { val: { state: 'in', account: 'acme-dev' }, at: clock, loading: false, done: true };
    button('Refresh the pull request').click();
    expect([S.hosts.github.at, S.hosts.bitbucket?.at]).toEqual([clock, 0]);
    await show();
    expect(asked.map((r) => new URL(r.url).pathname.split('/').pop())).toEqual([
      'pullrequests',
      'statuses',
      'pullrequests',
      'statuses',
    ]);
    expect(ran('git remote').length).toBe(2);
    expect(ran('gh ')).toEqual([]);
  });
  it('shows it with the same block as a pull request of GitHub', async () => {
    await show();
    button('Checks: 1 passed, 1 failed, 1 running. Show the list').click();
    const shape = (root: HTMLElement): unknown[] =>
      [...root.querySelectorAll('.prb-one *, .prb-two *, .prb-checks *')].map((n) => [
        n.tagName,
        n.className,
        n.children.length ? '' : n.textContent,
      ]);
    const fromBitbucket = shape(await show());
    expect(text('.prb-host')).toBe('Bitbucket · acme/store-theme');
    resetPullRequests();
    rt(env).pr = { remote: {}, pr: {}, open: { [DIR]: true } };
    world.origin = GITHUB;
    world.view = ok(JSON.stringify(PR));
    const fromGithub = shape(await show());
    expect(fromBitbucket.length).toBeGreaterThan(20);
    expect(fromBitbucket).toEqual(fromGithub);
  });
  it('shows the pull request without checks when the builds cannot be read', async () => {
    world.statuses = 500;
    const block = await show();
    expect([block.dataset.state, block.querySelector('.prb-checksbtn')]).toEqual(['pr', null]);
  });
  it('takes an empty list as no pull request', async () => {
    world.list = [];
    const block = await show();
    expect([block.dataset.state, text('.prb-one')]).toEqual(['none', 'No pull request for feature/zoom']);
    expect(asked.length).toBe(1);
  });
  it('says so in one line when Bitbucket refuses the saved credential', async () => {
    world.listStatus = 401;
    const block = await show();
    expect(block.dataset.state).toBe('failed');
    expect(text('.prb-err')).toBe('Bitbucket refused the saved email and API token (401): Token is invalid');
  });
  it('says the request did not arrive, with the reason of curl, when the network fails', async () => {
    world.refuse = 'curl: (6) Could not resolve host: api.bitbucket.org';
    const block = await show();
    expect(block.dataset.state).toBe('failed');
    expect(text('.prb-err')).toBe('Could not reach Bitbucket: Could not resolve host: api.bitbucket.org');
  });
  it('asks for a branch with spaces and accents in printable ASCII only', async () => {
    world.branch = '## feature/menú principal...origin/feature/menú principal';
    await show();
    expect(asked.length).toBeGreaterThan(0);
    for (const r of asked) expect(r.url).toMatch(/^[\x21-\x7e]+$/);
    expect(new URL(asked[0]?.url ?? '').searchParams.get('q')).toBe('source.branch.name="feature/menú principal"');
  });
  it('gives the reason of the native app when it refuses to make the request', async () => {
    kept = null;
    S.hosts = { bitbucket: { val: { state: 'in', email: 'ana@acme.test' }, at: clock, loading: false, done: true } };
    await show();
    expect(text('.prb-err')).toBe(
      'The app did not send the request to Bitbucket: No credential is saved for bitbucket',
    );
  });
});

describe('creating a pull request', () => {
  const openDialog = async (): Promise<void> => {
    await show();
    button('Create pull request…').click();
    await settle();
  };
  const facts = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const dt of document.querySelectorAll('.prd-facts dt'))
      out[dt.textContent ?? ''] = dt.nextElementSibling?.textContent ?? '';
    return out;
  };
  const COMMAND =
    "gh pr create --repo acme/store-theme --base main --head feature/zoom --title 'Add zoom to the PDP gallery' --body-file /tmp/lazyvtex-pr/body-1000000-1.md";
  it('opens with the subject of the last commit and the default branch of the remote', async () => {
    await openDialog();
    expect(document.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Create pull request');
    expect([field('pr:title').value, into().textContent, field('pr:draft').checked]).toEqual([
      'Add zoom to the PDP gallery',
      'main',
      false,
    ]);
    expect(text('.prd-where')).toBe('GitHubacme/store-theme');
    expect(text('.prd-branch')).toBe('feature/zoom');
    expect(ran('git log').map((c) => c.cwd)).toEqual([DIR]);
  });
  it('shows the host, the repository, both branches and the exact command before anything is sent', async () => {
    await openDialog();
    type('pr:body', 'Shows the zoom on the gallery');
    button('Review…').click();
    expect(document.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Confirm the pull request');
    expect(facts()).toEqual({
      Host: 'GitHub (github.com)',
      Repository: 'acme/store-theme',
      From: 'feature/zoom',
      Into: 'main',
      Title: 'Add zoom to the PDP gallery',
      Draft: 'No',
    });
    expect(text('.preview')).toBe('$ ' + COMMAND);
    expect(ran('gh pr create')).toEqual([]);
    expect(written).toEqual({});
  });
  it('never starts a request that was not confirmed', async () => {
    await openDialog();
    button('Review…').click();
    button('Back').click();
    expect(document.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Create pull request');
    button('Review…').click();
    document.querySelector<HTMLElement>('#over .dialog')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    button('Back').click();
    button('Cancel').click();
    await settle();
    expect(S.modal).toBe(null);
    expect(ran('gh pr create')).toEqual([]);
    expect(written).toEqual({});
    expect(asked.filter((r) => r.method !== 'GET')).toEqual([]);
  });
  it('ignores a click that lands on the confirming button before the confirmation could be read', async () => {
    await openDialog();
    button('Review…').click();
    expect(button('Yes, create it').getAttribute('aria-disabled')).toBe('true');
    button('Yes, create it').click();
    clock += 500;
    button('Yes, create it').click();
    await settle();
    expect(document.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Confirm the pull request');
    expect(ran('gh pr create')).toEqual([]);
    expect(written).toEqual({});
    world.view = ok(JSON.stringify({ ...PR, number: 13, url: 'https://github.com/acme/store-theme/pull/13' }));
    clock += 200;
    button('Yes, create it').click();
    await settle();
    expect(ran('gh pr create').length).toBe(1);
  });
  it('runs exactly the command it showed, in the folder of the app, with the description in a file it removes', async () => {
    await openDialog();
    type('pr:body', 'Shows the zoom on the gallery');
    button('Review…').click();
    world.view = ok(JSON.stringify({ ...PR, number: 13, url: 'https://github.com/acme/store-theme/pull/13' }));
    confirmNow();
    await settle();
    expect(ran('gh pr create').map((c) => [c.cmd, c.cwd])).toEqual([[COMMAND, DIR]]);
    expect(written).toEqual({ '/tmp/lazyvtex-pr/body-1000000-1.md': 'Shows the zoom on the gallery' });
    expect(removed).toEqual(['/tmp/lazyvtex-pr/body-1000000-1.md']);
    expect(S.modal).toBe(null);
    expect(toasts).toEqual(['Pull request #13 created']);
    const block = await show();
    expect([block.dataset.state, text('.prb-num')]).toEqual(['pr', '#13']);
    expect(block.querySelector('a.prb-open')?.getAttribute('href')).toBe('https://github.com/acme/store-theme/pull/13');
  });
  it('adds --draft and the changed branch when asked', async () => {
    await openDialog();
    pick('release/2.1');
    field('pr:draft').click();
    button('Review…').click();
    expect(facts()).toMatchObject({ Into: 'release/2.1', Draft: 'Yes' });
    confirmNow();
    await settle();
    expect(ran('gh pr create')[0]?.cmd).toMatch(/--base release\/2\.1 --head feature\/zoom .* --draft$/);
  });
  it('stays open with the reason when gh does not create it, and still removes the file', async () => {
    world.created = ok('', 1, 'a pull request for branch "feature/zoom" into branch "main" already exists:\n');
    await openDialog();
    button('Review…').click();
    confirmNow();
    await settle();
    expect(S.modal?.type).toBe('pullRequest');
    expect(text('.prd-err')).toBe('a pull request for branch "feature/zoom" into branch "main" already exists:');
    expect(removed.length).toBe(1);
    expect(toasts).toEqual([]);
  });
  it('asks for a title and two different branches before the confirmation', async () => {
    await openDialog();
    type('pr:title', '   ');
    button('Review…').click();
    expect(document.querySelector('.dialog')?.getAttribute('aria-label')).toBe('Create pull request');
    expect(text('#fld-pr-title-msg')).toBe('Write a title first');
    type('pr:title', 'Zoom');
    button('Review…').click();
    expect(S.modal && S.modal.type === 'pullRequest' && S.modal.step).toBe('confirm');
  });
  it('still refuses a target that is the source branch, when the remote names it as the default', async () => {
    world.originHead = 'origin/feature/zoom';
    await openDialog();
    expect(into().textContent).toBe('feature/zoom');
    button('Review…').click();
    expect(text('#fld-pr-base-msg')).toBe('A pull request needs two different branches');
    expect(into().getAttribute('aria-describedby')).toBe('fld-pr-base-msg');
    expect(S.modal && S.modal.type === 'pullRequest' && S.modal.step).toBe('edit');
    expect(options()).toEqual([]);
  });
  it('sends nothing when the branch changed while confirming', async () => {
    await openDialog();
    button('Review…').click();
    rt(env).git = { [DIR]: { ok: true, branch: 'fix/minicart', at: clock, loading: false } };
    confirmNow();
    await settle();
    expect(ran('gh pr create')).toEqual([]);
    expect(written).toEqual({});
    expect(text('.prd-err')).toBe(
      'The branch changed from feature/zoom to fix/minicart while you were confirming. Nothing was sent.',
    );
    expect(button('Yes, create it').disabled).toBe(true);
  });
  it('creates on Bitbucket through the native app, only after the confirmation', async () => {
    world.origin = BITBUCKET;
    world.list = [];
    kept = { label: 'ana@acme.test', secret: TOKEN };
    await openDialog();
    type('pr:body', 'Shows the zoom');
    field('pr:draft').click();
    button('Review…').click();
    expect(facts()).toMatchObject({ Host: 'Bitbucket (bitbucket.org)', Repository: 'acme/store-theme', Draft: 'Yes' });
    expect(text('.prd-call')).toBe('POST https://api.bitbucket.org/2.0/repositories/acme/store-theme/pullrequests');
    expect(asked.filter((r) => r.method !== 'GET')).toEqual([]);
    confirmNow();
    await settle();
    const posts = asked.filter((r) => r.method === 'POST');
    expect(posts.map((r) => [r.name, r.url, r.unsaved])).toEqual([
      ['bitbucket', 'https://api.bitbucket.org/2.0/repositories/acme/store-theme/pullrequests', undefined],
    ]);
    expect(JSON.parse(posts[0]?.body ?? '')).toEqual({
      title: 'Add zoom to the PDP gallery',
      description: 'Shows the zoom',
      source: { branch: { name: 'feature/zoom' } },
      destination: { branch: { name: 'main' } },
      draft: true,
    });
    expect(Object.keys(posts[0]?.headers ?? {})).toEqual(['Accept', 'Content-Type']);
    expect(toasts).toEqual(['Pull request #13 created']);
    expect(ran('gh ')).toEqual([]);
  });
  it('stays open with the reason of the native app when it refuses to send it', async () => {
    world.origin = BITBUCKET;
    world.list = [];
    kept = { label: 'ana@acme.test', secret: TOKEN };
    await openDialog();
    button('Review…').click();
    world.refuse = 'The header Host is set by the app';
    confirmNow();
    await settle();
    expect(S.modal?.type).toBe('pullRequest');
    expect(text('.prd-err')).toBe('The app did not send the request to Bitbucket: The header Host is set by the app');
    expect(toasts).toEqual([]);
  });
});

describe('the description editor of the create dialog', () => {
  const openDialog = async (): Promise<void> => {
    await show();
    button('Create pull request…').click();
    await settle();
  };
  const area = (): HTMLTextAreaElement => {
    const found = document.querySelector<HTMLTextAreaElement>('textarea[data-fid="pr:body"]');
    if (!found) throw new Error('No description');
    return found;
  };
  const body = (): string => (S.modal && S.modal.type === 'pullRequest' ? S.modal.body : '');
  const write = (value: string, start = value.length, end = start): void => {
    type('pr:body', value);
    area().focus();
    area().setSelectionRange(start, end);
  };
  const press = (key: string, mods: KeyboardEventInit = {}): KeyboardEvent => {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
    area().dispatchEvent(ev);
    return ev;
  };
  it('has a labelled button with a tooltip for every action of the toolbar', async () => {
    await openDialog();
    const tools = [...document.querySelectorAll<HTMLButtonElement>('.mde-tools button')];
    expect(tools.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Heading',
      'Bold',
      'Italic',
      'Quote',
      'Code',
      'Link',
      'Bulleted list',
      'Numbered list',
      'Task list',
    ]);
    expect(tools.every((b) => b.type === 'button' && !!b.dataset.tip && !!b.querySelector('svg'))).toBe(true);
    expect(document.querySelector('label[for="fld-pr-body"]')?.textContent).toBe('Description');
  });
  it('formats the selection from the toolbar, keeps it selected and keeps the focus in the description', async () => {
    await openDialog();
    write('make it fast', 8, 12);
    const bold = button('Bold');
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    bold.dispatchEvent(down);
    bold.click();
    expect(down.defaultPrevented).toBe(true);
    expect(area().value).toBe('make it **fast**');
    expect([area().selectionStart, area().selectionEnd]).toEqual([10, 14]);
    expect(document.activeElement).toBe(area());
    expect(body()).toBe('make it **fast**');
    button('Bold').click();
    expect([area().value, area().selectionStart, area().selectionEnd]).toEqual(['make it fast', 8, 12]);
  });
  it('prefixes every selected line, numbers a numbered list, and turns a link into its parts', async () => {
    await openDialog();
    write('one\ntwo', 0, 7);
    button('Numbered list').click();
    expect(body()).toBe('1. one\n2. two');
    write('docs', 0, 4);
    button('Link').click();
    expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe('url');
    expect(body()).toBe('[docs](url)');
    write('a\nb', 0, 3);
    button('Task list').click();
    expect(body()).toBe('- [ ] a\n- [ ] b');
  });
  it('takes Cmd+B, Cmd+I and Cmd+K as extras, and the palette does not see them', async () => {
    await openDialog();
    const seen: string[] = [];
    const spy = (ev: KeyboardEvent): void => {
      seen.push(ev.key);
    };
    document.addEventListener('keydown', spy);
    try {
      write('fast', 0, 4);
      expect(press('b', { metaKey: true }).defaultPrevented).toBe(true);
      expect(body()).toBe('**fast**');
      write('fast', 0, 4);
      press('i', { ctrlKey: true });
      expect(body()).toBe('_fast_');
      write('docs', 0, 4);
      press('k', { metaKey: true });
      expect(body()).toBe('[docs](url)');
      expect(seen).toEqual([]);
      write('plain', 5);
      expect(press('b').defaultPrevented).toBe(false);
      expect(press('b', { metaKey: true, shiftKey: true }).defaultPrevented).toBe(false);
      expect(seen).toEqual(['b', 'b']);
      expect(body()).toBe('plain');
    } finally {
      document.removeEventListener('keydown', spy);
    }
  });
  it('draws the Markdown in Preview, keeps that view through a redraw, and keeps the text and the field', async () => {
    await openDialog();
    write('## Zoom\n\nAdds **zoom** to the [gallery](https://acme.test/pdp).');
    button('Preview').click();
    expect(button('Preview').getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('.mde')?.getAttribute('data-view')).toBe('preview');
    const preview = (): HTMLElement | null => document.querySelector('.mde-preview.apimd');
    expect(preview()?.querySelector('h1, h2, h3, h4, h5, h6')?.textContent).toBe('Zoom');
    expect(preview()?.querySelector('b, strong')?.textContent).toBe('zoom');
    expect(document.querySelector('.mde-tools')).toBe(null);
    drawModal();
    expect(preview()?.querySelector('b, strong')?.textContent).toBe('zoom');
    expect(area().value).toBe('## Zoom\n\nAdds **zoom** to the [gallery](https://acme.test/pdp).');
    preview()?.querySelector('a')?.click();
    expect(opened).toEqual(['https://acme.test/pdp']);
    button('Write').click();
    await settle();
    expect(preview()).toBe(null);
    expect(document.querySelector('.mde-tools')).not.toBe(null);
    expect(document.activeElement).toBe(area());
  });
  it('previews an empty description as nothing to preview', async () => {
    await openDialog();
    write('   \n');
    button('Preview').click();
    expect(text('.mde-preview')).toBe('Nothing to preview');
  });
  const exact = '  ## Why\n\n- [ ] **check** it  \n\n';
  it('sends exactly the text written, spaces and Markdown included, to GitHub', async () => {
    await openDialog();
    type('pr:body', exact);
    button('Review…').click();
    confirmNow();
    await settle();
    expect(Object.values(written)).toEqual([exact]);
  });
  it('sends exactly the text written, spaces and Markdown included, to Bitbucket', async () => {
    world.origin = BITBUCKET;
    world.list = [];
    kept = { label: 'ana@acme.test', secret: TOKEN };
    await openDialog();
    type('pr:body', exact);
    button('Review…').click();
    confirmNow();
    await settle();
    const post = asked.find((r) => r.method === 'POST');
    expect(JSON.parse(post?.body ?? '{}').description).toBe(exact);
  });
});

describe('the branch a pull request goes into', () => {
  const openDialog = async (): Promise<void> => {
    await show();
    button('Create pull request…').click();
    await settle();
  };
  const filter = (): HTMLInputElement => field('pr:base-q');
  const key = (target: Element, name: string): KeyboardEvent => {
    const ev = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev;
  };
  it('is a button that lists the branches of origin the clone knows, the default first, without HEAD or the source', async () => {
    await openDialog();
    expect(into().getAttribute('aria-haspopup')).toBe('listbox');
    expect(into().getAttribute('aria-expanded')).toBe('false');
    into().click();
    expect(into().getAttribute('aria-expanded')).toBe('true');
    expect(options()).toEqual(['main', 'release/2.1', 'fix/minicart']);
    expect(document.querySelector('.prd-bases [aria-selected="true"] .ell')?.textContent).toBe('main');
    expect(ran('git for-each-ref').map((c) => [c.cmd, c.cwd])).toEqual([
      ['git for-each-ref --sort=-committerdate "--format=%(refname)" refs/remotes/origin', DIR],
    ]);
    expect(calls.some((c) => /\bfetch\b|ls-remote/.test(c.cmd))).toBe(false);
  });
  it('says it is reading the branches until git answers', async () => {
    await show();
    button('Create pull request…').click();
    into().click();
    expect(text('.prd-pop')).toContain('Reading the branches…');
    await settle();
    expect(options()).toEqual(['main', 'release/2.1', 'fix/minicart']);
  });
  it('narrows the list with the filter and says so when nothing matches', async () => {
    await openDialog();
    into().click();
    type('pr:base-q', 'REL');
    expect(options()).toEqual(['release/2.1']);
    type('pr:base-q', 'nothing-like-it');
    expect(options()).toEqual([]);
    expect(text('.prd-pop')).toContain('No branch matches');
  });
  it('gives the chosen branch to the review step and to the command of gh, unchanged', async () => {
    await openDialog();
    pick('release/2.1');
    expect(into().textContent).toBe('release/2.1');
    expect(document.querySelector('.prd-pop')).toBe(null);
    button('Review…').click();
    expect(text('.prd-facts')).toContain('Intorelease/2.1');
    confirmNow();
    await settle();
    expect(ran('gh pr create')[0]?.cmd).toContain(' --base release/2.1 --head feature/zoom ');
  });
  it('gives the chosen branch to the request of Bitbucket, unchanged', async () => {
    world.origin = BITBUCKET;
    world.list = [];
    kept = { label: 'ana@acme.test', secret: TOKEN };
    await openDialog();
    pick('fix/minicart');
    button('Review…').click();
    confirmNow();
    await settle();
    const post = asked.find((r) => r.method === 'POST');
    expect(JSON.parse(post?.body ?? '{}').destination).toEqual({ branch: { name: 'fix/minicart' } });
  });
  it('keeps a default branch the clone does not know as the chosen one, and still offers it', async () => {
    world.refs = 'refs/remotes/origin/release/2.1\n';
    world.originHead = 'origin/trunk';
    await openDialog();
    expect(into().textContent).toBe('trunk');
    into().click();
    expect(options()).toEqual(['trunk', 'release/2.1']);
  });
  it('moves with the arrows, chooses with Enter, and Escape closes only the list', async () => {
    await openDialog();
    into().click();
    await settle();
    expect(document.activeElement).toBe(filter());
    key(filter(), 'ArrowDown');
    expect(document.querySelector('.prd-bases .on .ell')?.textContent).toBe('release/2.1');
    const enter = key(filter(), 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(into().textContent).toBe('release/2.1');
    expect(S.modal && S.modal.type === 'pullRequest' && S.modal.step).toBe('edit');
    into().click();
    await settle();
    const seen: string[] = [];
    const spy = (ev: KeyboardEvent): void => {
      seen.push(ev.key);
    };
    document.addEventListener('keydown', spy);
    try {
      key(filter(), 'Escape');
    } finally {
      document.removeEventListener('keydown', spy);
    }
    await settle();
    expect(seen).toEqual([]);
    expect(document.querySelector('.prd-pop')).toBe(null);
    expect(S.modal?.type).toBe('pullRequest');
    expect(document.activeElement).toBe(into());
    expect(into().textContent).toBe('release/2.1');
    into().click();
    await settle();
    expect(key(filter(), 'Tab').defaultPrevented).toBe(true);
    await settle();
    expect(document.querySelector('.prd-pop')).toBe(null);
    expect(document.activeElement).toBe(into());
  });
  it('closes the list when the mouse goes down elsewhere in the dialog', async () => {
    await openDialog();
    into().click();
    field('pr:title').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(document.querySelector('.prd-pop')).toBe(null);
    expect(S.modal?.type).toBe('pullRequest');
  });
});

describe('the accounts in Settings', () => {
  const open = async (): Promise<void> => {
    S.modal = { type: 'settings' };
    drawModal();
    await settle();
    drawModal();
  };
  const row = (name: string): string => text('[data-account="' + name + '"] .sethint');
  it('shows the account gh is signed in to', async () => {
    await open();
    expect(text('[data-set="accounts"] h3')).toBe('Accounts');
    expect(row('github')).toBe('Signed in as acme-dev with the GitHub CLI. The token stays in gh.');
    expect(text('[data-account="github"] .badge')).toBe('Signed in');
  });
  it('offers the sign-in of GitHub, which closes Settings and opens the terminal', async () => {
    world.github = 'out';
    await open();
    button('Sign in with GitHub').click();
    expect(S.modal).toBe(null);
    expect(tx(env).sessions.map((s) => s.command)).toEqual([GH_LOGIN]);
  });
  it('says gh is missing', async () => {
    world.github = 'missing';
    await open();
    expect(row('github')).toContain('The GitHub CLI is not installed.');
    expect(document.querySelector('[data-account="github"] a')?.getAttribute('href')).toBe('https://cli.github.com');
  });
  it('asks for the email and an API token of Bitbucket, with the link and the scopes', async () => {
    await open();
    expect(row('bitbucket')).toContain('Not signed in.');
    expect([field('acct:bb-email').type, field('acct:bb-token').type]).toEqual(['email', 'password']);
    expect(document.querySelector('.acct-help a')?.getAttribute('href')).toBe(
      'https://id.atlassian.com/manage-profile/security/api-tokens',
    );
    expect([...document.querySelectorAll('.acct-scopes code')].map((c) => c.textContent)).toEqual([
      'read:pullrequest:bitbucket',
      'write:pullrequest:bitbucket',
      'read:repository:bitbucket',
      'read:user:bitbucket',
    ]);
  });
  it('checks the credential with Bitbucket, saves it, and keeps the token nowhere in the page', async () => {
    await open();
    type('acct:bb-email', 'ana@acme.test');
    field('acct:bb-token').value = TOKEN;
    button('Check and save').click();
    await settle();
    expect(asked.map((r) => [r.method, r.url, r.unsaved])).toEqual([
      ['GET', 'https://api.bitbucket.org/2.0/user', { label: 'ana@acme.test', secret: TOKEN }],
    ]);
    expect(kept).toEqual({ label: 'ana@acme.test', secret: TOKEN });
    drawModal();
    await settle();
    drawModal();
    expect(row('bitbucket')).toBe(
      'Signed in as ana@acme.test. The API token is in the macOS Keychain and cannot be read back.',
    );
    expect(document.querySelector('input[data-fid="acct:bb-token"]')).toBe(null);
    expect(JSON.stringify(S)).not.toContain(TOKEN);
    expect(document.body.innerHTML).not.toContain(TOKEN);
    expect(toasts.join(' ')).not.toContain(TOKEN);
    expect(toasts).toEqual(['Bitbucket is signed in. The API token is in the Keychain.']);
    expect(calls.some((c) => c.cmd.includes(TOKEN) || JSON.stringify(c.env ?? {}).includes(TOKEN))).toBe(false);
    expect(Object.values(written).join('')).not.toContain(TOKEN);
  });
  it('does not save a credential Bitbucket refuses, and says so without the token', async () => {
    world.accepts = 'another-token';
    await open();
    type('acct:bb-email', 'ana@acme.test');
    field('acct:bb-token').value = TOKEN;
    button('Check and save').click();
    await settle();
    expect(kept).toBe(null);
    expect(text('.acct-err')).toBe('Bitbucket refused this email and API token (401). Nothing was saved.');
    expect(asked.length).toBe(1);
    expect(JSON.stringify(S)).not.toContain(TOKEN);
    expect(toasts).toEqual([]);
    expect(row('bitbucket')).toContain('Not signed in.');
  });
  it('says why the native app refused the check, never with the token, and saves nothing', async () => {
    world.refuse = 'The URL is refused for ' + TOKEN;
    await open();
    type('acct:bb-email', 'ana@acme.test');
    field('acct:bb-token').value = TOKEN;
    button('Check and save').click();
    await settle();
    expect(kept).toBe(null);
    expect(text('.acct-err')).toBe(
      'The app did not send the request to Bitbucket: The URL is refused for ***. Nothing was saved.',
    );
    world.refuse = 'curl: (28) Operation timed out';
    button('Check and save').click();
    await settle();
    expect(text('.acct-err')).toBe('Could not reach Bitbucket: Operation timed out. Nothing was saved.');
    expect(kept).toBe(null);
    expect(JSON.stringify(S)).not.toContain(TOKEN);
  });
  it('never sends a header the native app sets or refuses, in any request', async () => {
    await open();
    type('acct:bb-email', 'ana@acme.test');
    field('acct:bb-token').value = TOKEN;
    button('Check and save').click();
    await settle();
    world.origin = BITBUCKET;
    S.modal = null;
    await show();
    expect(asked.length).toBe(3);
    for (const r of asked)
      expect(
        Object.keys(r.headers ?? {}).filter((name) => /^(host|authorization|proxy-authorization|cookie)$/i.test(name)),
      ).toEqual([]);
  });
  it('asks for both parts before it asks Bitbucket anything', async () => {
    await open();
    button('Check and save').click();
    await settle();
    expect(text('.acct-err')).toBe('Write the email of your Atlassian account');
    type('acct:bb-email', 'ana@acme.test');
    button('Check and save').click();
    await settle();
    expect(text('.acct-err')).toBe('Paste the API token');
    expect(asked).toEqual([]);
  });
  it('keeps what was typed through a redraw, in the field only', async () => {
    await open();
    field('acct:bb-token').value = TOKEN;
    drawModal();
    expect(field('acct:bb-token').value).toBe(TOKEN);
    expect(JSON.stringify(S)).not.toContain(TOKEN);
  });
  it('replaces a saved credential after checking the new one', async () => {
    kept = { label: 'ana@acme.test', secret: 'old-token' };
    world.accepts = TOKEN;
    await open();
    expect(document.querySelector('.acct-form')).toBe(null);
    button('Replace').click();
    type('acct:bb-email', 'luis@acme.test');
    field('acct:bb-token').value = TOKEN;
    button('Check and save').click();
    await settle();
    expect(kept).toEqual({ label: 'luis@acme.test', secret: TOKEN });
    drawModal();
    await settle();
    drawModal();
    expect(row('bitbucket')).toContain('Signed in as luis@acme.test.');
  });
  it('removes a saved credential only after a second click', async () => {
    kept = { label: 'ana@acme.test', secret: TOKEN };
    await open();
    button('Remove').click();
    expect(kept).not.toBe(null);
    expect(row('bitbucket')).toBe('Remove the credential of ana@acme.test from the Keychain?');
    button('Cancel').click();
    expect(row('bitbucket')).toContain('Signed in as ana@acme.test.');
    button('Remove').click();
    button('Yes, remove it').click();
    await settle();
    expect(kept).toBe(null);
    drawModal();
    await settle();
    drawModal();
    expect(row('bitbucket')).toContain('Not signed in.');
    expect(toasts).toEqual(['The Bitbucket credential was removed from the Keychain']);
  });
  it('says Bitbucket needs the macOS app where the bridge has no secrets', async () => {
    useDesktop(false);
    await open();
    expect(row('bitbucket')).toBe('Signing in to Bitbucket needs the macOS app.');
    expect(document.querySelector('.acct-form')).toBe(null);
    expect(document.querySelectorAll('[data-account="bitbucket"] button').length).toBe(0);
  });
});

describe('the commands of the palette', () => {
  const labels = (): string[] => pullRequestCommands(env, p).map((c) => c.label);
  it('offer to create when the branch has no pull request, and to open it when it has one', async () => {
    await show();
    expect(labels()).toEqual([
      'Accounts: GitHub and Bitbucket…',
      'Pull request of store-theme',
      'Pull request of store-theme: refresh',
      'Create pull request for store-theme…',
    ]);
    pullRequestCommands(env, p)
      .find((c) => c.label.startsWith('Create'))
      ?.run();
    expect(S.modal?.type).toBe('pullRequest');
    S.modal = null;
    world.view = ok(JSON.stringify(PR));
    clock += 61_000;
    await show();
    expect(labels()[3]).toBe('Pull request of store-theme: open #12 in the browser');
  });
  it('offer the sign-in while gh is signed out, and never a create', async () => {
    world.github = 'out';
    await show();
    expect(labels()).toEqual([
      'Accounts: GitHub and Bitbucket…',
      'Sign in with GitHub',
      'Pull request of store-theme',
      'Pull request of store-theme: refresh',
    ]);
  });
  it('do not offer to create before the branch is pushed', async () => {
    world.branch = '## feature/zoom';
    await show();
    expect(labels().some((l) => l.startsWith('Create'))).toBe(false);
  });
});
