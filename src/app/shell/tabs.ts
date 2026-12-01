import { agentCount, paneAgents } from '../../features/agents/index.js';
import { paneApi } from '../../features/api-client/index.js';
import { editorOf, paneEditor } from '../../features/editor/index.js';
import { gitInfo, paneGit } from '../../features/git/index.js';
import { paneApps } from '../../features/installed-apps/index.js';
import { paneMasterData } from '../../features/master-data/index.js';
import { paneProjects } from '../../features/projects/index.js';
import { paneRelease } from '../../features/release/index.js';
import { paneTools } from '../../features/tools/index.js';
import { paneWorkspace } from '../../features/workspace/index.js';
import type { Child } from '../../ui/dom.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { setTerminal, stacked, termShown } from '../layout.js';
import { schedule } from '../scheduler.js';
import { agentState, selProject } from '../selectors.js';
import type { Env, GitCacheEntry, GitStatus } from '../state.js';
import { S, rt } from '../state.js';

export type TabSpec = readonly [id: string, label: string, n: number | '', icon: string, color: string];
export function changedFiles(hit: GitCacheEntry<GitStatus> | undefined): number | null {
  if (!hit || !hit.done || !hit.val || !hit.val.ok) return null;
  return hit.val.files.length;
}
export function tabList(env: Env): TabSpec[] {
  const r = rt(env);
  const sel = selProject(env),
    sg = sel ? gitInfo(env, sel) : null,
    live = sel && S.tab === 'git' && r.gx ? changedFiles(r.gx.st[sel.dir]) : null;
  return [
    ['projects', 'Projects', r.projects ? r.projects.length : '', 'apps', '#5ed3f3'],
    ['git', 'Git', (live != null ? live : sg && sg.ok ? sg.changes : 0) || '', 'branch', '#f9826c'],
    ['editor', 'Editor', editorOf(env).tabs.length || '', 'pen', '#8fd0ff'],
    ['release', 'Release', '', 'tag', '#4ade9a'],
    ['workspace', 'Workspace', r.workspaces ? r.workspaces.length : '', 'layers', '#c4a3ff'],
    ['apps', 'Installed apps', r.apps ? r.apps.installed.length : '', 'box', '#fbbf24'],
    ['masterdata', 'Master Data', '', 'database', '#7dd3c0'],
    ['api', 'API', '', 'send', '#ff9f6b'],
    ['agents', 'Agents', agentCount() || '', 'bot', '#f5a8d8'],
    ['tools', 'Tools', '', 'toolbox', '#9fb4c7'],
  ];
}
export function tabsView(env: Env): Child[] {
  const tabs = tabList(env);
  const agent = agentState(env),
    termOn = termShown(),
    key = S.platform === 'darwin' ? '⌘J' : 'Ctrl J';
  return [
    el(
      'div',
      { class: 'tabscroll' },
      tabs.map(([id, label, n, icon, color]) =>
        el(
          'button',
          {
            class: 'tab' + (S.tab === id ? ' on' : ''),
            role: 'tab',
            'aria-selected': S.tab === id ? 'true' : 'false',
            'aria-label': label,
            'data-tip': S.tab === id ? null : label,
            style: '--tc:' + color,
            onclick: () => {
              S.tab = id;
              schedule();
            },
          },
          el('span', { class: 'tic' }, ic(icon, 15)),
          el('span', { class: 'tl' }, label),
          n !== '' ? el('span', { class: 'n' }, n) : null,
        ),
      ),
    ),
    stacked() || termOn
      ? null
      : [
          el(
            'button',
            {
              class: 'termtoggle',
              'aria-pressed': 'false',
              'data-tip': 'Show the terminal (' + key + ')',
              onclick: () => setTerminal(true),
            },
            ic('term', 14),
            'Terminal',
            agent === 'needs'
              ? el('span', { class: 'dot amber glow' })
              : agent === 'working'
                ? el('span', { class: 'ring' })
                : null,
          ),
        ],
  ];
}
export const paneView = (env: Env): Child => {
  const panes: Record<string, ((env: Env) => Child) | undefined> = {
    projects: paneProjects,
    git: paneGit,
    editor: paneEditor,
    release: paneRelease,
    workspace: paneWorkspace,
    apps: paneApps,
    masterdata: paneMasterData,
    api: paneApi,
    agents: paneAgents,
    tools: paneTools,
  };
  return (panes[S.tab] || paneProjects)(env);
};
