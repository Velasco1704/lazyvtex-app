import { closeModal, openModal } from '../../../app/modal.js';
import type { Env, ModalOf } from '../../../app/state.js';
import { S, nowSec, rt, sessionDir } from '../../../app/state.js';
import { readText } from '../../../platform/fs.js';
import { P } from '../../../platform/paths.js';
import { isRecord } from '../../../shared/json.js';
import { jwtExpiry, tokenStatus } from '../../../shared/token.js';
import { el } from '../../../ui/dom.js';
import { toast } from '../../../ui/toast.js';

export async function copyToken(env: Env): Promise<void> {
  const text = await readText(P(sessionDir(env), 'session.json'));
  let token: unknown = null;
  try {
    const parsed: unknown = text ? JSON.parse(text) : null;
    token = isRecord(parsed) ? parsed.token : null;
  } catch {
    token = null;
  }
  if (!token) token = rt(env).session.token;
  if (!token) {
    toast('This environment is not logged in, so there is no token', true);
    return;
  }
  const value = String(token);
  const st = tokenStatus(jwtExpiry(value), nowSec());
  const msg =
    st.state === 'expired'
      ? 'Token copied, but it expired: log in again to get a new one'
      : 'Token of ' + (rt(env).session.account || '') + ' copied · ' + st.text;
  navigator.clipboard.writeText(value).then(
    () => toast(msg, st.state === 'expired'),
    () => openModal({ type: 'token', env, token: value, st }),
  );
}
export function tokenModal(m: ModalOf<'token'>): HTMLDivElement {
  const box = el('input', {
    class: 't mono',
    type: 'text',
    readonly: true,
    value: m.token,
    'aria-label': 'Token',
    style: 'width:100%;font-size:12px',
    onfocus: (ev) => {
      if (ev.target instanceof HTMLInputElement) ev.target.select();
    },
  });
  return el(
    'div',
    { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Token' },
    el('h2', {}, 'Token of ' + (rt(m.env).session.account || '')),
    el(
      'p',
      { class: 'soft small' },
      'The clipboard did not accept it automatically. Press Copy, or select it and copy it yourself. ',
      el('span', { class: m.st.state === 'expired' ? 'red' : 'green' }, m.st.text),
    ),
    el('div', { style: 'margin-top:14px' }, box),
    el(
      'div',
      { class: 'dfoot' },
      el('button', { class: 'btn solid', style: 'height:36px', onclick: closeModal }, 'Close'),
      el(
        'button',
        {
          class: 'btn primary',
          style: 'height:36px',
          'data-autofocus': '1',
          onclick: () =>
            navigator.clipboard.writeText(m.token).then(
              () => {
                closeModal();
                toast('Token copied');
              },
              () => {
                box.focus();
                box.select();
                toast('Select it and press ' + (S.platform === 'darwin' ? '⌘C' : 'Ctrl+C'), true);
              },
            ),
        },
        'Copy',
      ),
    ),
  );
}
