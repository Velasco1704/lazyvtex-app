import { accountActions, refreshAll, tokenOf } from '../../features/environments/index.js';
import { startJob } from '../../features/output/index.js';
import { toolGroups } from '../../features/tools/index.js';
import { findVtex, resolveShellEnv } from '../../platform/shell-env.js';
import { el } from '../../ui/dom.js';
import { ALL, runAction } from '../actions.js';
import { schedule } from '../scheduler.js';
import { currentKind } from '../selectors.js';
import type { Env } from '../state.js';
import { S, rt } from '../state.js';

export function bannersView(env: Env): HTMLDivElement[] {
  const s = rt(env).session,
    tok = tokenOf(env),
    out: HTMLDivElement[] = [];
  const login = () => startJob(env, { args: ['login', ...(s.account ? [s.account] : [])], refresh: ALL });
  if (S.vtexError) {
    out.push(
      el(
        'div',
        { class: 'banner warn', role: 'status' },
        el('span', { class: 'grow' }, S.vtexError + ' Install it (yarn global add vtex) or tell LazyVtex where it is.'),
        el(
          'button',
          {
            class: 'btn sm solid',
            onclick: () => {
              const a = toolGroups(env)[6]?.[2][3];
              if (a) runAction(env, a);
            },
          },
          'Set the CLI path…',
        ),
        el(
          'button',
          {
            class: 'btn sm',
            onclick: async () => {
              await resolveShellEnv();
              await findVtex();
              schedule();
              if (!S.vtexError) refreshAll(env);
            },
          },
          'Try again',
        ),
      ),
    );
  } else if (!s.account) {
    out.push(
      el(
        'div',
        { class: 'banner warn', role: 'status' },
        el('span', { class: 'grow' }, 'This environment is not logged in to any account.'),
        el(
          'button',
          {
            class: 'btn sm solid',
            onclick: () => {
              const a = accountActions(env).find((x) => x.label.startsWith('Log in to another'));
              if (a) runAction(env, a);
            },
          },
          'Log in…',
        ),
      ),
    );
  } else if (tok.state === 'expired') {
    out.push(
      el(
        'div',
        { class: 'banner warn', role: 'status' },
        el(
          'span',
          { class: 'grow' },
          'Your login to ' + s.account + ' expired, so commands will fail until you log in again.',
        ),
        el('button', { class: 'btn sm solid', onclick: login }, 'Log in again'),
      ),
    );
  }
  if (currentKind(env) === 'live')
    out.push(
      el(
        'div',
        { class: 'banner live', role: 'status' },
        el('span', { class: 'pill' }, 'LIVE'),
        'This environment is on master. Every change shows up in the real ' + (s.account || '') + ' store.',
      ),
    );
  return out;
}
