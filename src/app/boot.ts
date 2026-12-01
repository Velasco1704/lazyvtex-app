import {
  loadSession,
  refreshApps,
  refreshWorkspaces,
  selectEnv,
  tokenOf,
  updateTray,
} from '../features/environments/index.js';
import { gitPoll } from '../features/git/index.js';
import { watchCopies } from '../features/projects/index.js';
import { termTick, writePreload } from '../features/terminal/index.js';
import type { Desktop, PermissionName, PermissionState, PermissionStates } from '../platform/desktop.js';
import { bridge, desktop, setDesktop } from '../platform/desktop.js';
import { notify } from '../platform/notify.js';
import { P, win } from '../platform/paths.js';
import { waitForVtex } from '../platform/process.js';
import { findVtex, resolveShellEnv } from '../platform/shell-env.js';
import { errorText } from '../shared/error.js';
import { isRecord } from '../shared/json.js';
import { elapsed } from '../shared/time.js';
import { drawIcon } from '../ui/brand.js';
import { bindTooltips } from '../ui/tooltip.js';
import { loadConfig } from './config.js';
import { applyLayout } from './layout.js';
import { closeMenu } from './menu.js';
import { render, schedule } from './scheduler.js';
import { bindShortcuts } from './shortcuts.js';
import { S, curEnv, rt } from './state.js';

interface ClaudeHost {
  use(name: 'desktop'): Promise<Desktop | null>;
}
const isClaudeHost = (v: unknown): v is ClaudeHost => isRecord(v) && !!v.use;
async function setupOptional(ask: boolean): Promise<void> {
  if (S.optional || S.optionalBusy || !bridge().permissions) return;
  const d = bridge();
  S.optionalBusy = true;
  try {
    const want: readonly PermissionName[] = ['notifications', 'menu-bar', 'shortcuts'];
    let state = await d.permissions.state().catch((): PermissionStates => ({}));
    if (ask && want.some((p) => state[p] === 'prompt')) state = await d.permissions.request(want).catch(() => state);
    if (want.some((p) => state[p] === 'prompt')) return;
    S.optional = true;
    S.can.notify = state.notifications === 'granted';
    S.can.tray = state['menu-bar'] === 'granted';
    if (state.shortcuts === 'granted')
      d.globalShortcut.register('Alt+Shift+V', () => d.window.show().catch(() => {})).catch(() => {});
    updateTray();
  } finally {
    S.optionalBusy = false;
  }
}
const tokenWarned = new Set<string>();
async function tick(): Promise<void> {
  S.now = Date.now();
  const env = curEnv();
  for (const e of S.config.envs) {
    const changed = await loadSession(e).catch(() => false);
    if (changed && e === env) {
      refreshWorkspaces(e);
      refreshApps(e);
    } else if (changed) rt(e).stale = true;
    const tok = tokenOf(e),
      key = e.id + ':' + (rt(e).session.account || '');
    if (tok.state === 'expiring' && !tokenWarned.has(key)) {
      tokenWarned.add(key);
      notify(
        e.name +
          ': the login to ' +
          rt(e).session.account +
          ' expires soon (' +
          tok.text.replace('valid ', '') +
          ' left)',
      );
    }
    if (tok.state === 'valid') tokenWarned.delete(key);
  }
  schedule();
  updateTray();
}
function tickClock(): void {
  for (const n of document.querySelectorAll<HTMLElement>('[data-since]'))
    n.textContent = elapsed(Date.now() - Number(n.dataset.since));
}
function copyPoll(): void {
  if (!document.hidden) watchCopies(curEnv());
}
let timers = false;
export async function boot(): Promise<void> {
  S.gate = { kind: 'loading', text: 'Reading your VTEX sessions…' };
  S.phase = 'loading';
  render();
  try {
    const d = bridge();
    S.home = await d.os.homedir();
    S.tmp = await Promise.resolve()
      .then(() => d.os.tmpdir())
      .catch(() => '');
    S.sep = win() ? '\\' : '/';
    document.body.classList.toggle('mac', S.platform === 'darwin');
    await loadConfig();
    S.gitconfig = await d.fs.exists(P(S.home, '.gitconfig')).catch(() => false);
    await Promise.all(S.config.envs.map((e) => loadSession(e)));
    S.phase = 'ready';
    render();
    const located = resolveShellEnv()
      .then(() => writePreload())
      .then(() => findVtex());
    waitForVtex(located);
    await located;
    selectEnv(curEnv());
    setupOptional(false);
    if (!timers) {
      timers = true;
      setInterval(tick, 30000);
      setInterval(tickClock, 1000);
      setInterval(gitPoll, 3000);
      setInterval(termTick, 700);
      setInterval(copyPoll, 4000);
      window.addEventListener('focus', copyPoll);
    }
  } catch (e) {
    S.phase = 'loading';
    S.gate = { kind: 'error', text: errorText(e) };
    render();
  }
}
export async function main(): Promise<void> {
  S.gate = { kind: 'loading', text: 'Starting…' };
  render();
  try {
    const host: unknown = 'claude' in window ? window.claude : undefined;
    setDesktop(isClaudeHost(host) ? await host.use('desktop') : null);
  } catch {
    setDesktop(null);
  }
  const d = desktop;
  if (!d || !d.fs) {
    const state = d && d.install ? await d.install.state().catch((): 'unavailable' => 'unavailable') : 'unavailable';
    S.gate = { kind: 'install', state };
    render();
    return;
  }
  const icon = drawIcon(256);
  if (icon) d.app.dock.setIcon(icon).catch(() => {});
  d.window
    .setOptions({
      titleBarStyle: 'hiddenInset',
      dragHeight: 36,
      width: 1360,
      height: 860,
      minWidth: 560,
      minHeight: 420,
      backgroundColor: '#000000',
      trafficLightPosition: { x: 18, y: 18 },
    })
    .catch(() => {});
  S.platform = await d.os.platform().catch(() => '');
  const st = await d.permissions.state('full-access').catch((): PermissionState => 'unavailable');
  if (st === 'granted') return boot();
  S.gate = { kind: 'permission', state: st };
  render();
}
export function bindGlobalEvents(): void {
  bindTooltips();
  window.addEventListener('resize', () => {
    const before = S.size,
      short = document.body.dataset.short;
    applyLayout();
    if (S.phase === 'ready' && (S.size !== before || short !== document.body.dataset.short)) render();
  });
  document.addEventListener('click', (ev) => {
    closeMenu();
    const t = ev.target;
    if (S.sideOpen && !(t instanceof Element && (t.closest('#side') || t.closest('[data-sidetoggle]')))) {
      S.sideOpen = false;
      schedule();
    }
  });
  document.addEventListener('pointerdown', () => {
    if (S.phase === 'ready' && !S.optional) setupOptional(true);
  });
  bindShortcuts();
}
