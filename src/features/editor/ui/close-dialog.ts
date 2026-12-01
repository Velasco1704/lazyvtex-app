import { closeModal } from '../../../app/modal.js';
import type { ModalOf } from '../../../app/state.js';
import { baseName } from '../../../shared/path.js';
import { el } from '../../../ui/dom.js';
import { closeNow, refocus, saveAndClose, tabDirty, tabsOf } from '../service.js';

export function closeTabsModal(m: ModalOf<'closeTabs'>): HTMLDivElement {
  const dirty = tabsOf(m.env, m.ids).filter(tabDirty);
  const first = dirty[0];
  const cancel = (): void => {
    closeModal();
    refocus();
  };
  m.beforeClose = (): boolean => {
    refocus();
    return true;
  };
  const what = dirty.length === 1 && first ? baseName(first.path) : dirty.length + ' files';
  return el(
    'div',
    { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Unsaved changes' },
    el('h2', {}, 'Save the changes to ' + what + '?'),
    el('p', { class: 'soft', style: 'line-height:20px' }, 'The changes are lost if you do not save them.'),
    dirty.length > 1
      ? el(
          'ul',
          { class: 'edlist' },
          dirty.map((t) => el('li', {}, t.path)),
        )
      : null,
    el(
      'div',
      { class: 'dfoot' },
      el('button', { class: 'btn solid', style: 'height:36px', onclick: cancel }, 'Cancel'),
      el(
        'button',
        {
          class: 'btn danger',
          style: 'height:36px',
          onclick: () => {
            closeModal();
            closeNow(m.env, m.ids);
          },
        },
        "Don't save",
      ),
      el(
        'button',
        {
          class: 'btn primary',
          style: 'height:36px',
          'data-autofocus': '1',
          onclick: () => void saveAndClose(m.env, m.ids),
        },
        'Save',
      ),
    ),
  );
}
