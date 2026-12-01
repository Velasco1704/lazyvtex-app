import { S, curEnv } from '../../../app/state.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { textField } from '../../../ui/field.js';
import { ic } from '../../../ui/icons.js';
import { toast } from '../../../ui/toast.js';
import { BB_TOKEN_SCOPES, BB_TOKEN_URL } from '../domain/bitbucket.js';
import { GH_SITE } from '../domain/github.js';
import {
  bitbucketAccount,
  canSignInGithub,
  githubAccount,
  redrawDialog,
  refreshAccounts,
  removeBitbucket,
  saveBitbucket,
  signInGithub,
} from '../service.js';

const TOKEN_FID = 'acct:bb-token';
interface BitbucketForm {
  email: string;
  replacing: boolean;
  removing: boolean;
  busy: boolean;
  error: string | null;
}
const form: BitbucketForm = { email: '', replacing: false, removing: false, busy: false, error: null };
const tokenInput = (): HTMLInputElement | null =>
  document.querySelector<HTMLInputElement>('input[data-fid="' + TOKEN_FID + '"]');
const typedToken = (): string => tokenInput()?.value ?? '';
function clearToken(): void {
  const input = tokenInput();
  if (input) input.value = '';
}
export function resetAccountsForm(): void {
  clearToken();
  form.email = '';
  form.replacing = false;
  form.removing = false;
  form.busy = false;
  form.error = null;
}
const about = (name: string, hint: Child): HTMLSpanElement =>
  el('span', { class: 'grow' }, el('span', { class: 'setname' }, name), el('span', { class: 'sethint' }, hint));
