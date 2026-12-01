import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstallState, PermissionName, PermissionState, PermissionStates } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { setRender } from '../scheduler.js';
import type { Gate } from '../state.js';
import { S } from '../state.js';
import { gateView } from './gate.js';

const boot = vi.hoisted(() => vi.fn());
vi.mock('../boot.js', () => ({ boot }));

const paragraphs = (root: ParentNode): string[] =>
  [...root.querySelectorAll(':scope > p')].map((p) => p.textContent || '');
const button = (root: ParentNode): HTMLButtonElement => {
  const found = root.querySelector(':scope > p button');
  if (!(found instanceof HTMLButtonElement)) throw new Error('The gate has no button');
  return found;
};
const render = vi.fn();
const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

const permissionsAnswer = (request: () => Promise<PermissionStates>, full: () => Promise<PermissionState>): void => {
  function state(): Promise<PermissionStates>;
  function state(name: PermissionName): Promise<PermissionState>;
  function state(name?: PermissionName): Promise<PermissionStates | PermissionState> {
    return name ? full() : Promise.resolve({});
  }
  setDesktop(fakeDesktop({ permissions: { state, request, manage: () => Promise.resolve() } }));
};
const allow = async (): Promise<Gate | null> => {
  S.gate = { kind: 'permission', state: 'prompt' };
  button(gateView()).click();
  await flush();
  return S.gate;
};

beforeEach(() => {
  boot.mockClear();
  render.mockClear();
  setRender(render);
  setDesktop(null);
  S.gate = null;
});

