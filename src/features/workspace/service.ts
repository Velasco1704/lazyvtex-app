import { ALL, F, PROMPT_NOTE, act } from '../../app/actions.js';
import { saveConfig } from '../../app/config.js';
import { schedule } from '../../app/scheduler.js';
import type { Action, EnvRef, Workspace } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { pushLine, scheduleLog } from '../output/index.js';

export function workspaceActions(env: EnvRef, ws: Workspace, current?: boolean): Action[] {
  const account = rt(env).session.account || '',
    name = ws.name,
    master = name === 'master',
    list: Action[] = [];
  if (!current) list.push(act('Use ' + name, () => ['workspace', 'use', name], { refresh: ALL }));
  list.push(act('Check status of ' + name, () => ['workspace', 'status', name]));
  if (!master)
    list.push(act('Compare dependencies of ' + name + ' with master', () => ['deps', 'diff', name, 'master']));
  if (!master && ws.production && current) {
    list.push(
      act('Promote ' + name + ' to master…', (v) => ['workspace', 'promote', '--conflict=' + v[0]], {
        fields: [
          F.choice('On data conflict keep', [
            ['master', 'master'],
            ['mine', 'mine'],
            ['abort', 'abort'],
          ]),
        ],
        warn: 'Promotes ' + name + ' to master: every change goes live for ' + account + '. ' + PROMPT_NOTE,
        refresh: ALL,
      }),
    );
  }
  if (!master) {
    list.push(
      act('Reset ' + name + '…', (v) => ['workspace', 'reset', name, v[0]], {
        fields: [F.check('Recreate as production workspace', '--production')],
        warn: 'Wipes every configuration of ' + name + ', its linked apps included, and recreates it from master.',
        refresh: ALL,
        danger: true,
        autoYes: /Are you sure you want to reset workspace/,
        onDone: (job) => {
          if (job.state === 'done' && !job.lines.some((l) => /was reset/i.test(l.t))) {
            job.state = 'failed';
            pushLine(
              job,
              'err',
              '✗ The CLI ended without confirming the reset, so the workspace was probably not changed.',
            );
            schedule();
            scheduleLog();
          }
        },
      }),
    );
    list.push(
      act('Delete ' + name + '…', (v) => ['workspace', 'delete', name, '--yes', v[0]], {
        fields: [F.check('Delete even if it is the workspace in use', '--force')],
        warn: 'Deletes workspace ' + name + ' from ' + account + ' for good.',
        refresh: ALL,
        danger: true,
      }),
    );
  }
  return list;
}
export const createWorkspaceAction = (): Action =>
  act('Create workspace…', (v) => ['workspace', 'use', v[0], v[1]], {
    fields: [F.text('Name', 'lowercase letters and digits'), F.check('Production workspace', '--production')],
    note: PROMPT_NOTE,
    refresh: ALL,
  });
const favList = (acc: string): string[] => ((S.config.favWs ||= {})[acc] ||= []);
export const isFav = (acc: string | null | undefined, name: string): boolean => !!acc && favList(acc).includes(name);
export function toggleFav(acc: string | null | undefined, name: string): void {
  if (!acc) return;
  const l = favList(acc),
    i = l.indexOf(name);
  if (i >= 0) l.splice(i, 1);
  else l.push(name);
  saveConfig();
}
export function wsMatches(env: EnvRef, query: string | null | undefined): Workspace[] {
  const r = rt(env),
    acc = r.session.account,
    q = String(query || '')
      .trim()
      .toLowerCase();
  const starts = (w: Workspace): number => (q && w.name.toLowerCase().startsWith(q) ? 0 : 1),
    fav = (w: Workspace): number => (isFav(acc, w.name) ? 0 : 1);
  return (r.workspaces || [])
    .filter((w) => !q || w.name.toLowerCase().includes(q))
    .map((w, i): [Workspace, number] => [w, i])
    .sort((a, b) => fav(a[0]) - fav(b[0]) || starts(a[0]) - starts(b[0]) || a[1] - b[1])
    .map((x) => x[0]);
}
