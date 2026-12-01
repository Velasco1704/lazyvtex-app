import {
  accountActions,
  copyToken,
  newGroup,
  openNewEnv,
  refreshAll,
  selectEnv,
} from '../../features/environments/index.js';
import { showAgents } from '../../features/agents/index.js';
import { openBranches, openFinder } from '../../features/git/index.js';
import { startJob, stopJob } from '../../features/output/index.js';
import { linkProject, projectActions } from '../../features/projects/index.js';
import { pullRequestCommands } from '../../features/pull-requests/index.js';
import { canTerminal, openSession, restartQuick, toggleQuick } from '../../features/terminal/index.js';
import { toolGroups } from '../../features/tools/index.js';
import { createWorkspaceAction, workspaceActions } from '../../features/workspace/index.js';
import { tildify } from '../../shared/path.js';
import { tracePills } from '../../ui/glide.js';
import { el, entering } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { ALL, previewOf, runAction } from '../actions.js';
import { setDock } from '../layout.js';
import { closeMenu } from '../menu.js';
import { schedule } from '../scheduler.js';
import { currentWs, groupFolders, linkJob, loggedIn, pickedProject, selProject } from '../selectors.js';
import type { Action, PaletteItem } from '../state.js';
import { S, rt } from '../state.js';
import { required, requiredEnv } from './required.js';
import { openSettings } from './settings.js';

