import { schedule } from '../../app/scheduler.js';
import type { Env, PaletteItem, Project } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { hostLabel, isSupported } from './domain/remote.js';
import {
  canSignInGithub,
  knownBitbucket,
  knownGithub,
  knownPullRequest,
  knownRemote,
  openAccounts,
  openCreate,
  openUrl,
  refreshPullRequest,
  signInGithub,
} from './service.js';

export function pullRequestCommands(env: Env, p: Project | null): PaletteItem[] {
  const items: PaletteItem[] = [];
  const add = (label: string, hint: string, run: () => void): void => {
    items.push({ label, hint, run });
  };
  add('Accounts: GitHub and Bitbucket…', 'opens Settings', () => openAccounts());
  const github = knownGithub();
  if (canSignInGithub() && (!github || github.state === 'out'))
    add('Sign in with GitHub', 'gh auth login', () => signInGithub(env));
  if (!p) return items;
  add('Pull request of ' + p.name, 'opens the Git tab', () => {
    const r = rt(env);
    r.selProject = p.dir;
    r.noSel = false;
    S.tab = 'git';
    schedule();
  });
  add('Pull request of ' + p.name + ': refresh', 'reads it again', () => refreshPullRequest(env, p));
  const read = knownRemote(env, p),
    remote = read && read.remote,
    g = rt(env).git?.[p.dir],
    branch = g && g.ok && g.branch && g.branch !== 'detached HEAD' ? g.branch : null;
  if (!remote || !isSupported(remote) || !g || !branch) return items;
  const bitbucket = knownBitbucket(),
    signedIn = remote.kind === 'github' ? !!github && github.state === 'in' : !!bitbucket && bitbucket.state === 'in';
  if (remote.kind === 'bitbucket' && bitbucket && bitbucket.state === 'out')
    add('Sign in to Bitbucket…', 'opens Settings', () => openAccounts());
  if (!signedIn) return items;
  const pr = knownPullRequest(env, p, branch);
  if (pr) add('Pull request of ' + p.name + ': open #' + pr.number + ' in the browser', pr.url, () => openUrl(pr.url));
  else if (pr === null && g.upstream && !g.gone && !g.ahead)
    add('Create pull request for ' + p.name + '…', 'on ' + hostLabel(remote), () => openCreate(env, p, remote, branch));
  return items;
}
