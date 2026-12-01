import { flushLog, outputView } from '../../features/output/index.js';
import { quickView, terminalView, watchTerminalSize } from '../../features/terminal/index.js';
import { traceBranches, traceMarker } from '../../ui/branch.js';
import { $, fill } from '../../ui/dom.js';
import { keepFocus } from '../../ui/focus.js';
import { tracePills } from '../../ui/glide.js';
import { hideTip, tipFor } from '../../ui/tooltip.js';
import { applyLayout, railed, stacked } from '../layout.js';
import { S } from '../state.js';
import { bannersView } from './banners.js';
import { drawerBarView } from './drawer-bar.js';
import { gateView } from './gate.js';
import { headerView } from './header.js';
import { required, requiredEnv } from './required.js';
import { rpanelView } from './right-panel.js';
import { sidebarView } from './sidebar.js';
import { skeleton } from './skeleton.js';
import { statusView } from './status-bar.js';
import { paneView, tabsView } from './tabs.js';

export function render(): void {
  const app = required('#app');
  const status = $('#status');
  if (S.phase !== 'ready') {
    app.replaceChildren(gateView());
    if (status) status.replaceChildren();
    return;
  }
  if (!$('#side')) {
    fill(app, skeleton());
    applyLayout();
    watchTerminalSize();
  }
  const env = requiredEnv();
  const scrolls: Record<string, number> = {};
  for (const n of document.querySelectorAll<HTMLElement>('#pane [data-scroll]'))
    scrolls[n.dataset.scroll ?? ''] = n.scrollTop;
  keepFocus(() => {
    if (!S.dragging) {
      const side = required('#side'),
        rail = railed();
      side.classList.toggle('rail', rail);
      side.classList.toggle('over', S.size === 'compact' && S.sideOpen);
      fill(side, sidebarView());
      traceBranches(side);
      traceMarker($('.envs', side), '.env.on');
    }
    fill(required('#head'), headerView(env));
    fill(required('#banners'), bannersView(env));
    fill(required('#tabs'), tabsView(env));
    const pane = required('#pane'),
      shown = env.id + ' ' + S.tab;
    if (pane.dataset.shown !== shown) {
      pane.dataset.shown = shown;
      pane.classList.remove('enter');
      pane.getBoundingClientRect();
      pane.classList.add('enter');
    }
    fill(pane, paneView(env));
    outputView(env);
    terminalView(env);
    quickView(env);
    drawerBarView(env);
    if (status) fill(status, statusView(env));
    const rp = $('#rpanel'),
      rpOn = !!S.config.rpanel && !stacked();
    document.body.toggleAttribute('data-rpanel', rpOn);
    if (rp) fill(rp, rpOn ? rpanelView(env) : []);
  });
  for (const n of document.querySelectorAll<HTMLElement>('#pane [data-scroll]')) {
    const top = scrolls[n.dataset.scroll ?? ''];
    if (top) n.scrollTop = top;
  }
  if (tipFor && !tipFor.isConnected) hideTip();
  tracePills();
  flushLog();
}
