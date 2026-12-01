import type { Env, MdEntityState } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { mdCreateIndex, mdDeleteIndex, mdLoadIndices } from '../service.js';
import { mdBusy, mdCheck, mdError, mdInput, mdLabel } from './controls.js';

export function mdIndicesView(env: Env, acr: string, es: MdEntityState): HTMLDivElement {
  if (!es.idx && !es.idxBusy && !es.idxErr) mdLoadIndices(env, acr);
  const f = es.idxForm;
  const form = el(
    'div',
    { class: 'mdcard' },
    el('h3', {}, 'New index'),
    el(
      'div',
      { class: 'mdgrid' },
      mdLabel(
        'Name',
        mdInput(
          'mdiname',
          f.name,
          (v) => {
            f.name = v;
          },
          { mono: true, placeholder: 'by-email' },
        ),
      ),
      mdLabel(
        'Fields',
        mdInput(
          'mdifields',
          f.fields,
          (v) => {
            f.fields = v;
          },
          { mono: true, placeholder: 'email or firstName,lastName' },
        ),
        'Separate several fields with commas.',
      ),
    ),
    el(
      'div',
      { class: 'row', style: 'gap:8px' },
      mdCheck('Several documents may share the same value', f.multiple, (v) => {
        f.multiple = v;
      }),
      el('span', { class: 'grow' }),
      el('button', { class: 'btn primary', onclick: () => mdCreateIndex(env, acr) }, 'Create index…'),
    ),
  );
  const list = es.idxErr
    ? mdError(es.idxErr, () => mdLoadIndices(env, acr))
    : !es.idx
      ? mdBusy('Reading the indices…')
      : !es.idx.length
        ? emptyBox('This entity has no indices.')
        : el(
            'div',
            { class: 'box' },
            es.idx.map((x) =>
              el(
                'div',
                { class: 'wrow' },
                el('code', { class: 'white' }, x.name),
                el(
                  'span',
                  { class: 'tiny mute grow ell' },
                  'fields ' + (x.fields || '') + (x.multiple ? ' · repeated values allowed' : ' · unique'),
                ),
                el(
                  'button',
                  {
                    class: 'btn sm danger',
                    'aria-label': 'Delete the index ' + x.name,
                    onclick: () => mdDeleteIndex(env, acr, x.name),
                  },
                  ic('trash', 12),
                  'Delete',
                ),
              ),
            ),
          );
  return el('div', { class: 'col', style: 'gap:12px' }, list, form);
}
