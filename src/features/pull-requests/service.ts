import { closeModal, openModal, renderModal } from '../../app/modal.js';
import { schedule } from '../../app/scheduler.js';
import type {
  Env,
  EnvRef,
  HostAccounts,
  HostEntry,
  Job,
  ModalOf,
  Project,
  PullRequestCaches,
  TerminalSession,
} from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import type { ExecOptions, ExecResult, SecretValue } from '../../platform/desktop.js';
import { bridge, desktop } from '../../platform/desktop.js';
import { parseHttp } from '../../platform/http.js';
import { P } from '../../platform/paths.js';
import { gitExec } from '../../platform/process.js';
import { envVars } from '../../platform/shell-env.js';
import { messageOf } from '../../shared/error.js';
import { toast } from '../../ui/toast.js';
import { gitInfo } from '../git/index.js';
import { canTerminal, openSession } from '../terminal/index.js';
import {
  BB_SECRET,
  bb,
  bbHeaders,
  bbProblem,
  bbUnsent,
  parseBbCreated,
  parseBbList,
  parseBbStatuses,
} from './domain/bitbucket.js';
import { ORIGIN_BRANCHES, matchBranches, parseOriginBranches } from './domain/branches.js';
import { GH_LOGIN, gh, parseAuthStatus, parseCreated, parsePrView } from './domain/github.js';
import { draftProblem } from './domain/model.js';
import { parseRemote, repoName } from './domain/remote.js';
import type {
  BitbucketAccount,
  Created,
  GithubAccount,
  GithubCreate,
  HostCall,
  Outcome,
  PrDraft,
  PullRequest,
  RemoteRead,
  SupportedRemote,
} from './types.js';

export const PR_TTL = 60_000;
const REMOTE_TTL = 60_000,
  GITHUB_TTL = 300_000,
  BITBUCKET_TTL = 60_000;
const NEEDS_APP = 'Signing in to Bitbucket needs the macOS app';
const UNAVAILABLE: HostEntry<BitbucketAccount> = { val: { state: 'unavailable' }, at: 0, loading: false, done: true };
interface HostAnswer {
  readonly ok: boolean;
  readonly status: number;
  readonly body: string;
  readonly unsent: string | null;
}
let signIn: TerminalSession | null = null,
  bodies = 0,
  reads = 0;

const caches = (env: EnvRef): PullRequestCaches => (rt(env).pr ||= { remote: {}, pr: {}, open: {} });
const hosts = (): HostAccounts => (S.hosts ||= {});
const prKey = (p: Pick<Project, 'dir'>, branch: string): string => p.dir + '\n' + branch;
const firstLine = (text: string | null | undefined): string =>
  String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean) || '';
