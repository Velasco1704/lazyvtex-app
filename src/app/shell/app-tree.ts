import { selectEnv } from '../../features/environments/index.js';
import { gitInfo } from '../../features/git/index.js';
import { openFolderBrowser } from '../../features/projects/index.js';
import { histOf, histStale, resumeConversation, sessionTitle } from '../../features/terminal/index.js';
import { baseName, tildify } from '../../shared/path.js';
import { ago } from '../../shared/time.js';
import { asTwig, branchAttrs } from '../../ui/branch.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { setDock } from '../layout.js';
import { schedule } from '../scheduler.js';
import { groupFolders, pickedProject, runningJobs } from '../selectors.js';
import type { Env, HistoryItem, Job, Project, TerminalSession } from '../state.js';
import { S, curEnv, rt, tx } from '../state.js';

const TREE_TRUNK = 15,
  KIDS_TRUNK = 11,
  HIST_TRUNK = 13;
function histNode(env: Env, dir: string, p: Project | null, label: string, at?: string): HTMLDivElement {
  const r = rt(env),
    open = !!(r.histOpen && r.histOpen[dir]),
    h = histOf(dir);
  const live = new Set(
    tx(env)
      .sessions.map((v) => v.claudeId)
      .filter(Boolean),
  );
  const items: HistoryItem[] | null = h && h.items ? h.items.filter((i) => !live.has(i.id)) : null,
    more = (r.histMore && r.histMore[dir]) || 6;
  const where = p ? p.name : at ? tildify(at, S.home) : 'the whole folder of ' + env.name;
  return el(
    'div',
    { class: 'hist' },
    el(
      'button',
      {
        class: 'snode hhead',
        'data-anchor': '',
        'aria-expanded': open ? 'true' : 'false',
        title: 'Past Claude Code conversations in ' + where,
        onclick: () => {
          (r.histOpen ||= {})[dir] = !open;
          if (!open) histStale(dir);
          schedule();
        },
      },
      el('span', { class: 'mute', style: 'display:inline-flex' }, ic(open ? 'chev' : 'right', 11)),
      el('span', { class: 'mute', style: 'display:inline-flex' }, ic('history', 12)),
      el('span', { class: 'grow ell' }, label),
      items && items.length ? el('span', { class: 'tiny mute' }, items.length) : null,
    ),
    open
      ? el(
          'div',
          {
            class: 'hlist branch',
            role: 'group',
            'aria-label': 'History of ' + where,
            ...branchAttrs('hist:' + dir, HIST_TRUNK),
          },
          items == null
            ? asTwig(
                el('span', { class: 'snode mute' }, el('span', { class: 'spin' }), 'Reading conversations…'),
                'reading',
              )
            : !items.length
              ? asTwig(el('span', { class: 'snode mute' }, 'No past conversations'), 'none')
              : [
                  items.slice(0, more).map((i) =>
                    asTwig(
                      el(
                        'button',
                        {
                          class: 'snode hitem',
                          title:
                            i.title + '\n' + new Date(i.at).toLocaleString() + '\nOpens it again with claude --resume',
                          onclick: () => {
                            if (env !== curEnv()) selectEnv(env);
                            resumeConversation(env, p, i, at);
                          },
                        },
                        el('span', { class: 'grow ell' }, i.title),
                        el('span', { class: 'tiny mute nowrap' }, ago(i.at)),
                      ),
                      'c:' + i.id,
                    ),
                  ),
                  items.length > more
                    ? asTwig(
                        el(
                          'button',
                          {
                            class: 'snode mute hmore',
                            onclick: () => {
                              (r.histMore ||= {})[dir] = more + 10;
                              schedule();
                            },
                          },
                          'Show ' + Math.min(10, items.length - more) + ' more',
                        ),
                        'more',
                      )
                    : null,
                ],
        )
      : el('div', { 'data-shut': 'hist:' + dir }),
  );
}
function sessionNode(env: Env, s: TerminalSession): HTMLButtonElement {
  const x = tx(env),
    on = x.active === s.id,
    tone = s.exited ? 'ended' : s.state,
    title: string = sessionTitle(s);
  const mark =
    tone === 'needs'
      ? el('span', { class: 'dot amber glow' })
      : tone === 'working'
        ? el('span', { class: 'ring' })
        : el('span', { class: 'dot' + (s.exited ? '' : ' green') });
  return el(
    'button',
    {
      class: 'snode' + (on ? ' on' : ''),
      title:
        (title ? title + '\n' : '') + (s.kind === 'claude' ? 'Claude Code' : 'Shell') + ' in ' + tildify(s.cwd, S.home),
      onclick: () => {
        if (env !== curEnv()) selectEnv(env);
        x.active = s.id;
        setDock('terminal');
      },
    },
    mark,
    el('span', { class: 'mute', style: 'display:inline-flex' }, ic(s.kind === 'claude' ? 'spark' : 'term', 12)),
    el('span', { class: 'grow ell' }, s.kind === 'claude' ? title || 'Claude Code' : 'shell'),
    el(
      'span',
      { class: 'tiny ' + (tone === 'needs' ? 'amber' : tone === 'working' ? 'accent' : 'mute') },
      s.exited ? 'ended' : tone === 'needs' ? 'needs you' : tone === 'working' ? 'working' : '',
    ),
  );
}
function jobNode(env: Env, j: Job): HTMLButtonElement {
  const r = rt(env),
    on = r.activeJob === j.id;
  return el(
    'button',
    {
      class: 'snode' + (on ? ' on' : ''),
      title: j.title,
      onclick: () => {
        r.activeJob = j.id;
        setDock('output');
      },
    },
    j.kind === 'link' ? el('span', { class: 'dot green pulse' }) : el('span', { class: 'spin' }),
    el('span', { class: 'mono ell grow' }, j.kind === 'link' ? 'vtex link' : j.title.replace(/^vtex /, 'vtex ')),
    el('span', { class: 'tiny mute' }, j.kind === 'link' ? 'linking' : 'running'),
  );
}
export function folderNodes(owner: Env, envs: readonly Env[], dir: string): HTMLElement[] {
  return [
    ...envs.flatMap((e) =>
      tx(e)
        .sessions.filter((s) => s.cwd === dir)
        .map((s) => asTwig(sessionNode(e, s), 's:' + s.id)),
    ),
    asTwig(histNode(owner, dir, null, 'History · ' + baseName(dir), dir), 'h:' + dir),
  ];
}
export function appTree(env: Env): HTMLDivElement {
  const r = rt(env),
    list = r.projects || [],
    picked = pickedProject(env),
    x = tx(env),
    jobs = runningJobs(env);
  const dirs = new Set<string | null>(list.map((p) => p.dir)),
    above = new Set(groupFolders(env).map((f) => f.dir)),
    loose = x.sessions.filter((v) => !dirs.has(v.cwd) && !above.has(v.cwd));
  const node = (p: Project): HTMLDivElement => {
    const g = gitInfo(env, p),
      on = p === picked,
      mine = x.sessions.filter((v) => v.cwd === p.dir),
      pj = jobs.filter((j) => j.cwd === p.dir),
      link = pj.some((j) => j.kind === 'link');
    const dirty = g && g.ok && g.changes,
      active = mine.find((v) => v.id === x.active),
      job = active ? undefined : pj.find((j) => j.id === r.activeJob);
    return asTwig(
      el(
        'div',
        { class: 'anodewrap' },
        el(
          'button',
          {
            class: 'anode' + (on ? ' on' : ''),
            'aria-pressed': on ? 'true' : 'false',
            title: tildify(p.dir, S.home),
            onclick: () => {
              if (on) r.noSel = true;
              else {
                r.selProject = p.dir;
                r.noSel = false;
              }
              schedule();
            },
          },
          el(
            'span',
            { class: 'row', style: 'gap:7px', 'data-anchor': '' },
            el('span', { class: 'dot' + (link ? ' green pulse' : dirty ? ' amber' : '') }),
            el('span', { class: 'an grow ell' }, p.name),
            el('span', { class: 'am' }, p.version || ''),
          ),
          g && g.ok
            ? el(
                'span',
                { class: 'row am', style: 'gap:5px;padding-left:14px' },
                ic('branch', 11),
                el('span', { class: 'ell' }, g.branch),
                dirty ? el('span', { class: 'amber' }, '● ' + g.changes) : null,
                g.ahead ? el('span', {}, '↑' + g.ahead) : null,
                g.behind ? el('span', { class: 'amber' }, '↓' + g.behind) : null,
              )
            : null,
        ),
        mine.length || pj.length || on || (r.histOpen && r.histOpen[p.dir])
          ? el(
              'div',
              { class: 'akids branch', ...branchAttrs('kids:' + p.dir, KIDS_TRUNK) },
              pj.map((j) => asTwig(jobNode(env, j), 'j:' + j.id, j === job)),
              mine.map((v) => asTwig(sessionNode(env, v), 's:' + v.id, v === active)),
              asTwig(histNode(env, p.dir, p, 'History'), 'h:' + p.dir),
            )
          : el('div', { 'data-shut': 'kids:' + p.dir }),
      ),
      'a:' + p.dir,
      on,
    );
  };
  if (!env.folder)
    return el(
      'div',
      { class: 'etree branch', ...branchAttrs('apps:' + env.id, TREE_TRUNK) },
      asTwig(
        el(
          'button',
          { class: 'snode', onclick: () => openFolderBrowser(env) },
          ic('folder', 12),
          el('span', { class: 'grow' }, 'Choose the folder of your apps'),
        ),
        'folder',
      ),
    );
  if (!r.projects)
    return el(
      'div',
      { class: 'etree branch', ...branchAttrs('apps:' + env.id, TREE_TRUNK) },
      asTwig(el('span', { class: 'snode mute' }, el('span', { class: 'spin' }), 'Looking for apps…'), 'looking'),
    );
  return el(
    'div',
    {
      class: 'etree branch',
      role: 'group',
      'aria-label': 'Apps of ' + env.name,
      ...branchAttrs('apps:' + env.id, TREE_TRUNK),
    },
    el(
      'div',
      { class: 'akids twigs' },
      jobs.filter((j) => !dirs.has(j.cwd)).map((j) => asTwig(jobNode(env, j), 'j:' + j.id)),
      loose.map((v) => asTwig(sessionNode(env, v), 's:' + v.id, !picked && v.id === x.active)),
      asTwig(histNode(env, env.folder, null, 'History · whole folder'), 'h:' + env.folder),
    ),
    list.length ? list.map(node) : asTwig(el('span', { class: 'snode mute' }, 'No apps in this folder'), 'none'),
  );
}
