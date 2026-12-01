import { closeModal, renderModal } from '../../../app/modal.js';
import type { ModalOf } from '../../../app/state.js';
import { S } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import { ago } from '../../../shared/time.js';
import { el } from '../../../ui/dom.js';
import { previewBox } from '../../../ui/widgets.js';
import { relRec, runDeploy, runUndo } from '../service.js';

export function deployModal(m: ModalOf<'deploy'>): HTMLDivElement {
  const p = m.p,
    rec = relRec(m.env, p);
  const cmd = 'vtex deploy --yes' + (m.force ? ' --force' : '');
  return el(
    'div',
    { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Deploy ' + p.name },
    el('h2', {}, 'Deploy ' + p.name + ' ' + p.version + '?'),
    el(
      'p',
      { class: 'soft', style: 'line-height:20px' },
      'It becomes the stable version. Every account that has ' + p.id + ' installed updates to it.',
    ),
    el(
      'div',
      { class: 'fromto' },
      el('span', { class: 'mute' }, 'app'),
      el('span', { class: 'white' }, p.id),
      el('span', { class: 'mute' }, 'becomes stable'),
      el('span', { class: 'green' }, p.version),
    ),
    el(
      'label',
      { class: 'check' },
      el('input', {
        type: 'checkbox',
        checked: m.force,
        onchange: (ev) => {
          if (ev.target instanceof HTMLInputElement) m.force = ev.target.checked;
          renderModal();
        },
      }),
      el(
        'span',
        { class: 'grow' },
        m.left > 0 ? 'Do not wait the ' + m.left + ' min of testing that are left' : 'Skip the 7-minute testing period',
      ),
      el('code', { class: 'tiny soft' }, '--force'),
    ),
    previewBox(cmd),
    el(
      'p',
      { class: 'tiny mute', style: 'margin-top:8px' },
      'Runs in ',
      el('code', {}, tildify(p.dir, S.home)),
      rec.publishedAt && rec.version === p.version
        ? ' · published ' + ago(rec.publishedAt)
        : ' · LazyVtex did not see this version being published, so check that it is.',
    ),
    el(
      'p',
      { class: 'small mute', style: 'margin-top:10px' },
      'If something goes wrong you can press Undo deploy afterwards.',
    ),
    el(
      'div',
      { class: 'dfoot' },
      el('button', { class: 'btn solid', style: 'height:36px', 'data-autofocus': '1', onclick: closeModal }, 'Cancel'),
      el(
        'button',
        {
          class: 'btn primary',
          style: 'height:36px',
          onclick: () => {
            const force = m.force;
            closeModal();
            runDeploy(m.env, p, force);
          },
        },
        'Yes, deploy ' + p.version,
      ),
    ),
  );
}
export function undoModal(m: ModalOf<'undo'>): HTMLDivElement {
  const p = m.p;
  return el(
    'div',
    { class: 'dialog danger', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Undo deploy' },
    el('h2', {}, 'Undo the deploy of ' + m.version + '?'),
    el(
      'p',
      { class: 'soft', style: 'line-height:20px' },
      m.version +
        ' gets deprecated and accounts go back to the previous stable version of ' +
        p.id +
        '. You can restore it later.',
    ),
    previewBox('vtex deprecate ' + p.id + '@' + m.version + ' --yes'),
    el(
      'div',
      { class: 'dfoot' },
      el('button', { class: 'btn solid', style: 'height:36px', 'data-autofocus': '1', onclick: closeModal }, 'Cancel'),
      el(
        'button',
        {
          class: 'btn danger',
          style: 'height:36px',
          onclick: () => {
            closeModal();
            runUndo(m.env, p, m.version);
          },
        },
        'Yes, undo deploy',
      ),
    ),
  );
}
