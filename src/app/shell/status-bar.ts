import { copyToken, tile, tokenLeft, tokenOf } from '../../features/environments/index.js';
import { desktop } from '../../platform/desktop.js';
import { tildify } from '../../shared/path.js';
import { plural } from '../../shared/text.js';
import type { Attrs, Child } from '../../ui/dom.js';
import { el } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { kindTag } from '../../ui/widgets.js';
import { railed, setDock, toggleSide } from '../layout.js';
import { schedule } from '../scheduler.js';
import { agentState, currentKind, linkCount, runningJobs } from '../selectors.js';
import type { Env } from '../state.js';
import { S, rt, tx } from '../state.js';

export function statusView(env: Env | null): Child[] {
  if (!env) return [];
  const r = rt(env),
    s = r.session,
    tok = tokenOf(env),
    cls = { valid: 'green', expiring: 'amber', expired: 'red', unknown: 'mute' }[tok.state];
  const links = linkCount(env),
    busy = runningJobs(env).length - links,
    terms = tx(env).sessions.filter((x) => !x.exited).length,
    agent = agentState(env),
    left = tokenLeft(env);
  const item = (attrs: Attrs, ...kids: Child[]): HTMLButtonElement =>
    el('button', Object.assign({ class: 'sti' }, attrs), ...kids);
  return [
    item(
      {
        class: 'sti senv',
        title: env.name + (env.folder ? ' · ' + tildify(env.folder, S.home) : ''),
        onclick: () => {
          if (railed()) toggleSide();
        },
      },
      tile(env, 'xs'),
      el('span', { class: 'ell' }, env.name),
    ),
    s.account
      ? item(
          {
            title: 'Account and workspace in use',
            onclick: () => {
              S.tab = 'workspace';
              schedule();
            },
          },
          ic('branch', 11),
          el('span', { class: 'mono ell' }, s.account + ' › ' + (s.workspace || '—')),
          kindTag(currentKind(env)),
        )
      : item(
          {
            class: 'sti amber',
            title: 'This environment is not logged in',
            onclick: () => {
              S.tab = 'workspace';
              schedule();
            },
          },
          el('span', { class: 'dot amber' }),
          'Log in',
        ),
    s.account
      ? item(
          { title: 'Login ' + tok.text + ' · click to copy the token', onclick: () => copyToken(env) },
          el(
            'span',
            { class: 'meter ' + cls },
            el('i', { style: 'width:' + Math.round((left == null ? 0 : left) * 100) + '%' }),
          ),
          el('span', { class: cls }, tok.text.replace(/^valid /, '')),
        )
      : null,
    el('span', { class: 'grow' }),
    links
      ? item(
          { title: plural(links, 'app') + ' linking', onclick: () => setDock('output') },
          el('span', { class: 'dot green pulse' }),
          links + ' linking',
        )
      : null,
    busy > 0
      ? item(
          { title: plural(busy, 'command') + ' running', onclick: () => setDock('output') },
          el('span', { class: 'spin' }),
          plural(busy, 'command'),
        )
      : null,
    agent
      ? item(
          { class: 'sti ' + (agent === 'needs' ? 'amber' : 'accent'), onclick: () => setDock('terminal') },
          agent === 'needs' ? el('span', { class: 'dot amber glow' }) : el('span', { class: 'ring' }),
          agent === 'needs' ? 'Claude needs you' : 'Claude is working',
        )
      : null,
    el('span', { class: 'stsep', 'aria-hidden': 'true' }),
    item(
      { title: plural(terms, 'terminal') + ' open in ' + env.name, onclick: () => setDock('terminal') },
      ic('term', 12),
      String(terms),
    ),
    item(
      {
        title: S.vtexError || 'VTEX CLI: ' + (S.vtex || 'vtex'),
        onclick: () => {
          S.tab = 'tools';
          schedule();
        },
      },
      el('span', { class: 'dot ' + (S.vtexError ? 'red' : S.vtex ? 'green' : '') }),
      'vtex',
    ),
    el('span', { class: 'sti', title: 'Terminal engine' }, desktop && desktop.native ? 'Ghostty' : 'xterm.js'),
  ];
}