export function paletteItems(): PaletteItem[] {
  const env = requiredEnv(),
    r = rt(env),
    items: PaletteItem[] = [];
  const add = (label: string, hint: string, run: () => void) => items.push({ label, hint, run });
  for (const e of S.config.envs)
    if (e !== env)
      add('Go to environment ' + e.name, (rt(e).session.account || '') + ' › ' + (rt(e).session.workspace || ''), () =>
        selectEnv(e),
      );
  if (loggedIn(env)) {
    add('Master Data: entities, schemas and triggers of ' + r.session.account, '', () => {
      S.tab = 'masterdata';
      schedule();
    });
    add('API: send requests to ' + r.session.account, 'VTEX OpenAPI', () => {
      S.tab = 'api';
      schedule();
    });
  }
  if ((r.projects || []).length) add('Go to a file…', S.platform === 'darwin' ? '⌘P' : 'Ctrl P', () => openFinder());
  add('Settings and shortcuts…', S.platform === 'darwin' ? '⌘,' : 'Ctrl ,', () => openSettings());
  add('New environment…', '', () => openNewEnv());
  add('New group of environments…', '', () => newGroup());
  if (canTerminal()) {
    add('Terminal: start Claude Code', 'in ' + (pickedProject(env)?.name || 'the whole folder'), () =>
      openSession(env, 'claude'),
    );
    if (env.folder)
      add('Terminal: start Claude Code in the whole folder', tildify(env.folder, S.home), () =>
        openSession(env, 'claude', { project: null }),
      );
    for (const f of groupFolders(env))
      add('Terminal: start Claude Code in the folder of ' + f.group.name, tildify(f.dir, S.home), () =>
        openSession(env, 'claude', { dir: f.dir }),
      );
    add('Terminal: continue the last Claude Code conversation', 'claude --continue', () =>
      openSession(env, 'claude', { resume: true }),
    );
    add('Terminal: open a shell', '', () => openSession(env, 'shell'));
    add('Terminal: quick floating terminal', S.platform === 'darwin' ? '⌘T' : 'Ctrl T', () => toggleQuick(true));
    add('Terminal: restart the quick terminal', S.platform === 'darwin' ? '⇧⌘T' : 'Ctrl Shift T', () => restartQuick());
  }
  add('Show the terminal', '', () => setDock('terminal'));
  add('Show the output of commands', '', () => setDock('output'));
  add('Refresh', '', () => refreshAll(env, { projects: true }));
  if (r.session.account) add('Copy token of ' + r.session.account, 'vtex local token', () => copyToken(env));
  const fromAct = (a: Action, prefix = '') =>
    add(prefix + a.label, a.href ? a.href : previewOf(a), () =>
      a.href ? toast('Open it from the Tools tab') : runAction(env, a),
    );
  for (const p of r.projects || []) {
    const job = linkJob(env, p);
    if (job) add('Stop link of ' + p.name, 'vtex link', () => stopJob(job));
    else {
      add('Link ' + p.name, 'vtex link', () => linkProject(env, p));
      add('Link ' + p.name + ' with -c (clean cache)', 'vtex link --clean', () => linkProject(env, p, true));
    }
  }
  for (const p of r.projects || []) add('Switch branch of ' + p.name + '…', 'git switch', () => openBranches(env, p));
  for (const p of r.projects || [])
    add('Changes and history of ' + p.name, 'opens the Git tab', () => {
      r.selProject = p.dir;
      r.noSel = false;
      S.tab = 'git';
      schedule();
    });
  const sel = selProject(env);
  if (sel) projectActions(env, sel).forEach((a) => fromAct(a, sel.name + ': '));
  add('Release a new version…', 'opens the Release tab', () => {
    S.tab = 'release';
    schedule();
  });
  add('Agents: every Claude Code session and its sub-agents', 'opens the Agents tab', () => showAgents('fleet'));
  add('Agents: graph of the tools a session calls', 'opens the Agents tab', () => showAgents('graph'));
  items.push(...pullRequestCommands(env, sel));
  for (const w of r.workspaces || [])
    if (w.name !== r.session.workspace)
      add('Use workspace ' + w.name, 'vtex workspace use ' + w.name, () =>
        startJob(env, { args: ['workspace', 'use', w.name], refresh: ALL }),
      );
  fromAct(createWorkspaceAction());
  const cur = currentWs(env);
  if (cur) workspaceActions(env, cur, true).forEach((a) => fromAct(a));
  accountActions(env)
    .filter((a) => a.label !== 'Copy token')
    .forEach((a) => fromAct(a));
  for (const g of toolGroups(env)) {
    const group = g[0];
    g[2].filter((a) => !a.href).forEach((a) => fromAct(a, group + ': '));
  }
  return items;
}
export function openPalette(): void {
  closeMenu();
  S.finder = null;
  S.palette = { q: '', i: 0, items: paletteItems() };
  renderPalette();
}
export function closePalette(): void {
  S.palette = null;
  renderPalette();
}
export function paletteMatches(items: readonly PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim().toLowerCase();
  return items
    .filter((it) => !q || q.split(/\s+/).every((w) => (it.label + ' ' + it.hint).toLowerCase().includes(w)))
    .slice(0, 60);
}
function renderPalette(): void {
  const root = required('#palette-root');
  entering(root, () => drawPalette(root));
  tracePills();
}
function drawPalette(root: HTMLElement): void {
  const m = S.palette;
  if (!m) {
    root.replaceChildren();
    return;
  }
  const list = paletteMatches(m.items, m.q);
  m.i = Math.max(0, Math.min(m.i, list.length - 1));
  const go = (it: PaletteItem | undefined): void => {
    closePalette();
    if (it) it.run();
  };
  const listBox = el(
    'div',
    { class: 'list', role: 'listbox' },
    list.length
      ? list.map((it, i) =>
          el(
            'button',
            {
              class: 'pi' + (i === m.i ? ' on' : ''),
              role: 'option',
              'aria-selected': i === m.i ? 'true' : 'false',
              onclick: () => go(it),
            },
            el('span', { class: 'grow ell' }, it.label),
            el('code', { class: 'tiny mute ell', style: 'max-width:50%' }, it.hint),
          ),
        )
      : el('div', { class: 'pi mute' }, 'Nothing matches. Deploy is only in the Release tab, on purpose.'),
  );
  const input = el('input', {
    type: 'text',
    placeholder: 'Search any action…',
    value: m.q,
    'aria-label': 'Search any action',
    spellcheck: 'false',
    oninput: (ev) => {
      if (ev.target instanceof HTMLInputElement) m.q = ev.target.value;
      m.i = 0;
      renderPalette();
    },
    onkeydown: (ev) => {
      if (ev.key === 'ArrowDown') {
        m.i++;
        ev.preventDefault();
        renderPalette();
      } else if (ev.key === 'ArrowUp') {
        m.i--;
        ev.preventDefault();
        renderPalette();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        go(list[m.i]);
      }
    },
  });
  root.replaceChildren(
    el(
      'div',
      {
        class: 'overlay',
        style: 'align-items:flex-start',
        onmousedown: (e) => {
          if (e.target === e.currentTarget) closePalette();
        },
      },
      el('div', { class: 'palette', role: 'dialog', 'aria-label': 'Search any action' }, input, listBox),
    ),
  );
  input.focus();
  input.setSelectionRange(m.q.length, m.q.length);
  const on = listBox.querySelector('.on');
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
}
