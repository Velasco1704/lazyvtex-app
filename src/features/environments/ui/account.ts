import { ALL, F, act, runAction } from '../../../app/actions.js';
import { openMenu } from '../../../app/menu.js';
import type { Action, Env, MenuItem } from '../../../app/state.js';
import { nowSec, rt } from '../../../app/state.js';
import { tokenStatus } from '../../../shared/token.js';
import { el } from '../../../ui/dom.js';
import { startJob } from '../../output/index.js';
import { copyToken } from './token.js';

type MenuEvent = Parameters<typeof openMenu>[0];
export function accountActions(env: Env): Action[] {
  const s = rt(env).session,
    list: Action[] = [];
  if (s.account)
    list.push(
      act('Log in again to ' + s.account, () => ['login', s.account], {
        note: 'Opens the browser to renew the login.',
        refresh: ALL,
      }),
    );
  list.push(
    act('Log in to another account…', (v) => ['login', v[0], v[1] ? ['-w', v[1]] : []], {
      fields: [F.text('Account', 'account name'), F.text('Workspace', 'optional', false)],
      note: 'Opens the browser to authenticate.',
      refresh: ALL,
    }),
  );
  list.push(act('Who am I', () => ['whoami']));
  if (s.account) {
    list.push(act('Copy token', null, { preview: 'vtex local token', effect: () => copyToken(env) }));
    list.push(
      act('Log out…', () => ['logout'], { warn: 'Logs out of ' + s.account + ' in this environment.', refresh: ALL }),
    );
  }
  return list;
}
export function openAccountMenu(ev: MenuEvent, env: Env): void {
  const r = rt(env),
    s = r.session,
    items: MenuItem[] = [];
  if (r.accounts.length) items.push({ cap: 'Saved logins' });
  for (const a of r.accounts) {
    const st = tokenStatus(a.expiresAt, nowSec()),
      current = a.name === s.account;
    items.push({
      label: a.name,
      pre: el('span', { class: 'dot ' + (current ? 'green' : ''), style: current ? '' : 'background:transparent' }),
      right: el(
        'span',
        { class: 'tiny ' + { valid: 'green', expiring: 'amber', expired: 'red', unknown: 'mute' }[st.state] },
        st.text,
      ),
      onclick: () => {
        if (!current) startJob(env, { args: ['switch', a.name], refresh: ALL });
      },
    });
  }
  if (r.accounts.length) items.push({ sep: true });
  for (const a of accountActions(env)) items.push({ label: a.label, red: !!a.warn, onclick: () => runAction(env, a) });
  openMenu(ev, items);
}
