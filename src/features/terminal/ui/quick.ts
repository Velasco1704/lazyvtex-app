import { runningCount } from '../../../app/selectors.js';
import type { Env } from '../../../app/state.js';
import { MAX_PROCS, S, tx } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import { $, el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { nativeSync, nativeTerm, watchNative } from '../native.js';
import { canTerminal, makeSession, restartQuick, toggleQuick } from '../sessions.js';
import { fitSession, part } from './terminal.js';

export function quickView(env: Env | null): void {
  const root = $('#quick-root');
  if (!root) return;
  const x = env ? tx(env) : null;
  if (S.quickOpen && x && env && !x.quick && canTerminal() && runningCount() < MAX_PROCS) {
    x.quick = makeSession(env, 'shell', {});
    x.quick.quick = true;
  }
  const s = S.quickOpen && x ? x.quick : null;
  if (!s || !env) {
    if (root.childNodes.length) root.replaceChildren();
    return;
  }
  let panel = root.querySelector('.qterm');
  if (!panel) {
    panel = el(
      'div',
      { class: 'qterm', role: 'dialog', 'aria-label': 'Quick terminal' },
      el('div', { class: 'qhead' }),
      el('div', { class: 'qbody' }),
    );
    root.replaceChildren(panel);
  }
  const key = S.platform === 'darwin' ? '⌘T' : 'Ctrl T',
    again = S.platform === 'darwin' ? '⇧⌘T' : 'Ctrl Shift T';
  fill(
    part('.qhead', panel),
    el('span', { class: 'mute', style: 'display:inline-flex' }, ic('term', 13)),
    el('span', { class: 'white nowrap' }, 'Quick terminal'),
    el('span', { class: 'mono mute ell grow', title: s.cwd }, tildify(s.cwd, S.home)),
    el('span', { class: 'tiny mute nowrap' }, env.name),
    el('kbd', {}, key),
    el(
      'button',
      {
        class: 'iconbtn xs',
        'aria-label': 'Restart the quick terminal',
        'data-tip': 'Restart it with a new shell here (' + again + ')',
        onclick: () => restartQuick(),
      },
      ic('refresh', 12),
    ),
    el(
      'button',
      {
        class: 'iconbtn xs',
        'aria-label': 'Hide the quick terminal',
        'data-tip': 'Hide (' + key + '). It keeps running',
        onclick: () => toggleQuick(false),
      },
      ic('close', 12),
    ),
  );
  const body = part('.qbody', panel);
  let fresh = false;
  if (body.firstChild !== s.host) {
    body.replaceChildren(s.host);
    fresh = true;
  }
  if (!s.opened && s.host.isConnected) {
    s.t.open(s.host);
    s.opened = true;
    fresh = true;
  }
  if (fresh || !s.started) fitSession(s);
  if (s.opened && !s.started && !s.exited) {
    s.started = true;
    s.t.start();
  }
  if (nativeTerm()) {
    watchNative();
    nativeSync(450);
  }
}
