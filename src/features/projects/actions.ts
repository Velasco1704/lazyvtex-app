import { APPS, F, act } from '../../app/actions.js';
import { reveal } from '../../app/reveal.js';
import { linkJob } from '../../app/selectors.js';
import type { Action, Env, EnvRef, Project } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { tildify } from '../../shared/path.js';
import { copyText } from '../../ui/clipboard.js';
import { startJob } from '../output/index.js';

export const listAppsAction = (env: EnvRef): Action =>
  act('List the apps of ' + (rt(env).session.workspace || 'this workspace'), () => ['ls'], {
    short: 'vtex ls',
    icon: 'apps',
    show: true,
  });
export function projectActions(env: EnvRef, p: Project): Action[] {
  const ws = rt(env).session.workspace || '?',
    base = { cwd: p.dir };
  return [
    listAppsAction(env),
    act('Link with options…', (v) => ['link', v], {
      ...base,
      short: 'Link options…',
      icon: 'link',
      kind: 'link',
      key: p.dir,
      tagName: p.name,
      refresh: APPS,
      fields: [
        F.check('Clean builder cache', '--clean'),
        F.check('Allow TypeScript errors', '--unsafe'),
        F.check('Set up typings first', '--setup'),
        F.check('Do not watch for changes', '--no-watch'),
      ],
    }),
    act('Install ' + p.name + ' in ' + ws, () => ['install'], {
      ...base,
      short: 'Install in ' + ws,
      icon: 'pull',
      refresh: APPS,
      runLabel: 'Yes, install it',
      confirm:
        'Installs ' +
        p.id +
        '@' +
        p.version +
        ' in the workspace ' +
        ws +
        ' of ' +
        (rt(env).session.account || 'this account') +
        '. That version has to be published already; your local code is not sent.',
    }),
    act('Set up typings and tooling…', (v) => ['setup', v], {
      ...base,
      short: 'Setup…',
      icon: 'toolbox',
      fields: [
        F.choice('Scope', [
          ['default', ''],
          ['all', '--all'],
          ['typings', '--typings'],
          ['tooling', '--tooling'],
          ['tsconfig', '--tsconfig'],
        ]),
        F.check('Ignore linked apps', '--ignore-linked'),
      ],
    }),
    act('Unlink this app', () => ['unlink'], {
      ...base,
      short: 'Unlink',
      icon: 'unlink',
      danger: true,
      refresh: APPS,
    }),
    act('Copy ' + p.id + '@' + p.version, null, {
      short: 'Copy id@version',
      icon: 'copy',
      tip: 'Copies ' + p.id + '@' + p.version,
      preview: 'copy to clipboard',
      effect: () => copyText(p.id + '@' + p.version),
    }),
    act('Show the folder', null, {
      short: 'Show folder',
      icon: 'folderopen',
      tip: 'Opens ' + tildify(p.dir, S.home),
      preview: tildify(p.dir, S.home),
      effect: () => reveal(p.dir, true),
    }),
  ];
}
export function linkProject(env: Env, p: Project, clean?: boolean): void {
  if (linkJob(env, p)) return;
  startJob(env, {
    args: clean ? ['link', '--clean'] : ['link'],
    cwd: p.dir,
    kind: 'link',
    key: p.dir,
    tagName: p.name,
    refresh: APPS,
  });
}
