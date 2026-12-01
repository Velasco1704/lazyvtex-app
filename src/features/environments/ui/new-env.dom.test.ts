import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setModalRenderer } from '../../../app/modal.js';
import type { Env, ModalOf, VtexAccount } from '../../../app/state.js';
import { COLORS, S, rt } from '../../../app/state.js';
import { bindHost } from '../../../platform/host.js';
import { tile, tileColor } from './tile.js';
import { tokenModal } from './token.js';
import { newEnvModal, openNewEnv } from './new-env.js';

const created = vi.hoisted(() => {
  const data: unknown[] = [];
  return { data };
});
vi.mock('../../projects/index.js', () => ({ openFolderBrowser: vi.fn() }));
vi.mock('../service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../service.js')>()),
  createEnv: async (data: unknown) => {
    created.data.push(data);
  },
}));

const main: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: '/Users/fake/dev' };
const qa: Env = { id: 'qa', name: 'qa', color: '#a78bfa', home: '/Users/fake/.lazyvtex/envs/qa', folder: null };
const account = (name: string, expiresAt: number | null): VtexAccount => ({
  name,
  token: 'fake.' + name,
  expiresAt,
  hasRefresh: false,
});
const show = (): HTMLElement => {
  const m = S.modal;
  document.body.replaceChildren(m && m.type === 'newenv' ? newEnvModal(m) : '');
  return document.body;
};
const button = (label: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};
const type = (input: HTMLInputElement | null, value: string): void => {
  if (!input) throw new Error('No input');
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

beforeEach(() => {
  created.data.length = 0;
  S.home = '/Users/fake';
  S.sep = '/';
  S.now = 1_000_000_000;
  S.rt = {};
  S.modal = null;
  S.config.envs = [main, qa];
  S.config.selected = 'main';
  bindHost(S, rt);
  setModalRenderer(show);
  rt(main).session = { account: 'acme', workspace: 'dev' };
  rt(main).accounts = [account('acme', 2_000_000_000), account('old', 10)];
  rt(main).workspaces = [
    { name: 'master', weight: 100, production: true },
    { name: 'dev', weight: 0, production: false },
  ];
  rt(qa).session = { account: 'acme', workspace: 'qa' };
});

describe('newEnvModal', () => {
  it('opens with the current account and folder and lists the saved logins', () => {
    openNewEnv();
    const dlg = document.querySelector('[role="dialog"]');
    expect(dlg?.getAttribute('aria-label')).toBe('New environment');
    expect(dlg?.querySelector('h2')?.textContent).toBe('New environment');
    const chips = [...document.querySelectorAll<HTMLButtonElement>('.chipbtn')].map((b) => [
      b.textContent,
      b.className,
    ]);
    expect(chips).toEqual([
      ['acmelogged in', 'chipbtn on'],
      ['oldlogin expired', 'chipbtn'],
      ['+ Another account…', 'chipbtn'],
      ['masterlive', 'chipbtn'],
      ['devdev', 'chipbtn'],
    ]);
    expect(document.body.textContent).toContain('Uses your saved login. No need to log in again.');
    expect(document.body.textContent).toContain('~/dev');
    expect(button('Create environment').disabled).toBe(true);
  });
  it('warns about master and about a workspace another environment uses', () => {
    openNewEnv({ name: 'one' });
    const ws = document.querySelector<HTMLInputElement>('input[placeholder="workspace name (optional)"]');
    type(ws, 'master');
    const hint = (): Element | null => document.querySelector('p.small[style*="min-height"]');
    expect(hint()?.className).toBe('small red');
    expect(hint()?.textContent).toContain('master is live');
    type(ws, 'qa');
    expect(hint()?.className).toBe('small amber');
    expect(hint()?.textContent).toBe(
      'Already used by the qa environment. Two links on the same workspace overwrite each other.',
    );
  });
  it('creates the environment with the trimmed values once name and account are filled', () => {
    openNewEnv({ group: 'store' });
    type(document.querySelector<HTMLInputElement>('input[placeholder="for example: checkout"]'), '  Checkout ');
    expect(button('Create environment').disabled).toBe(false);
    button('Create environment').click();
    expect(created.data).toEqual([
      { name: 'Checkout', account: 'acme', workspace: '', folder: '/Users/fake/dev', group: 'store' },
    ]);
    expect(S.modal).toBe(null);
  });
  it('draws its text fields with the field kit, each tied to its label or name and with a stable data-fid', () => {
    openNewEnv({ name: 'x' });
    button('+ Another account…').click();
    const fields = [...document.querySelectorAll('[role="dialog"] .fld')].map((f) => {
      const input = f.querySelector('input'),
        label = f.querySelector('label');
      return [
        label ? label.textContent : input?.getAttribute('aria-label'),
        input?.dataset.fid,
        input?.className,
        label ? label.htmlFor === input?.id : null,
      ];
    });
    expect(fields).toEqual([
      ['Name', 'newenv:name', 'fld-in t', true],
      ['Account name', 'newenv:account', 'fld-in t', null],
      ['Workspace', 'newenv:workspace', 'fld-in mono t', true],
    ]);
    expect(document.querySelectorAll('[role="dialog"] input:not(.fld-in)').length).toBe(0);
  });
  it('asks for the name of another account', () => {
    openNewEnv({ name: 'x' });
    button('+ Another account…').click();
    const other = document.querySelector<HTMLInputElement>('input[aria-label="Account name"]');
    expect(other).not.toBe(null);
    expect(button('Create environment').disabled).toBe(true);
    type(other, 'newco');
    expect(button('Create environment').disabled).toBe(false);
    expect(document.body.textContent).toContain('You will be asked to log in to it in the browser.');
  });
});
describe('tokenModal', () => {
  it('shows the token in a read-only field with its status', () => {
    const m: ModalOf<'token'> = {
      type: 'token',
      env: main,
      token: 'fake.token.value',
      st: { state: 'expired', text: 'expired 1h ago' },
    };
    document.body.replaceChildren(tokenModal(m));
    const box = document.querySelector<HTMLInputElement>('input[aria-label="Token"]');
    expect(box?.value).toBe('fake.token.value');
    expect(box?.readOnly).toBe(true);
    expect(document.querySelector('h2')?.textContent).toBe('Token of acme');
    expect(document.querySelector('span.red')?.textContent).toBe('expired 1h ago');
    expect([...document.querySelectorAll('.dfoot button')].map((b) => b.textContent)).toEqual(['Close', 'Copy']);
  });
});
describe('tile', () => {
  it('draws the first letter on the environment color, replacing the old pinks', () => {
    const t = tile({ name: 'checkout', color: '#5eead4' }, 'xs');
    expect(t.className).toBe('tile xs');
    expect(t.textContent).toBe('C');
    expect(t.getAttribute('aria-hidden')).toBe('true');
    expect(tileColor({ color: '#ff5c93' })).toBe(COLORS[0]);
    expect(tileColor({ color: '' })).toBe(COLORS[0]);
    expect(tile({ name: '', color: '#5eead4' }).textContent).toBe('?');
  });
});
