import { closeTabsModal } from '../../features/editor/index.js';
import { newEnvModal, tokenModal } from '../../features/environments/index.js';
import { branchesModal } from '../../features/git/index.js';
import { folderModal } from '../../features/projects/index.js';
import { pullRequestModal } from '../../features/pull-requests/index.js';
import { deployModal, undoModal } from '../../features/release/index.js';
import { imageModal } from '../../features/terminal/index.js';
import { tracePills } from '../../ui/glide.js';
import { el, entering } from '../../ui/dom.js';
import { formModal } from '../actions.js';
import { dismissModal } from '../modal.js';
import type { Modal } from '../state.js';
import { S } from '../state.js';
import { required } from './required.js';
import { settingsModal } from './settings.js';

interface Selectable {
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
  setSelectionRange(start: number | null, end: number | null): void;
}
const hasDataset = (n: Element): n is Element & HTMLOrSVGElement => 'dataset' in n;
const hasCaret = (n: Element): n is Element & Pick<Selectable, 'selectionStart' | 'selectionEnd'> =>
  'selectionStart' in n;
const isSelectable = (n: Element): n is Element & Selectable => 'setSelectionRange' in n;
function modalView(m: Modal): HTMLElement {
  switch (m.type) {
    case 'form':
      return formModal(m);
    case 'deploy':
      return deployModal(m);
    case 'undo':
      return undoModal(m);
    case 'folder':
      return folderModal(m);
    case 'newenv':
      return newEnvModal(m);
    case 'token':
      return tokenModal(m);
    case 'branches':
      return branchesModal(m);
    case 'closeTabs':
      return closeTabsModal(m);
    case 'image':
      return imageModal(m);
    case 'pullRequest':
      return pullRequestModal(m);
    case 'settings':
      return settingsModal(m);
  }
}
export function renderModal(): void {
  const root = required('#over');
  entering(root, () => drawModal(root));
  tracePills();
}
function drawModal(root: HTMLElement): void {
  if (!S.modal) {
    root.replaceChildren();
    return;
  }
  const view = modalView(S.modal);
  const active = document.activeElement,
    fid = active && root.contains(active) && hasDataset(active) ? active.dataset.fid : null;
  const caret: readonly [number | null, number | null] | null =
    fid && active && hasCaret(active) ? [active.selectionStart, active.selectionEnd] : null;
  root.replaceChildren(
    el(
      'div',
      {
        class: 'overlay',
        onmousedown: (e) => {
          if (e.target === e.currentTarget) dismissModal();
        },
      },
      view,
    ),
  );
  const same = fid ? view.querySelector<HTMLElement>('[data-fid="' + fid + '"]') : null;
  if (same) {
    same.focus();
    if (caret) {
      try {
        if (isSelectable(same)) same.setSelectionRange(caret[0], caret[1]);
      } catch {}
    }
    return;
  }
  const focus =
    view.querySelector<HTMLElement>('[data-autofocus]') ||
    view.querySelector<HTMLElement>('input.t') ||
    view.querySelector<HTMLElement>('button');
  if (focus) focus.focus();
}
