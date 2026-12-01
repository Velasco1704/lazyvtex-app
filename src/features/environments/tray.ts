import { linkCount, runningJobs } from '../../app/selectors.js';
import { S, rt } from '../../app/state.js';
import type { TrayMenuItem, TrayOptions } from '../../platform/desktop.js';
import { bridge, desktop } from '../../platform/desktop.js';
import { storeUrl } from '../../shared/vtex.js';
import { drawTrayIcon } from '../../ui/brand.js';
import { stopJob } from '../output/index.js';
import { selectEnv } from './service.js';
import { tokenOf } from './session.js';

let trayTimer: ReturnType<typeof setTimeout> | null = null;
export function updateTray(): void {
  if (!desktop || !S.can.tray) return;
  if (trayTimer) return;
  trayTimer = setTimeout(() => {
    trayTimer = null;
    const total = S.config.envs.reduce((n, e) => n + linkCount(e), 0);
    const menu: TrayMenuItem[] = [];
    for (const env of S.config.envs) {
      const s = rt(env).session,
        links = linkCount(env),
        tok = tokenOf(env);
      const status = !s.account
        ? 'not logged in'
        : tok.state === 'expired'
          ? 'log in again'
          : links
            ? 'linking ' + links
            : 'stopped';
      const sub: TrayMenuItem[] = [
        { label: (s.account || '?') + ' › ' + (s.workspace || '?'), enabled: false },
        { type: 'separator' },
      ];
      if (s.account && s.workspace) {
        sub.push({ label: 'Open store', href: storeUrl(s.workspace, s.account) });
        sub.push({ label: 'Open admin', href: storeUrl(s.workspace, s.account) + '/admin' });
      }
      sub.push({
        label: 'Show in LazyVtex',
        click: () => {
          selectEnv(env);
          bridge()
            .window.show()
            .catch(() => {});
        },
      });
      if (links) {
        sub.push({ type: 'separator' });
        sub.push({
          label: 'Stop all links',
          click: () =>
            runningJobs(env)
              .filter((j) => j.kind === 'link')
              .forEach(stopJob),
        });
      }
      menu.push({ label: (links ? '● ' : '○ ') + env.name + ' · ' + status, submenu: sub });
    }
    menu.push(
      { type: 'separator' },
      {
        label: 'Show LazyVtex',
        click: () =>
          bridge()
            .window.show()
            .catch(() => {}),
      },
    );
    const opts: TrayOptions = {
      title: total ? total + ' linking' : '',
      toolTip: total ? total + ' app(s) linking' : 'Nothing is linking',
      menu,
    };
    const icon = drawTrayIcon();
    if (icon) opts.icon = icon;
    else if (!opts.title) opts.title = 'LazyVtex';
    bridge()
      .tray.set(opts)
      .catch(() => {});
  }, 300);
}