describe('gateView', () => {
  it('starts with a spinner when nothing set a gate yet', () => {
    const root = gateView();
    expect(root.className).toBe('gate');
    expect(root.querySelector('h1')?.textContent).toBe('LazyVtex');
    expect(paragraphs(root)).toEqual(['Starting…']);
    expect(root.querySelector('.spin')).not.toBe(null);
  });
  it('shows a start-up error with a way to try again', () => {
    S.gate = { kind: 'error', text: 'no home' };
    const root = gateView();
    expect(paragraphs(root)).toEqual(['LazyVtex could not start: no home', 'Try again']);
    expect(button(root).className).toBe('btn primary big');
  });
  it('explains how to install the app and what it asks for', () => {
    S.gate = { kind: 'install', state: 'unavailable' };
    const root = gateView();
    expect(paragraphs(root)).toEqual([
      'Runs the VTEX CLI on your computer, so it only works as a desktop app. Install it from the Claude desktop app.',
      'Open this page in the Claude desktop app to install it.',
      'Requires the VTEX CLI (vtex) in your PATH',
    ]);
    expect(root.querySelector('.card.perm .caps')?.textContent).toBe('What it asks for');
    expect([...root.querySelectorAll('.card.perm b')].map((b) => b.textContent)).toEqual([
      'Full access',
      'Notifications',
      'Menu bar',
      'Shortcut',
    ]);
    S.gate = { kind: 'install', state: 'installed' };
    expect(paragraphs(gateView())[1]).toBe('It is installed. Open LazyVtex from your apps.');
  });
  it('installs the app from its button', async () => {
    const request = vi.fn((): Promise<InstallState> => Promise.resolve('installed'));
    setDesktop(fakeDesktop({ install: { state: () => Promise.resolve('available'), request } }));
    S.gate = { kind: 'install', state: 'available' };
    const root = gateView();
    expect(button(root).textContent).toBe('Install as app');
    button(root).click();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(S.gate).toEqual({ kind: 'install', state: 'installed' });
    expect(render).toHaveBeenCalledTimes(1);
  });
  it('words the full access request after each answer', () => {
    S.gate = { kind: 'permission', state: 'prompt' };
    expect(paragraphs(gateView())).toEqual([
      'To work, LazyVtex needs to run the VTEX CLI and read your VTEX session files on this computer.',
      'Allow and start',
    ]);
    S.gate = { kind: 'permission', state: 'unavailable' };
    expect(paragraphs(gateView())[1]).toBe('Try again');
    S.gate = { kind: 'permission', state: 'denied' };
    expect(paragraphs(gateView())).toEqual([
      'LazyVtex cannot run commands because access was not allowed. You can turn it on in the permissions of this app.',
      'Open permissions',
    ]);
  });
  it('asks for every permission and keeps the gate when full access is refused', async () => {
    const asked: (readonly PermissionName[])[] = [];
    function state(): Promise<PermissionStates>;
    function state(name: PermissionName): Promise<PermissionState>;
    function state(name?: PermissionName): Promise<PermissionStates | PermissionState> {
      return Promise.resolve(name ? 'denied' : {});
    }
    setDesktop(
      fakeDesktop({
        permissions: {
          state,
          request: (names) => {
            asked.push(names);
            return Promise.resolve({ 'full-access': 'denied' });
          },
          manage: () => Promise.resolve(),
        },
      }),
    );
    S.gate = { kind: 'permission', state: 'prompt' };
    button(gateView()).click();
    await flush();
    expect(asked).toEqual([['full-access', 'notifications', 'menu-bar', 'shortcuts']]);
    expect(S.gate).toEqual({ kind: 'permission', state: 'denied' });
    expect(render).toHaveBeenCalledTimes(1);
  });
  it('shows a clear denied when the answer has no full access entry', async () => {
    permissionsAnswer(
      () => Promise.resolve({ notifications: 'granted' }),
      () => Promise.resolve('granted'),
    );
    expect(await allow()).toEqual({ kind: 'permission', state: 'denied' });
    expect(boot).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledTimes(1);
    expect(paragraphs(gateView())).toEqual([
      'LazyVtex cannot run commands because access was not allowed. You can turn it on in the permissions of this app.',
      'Open permissions',
    ]);
  });
  it('starts only when full access is granted', async () => {
    const answers: [PermissionStates, Gate | 'boot'][] = [
      [{ 'full-access': 'granted' }, 'boot'],
      [{ 'full-access': 'granted', notifications: 'denied', 'menu-bar': 'prompt' }, 'boot'],
      [{ 'full-access': 'denied' }, { kind: 'permission', state: 'denied' }],
      [{ 'full-access': 'prompt' }, { kind: 'permission', state: 'prompt' }],
      [{ 'full-access': 'unavailable' }, { kind: 'permission', state: 'unavailable' }],
      [{}, { kind: 'permission', state: 'denied' }],
      [
        { notifications: 'granted', 'menu-bar': 'granted', shortcuts: 'granted' },
        { kind: 'permission', state: 'denied' },
      ],
    ];
    for (const [answer, expected] of answers) {
      boot.mockClear();
      permissionsAnswer(
        () => Promise.resolve(answer),
        () => Promise.resolve('granted'),
      );
      const gate = await allow();
      if (expected === 'boot') {
        expect(boot).toHaveBeenCalledTimes(1);
        expect(gate).toEqual({ kind: 'permission', state: 'prompt' });
      } else {
        expect(boot).not.toHaveBeenCalled();
        expect(gate).toEqual(expected);
      }
    }
  });
  it('reads full access on its own when the request fails, and starts only if it is granted', async () => {
    const answers: [() => Promise<PermissionState>, Gate | 'boot'][] = [
      [() => Promise.resolve('granted'), 'boot'],
      [() => Promise.resolve('denied'), { kind: 'permission', state: 'denied' }],
      [() => Promise.resolve('prompt'), { kind: 'permission', state: 'prompt' }],
      [() => Promise.reject(new Error('no bridge')), { kind: 'permission', state: 'unavailable' }],
    ];
    for (const [full, expected] of answers) {
      boot.mockClear();
      permissionsAnswer(() => Promise.reject(new Error('refused')), full);
      const gate = await allow();
      if (expected === 'boot') {
        expect(boot).toHaveBeenCalledTimes(1);
        expect(gate).toEqual({ kind: 'permission', state: 'prompt' });
      } else {
        expect(boot).not.toHaveBeenCalled();
        expect(gate).toEqual(expected);
      }
    }
  });
});