const scrub = (text: string, secret: string): string => (secret ? text.split(secret).join('***') : text);
export function redrawDialog(): void {
  if (!S.modal || (S.modal.type !== 'settings' && S.modal.type !== 'pullRequest')) return;
  const top = document.querySelector('.setbody')?.scrollTop ?? 0;
  renderModal();
  const body = document.querySelector('.setbody');
  if (body) body.scrollTop = top;
}
function changed(): void {
  schedule();
  redrawDialog();
}
function fresh<T>(
  read: () => HostEntry<T> | undefined,
  write: (entry: HostEntry<T>) => void,
  ttl: number,
  load: () => Promise<Outcome<T>>,
): HostEntry<T> {
  const hit = read();
  if (hit && (hit.loading || Date.now() - hit.at <= ttl)) return hit;
  const entry: HostEntry<T> = hit || { at: 0, loading: false };
  entry.at = Date.now();
  entry.loading = true;
  write(entry);
  reads++;
  Promise.resolve()
    .then(load)
    .catch((e: unknown): Outcome<T> => ({ ok: false, error: messageOf(e) || 'It failed' }))
    .then((out) => {
      entry.loading = false;
      entry.done = true;
      entry.at = entry.at === 0 ? 0 : Date.now();
      if (out.ok) {
        entry.val = out.value;
        entry.error = null;
      } else entry.error = out.error;
      if (read() === entry) changed();
    });
  return entry;
}
const stale = (entry: { at: number } | undefined): void => {
  if (entry) entry.at = 0;
};
function ghExec(cwd: string, command: string, timeout: number): Promise<ExecResult> {
  const opts: ExecOptions = { cwd, timeout };
  const e = envVars(null);
  if (e) {
    e.PWD = cwd;
    delete e.OLDPWD;
    e.GH_PROMPT_DISABLED = '1';
    e.GH_NO_UPDATE_NOTIFIER = '1';
    opts.env = e;
  }
  return bridge().childProcess.exec(command, opts);
}
export function remoteOf(env: EnvRef, p: Pick<Project, 'dir'>): HostEntry<RemoteRead> {
  const store = caches(env).remote;
  return fresh(
    () => store[p.dir],
    (entry) => (store[p.dir] = entry),
    REMOTE_TTL,
    async () => {
      const res = await gitExec(p.dir, 'remote get-url origin', 8000);
      return { ok: true, value: { remote: res.code === 0 ? parseRemote(res.stdout) : null } };
    },
  );
}
export function githubAccount(): HostEntry<GithubAccount> {
  const all = hosts();
  if (signIn && signIn.exited) {
    signIn = null;
    stale(all.github);
    staleAll();
  }
  return fresh(
    () => all.github,
    (entry) => (all.github = entry),
    GITHUB_TTL,
    async () => ({ ok: true, value: parseAuthStatus(await ghExec(S.home, gh.authStatus, 20000)) }),
  );
}
export const canBitbucket = (): boolean => !!(desktop && desktop.secrets);
export function bitbucketAccount(): HostEntry<BitbucketAccount> {
  const secrets = desktop && desktop.secrets;
  if (!secrets) return UNAVAILABLE;
  const all = hosts();
  return fresh(
    () => all.bitbucket,
    (entry) => (all.bitbucket = entry),
    BITBUCKET_TTL,
    async () => {
      const status = await secrets.status(BB_SECRET);
      return { ok: true, value: status.saved ? { state: 'in', email: status.label } : { state: 'out' } };
    },
  );
}
function answerOf(res: ExecResult): HostAnswer {
  const r = parseHttp(res.stdout, res.stderr, res.code);
  if (r.status !== 0) return { ok: r.ok, status: r.status, body: r.body, unsent: null };
  const unsent = bbUnsent(res.stderr, r.error);
  return { ok: false, status: 0, body: '', unsent: unsent.ok ? null : unsent.error };
}
async function bbCall(call: HostCall, timeout: number, unsaved?: SecretValue): Promise<HostAnswer> {
  const secrets = desktop && desktop.secrets;
  if (!secrets) return { ok: false, status: 0, body: '', unsent: NEEDS_APP };
  return answerOf(
    await secrets.request({
      name: BB_SECRET,
      method: call.method,
      url: call.url,
      headers: bbHeaders(call),
      ...(call.body ? { body: call.body } : {}),
      timeout,
      ...(unsaved ? { unsaved } : {}),
    }),
  );
}
const bbFailure = (r: HostAnswer): Outcome<never> =>
  r.status === 0 ? { ok: false, error: r.unsent || 'Could not reach Bitbucket' } : bbProblem(r.status, r.body);
