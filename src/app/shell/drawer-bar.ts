import { elapsed } from '../../shared/time.js';
import { $, el, fill } from '../../ui/dom.js';
import { ic } from '../../ui/icons.js';
import { segView } from '../dock.js';
import { setDock, setDrawer } from '../layout.js';
import { agentState, runningJobs } from '../selectors.js';
import type { Env } from '../state.js';
import { S, rt, tx } from '../state.js';

export function drawerBarView(env: Env): void {
  const bar = $('#drawerbar');
  if (!bar) return;
  const jobs = runningJobs(env),
    job = jobs[jobs.length - 1],
    agent = agentState(env),
    s = tx(env).sessions.find((v) => v.kind === 'claude' && !v.exited && v.state === (agent || 'idle'));
  fill(
    bar,
    segView(),
    el('span', { class: 'vsep', 'aria-hidden': 'true' }),
    job
      ? el(
          'button',
          {
            class: 'dchip',
            onclick: () => {
              rt(env).activeJob = job.id;
              setDock('output');
            },
          },
          el('span', { class: 'dot blue' }),
          el('span', { class: 'mono white ell' }, job.title.replace(/^vtex /, '')),
          job.tagName ? el('span', { class: 'tiny mute ell' }, job.tagName) : null,
          el(
            'span',
            { class: 'tiny blue nowrap' },
            'Running · ',
            el('span', { 'data-since': String(job.startedAt) }, elapsed(Date.now() - job.startedAt)),
          ),
          jobs.length > 1 ? el('span', { class: 'tiny mute nowrap' }, '+' + (jobs.length - 1)) : null,
        )
      : null,
    agent && s
      ? el(
          'button',
          {
            class: 'dchip',
            onclick: () => {
              tx(env).active = s.id;
              setDock('terminal');
            },
          },
          agent === 'needs' ? el('span', { class: 'dot amber glow' }) : el('span', { class: 'ring' }),
          el('span', { class: 'mute', style: 'display:inline-flex' }, ic('spark', 13)),
          el('span', { class: 'white ell', style: 'font-weight:600' }, s.name),
          el(
            'span',
            { class: 'tiny nowrap ' + (agent === 'needs' ? 'amber' : 'accent') },
            agent === 'needs' ? 'Claude needs you' : 'Claude is working',
          ),
        )
      : null,
    !job && !agent ? el('span', { class: 'tiny mute ell' }, 'Nothing running') : null,
    el('span', { class: 'grow' }),
    el(
      'span',
      { class: 'tiny mute nowrap openhint' },
      'Open',
      el('kbd', {}, S.platform === 'darwin' ? '⌘J' : 'Ctrl J'),
    ),
    el(
      'button',
      { class: 'iconbtn', 'aria-label': 'Open the panel', onclick: () => setDrawer(true) },
      ic('chevup', 16),
    ),
  );
}