const signedIn = (): HTMLSpanElement => el('span', { class: 'badge acct-in' }, ic('check', 11), 'Signed in');
const checking = (): HTMLSpanElement => el('span', { class: 'spin', role: 'status', 'aria-label': 'Checking' });
function githubRow(): HTMLDivElement {
  const entry = githubAccount(),
    account = entry.val,
    env = curEnv();
  const row = (hint: Child, control: Child): HTMLDivElement =>
    el('div', { class: 'setrow acct', 'data-account': 'github' }, about('GitHub', hint), control);
  if (!account)
    return entry.done
      ? row('Could not ask the GitHub CLI' + (entry.error ? ': ' + entry.error : '') + '.', null)
      : row('Asking the GitHub CLI who is signed in…', checking());
  if (account.state === 'missing')
    return row(
      'The GitHub CLI is not installed. LazyVtex signs in to GitHub through it and never sees your token.',
      el(
        'a',
        { class: 'btn sm', href: GH_SITE, target: '_blank', rel: 'noopener', title: GH_SITE },
        'cli.github.com',
        ic('ext', 12),
      ),
    );
  if (account.state === 'out')
    return row(
      'Not signed in. The sign-in runs gh auth login in a terminal and continues in your browser.',
      el(
        'button',
        {
          class: 'btn sm solid',
          'data-fid': 'acct:gh-signin',
          disabled: !env || !canSignInGithub(),
          title: 'gh auth login --hostname github.com --web --git-protocol ssh',
          onclick: () => {
            if (env) signInGithub(env);
          },
        },
        ic('key', 13),
        'Sign in with GitHub',
      ),
    );
  return row(
    [
      'Signed in as ',
      el('b', { class: 'acct-name' }, account.account || 'your account'),
      ' with the GitHub CLI. The token stays in gh.',
    ],
    signedIn(),
  );
}
async function save(): Promise<void> {
  if (form.busy) return;
  const token = typedToken();
  form.busy = true;
  form.error = null;
  redrawDialog();
  const error = await saveBitbucket(form.email, token);
  form.busy = false;
  form.error = error;
  if (!error) {
    resetAccountsForm();
    toast('Bitbucket is signed in. The API token is in the Keychain.');
  }
  redrawDialog();
}
async function remove(): Promise<void> {
  if (form.busy) return;
  form.busy = true;
  redrawDialog();
  const error = await removeBitbucket();
  resetAccountsForm();
  form.error = error;
  if (!error) toast('The Bitbucket credential was removed from the Keychain');
  redrawDialog();
}
function bitbucketForm(): HTMLDivElement {
  const onEnter = (ev: KeyboardEvent): void => {
    if (ev.key === 'Enter') void save();
  };
  return el(
    'div',
    { class: 'acct-form', role: 'group', 'aria-label': 'Sign in to Bitbucket' },
    el(
      'div',
      { class: 'acct-fields' },
      textField({
        fid: 'acct:bb-email',
        label: 'Atlassian account email',
        type: 'email',
        value: form.email,
        placeholder: 'you@example.com',
        size: 'sm',
        disabled: form.busy,
        attrs: { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' },
        oninput: (value) => {
          form.email = value;
        },
        onkeydown: onEnter,
      }),
      textField({
        fid: TOKEN_FID,
        label: 'API token',
        type: 'password',
        value: typedToken(),
        placeholder: 'Paste it once',
        size: 'sm',
        mono: true,
        disabled: form.busy,
        attrs: { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' },
        onkeydown: onEnter,
      }),
    ),
    el(
      'p',
      { class: 'acct-help' },
      el(
        'a',
        { href: BB_TOKEN_URL, target: '_blank', rel: 'noopener', title: BB_TOKEN_URL },
        'Create an API token with scopes',
        ic('ext', 11),
      ),
      ' for Bitbucket. It needs to read and write pull requests, and to read repositories and the account:',
      el(
        'span',
        { class: 'acct-scopes' },
        BB_TOKEN_SCOPES.map((scope) => el('code', {}, scope)),
      ),
    ),
    form.error ? el('p', { class: 'acct-err', role: 'alert' }, ic('warn', 12), el('span', {}, form.error)) : null,
    el(
      'div',
      { class: 'acct-foot' },
      el('span', { class: 'sethint grow' }, 'It is checked with Bitbucket, then kept in the macOS Keychain.'),
      form.replacing
        ? el(
            'button',
            {
              class: 'btn sm',
              'data-fid': 'acct:bb-cancel',
              disabled: form.busy,
              onclick: () => {
                resetAccountsForm();
                redrawDialog();
              },
            },
            'Cancel',
          )
        : null,
      el(
        'button',
        {
          class: 'btn sm solid',
          'data-fid': 'acct:bb-save',
          disabled: form.busy,
          'aria-busy': form.busy ? 'true' : null,
          onclick: () => void save(),
        },
        form.busy ? el('span', { class: 'spin' }) : ic('lock', 13),
        form.busy ? 'Checking…' : 'Check and save',
      ),
    ),
  );
}
function bitbucketRows(): Child[] {
  const entry = bitbucketAccount(),
    account = entry.val;
  const row = (hint: Child, ...controls: Child[]): HTMLDivElement =>
    el('div', { class: 'setrow acct', 'data-account': 'bitbucket' }, about('Bitbucket', hint), controls);
  if (!account)
    return [
      entry.done
        ? row('Could not ask the Keychain' + (entry.error ? ': ' + entry.error : '') + '.')
        : row('Asking the Keychain…', checking()),
    ];
  if (account.state === 'unavailable') return [row('Signing in to Bitbucket needs the macOS app.')];
  if (account.state === 'out')
    return [row('Not signed in. Bitbucket Cloud takes the email of your account and an API token.'), bitbucketForm()];
  if (form.removing)
    return [
      row(
        ['Remove the credential of ', el('b', { class: 'acct-name' }, account.email), ' from the Keychain?'],
        el(
          'button',
          {
            class: 'btn sm',
            'data-fid': 'acct:bb-keep',
            disabled: form.busy,
            onclick: () => {
              form.removing = false;
              redrawDialog();
            },
          },
          'Cancel',
        ),
        el(
          'button',
          {
            class: 'btn sm danger',
            'data-fid': 'acct:bb-remove-yes',
            disabled: form.busy,
            onclick: () => void remove(),
          },
          'Yes, remove it',
        ),
      ),
    ];
  return [
    row(
      [
        'Signed in as ',
        el('b', { class: 'acct-name' }, account.email),
        '. The API token is in the macOS Keychain and cannot be read back.',
      ],
      el(
        'button',
        {
          class: 'btn sm',
          'data-fid': 'acct:bb-replace',
          'aria-pressed': form.replacing ? 'true' : 'false',
          onclick: () => {
            form.replacing = !form.replacing;
            form.error = null;
            if (!form.replacing) clearToken();
            redrawDialog();
          },
        },
        'Replace',
      ),
      el(
        'button',
        {
          class: 'btn sm',
          'data-fid': 'acct:bb-remove',
          onclick: () => {
            form.removing = true;
            form.replacing = false;
            clearToken();
            redrawDialog();
          },
        },
        'Remove',
      ),
    ),
    form.replacing ? bitbucketForm() : null,
    !form.replacing && form.error
      ? el('p', { class: 'acct-err', role: 'alert' }, ic('warn', 12), el('span', {}, form.error))
      : null,
  ];
}
export function accountsSection(): HTMLElement {
  const busy = !!(S.hosts?.github?.loading || S.hosts?.bitbucket?.loading);
  return el(
    'section',
    { 'data-set': 'accounts', 'aria-label': 'Accounts' },
    el(
      'div',
      { class: 'sethead' },
      el('h3', { class: 'grow' }, 'Accounts'),
      el(
        'button',
        { class: 'btn sm', 'data-fid': 'acct:refresh', disabled: busy, onclick: () => refreshAccounts() },
        'Check again',
      ),
    ),
    githubRow(),
    bitbucketRows(),
  );
}
