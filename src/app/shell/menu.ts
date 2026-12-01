import { renderWsMenu } from '../../features/workspace/index.js';
import { el, entering } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { closeMenu } from '../menu.js';
import type { MenuItem, MenuState, WorkspaceMenuState } from '../state.js';
import { S } from '../state.js';
import { required } from './required.js';

const isWsMenu = (m: MenuState): m is WorkspaceMenuState => 'ws' in m && !!m.ws;
const isItem = (it: MenuItem | null | false | undefined): it is MenuItem => !!it;
export function renderMenu(): void {
  const root = required('#menu-root');
  entering(root, () => drawMenu(root));
}
function drawMenu(root: HTMLElement): void {
  if (!S.menu) {
    root.replaceChildren();
    return;
  }
  if (isWsMenu(S.menu)) return renderWsMenu(root);
  const menu = el(
    'div',
    {
      class: 'menu',
      role: 'menu',
      style: {
        left: Math.max(8, Math.min(S.menu.x, window.innerWidth - 348)) + 'px',
        top: Math.min(S.menu.y, window.innerHeight - 120) + 'px',
      },
      onclick: (e) => e.stopPropagation(),
    },
    S.menu.items.filter(isItem).map((it) =>
      it.sep
        ? el('div', { class: 'sep' })
        : it.cap
          ? el('div', { class: 'cap' }, it.cap)
          : it.href
            ? el(
                'a',
                {
                  class: 'mi',
                  role: 'menuitem',
                  href: it.href,
                  target: '_blank',
                  rel: 'noopener',
                  onclick: () => closeMenu(),
                },
                it.pre || null,
                el('span', { class: 'grow ell' }, it.label),
                ic('ext', 12),
              )
            : el(
                'button',
                {
                  class: 'mi' + (it.red ? ' red' : '') + (it.on ? ' on' : '') + (it.mono ? ' mono' : ''),
                  role: it.on != null ? 'menuitemradio' : 'menuitem',
                  'aria-checked': it.on != null ? (it.on ? 'true' : 'false') : null,
                  onclick: () => {
                    closeMenu();
                    if (it.onclick) it.onclick();
                  },
                },
                it.pre || null,
                el('span', { class: 'grow ell' }, it.label),
                it.right || null,
              ),
    ),
  );
  const first0 = menu.querySelector<HTMLElement>('.mi.on') || menu.querySelector<HTMLElement>('button, a');
  root.replaceChildren(menu);
  if (first0) first0.focus();
}
