import { beforeEach, describe, expect, it } from 'vitest';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { fill } from '../../ui/dom.js';
import { setRender } from '../scheduler.js';
import type { Env } from '../state.js';
import { S } from '../state.js';
import { fakeEnv, logIn, resetState } from './fake-state.js';
import { statusView } from './status-bar.js';

const env: Env = fakeEnv('main', { folder: '/Users/me/apps' });
const show = (target: Env | null = env): HTMLElement => {
  const root = document.createElement('footer');
  fill(root, statusView(target));
  return root;
};
const texts = (root: ParentNode): string[] => [...root.querySelectorAll('.sti')].map((n) => n.textContent || '');

beforeEach(() => {
  resetState([env]);
  setRender(() => {});
});

describe('statusView', () => {
  it('is empty without an environment', () => {
    expect(statusView(null)).toEqual([]);
  });
  it('asks to log in when the environment has no account', () => {
    const root = show();
    expect(texts(root)).toEqual(['Mmain', 'Log in', '0', 'vtex', 'xterm.js']);
    expect(root.querySelector('.sti.senv')?.getAttribute('title')).toBe('main · ~/apps');
    expect(root.querySelector('.sti.amber')?.getAttribute('title')).toBe('This environment is not logged in');
    expect(root.querySelector('.meter')).toBe(null);
    expect(root.querySelector('[title="Terminal engine"]')?.tagName).toBe('SPAN');
    expect(root.querySelector('[title="VTEX CLI: /usr/local/bin/vtex"] .dot.green')).not.toBe(null);
  });
  it('shows the account, the workspace and how long the login lasts', () => {
    logIn(env, 'acme', 'dev');
    const root = show();
    expect(texts(root)).toEqual(['Mmain', 'acme › dev', '5h 0m', '0', 'vtex', 'xterm.js']);
    expect(root.querySelector('.meter.green i')?.getAttribute('style')).toBe('width:21%');
    expect(root.querySelector('[title^="Login valid 5h 0m"]')?.getAttribute('title')).toBe(
      'Login valid 5h 0m · click to copy the token',
    );
  });
  it('marks a login that is about to expire and a missing CLI', () => {
    logIn(env, 'acme', 'dev', 0.25);
    S.vtexError = 'The vtex command was not found.';
    S.vtex = null;
    const root = show();
    expect(root.querySelector('.meter.amber')).not.toBe(null);
    expect(root.querySelector('[title="The vtex command was not found."] .dot.red')).not.toBe(null);
  });
  it('switches to the workspace tab from the account item', () => {
    logIn(env, 'acme', 'dev');
    S.tab = 'projects';
    show().querySelector<HTMLButtonElement>('[title="Account and workspace in use"]')?.click();
    expect(S.tab).toBe('workspace');
  });
  it('names the native terminal engine', () => {
    setDesktop(fakeDesktop({ native: true }));
    expect(texts(show()).at(-1)).toBe('Ghostty');
  });
});
