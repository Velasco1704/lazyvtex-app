import { openFile } from '../../../app/providers.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, EnvRef, GitFileChange, GitFileKind, GitRepoStatus, Project } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { plural } from '../../../shared/text.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { folderTint } from '../domain/file-types.js';
import { KIND_RANK, TREE_MAX, ancestors, compact, fileTree, treeKids } from '../domain/tree.js';
import type { TreeNode } from '../types.js';
import { fileBadge, fileIcon } from './labels.js';

function treeState(env: EnvRef, st: GitRepoStatus, changed: ReadonlyMap<string, GitFileChange>): Set<string> {
  const r = rt(env),
    all = (r.gitTree ||= {});
  return (all[st.root] ||= new Set(
    [...changed.values()].filter((f) => f.kind !== 'deleted').flatMap((f) => ancestors(f.path)),
  ));
}
export function treeView(
  env: Env,
  p: Pick<Project, 'name'>,
  st: GitRepoStatus,
  files: readonly string[],
  changed: ReadonlyMap<string, GitFileChange>,
): HTMLDivElement {
  const open = treeState(env, st, changed),
    root = fileTree(files),
    rows: HTMLButtonElement[] = [];
  const dirty = new Map<string, GitFileKind>();
  for (const f of changed.values())
    for (const a of ancestors(f.path)) {
      const prev = dirty.get(a);
      if ((KIND_RANK[f.kind] || 0) > ((prev && KIND_RANK[prev]) || 0)) dirty.set(a, f.kind);
    }
  const toggle = (path: string): void => {
    if (open.has(path)) open.delete(path);
    else open.add(path);
    schedule();
  };
  const walk = (node: TreeNode, depth: number): void => {
    const kids = treeKids(node);
    for (const d of kids.dirs) {
      if (rows.length >= TREE_MAX) return;
      const { n, label } = compact(d),
        on = open.has(n.path),
        mark = dirty.get(n.path),
        tint = folderTint(n.name) || folderTint(d.name);
      rows.push(
        el(
          'button',
          {
            class: 'line trow tdir' + (on ? ' open' : ''),
            style: '--d:' + depth,
            'data-fid': 'ft:' + n.path,
            'data-depth': String(depth),
            role: 'treeitem',
            'aria-level': String(depth + 1),
            'aria-expanded': on ? 'true' : 'false',
            title: n.path,
            onclick: () => toggle(n.path),
          },
          el('span', { class: 'tchev' }, ic('right', 11)),
          el('span', { class: 'tfold', style: tint ? '--c:' + tint : null }, ic(on ? 'folderopen' : 'folder', 15)),
          el(
            'span',
            { class: 'tname' },
            label.map((s, i) => [i ? el('span', { class: 'tsep' }, '/') : null, s]),
          ),
          mark ? el('span', { class: 'tdot k' + mark, title: 'Has changes' }) : null,
          el('span', { class: 'tcount' }, n.count.toLocaleString('en-US')),
        ),
      );
      if (on) walk(n, depth + 1);
    }
    for (const f of kids.files) {
      if (rows.length >= TREE_MAX) return;
      const c = changed.get(f.path);
      if (c && c.kind === 'deleted') continue;
      rows.push(
        el(
          'button',
          {
            class: 'line trow tfile' + (c ? ' k' + c.kind : ''),
            style: '--d:' + depth,
            'data-fid': 'ft:' + f.path,
            'data-depth': String(depth),
            role: 'treeitem',
            'aria-level': String(depth + 1),
            title: f.path,
            onclick: (ev: MouseEvent) => void openFile(env, st.root, f.path, { preview: ev.detail < 2 }),
          },
          el('span', { class: 'tchev' }),
          fileIcon(f.name),
          el('span', { class: 'tname' }, f.name),
          c ? fileBadge(c) : el('span', { class: 'topen' }, 'Open'),
        ),
      );
    }
  };
  walk(root, 0);
  const onkeydown = (ev: KeyboardEvent): void => {
    if (!(ev.currentTarget instanceof HTMLElement)) return;
    const list = [...ev.currentTarget.querySelectorAll<HTMLElement>('.trow')],
      i = list.findIndex((x) => x === document.activeElement);
    if (i < 0) return;
    const row = list[i];
    if (!row) return;
    const isDir = row.classList.contains('tdir'),
      path = (row.dataset.fid ?? '').slice(3),
      go = (j: number): void => {
        const to = list[j];
        if (to) {
          ev.preventDefault();
          to.focus();
          to.scrollIntoView({ block: 'nearest' });
        }
      };
    if (ev.key === 'ArrowDown') go(i + 1);
    else if (ev.key === 'ArrowUp') go(i - 1);
    else if (ev.key === 'Home') go(0);
    else if (ev.key === 'End') go(list.length - 1);
    else if (ev.key === 'ArrowRight' && isDir) {
      ev.preventDefault();
      if (!open.has(path)) toggle(path);
      else go(i + 1);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      if (isDir && open.has(path)) return toggle(path);
      const depth = Number(row.dataset.depth);
      for (let j = i - 1; j >= 0; j--) if (Number(list[j]?.dataset.depth) < depth) return go(j);
    }
  };
  const changes = [...changed.values()].filter((f) => f.kind !== 'deleted');
  return el(
    'div',
    { class: 'box ftree' },
    el(
      'div',
      { class: 'ftop' },
      el('span', { class: 'tfold', style: '--c:#c7eeff' }, ic('folderopen', 14)),
      el('span', { class: 'white b ell' }, p.name),
      el(
        'span',
        { class: 'tiny mute nowrap' },
        plural(files.length, 'file') + (changes.length ? ' · ' + plural(changes.length, 'change') : ''),
      ),
      el('span', { class: 'grow' }),
      changes.length
        ? el(
            'button',
            {
              class: 'btn sm',
              'data-tip': 'Open every folder with a changed file',
              onclick: () => {
                for (const f of changes) for (const a of ancestors(f.path)) open.add(a);
                schedule();
              },
            },
            'Show changes',
          )
        : null,
      el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'Collapse all folders',
          'data-tip': 'Collapse all folders',
          disabled: !open.size,
          onclick: () => {
            open.clear();
            schedule();
          },
        },
        ic('collapse', 15),
      ),
    ),
    el('div', { class: 'tlist', role: 'tree', 'aria-label': 'Files of ' + p.name, onkeydown }, rows),
    rows.length >= TREE_MAX
      ? el(
          'div',
          { class: 'wcap' },
          'Showing the first ' + TREE_MAX.toLocaleString('en-US') + ' rows · collapse some folders or search',
        )
      : null,
  );
}
