import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setRender } from '../scheduler.js';
import { S } from '../state.js';
import { fakeEnv, logIn, resetState } from './fake-state.js';
import { render } from './render.js';

const ids = (root: ParentNode): string[] => [...root.querySelectorAll('[id]')].map((n) => n.id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('innerWidth', 1400);
  vi.stubGlobal('innerHeight', 900);
  resetState([fakeEnv('main'), fakeEnv('store')]);
  setRender(render);
  document.body.replaceChildren();
  document.body.innerHTML = '<div id="app"></div><div id="status"></div>';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('render', () => {
  it('shows the gate while the app is not ready and clears the status bar', () => {
    S.phase = 'loading';
    S.gate = { kind: 'loading', text: 'Reading your VTEX sessions…' };
    const status = document.querySelector('#status');
    status?.append(document.createElement('span'));
    render();
    expect(document.querySelector('#app .gate h1')?.textContent).toBe('LazyVtex');
    expect(document.querySelector('#app .gate p')?.textContent).toBe('Reading your VTEX sessions…');
    expect(document.querySelector('#app .gate .spin')).not.toBe(null);
    expect(status?.childNodes.length).toBe(0);
    expect(document.querySelector('#side')).toBe(null);
  });
  it('builds the skeleton once and fills every region of the shell', () => {
    render();
    const first = ids(document.body);
    for (const id of [
      'side',
      'sresizer',
      'head',
      'banners',
      'work',
      'tabs',
      'pane',
      'oresizer',
      'out',
      'log',
      'composer',
      'resizer',
      'dock',
      'drawerbar',
      'tcard',
      'thead',
      'tmount',
      'tstatus',
      'rpanel',
    ])
      expect(first).toContain(id);
    const side = document.querySelector('#side');
    render();
    expect(document.querySelector('#side')).toBe(side);
    expect(document.querySelectorAll('#side .env').length).toBe(2);
    expect(document.querySelector('#side .env.on .name')?.textContent).toBe('main');
    expect(document.querySelector('#head h1')?.textContent).toBe('main');
    expect(document.querySelectorAll('#tabs .tab').length).toBe(10);
    expect(document.querySelector('#tabs .tab.on')?.getAttribute('aria-label')).toBe('Projects');
    expect(document.querySelector('#banners .banner.warn')?.textContent).toContain(
      'This environment is not logged in to any account.',
    );
    expect(document.querySelector('#status .sti.senv')?.textContent).toBe('Mmain');
  });
  it('eases the pane in when the tab or the environment changes, and only then', () => {
    render();
    const pane = document.querySelector('#pane');
    expect(pane?.classList.contains('enter')).toBe(true);
    pane?.classList.remove('enter');
    render();
    expect(pane?.classList.contains('enter')).toBe(false);
    S.tab = 'tools';
    render();
    expect(pane?.classList.contains('enter')).toBe(true);
    pane?.classList.remove('enter');
    S.config.selected = 'store';
    render();
    expect(pane?.classList.contains('enter')).toBe(true);
  });
  it('shows the live banner and the right panel when they apply', () => {
    const env = S.config.envs[0];
    if (!env) throw new Error('no environment');
    logIn(env, 'acme', 'master');
    S.config.rpanel = 'git';
    render();
    expect(document.querySelector('#banners .banner.live .pill')?.textContent).toBe('LIVE');
    expect(document.body.hasAttribute('data-rpanel')).toBe(true);
    expect(document.querySelector('#rpanel .rphead')?.getAttribute('aria-label')).toBe('Side panel');
    expect(document.querySelector('#rpanel .rptab.on')?.getAttribute('aria-label')).toBe('Source control');
    expect(document.querySelector('#rpanel .rpbody')?.textContent).toBe('Choose a folder with apps first.');
  });
  it('hides the right panel when it is off or the layout is stacked', () => {
    S.config.rpanel = null;
    render();
    expect(document.body.hasAttribute('data-rpanel')).toBe(false);
    expect(document.querySelector('#rpanel')?.childNodes.length).toBe(0);
    S.config.rpanel = 'git';
    vi.stubGlobal('innerWidth', 1000);
    document.body.replaceChildren();
    document.body.innerHTML = '<div id="app"></div>';
    render();
    expect(document.body.dataset.size).toBe('medium');
    expect(document.body.hasAttribute('data-rpanel')).toBe(false);
    expect(document.querySelector('#rpanel')?.childNodes.length).toBe(0);
  });
});
