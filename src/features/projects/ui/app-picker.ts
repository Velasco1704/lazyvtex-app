import { openMenu } from '../../../app/menu.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, Project } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { baseName } from '../../../shared/path.js';
import { plural } from '../../../shared/text.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';

export function appPicker(env: Env, p: Project, meta?: ((x: Project) => Child) | null): HTMLButtonElement {
  const r = rt(env),
    list = r.projects || [],
    pick = (x: Project): void => {
      r.selProject = x.dir;
      r.noSel = false;
      schedule();
    };
  const open = (ev: MouseEvent): void =>
    openMenu(ev, [
      { cap: plural(list.length, 'app') + (env.folder ? ' in ' + baseName(env.folder) : '') },
      ...list.map((x) => ({
        label: x.name,
        on: x === p,
        mono: true,
        pre: el('span', { class: 'mcheck' }, x === p ? ic('check', 13) : null),
        right: meta ? meta(x) : null,
        onclick: () => pick(x),
      })),
    ]);
  return el(
    'button',
    {
      class: 'apppick',
      'aria-haspopup': 'menu',
      'aria-label': 'App: ' + p.name + '. Choose another app',
      disabled: list.length < 2,
      onclick: open,
    },
    el('span', { class: 'aptile' }, ic('apps', 13)),
    el('span', { class: 'apcap' }, 'App'),
    el('span', { class: 'apn' }, p.name),
    meta ? el('span', { class: 'apmeta' }, meta(p)) : null,
    list.length > 1 ? el('span', { class: 'apchev' }, ic('chev', 13)) : null,
  );
}
