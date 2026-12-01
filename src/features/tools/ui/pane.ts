import { runAction } from '../../../app/actions.js';
import type { Env } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';
import { extLink } from '../../../ui/widgets.js';
import { toolGroups } from '../actions.js';

export function paneTools(env: Env): HTMLDivElement[] {
  return [
    el(
      'div',
      { class: 'grid2' },
      toolGroups(env).map(([name, desc, acts]) =>
        el(
          'div',
          { class: 'card tool' },
          el('h2', {}, name),
          el('p', {}, desc),
          el(
            'div',
            { class: 'row' },
            acts.map((a) =>
              a.href
                ? extLink(a.label, a.href, 'btn solid sm')
                : el('button', { class: 'btn solid sm', onclick: () => runAction(env, a) }, a.label),
            ),
          ),
        ),
      ),
    ),
  ];
}
