import { previewOf, runAction } from '../../../app/actions.js';
import { openMenu } from '../../../app/menu.js';
import { branchChip, gitInfo, openNewEnv } from '../../../app/providers.js';
import { schedule } from '../../../app/scheduler.js';
import { currentKind, linkJob, loggedIn, pickedProject } from '../../../app/selectors.js';
import type { Action, Env, GitGlance, Job, MenuItem, Project } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import { compareVersions } from '../../../shared/semver.js';
import { elapsed } from '../../../shared/time.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox, section } from '../../../ui/widgets.js';
import { scheduleLog, stopJob } from '../../output/index.js';
import { linkProject, listAppsAction, projectActions } from '../actions.js';
import { scanProjects, workOnCopy } from '../service.js';
import { openFolderBrowser } from './folder-browser.js';

const CLEAN_TIP = 'vtex link --clean · clears the builder cache before linking';
function linkButtons(onLink: (clean: boolean) => void, disabled: boolean, label = 'Link'): HTMLSpanElement {
  return el(
    'span',
    { class: 'linkpair' },
    el('button', { class: 'btn primary sm', disabled, onclick: () => onLink(false) }, label),
    el(
      'button',
      {
        class: 'btn primary sm mono clean',
        disabled,
        title: CLEAN_TIP,
        'aria-label': label + ' with --clean',
        onclick: () => onLink(true),
      },
      '-c',
    ),
  );
}
function copiesButton(env: Env, p: Project): HTMLButtonElement | null {
  const on = p.wt && p.home ? { dir: p.dir, rel: p.rel, branch: p.wt.branch, version: p.version } : null,
    trees = [...(on ? [on] : []), ...p.worktrees.filter((w) => !w.main)].sort((a, b) =>
      a.branch.localeCompare(b.branch),
    );
  if (!trees.length) return null;
  const main = p.worktrees.find((w) => w.main) ?? { dir: p.dir, rel: p.rel };
  const copy = (label: string, dir: string, rel: string): MenuItem => ({
    label,
    right: el('code', { class: 'tiny mute' }, rel || '.'),
    on: dir === p.dir,
    onclick: () => {
      if (dir !== p.dir) workOnCopy(env, p, dir);
    },
  });
  return el(
    'button',
    {
      class: 'badge copies',
      title: 'Work on another copy of this app: its main copy or one of its git worktrees',
      onclick: (ev) =>
        openMenu(ev, [
          { cap: 'Work on a copy of ' + p.name },
          copy('Main copy', main.dir, main.rel),
          ...trees.map((w) => copy(w.branch, w.dir, w.rel)),
          on ? { sep: true } : null,
          on
            ? {
                label: 'Open ' + on.branch + ' in its own environment…',
                onclick: () =>
                  openNewEnv({
                    name: on.branch,
                    folder: on.dir,
                    workspace: on.branch.toLowerCase().replace(/[^a-z0-9]/g, ''),
                  }),
              }
            : null,
        ]),
    },
    'worktrees: ' + trees.length,
  );
}
const barButton = (env: Env, x: Action): HTMLButtonElement =>
  el(
    'button',
    {
      class: 'btn' + (x.danger ? ' warn' : ''),
      'data-tip': x.build ? previewOf(x).trim() : x.tip || x.label,
      'data-tip-label': x.build ? 'Runs' : '',
      'aria-label': x.label,
      onclick: () => runAction(env, x),
    },
    el('span', { class: 'bi' }, ic(x.icon || 'bolt', 14)),
    x.short || x.label,
  );
const actionBar = (label: string, subject: string, items: Child[]): HTMLDivElement =>
  el(
    'div',
    { class: 'bbar', role: 'group', 'aria-label': label },
    el('span', { class: 'bfor', title: subject }, subject),
    el('span', { class: 'bsep', 'aria-hidden': 'true' }),
    items,
  );
