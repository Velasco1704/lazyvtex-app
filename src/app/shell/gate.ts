import { bridge } from '../../platform/desktop.js';
import { logo } from '../../ui/brand.js';
import type { Child } from '../../ui/dom.js';
import { el } from '../../ui/dom.js';
import { boot } from '../boot.js';
import { render } from '../scheduler.js';
import type { Gate } from '../state.js';
import { S } from '../state.js';

export function gateView(): HTMLDivElement {
  const g: Gate = S.gate || { kind: 'loading', text: 'Starting…' };
  const perms = el(
    'div',
    { class: 'card perm' },
    el('div', { class: 'caps' }, 'What it asks for'),
    el(
      'div',
      { class: 'g' },
      el('b', { class: 'amber' }, 'Full access'),
      el(
        'span',
        {},
        'runs ',
        el('code', { class: 'white' }, 'vtex'),
        ' and reads ',
        el('code', { class: 'white' }, '~/.vtex/session'),
        ' and your manifest.json files',
      ),
      el('b', { class: 'white' }, 'Notifications'),
      el('span', {}, 'when a long command finishes or a login is about to expire'),
      el('b', { class: 'white' }, 'Menu bar'),
      el('span', {}, 'see what is linking and stop it without opening the window'),
      el('b', { class: 'white' }, 'Shortcut'),
      el('span', {}, 'Alt+Shift+V shows the window from anywhere'),
    ),
  );
  const box = (...kids: Child[]): HTMLDivElement =>
    el('div', { class: 'gate' }, logo(72), el('h1', {}, 'LazyVtex'), kids);
  if (g.kind === 'loading')
    return box(el('p', { class: 'row', style: 'justify-content:center' }, el('span', { class: 'spin' }), g.text));
  if (g.kind === 'error')
    return box(
      el('p', { class: 'red' }, 'LazyVtex could not start: ' + g.text),
      el(
        'p',
        { style: 'margin-top:16px' },
        el('button', { class: 'btn primary big', onclick: () => boot() }, 'Try again'),
      ),
    );
  if (g.kind === 'install')
    return box(
      el(
        'p',
        {},
        'Runs the VTEX CLI on your computer, so it only works as a desktop app. Install it from the Claude desktop app.',
      ),
      g.state === 'available'
        ? el(
            'p',
            { style: 'margin-top:20px' },
            el(
              'button',
              {
                class: 'btn primary big',
                onclick: () => {
                  const install = bridge().install;
                  if (!install) return;
                  return install.request().then(
                    (r) => {
                      if (r === 'installed') {
                        S.gate = { kind: 'install', state: 'installed' };
                        render();
                      }
                    },
                    () => {},
                  );
                },
              },
              'Install as app',
            ),
          )
        : el(
            'p',
            { class: 'small amber', style: 'margin-top:16px' },
            g.state === 'installed'
              ? 'It is installed. Open LazyVtex from your apps.'
              : 'Open this page in the Claude desktop app to install it.',
          ),
      perms,
      el(
        'p',
        { class: 'small mute', style: 'margin-top:14px' },
        'Requires the VTEX CLI (',
        el('code', { class: 'soft' }, 'vtex'),
        ') in your PATH',
      ),
    );
  const ask = async (): Promise<void> => {
    const permissions = bridge().permissions;
    const st = await permissions.request(['full-access', 'notifications', 'menu-bar', 'shortcuts']).catch(() => null);
    const full = st
      ? (st['full-access'] ?? 'denied')
      : await permissions.state('full-access').catch((): 'unavailable' => 'unavailable');
    if (full === 'granted') return boot();
    S.gate = { kind: 'permission', state: full };
    render();
  };
  return box(
    el(
      'p',
      {},
      g.state === 'denied'
        ? 'LazyVtex cannot run commands because access was not allowed. You can turn it on in the permissions of this app.'
        : g.state === 'unavailable'
          ? 'Full access is not available in this window right now. It can only be allowed on an app of your own organization; if you just signed in, try again in a moment.'
          : 'To work, LazyVtex needs to run the VTEX CLI and read your VTEX session files on this computer.',
    ),
    el(
      'p',
      { style: 'margin-top:20px' },
      g.state === 'denied'
        ? el(
            'button',
            {
              class: 'btn primary big',
              onclick: () =>
                bridge()
                  .permissions.manage()
                  .then(ask, () => {}),
            },
            'Open permissions',
          )
        : el(
            'button',
            { class: 'btn primary big', onclick: ask },
            g.state === 'unavailable' ? 'Try again' : 'Allow and start',
          ),
    ),
    perms,
  );
}