async function loadGithub(
  p: Pick<Project, 'dir'>,
  remote: SupportedRemote,
  branch: string,
): Promise<Outcome<PullRequest | null>> {
  const out = parsePrView(await ghExec(p.dir, gh.view(repoName(remote), branch), 20000));
  if (!out.ok && out.auth) stale(hosts().github);
  return out;
}
async function loadBitbucket(remote: SupportedRemote, branch: string): Promise<Outcome<PullRequest | null>> {
  const listed = await bbCall(bb.list(remote.owner, remote.repo, branch), 20);
  if (!listed.ok) {
    const failed = bbFailure(listed);
    if (!failed.ok && failed.auth) stale(hosts().bitbucket);
    return failed;
  }
  const out = parseBbList(listed.body);
  if (!out.ok || !out.value) return out;
  const statuses = await bbCall(bb.statuses(remote.owner, remote.repo, out.value.number), 20);
  return { ok: true, value: { ...out.value, checks: statuses.ok ? parseBbStatuses(statuses.body) : [] } };
}
export function pullRequestOf(
  env: EnvRef,
  p: Pick<Project, 'dir'>,
  remote: SupportedRemote,
  branch: string,
): HostEntry<PullRequest | null> {
  const store = caches(env).pr,
    key = prKey(p, branch);
  return fresh(
    () => store[key],
    (entry) => (store[key] = entry),
    PR_TTL,
    () => (remote.kind === 'github' ? loadGithub(p, remote, branch) : loadBitbucket(remote, branch)),
  );
}
export const knownPullRequest = (
  env: EnvRef,
  p: Pick<Project, 'dir'>,
  branch: string,
): PullRequest | null | undefined => {
  const hit = rt(env).pr?.pr[prKey(p, branch)];
  return hit && hit.done ? hit.val : undefined;
};
export const knownRemote = (env: EnvRef, p: Pick<Project, 'dir'>): RemoteRead | undefined =>
  rt(env).pr?.remote[p.dir]?.val;
export const knownGithub = (): GithubAccount | undefined => S.hosts?.github?.val;
export const knownBitbucket = (): BitbucketAccount | undefined =>
  canBitbucket() ? S.hosts?.bitbucket?.val : { state: 'unavailable' };
