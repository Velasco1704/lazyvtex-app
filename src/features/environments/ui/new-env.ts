import { closeModal, openModal, renderModal } from '../../../app/modal.js';
import type { ModalOf, NewEnvModal, VtexSession } from '../../../app/state.js';
import { S, curEnv, nowSec, rt } from '../../../app/state.js';
import { messageOf } from '../../../shared/error.js';
import { tildify } from '../../../shared/path.js';
import { tokenStatus } from '../../../shared/token.js';
import { wsKind } from '../../../shared/vtex.js';
import { el } from '../../../ui/dom.js';
import { textField } from '../../../ui/field.js';
import { toast } from '../../../ui/toast.js';
import { kindTag } from '../../../ui/widgets.js';
import { openFolderBrowser } from '../../projects/index.js';
import { createEnv, knownAccounts } from '../service.js';

export function openNewEnv(prefill?: Partial<NewEnvModal> | null): void {
  const cur = curEnv(),
    s: VtexSession = cur ? rt(cur).session : {};
  openModal({
    type: 'newenv',
    name: '',
    account: s.account || '',
    other: false,
    workspace: '',
    folder: cur ? cur.folder : null,
    ...(prefill || {}),
  });
}
export function newEnvModal(m: ModalOf<'newenv'>): HTMLDivElement {
  const accounts = knownAccounts(),
    account = m.account.trim();
  const sameAccount = S.config.envs.filter((e) => rt(e).session.account === account);
  const wsList = sameAccount.map((e) => rt(e).workspaces).find(Boolean) || [];
  const known = accounts.find((a) => a.name === account);
  const knownOk = known && tokenStatus(known.expiresAt, nowSec()).state !== 'expired';
  const wsHint = (): [text: string, cls: string] => {
    const ws = m.workspace.trim(),
      taken = ws && sameAccount.find((e) => rt(e).session.workspace === ws);
    if (ws === 'master')
      return ['master is live: everything you change there shows up in the real store, and it cannot link.', 'red'];
    if (taken)
      return [
        'Already used by the ' + taken.name + ' environment. Two links on the same workspace overwrite each other.',
        'amber',
      ];
    return ['Leave it empty to keep the same workspace as now, or type a new name to create it.', 'mute'];
  };
  const valid = () => !!(m.name.trim() && m.account.trim());
  const create = () => {
    if (!valid()) return;
    const data = {
      name: m.name.trim(),
      account: m.account.trim(),
      workspace: m.workspace.trim(),
      folder: m.folder,
      group: m.group || null,
    };
    closeModal();
    createEnv(data).catch((e: unknown) => toast('Could not create it: ' + messageOf(e), true));
  };
  const createBtn = el(
    'button',
    { class: 'btn primary', style: 'height:36px', disabled: !valid(), onclick: create },
    'Create environment',
  );
  const hint = el('p', { class: 'small ' + wsHint()[1], style: 'margin-top:6px;min-height:18px' }, wsHint()[0]);
  const sync = () => {
    createBtn.disabled = !valid();
    const [text, cls] = wsHint();
    hint.textContent = text;
    hint.className = 'small ' + cls;
  };
  const onEnter = (ev: KeyboardEvent): void => {
    if (ev.key === 'Enter') create();
  };
  return el(
    'div',
    { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'New environment' },
    el('h2', {}, 'New environment'),
    el(
      'p',
      { class: 'soft', style: 'line-height:19px' },
      'A separate login, workspace and folder. Use it to work on a second thing without stopping the first.',
    ),
    textField({
      fid: 'newenv:name',
      label: 'Name',
      value: m.name,
      placeholder: 'for example: checkout',
      autofocus: !m.name,
      inputClass: 't',
      attrs: { spellcheck: 'false' },
      oninput: (value) => {
        m.name = value;
        sync();
      },
      onkeydown: onEnter,
    }),
    el(
      'div',
      { class: 'f', style: 'display:flex;flex-direction:column;gap:6px;margin-top:14px' },
      el('span', { class: 'white b' }, 'Account'),
      el(
        'div',
        { class: 'row', style: 'flex-wrap:wrap' },
        accounts.map((a) => {
          const expired = tokenStatus(a.expiresAt, nowSec()).state === 'expired',
            on = !m.other && a.name === account;
          return el(
            'button',
            {
              class: 'chipbtn' + (on ? ' on' : ''),
              style: 'font-family:var(--sans)',
              role: 'radio',
              'aria-checked': on ? 'true' : 'false',
              onclick: () => {
                m.account = a.name;
                m.other = false;
                renderModal();
              },
            },
            a.name,
            el('span', { class: 'tiny ' + (expired ? 'amber' : 'green') }, expired ? 'login expired' : 'logged in'),
          );
        }),
        el(
          'button',
          {
            class: 'chipbtn' + (m.other ? ' on' : ''),
            style: 'font-family:var(--sans);border-style:dashed',
            onclick: () => {
              m.other = true;
              m.account = '';
              renderModal();
            },
          },
          '+ Another account…',
        ),
      ),
      m.other
        ? textField({
            fid: 'newenv:account',
            name: 'Account name',
            value: m.account,
            placeholder: 'account name',
            inputClass: 't',
            attrs: { spellcheck: 'false', autocapitalize: 'off' },
            oninput: (value) => {
              m.account = value;
              sync();
            },
            onkeydown: onEnter,
          })
        : null,
      el(
        'span',
        { class: 'small ' + (m.other || !account || knownOk ? 'mute' : 'amber'), style: 'font-weight:400' },
        m.other
          ? 'You will be asked to log in to it in the browser.'
          : !account
            ? 'Pick the account this environment works on.'
            : knownOk
              ? 'Uses your saved login. No need to log in again.'
              : 'You will be asked to log in to ' + account + ' in the browser.',
      ),
    ),
    textField({
      fid: 'newenv:workspace',
      label: 'Workspace',
      value: m.workspace,
      placeholder: 'workspace name (optional)',
      mono: true,
      inputClass: 't',
      attrs: { spellcheck: 'false', autocapitalize: 'off' },
      oninput: (value) => {
        m.workspace = value;
        sync();
      },
      onkeydown: onEnter,
    }),
    wsList.length
      ? el(
          'div',
          { class: 'row', style: 'flex-wrap:wrap;margin-top:8px' },
          wsList.slice(0, 12).map((w) =>
            el(
              'button',
              {
                class: 'chipbtn' + (w.name === m.workspace.trim() ? ' on' : ''),
                onclick: () => {
                  m.workspace = w.name;
                  renderModal();
                },
              },
              w.name,
              kindTag(wsKind(w)),
            ),
          ),
        )
      : null,
    hint,
    el(
      'div',
      { class: 'f', style: 'display:flex;flex-direction:column;gap:6px;margin-top:10px' },
      el('span', { class: 'white b' }, 'Projects folder'),
      el(
        'div',
        { class: 'row' },
        el(
          'code',
          {
            class: 'grow ell small',
            style:
              'height:36px;display:flex;align-items:center;padding:0 12px;border-radius:8px;background:var(--panel);border:1px solid var(--sel);font-weight:400',
          },
          m.folder ? tildify(m.folder, S.home) : 'not chosen yet',
        ),
        el(
          'button',
          {
            class: 'btn solid',
            style: 'height:36px',
            onclick: () =>
              openFolderBrowser(null, (path) => {
                m.folder = path;
              }),
          },
          'Choose…',
        ),
      ),
      el(
        'span',
        { class: 'small mute', style: 'font-weight:400' },
        'Tip: use a git worktree to link another branch of the same repo.',
      ),
    ),
    el(
      'div',
      { class: 'dfoot' },
      el('button', { class: 'btn solid', style: 'height:36px', onclick: closeModal }, 'Cancel'),
      createBtn,
    ),
  );
}