export function paneProjects(env: Env): HTMLDivElement[] {
  const r = rt(env),
    kind = currentKind(env);
  if (!env.folder)
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'Where are your VTEX apps?'),
        el('p', {}, 'Pick the folder you work in. Every subfolder with a manifest.json shows up here as an app.'),
        el(
          'p',
          { style: 'margin-top:14px' },
          el(
            'button',
            { class: 'btn primary', onclick: () => openFolderBrowser(env) },
            ic('folder'),
            'Choose a folder',
          ),
        ),
      ),
    ];
  if (r.projects === null || (r.scanning && !r.projects.length))
    return [
      emptyBox(
        el(
          'span',
          { class: 'row', style: 'justify-content:center' },
          el('span', { class: 'spin' }),
          'Looking for manifest.json files…',
        ),
      ),
    ];
  const list = r.projects,
    folder = tildify(env.folder, S.home);
  if (!list.length)
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'No manifest.json found in ' + folder),
        el('p', {}, 'LazyVtex looks in this folder and up to three levels below it.'),
        el(
          'p',
          { class: 'row', style: 'justify-content:center;margin-top:14px' },
          el('button', { class: 'btn primary', onclick: () => openFolderBrowser(env) }, 'Choose another folder'),
          el('button', { class: 'btn', onclick: () => scanProjects(env) }, 'Look again'),
        ),
      ),
    ];
  const linkable = kind !== 'prod' && kind !== 'live',
    ok = linkable && !S.vtexError && loggedIn(env);
  const linked = list.filter((p) => linkJob(env, p)),
    sel = pickedProject(env);
  const ws = r.session.workspace || 'workspace';
  const vcell = (cap: string, value: Child, note: Child, tone?: string, title?: string): HTMLDivElement =>
    el(
      'div',
      { class: 'vcell', title: title || null },
      el('span', { class: 'top ell' }, el('span', { class: 'cap' }, cap), el('span', { class: 'val' }, value)),
      el('span', { class: 'st ell ' + (tone || 'mute') }, note || ' '),
    );
  const stats = { changes: 0, unreleased: 0, differ: 0, vendor: 0 };
  const rows = list.map((p) => {
    const job: Job | null = linkJob(env, p),
      on = p === sel,
      g: GitGlance | null = gitInfo(env, p);
    const pickRow = () => {
      if (on) r.noSel = true;
      else {
        r.selProject = p.dir;
        r.noSel = false;
        if (job) r.activeJob = job.id;
      }
      schedule();
      scheduleLog();
    };
    const sync = !g
      ? null
      : !g.ok
        ? el('span', { class: 'tiny mute' }, 'no git')
        : [
            g.changes
              ? el(
                  'button',
                  {
                    class: 'tiny amber nowrap chlink',
                    title: 'See the ' + g.changes + ' changed file(s) in the Git tab',
                    onclick: () => {
                      r.selProject = p.dir;
                      r.noSel = false;
                      r.gitView = 'changes';
                      S.tab = 'git';
                      schedule();
                    },
                  },
                  '● ' + g.changes + (g.changes === 1 ? ' change' : ' changes'),
                )
              : null,
            g.ahead
              ? el('span', { class: 'tiny soft nowrap', title: g.ahead + ' commit(s) not pushed yet' }, '↑' + g.ahead)
              : null,
            g.behind
              ? el(
                  'span',
                  { class: 'tiny amber nowrap', title: g.behind + ' commit(s) on the remote that you do not have' },
                  '↓' + g.behind,
                )
              : null,
            !g.upstream
              ? el('span', { class: 'tiny mute nowrap', title: 'This branch is not on the remote yet' }, 'not pushed')
              : g.gone
                ? el('span', { class: 'tiny amber nowrap', title: 'Its remote branch was deleted' }, 'remote gone')
                : null,
            !g.changes && !g.ahead && !g.behind && g.upstream && !g.gone
              ? el('span', { class: 'tiny green nowrap', title: 'Nothing to commit, same as the remote' }, '✓ in sync')
              : null,
          ];
    if (g && g.ok && g.changes) stats.changes++;
    const account = r.session.account || '',
      otherVendor = !!account && !!p.vendor && p.vendor !== account;
    if (otherVendor) stats.vendor++;
    let rel: HTMLDivElement;
    if (!g) rel = vcell('Last release', '…', '', 'mute');
    else if (!g.ok || !g.tag)
      rel = vcell('Last release', '—', g.ok ? 'no release tag' : 'no git', 'mute', 'No v* tag found on this branch');
    else if ((g.since ?? 0) > 0) {
      stats.unreleased++;
      rel = vcell(
        'Last release',
        g.tag,
        '+' + g.since + (g.since === 1 ? ' commit' : ' commits') + ' after',
        'amber',
        g.since + ' commit(s) on this branch after tag v' + g.tag + ' that are not released',
      );
    } else rel = vcell('Last release', g.tag, '✓ nothing new', 'green', 'This branch is exactly at tag v' + g.tag);
    let inWs: HTMLDivElement;
    const linkedElse = r.apps && r.apps.linked.find((x) => x.name === p.id),
      inst = r.apps && (r.apps.installed.find((x) => x.name === p.id) || r.apps.edition.find((x) => x.name === p.id));
    if (job)
      inWs = vcell(
        'In ' + ws,
        'your code',
        ['linked · ', el('span', { 'data-since': String(job.startedAt) }, elapsed(Date.now() - job.startedAt))],
        'green',
        'vtex link is running: the workspace shows the code of this folder',
      );
    else if (!r.apps)
      inWs = vcell(
        'In ' + ws,
        r.appsLoading ? '…' : '—',
        r.appsLoading ? 'loading' : r.appsError ? 'could not load' : '',
        'mute',
      );
    else if (linkedElse)
      inWs = vcell(
        'In ' + ws,
        linkedElse.version,
        'linked elsewhere',
        'amber',
        'It is linked in this workspace, but not by LazyVtex in this environment',
      );
    else if (!inst) inWs = vcell('In ' + ws, '—', 'not installed', 'mute', 'This workspace does not have ' + p.id);
    else {
      const cmp = compareVersions(inst.version, p.version);
      if (cmp !== 0) stats.differ++;
      inWs = vcell(
        'In ' + ws,
        inst.version,
        cmp === 0 ? '✓ same as code' : cmp === -1 ? 'older than code' : cmp === 1 ? 'newer than code' : 'installed',
        cmp === 0 ? 'green' : 'amber',
        'Version of ' + p.id + ' installed in ' + ws,
      );
    }
    return el(
      'div',
      { class: 'arow' + (on ? ' on' : '') },
      el(
        'button',
        {
          class: 'app',
          'aria-pressed': on ? 'true' : 'false',
          title: on ? 'Click again to select no app' : 'Select ' + p.name,
          onclick: pickRow,
        },
        el('span', { class: 'dot ' + (job ? 'green pulse' : '') }),
        el(
          'span',
          { class: 'grow col', style: 'gap:3px' },
          el(
            'span',
            { class: 'row', style: 'min-width:0' },
            el('code', { class: 'white ell', style: 'font-size:13px;font-weight:500;min-width:0' }, p.id),
            p.wt ? el('span', { class: 'badge wt', title: 'Working in ' + p.dir }, 'worktree ' + p.wt.branch) : null,
            otherVendor
              ? el(
                  'span',
                  {
                    class: 'badge vend',
                    'data-tip':
                      'The manifest says vendor ' +
                      p.vendor +
                      ', and this environment is logged in to ' +
                      account +
                      '. vtex publish will ask to switch to the account ' +
                      p.vendor +
                      '.',
                  },
                  'other account',
                )
              : null,
          ),
          el(
            'span',
            { class: 'tiny mute ell' },
            el('code', {}, (p.rel || '.') + '/'),
            p.builders.length ? ' · ' + p.builders.join(', ') : '',
          ),
        ),
      ),
      el(
        'div',
        { class: 'git' },
        branchChip(env, p),
        el('span', { class: 'row gst', style: 'gap:8px' }, sync, copiesButton(env, p)),
      ),
      el(
        'div',
        { class: 'vers' },
        vcell('Code', p.version, 'manifest.json', 'mute', 'Version in the manifest.json of this branch'),
        rel,
        inWs,
      ),
      el(
        'div',
        { class: 'act' },
        job
          ? el('button', { class: 'btn danger sm', style: 'width:96px', onclick: () => stopJob(job) }, 'Stop')
          : linkButtons((clean) => linkProject(env, p, clean), !ok),
      ),
    );
  });
  const stat = (n: number, label: string, tone: string): HTMLSpanElement | null =>
    n ? el('span', { class: 'stat ' + tone }, el('b', {}, n), ' ' + label) : null;
  const summary = el(
    'div',
    { class: 'row stats' },
    stat(linked.length, 'linking', 'green'),
    stat(stats.changes, stats.changes === 1 ? 'with uncommitted changes' : 'with uncommitted changes', 'amber'),
    stat(stats.unreleased, 'with commits after its last release', 'amber'),
    stat(stats.differ, 'different in ' + ws, 'amber'),
    stat(stats.vendor, 'of another account', 'amber'),
    !linked.length && !stats.changes && !stats.unreleased && !stats.differ && !stats.vendor
      ? el('span', { class: 'stat' }, 'Everything matches: nothing linking, nothing pending')
      : null,
  );
  const out: HTMLDivElement[] = [
    section(
      (list.length === 1 ? '1 app' : list.length + ' apps') + ' in ' + folder,
      'For each app: its git branch, and its version in your code, in the last release and in ' + ws + '.',
      [
        el('button', { class: 'btn sm', onclick: () => scanProjects(env) }, 'Look again'),
        list.length > 1 && ok && linked.length < list.length
          ? linkButtons((clean) => list.forEach((p) => linkProject(env, p, clean)), false, 'Link all')
          : null,
        linked.length > 1
          ? el(
              'button',
              { class: 'btn danger sm', onclick: () => linked.forEach((p) => stopJob(linkJob(env, p))) },
              'Stop all',
            )
          : null,
      ],
      !linkable
        ? el(
            'div',
            { class: 'hint', style: 'margin-bottom:8px' },
            el('b', { class: 'white' }, 'Linking is off in ' + (r.session.workspace || '') + '. '),
            'Only dev workspaces can link. Pick one in the Workspace selector above.',
          )
        : null,
      summary,
      el(
        'div',
        { class: 'atable' },
        el(
          'div',
          { class: 'ahead', 'aria-hidden': 'true' },
          el('span', {}, 'App'),
          el('span', {}, 'Branch'),
          el('span', {}, 'Code'),
          el('span', {}, 'Last release'),
          el('span', { class: 'ell' }, 'In ' + ws),
          el('span', {}),
        ),
        rows,
      ),
    ),
  ];
  if (!sel)
    out.unshift(
      actionBar('For the workspace', ws, [barButton(env, listAppsAction(env))]),
      el(
        'div',
        { class: 'hint nosel' },
        el('b', { class: 'white' }, 'No app selected. '),
        'Claude Code and shells start in ' + folder + ', with all its apps. Click an app to work on just that one.',
      ),
    );
  if (sel) {
    const acts = projectActions(env, sel),
      few = S.size === 'compact' && acts.length > 5;
    const more = el(
      'button',
      {
        class: 'btn',
        'aria-label': 'More for ' + sel.name,
        onclick: (ev) =>
          openMenu(
            ev,
            acts.slice(4).map((x) => ({ label: x.label, red: x.danger, onclick: () => runAction(env, x) })),
          ),
      },
      'More',
      ic('chev', 11),
    );
    out.unshift(
      actionBar(
        'More for ' + sel.name,
        sel.name,
        few
          ? [acts.slice(0, 4).map((x) => barButton(env, x)), more]
          : [
              acts.filter((x) => x.build).map((x) => barButton(env, x)),
              el('span', { class: 'bgap', 'aria-hidden': 'true' }),
              acts.filter((x) => !x.build).map((x) => barButton(env, x)),
            ],
      ),
    );
  }
  return out;
}
