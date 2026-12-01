import { APPS, F, PROMPT_NOTE, WS, act } from '../../app/actions.js';
import { saveConfig } from '../../app/config.js';
import { schedule } from '../../app/scheduler.js';
import type { Action, EnvRef } from '../../app/state.js';
import { S, curEnv, rt } from '../../app/state.js';
import { findVtex } from '../../platform/shell-env.js';
import { tildify } from '../../shared/path.js';
import { storeUrl } from '../../shared/vtex.js';
import { refreshAll } from '../environments/index.js';
import type { ToolGroup } from './types.js';

export function toolGroups(env: EnvRef): ToolGroup[] {
  const s = rt(env).session,
    account = s.account || '',
    ws = s.workspace || 'master';
  const url = account ? storeUrl(ws, account) : null;
  return [
    [
      'Dependencies',
      'See and update what this workspace depends on.',
      [
        act('List', () => ['deps', 'list']),
        act('Compare with master', () => ['deps', 'diff']),
        act('Update one…', (v) => ['deps', 'update', v[0]], {
          fields: [F.text('App', 'vendor.app@1.x')],
          refresh: APPS,
        }),
        act('Update all…', () => ['deps', 'update'], {
          warn: 'Updates every dependency of workspace ' + ws + '.',
          refresh: APPS,
        }),
      ],
    ],
    [
      'Edition',
      'The edition app this account runs on.',
      [
        act('Show', () => ['edition', 'get']),
        act('Change…', (v) => ['edition', 'set', v[0]], {
          fields: [F.text('Edition', 'vtex.edition-store@5.x')],
          warn: 'Changes the Edition App of account ' + account + '.',
          refresh: APPS,
        }),
      ],
    ],
    [
      'A/B testing',
      'Split traffic between two workspaces.',
      [
        act('Status', () => ['workspace', 'abtest', 'status']),
        act('Start…', () => ['workspace', 'abtest', 'start'], {
          warn:
            'Starts an A/B test with workspace ' +
            ws +
            '. The CLI asks for the test settings: answer in the Output panel.',
          refresh: WS,
        }),
        act('Finish…', () => ['workspace', 'abtest', 'finish'], {
          warn: 'Finishes the A/B test of workspace ' + ws + '. ' + PROMPT_NOTE,
          refresh: WS,
        }),
      ],
    ],
    [
      'Logs',
      'Live logs from the apps in this account.',
      [
        act('All apps', () => ['logs', '--all']),
        act('One app…', (v) => ['logs', v[0], v[1]], {
          fields: [F.text('App', 'app name'), F.check('Show previous logs', '--past')],
        }),
      ],
    ],
    [
      'Browse',
      'Open this workspace in your browser.',
      [
        url ? act('Store', null, { href: url }) : null,
        url ? act('Admin', null, { href: url + '/admin' }) : null,
        act('A path…', (v) => ['browse', v[0]], { fields: [F.text('Path', 'admin/apps')] }),
      ].filter((a): a is Action => Boolean(a)),
    ],
    [
      'CLI plugins',
      'Add commands to the VTEX CLI.',
      [
        act('List', () => ['plugins', 'list']),
        act('Install…', (v) => ['plugins', 'install', v[0]], { fields: [F.text('Plugin', 'plugin name')] }),
        act('Uninstall…', (v) => ['plugins', 'uninstall', v[0]], { fields: [F.text('Plugin', 'plugin name')] }),
        act('Update', () => ['plugins', 'update']),
      ],
    ],
    [
      'VTEX CLI',
      'The vtex program itself: ' + (S.vtexError ? 'not found' : tildify(S.vtex || 'vtex', S.home)),
      [
        act('Version', () => ['--version']),
        act('Who am I', () => ['whoami']),
        act('Update', () => ['autoupdate']),
        act('CLI path…', null, {
          fields: [F.text('Path or name of the vtex program', 'vtex', true, S.config.bin || 'vtex')],
          note: 'Use the full path if LazyVtex cannot find it.',
          submit: async (v) => {
            S.config.bin = v[0] || 'vtex';
            saveConfig();
            await findVtex();
            schedule();
            const cur = curEnv();
            if (!S.vtexError && cur) refreshAll(cur);
          },
        }),
      ],
    ],
  ];
}