function staleEnv(env: EnvRef): void {
  const all = rt(env).pr;
  if (!all) return;
  for (const entry of Object.values(all.pr)) stale(entry);
}
function staleAll(): void {
  for (const env of S.config.envs) staleEnv(env);
}
export function refreshPullRequest(env: EnvRef, p: Pick<Project, 'dir'>): void {
  const all = caches(env);
  stale(all.remote[p.dir]);
  for (const [key, entry] of Object.entries(all.pr)) if (key.startsWith(p.dir + '\n')) stale(entry);
  const read = all.remote[p.dir]?.val,
    kind = read && read.remote ? read.remote.kind : null;
  if (kind !== 'bitbucket') stale(hosts().github);
  if (kind !== 'github') stale(hosts().bitbucket);
  schedule();
}
export function refreshAccounts(): void {
  stale(hosts().github);
  stale(hosts().bitbucket);
  staleAll();
  changed();
}
function bitbucketChanged(): void {
  stale(hosts().bitbucket);
  staleAll();
  changed();
}
export function afterJob(env: Env, job: Job): void {
  if (job.kind === 'git' && job.args[0] === 'push') staleEnv(env);
}
export const checksOpen = (env: EnvRef, p: Pick<Project, 'dir'>): boolean => !!caches(env).open[p.dir];
export function toggleChecks(env: EnvRef, p: Pick<Project, 'dir'>): void {
  const open = caches(env).open;
  open[p.dir] = !open[p.dir];
  schedule();
}
export const canSignInGithub = (): boolean => canTerminal();
export function signInGithub(env: Env): void {
  if (!canTerminal()) {
    toast('This host cannot open a terminal. Run gh auth login in your own terminal, then refresh.', true);
    return;
  }
  if (S.modal) closeModal();
  signIn = openSession(env, 'shell', { title: 'Sign in to GitHub', command: GH_LOGIN });
}
export function openAccounts(): void {
  openModal({ type: 'settings' });
  queueMicrotask(() => {
    const section = document.querySelector('[data-set="accounts"]');
    if (section && section.scrollIntoView) section.scrollIntoView({ block: 'start' });
  });
}
export function openUrl(url: string): void {
  if (!/^https:\/\//.test(url)) return;
  const shell = desktop && desktop.shell;
  if (shell && shell.openExternal) shell.openExternal(url).catch(() => toast('Could not open the link', true));
  else window.open(url, '_blank', 'noopener');
}
export async function saveBitbucket(email: string, token: string): Promise<string | null> {
  const secrets = desktop && desktop.secrets;
  if (!secrets) return NEEDS_APP;
  const label = email.trim(),
    secret = token.trim();
  if (!/^\S+@\S+\.\S+$/.test(label)) return 'Write the email of your Atlassian account';
  if (!secret) return 'Paste the API token';
  const value: SecretValue = { label, secret };
  let checked: HostAnswer;
  try {
    checked = await bbCall(bb.user(), 20, value);
  } catch (e) {
    return 'Could not check it with Bitbucket: ' + scrub(messageOf(e) || 'it failed', secret) + '. Nothing was saved.';
  }
  if (checked.status === 401 || checked.status === 403)
    return 'Bitbucket refused this email and API token (' + checked.status + '). Nothing was saved.';
  if (!checked.ok)
    return (
      (checked.status
        ? 'Bitbucket answered ' + checked.status + ' to the check'
        : scrub(checked.unsent || 'Could not reach Bitbucket', secret)) + '. Nothing was saved.'
    );
  try {
    await secrets.save(BB_SECRET, value);
  } catch (e) {
    return 'Could not save it in the Keychain: ' + scrub(messageOf(e) || 'it failed', secret);
  }
  bitbucketChanged();
  return null;
}
export async function removeBitbucket(): Promise<string | null> {
  const secrets = desktop && desktop.secrets;
  if (!secrets) return NEEDS_APP;
  try {
    await secrets.remove(BB_SECRET);
  } catch (e) {
    return 'Could not remove it from the Keychain: ' + (messageOf(e) || 'it failed');
  }
  bitbucketChanged();
  return null;
}
export function openCreate(env: Env, p: Project, remote: SupportedRemote, head: string): void {
  openModal({
    type: 'pullRequest',
    env,
    p,
    remote,
    head,
    step: 'edit',
    title: '',
    body: '',
    base: '',
    defaultBase: '',
    branches: null,
    picking: false,
    query: '',
    pointed: 0,
    view: 'write',
    draft: false,
    loading: true,
    touched: false,
    busy: false,
    error: null,
    sending: null,
    armedAt: 0,
  });
  const m = S.modal;
  if (!m || m.type !== 'pullRequest') return;
  Promise.all([
    gitExec(p.dir, 'log -1 --pretty=format:%s', 8000).catch(() => null),
    gitExec(p.dir, 'symbolic-ref --quiet --short refs/remotes/origin/HEAD', 8000).catch(() => null),
    gitExec(p.dir, ORIGIN_BRANCHES, 8000).catch(() => null),
  ]).then(([subject, main, refs]) => {
    if (!m.title) m.title = subject && subject.code === 0 ? firstLine(subject.stdout) : '';
    m.defaultBase = (main && main.code === 0 ? firstLine(main.stdout).replace(/^origin\//, '') : '') || 'main';
    if (!m.base) m.base = m.defaultBase;
    m.branches = parseOriginBranches(refs && refs.code === 0 ? refs.stdout : '', m.head, m.defaultBase);
    m.loading = false;
    if (S.modal === m) renderModal();
  });
}
const focusSoon = (fid: string): void =>
  queueMicrotask(() => document.querySelector<HTMLElement>('[data-fid="' + fid + '"]')?.focus());
export const shownBases = (m: ModalOf<'pullRequest'>): string[] => matchBranches(m.branches ?? [], m.query);
export function showBody(m: ModalOf<'pullRequest'>, view: 'write' | 'preview'): void {
  if (m.view === view) return;
  m.view = view;
  renderModal();
  if (view === 'write') focusSoon('pr:body');
}
export function openBases(m: ModalOf<'pullRequest'>): void {
  if (m.picking) return;
  m.picking = true;
  m.query = '';
  m.pointed = Math.max(0, shownBases(m).indexOf(m.base));
  renderModal();
  focusSoon('pr:base-q');
}
export function closeBases(m: ModalOf<'pullRequest'>, refocus = true): void {
  if (!m.picking) return;
  m.picking = false;
  m.query = '';
  renderModal();
  if (refocus) focusSoon('pr:base');
}
export function filterBases(m: ModalOf<'pullRequest'>, query: string): void {
  m.query = query;
  m.pointed = 0;
  renderModal();
}
export function pointBase(m: ModalOf<'pullRequest'>, step: number): void {
  const count = shownBases(m).length;
  if (!count) return;
  m.pointed = Math.min(count - 1, Math.max(0, m.pointed + step));
  renderModal();
}
export function chooseBase(m: ModalOf<'pullRequest'>, name: string): void {
  m.base = name;
  closeBases(m);
}
const bodyFile = (): string =>
  P(S.tmp || P(S.home, '.lazyvtex'), 'lazyvtex-pr', 'body-' + Date.now() + '-' + ++bodies + '.md');
export const draftError = (m: ModalOf<'pullRequest'>): string | null => draftProblem(m.title, m.base, m.head);
export const CONFIRM_ARM_MS = 600;
export function reviewCreate(m: ModalOf<'pullRequest'>): void {
  m.touched = true;
  if (m.loading || draftError(m)) {
    renderModal();
    return;
  }
  const draft: PrDraft = { title: m.title.trim(), body: m.body, base: m.base.trim(), head: m.head, draft: m.draft };
  m.sending = m.remote.kind === 'github' ? { ...draft, repo: repoName(m.remote), bodyFile: bodyFile() } : draft;
  m.error = null;
  m.step = 'confirm';
  m.armedAt = Date.now() + CONFIRM_ARM_MS;
  renderModal();
  setTimeout(() => {
    if (S.modal === m && m.step === 'confirm') renderModal();
  }, CONFIRM_ARM_MS + 20);
}
export const confirmArmed = (m: ModalOf<'pullRequest'>): boolean => Date.now() >= m.armedAt;
export function backToEdit(m: ModalOf<'pullRequest'>): void {
  if (m.busy) return;
  m.sending = null;
  m.error = null;
  m.step = 'edit';
  renderModal();
}
const isGithubCreate = (d: PrDraft | GithubCreate): d is GithubCreate => 'bodyFile' in d;
export const commandOf = (m: ModalOf<'pullRequest'>): string | null =>
  m.sending && isGithubCreate(m.sending) ? gh.create(m.sending) : null;
async function removeFile(file: string): Promise<void> {
  const d = bridge();
  if (d.fs.rm) await d.fs.rm(file);
  else await d.shell.trashItem(file);
}
async function createOnGithub(p: Project, d: GithubCreate): Promise<Outcome<Created>> {
  const fs = bridge().fs,
    dir = d.bodyFile.slice(0, d.bodyFile.lastIndexOf(S.sep));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(d.bodyFile, d.body, 'utf8');
  try {
    return parseCreated(await ghExec(p.dir, gh.create(d), 40000));
  } finally {
    removeFile(d.bodyFile).catch(() => {});
  }
}
async function createOnBitbucket(remote: SupportedRemote, d: PrDraft): Promise<Outcome<Created>> {
  const r = await bbCall(bb.create(remote.owner, remote.repo, d), 30);
  return r.ok ? parseBbCreated(r.body) : bbFailure(r);
}
export async function confirmCreate(m: ModalOf<'pullRequest'>): Promise<void> {
  const sending = m.sending;
  if (m.busy || m.step !== 'confirm' || !sending || !confirmArmed(m)) return;
  const now = gitInfo(m.env, m.p);
  if (now && now.ok && now.branch && now.branch !== m.head) {
    m.error =
      'The branch changed from ' + m.head + ' to ' + now.branch + ' while you were confirming. Nothing was sent.';
    m.sending = null;
    renderModal();
    return;
  }
  m.busy = true;
  m.error = null;
  renderModal();
  const out = await (
    isGithubCreate(sending) ? createOnGithub(m.p, sending) : createOnBitbucket(m.remote, sending)
  ).catch((e: unknown): Outcome<Created> => ({ ok: false, error: messageOf(e) || 'It failed' }));
  m.busy = false;
  if (!out.ok) {
    m.error = out.error;
    if (S.modal === m) renderModal();
    return;
  }
  stale(caches(m.env).pr[prKey(m.p, m.head)]);
  if (S.modal === m) closeModal();
  toast('Pull request #' + out.value.number + ' created');
  schedule();
}
export const hostReads = (): number => reads;
export function resetPullRequests(): void {
  signIn = null;
  bodies = 0;
  reads = 0;
  delete S.hosts;
}
