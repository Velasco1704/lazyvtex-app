import { closeModal, renderModal } from '../../../app/modal.js';
import type { ModalOf } from '../../../app/state.js';
import { S } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { textField } from '../../../ui/field.js';
import { ic } from '../../../ui/icons.js';
import { previewBox } from '../../../ui/widgets.js';
import { bb } from '../domain/bitbucket.js';
import { hostLabel, repoName } from '../domain/remote.js';
import {
  backToEdit,
  closeBases,
  commandOf,
  confirmArmed,
  confirmCreate,
  draftError,
  reviewCreate,
} from '../service.js';
import { descriptionEditor } from './description.js';
import { intoPicker } from './into.js';

const fact = (name: string, value: Child): Child[] => [el('dt', {}, name), el('dd', {}, value)];
const where = (m: ModalOf<'pullRequest'>): HTMLParagraphElement =>
  el(
    'p',
    { class: 'prd-where' },
    ic('pr', 13),
    el('span', {}, hostLabel(m.remote)),
    el('code', { class: 'ell' }, repoName(m.remote)),
  );
function editStep(m: ModalOf<'pullRequest'>): HTMLDivElement {
  const problem = m.touched ? draftError(m) : null,
    next = (): void => reviewCreate(m);
  const onEnter = (ev: KeyboardEvent): void => {
    if (ev.key === 'Enter') next();
  };
  return el(
    'div',
    {
      class: 'dialog prd',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'Create pull request',
      'data-picking': m.picking ? '1' : null,
      onmousedown: (ev: MouseEvent) => {
        if (m.picking && ev.target instanceof Element && !ev.target.closest('.prd-into')) closeBases(m, false);
      },
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape' || !m.picking) return;
        ev.preventDefault();
        ev.stopPropagation();
        closeBases(m);
      },
    },
    el('h2', {}, 'Create pull request'),
    where(m),
    textField({
      fid: 'pr:title',
      label: 'Title',
      value: m.title,
      placeholder: m.loading ? 'Reading the last commit…' : 'What this pull request does',
      error: problem === 'Write a title first' ? problem : null,
      autofocus: true,
      attrs: { spellcheck: 'true' },
      oninput: (value) => {
        m.title = value;
        if (m.touched) renderModal();
      },
      onkeydown: onEnter,
    }),
    descriptionEditor(m),
    el(
      'div',
      { class: 'prd-branches' },
      el(
        'div',
        { class: 'prd-from' },
        el('span', { class: 'fld-label' }, 'From'),
        el('code', { class: 'prd-branch ell', title: m.head }, ic('branch', 12), el('span', { class: 'ell' }, m.head)),
      ),
      el('span', { class: 'prd-arrow', 'aria-hidden': 'true' }, ic('right', 14)),
      intoPicker(m, problem && problem !== 'Write a title first' ? problem : null),
    ),
    el(
      'label',
      { class: 'check prd-draft' },
      el(
        'span',
        { class: 'grow' },
        el('span', { class: 'setname' }, 'Draft'),
        el('span', { class: 'sethint' }, 'Opens it as a draft, so nobody is asked to review it yet.'),
      ),
      el('input', {
        type: 'checkbox',
        class: 'switch',
        role: 'switch',
        checked: m.draft,
        'data-fid': 'pr:draft',
        onchange: (ev: Event) => {
          if (ev.target instanceof HTMLInputElement) m.draft = ev.target.checked;
          renderModal();
        },
      }),
    ),
    el(
      'div',
      { class: 'dfoot' },
      el('span', { class: 'prd-note grow' }, 'Nothing is sent until you confirm.'),
      el(
        'button',
        { class: 'btn solid', style: 'height:36px', 'data-fid': 'pr:cancel', onclick: closeModal },
        'Cancel',
      ),
      el(
        'button',
        { class: 'btn primary', style: 'height:36px', 'data-fid': 'pr:review', disabled: m.loading, onclick: next },
        'Review…',
      ),
    ),
  );
}
function confirmStep(m: ModalOf<'pullRequest'>): HTMLDivElement {
  const d = m.sending,
    host = hostLabel(m.remote),
    command = commandOf(m),
    call = d && !command ? bb.create(m.remote.owner, m.remote.repo, d) : null;
  return el(
    'div',
    { class: 'dialog prd', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Confirm the pull request' },
    el('h2', {}, 'Create this pull request?'),
    el(
      'p',
      { class: 'soft', style: 'line-height:20px' },
      'This writes to ' + host + ', outside this computer. Check it before it is sent.',
    ),
    d
      ? el(
          'dl',
          { class: 'prd-facts' },
          fact('Host', host + ' (' + (m.remote.kind === 'github' ? 'github.com' : 'bitbucket.org') + ')'),
          fact('Repository', el('code', {}, repoName(m.remote))),
          fact('From', el('code', {}, d.head)),
          fact('Into', el('code', {}, d.base)),
          fact('Title', d.title),
          fact('Draft', d.draft ? 'Yes' : 'No'),
        )
      : null,
    command ? previewBox(command) : null,
    call ? el('p', { class: 'preview prd-call' }, el('i', {}, call.method + ' '), call.url) : null,
    d
      ? el(
          'p',
          { class: 'tiny mute', style: 'margin-top:8px' },
          command ? ['Runs in ', el('code', {}, tildify(m.p.dir, S.home)), ' with your GitHub CLI.'] : null,
          call ? 'Sent by the macOS app with the email and API token saved in the Keychain.' : null,
        )
      : null,
    m.error ? el('p', { class: 'prd-err', role: 'alert' }, ic('warn', 13), el('span', {}, m.error)) : null,
    el(
      'div',
      { class: 'dfoot' },
      el(
        'button',
        {
          class: 'btn solid',
          style: 'height:36px',
          'data-autofocus': '1',
          'data-fid': 'pr:back',
          disabled: m.busy,
          onclick: () => backToEdit(m),
        },
        'Back',
      ),
      el(
        'button',
        {
          class: 'btn primary',
          style: 'height:36px',
          'data-fid': 'pr:send',
          disabled: m.busy || !d,
          'aria-disabled': confirmArmed(m) ? null : 'true',
          'aria-busy': m.busy ? 'true' : null,
          onclick: () => void confirmCreate(m),
        },
        m.busy ? el('span', { class: 'spin' }) : null,
        m.busy ? 'Creating…' : 'Yes, create it',
      ),
    ),
  );
}
export function pullRequestModal(m: ModalOf<'pullRequest'>): HTMLDivElement {
  m.beforeClose = (): boolean => !m.busy;
  return m.step === 'confirm' ? confirmStep(m) : editStep(m);
}
