import { dockButtons, segView } from '../../../app/dock.js';
import { applyLayout, setOutput, stacked, toggleOutMax } from '../../../app/layout.js';
import { render, schedule } from '../../../app/scheduler.js';
import { activeJob } from '../../../app/selectors.js';
import type { Env, JobState } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { tildify } from '../../../shared/path.js';
import { elapsed } from '../../../shared/time.js';
import { $, el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { closeJob, sendInput, stopJob } from '../jobs.js';
import { scheduleLog } from '../log.js';

const JOB_DOT: Readonly<Record<JobState, string>> = { running: 'blue', done: 'green', failed: 'red', stopped: 'amber' };
let shownJob: number | undefined, shownWidth: number | undefined;
export function outputView(env: Env): void {
  const r = rt(env),
    job = activeJob(env),
    stack = stacked(),
    open = document.body.dataset.out !== 'closed';
  const finished = r.jobs.filter((j) => j.state !== 'running');
  fill($('#ohl') as HTMLElement, segView());
  const jobs = $('#jobs') as HTMLElement;
  fill(
    jobs,
    r.jobs.length
      ? r.jobs.map((j) => {
          const meta =
            j.state === 'running'
              ? ['Running · ', el('span', { 'data-since': String(j.startedAt) }, elapsed(Date.now() - j.startedAt))]
              : j.state === 'done'
                ? 'Done · ' + elapsed(Number(j.endedAt) - j.startedAt)
                : j.state === 'stopped'
                  ? 'Stopped'
                  : 'Failed' + (j.code != null ? ' · exit ' + j.code : '');
          return el(
            'div',
            { class: 'job' + (job === j ? ' on' : ''), 'data-job': String(j.id) },
            el(
              'button',
              {
                class: 'row',
                role: 'tab',
                'aria-selected': job === j ? 'true' : 'false',
                style: 'gap:8px;min-width:0',
                title: j.title + (j.cwd ? ' · ' + tildify(j.cwd, S.home) : ''),
                onclick: () => {
                  r.activeJob = j.id;
                  if (stack) {
                    schedule();
                    scheduleLog();
                  } else {
                    S.config.outOpen = true;
                    applyLayout();
                    render();
                  }
                },
              },
              el('span', { class: 'dot ' + JOB_DOT[j.state] }),
              el(
                'span',
                { class: 't ell ' + (job === j ? 'white' : '') },
                j.title.replace(/^vtex /, ''),
                j.tagName
                  ? el('span', { class: 'mute', style: 'font-family:var(--sans);font-size:11.5px' }, '  ' + j.tagName)
                  : null,
              ),
              el('span', { class: 'tiny nowrap ' + JOB_DOT[j.state] }, meta),
            ),
            j.state === 'running'
              ? el(
                  'button',
                  { class: 'x', 'aria-label': 'Stop ' + j.title, title: 'Stop', onclick: () => stopJob(j) },
                  ic('stop', 12),
                )
              : el(
                  'button',
                  { class: 'x', 'aria-label': 'Close ' + j.title, title: 'Close', onclick: () => closeJob(env, j) },
                  ic('close', 11),
                ),
          );
        })
      : el(
          'span',
          { class: 'tiny mute ell', style: 'padding:0 4px' },
          'of ' + env.name + ' · every command you run shows up here',
        ),
  );
  if (job && (shownJob !== job.id || shownWidth !== jobs.clientWidth)) {
    shownJob = job.id;
    shownWidth = jobs.clientWidth;
    const on = jobs.querySelector<HTMLElement>('.job.on');
    if (on) {
      const a = on.offsetLeft,
        z = a + on.offsetWidth;
      if (a < jobs.scrollLeft) jobs.scrollLeft = a - 8;
      else if (z > jobs.scrollLeft + jobs.clientWidth) jobs.scrollLeft = z - jobs.clientWidth + 8;
    }
  }
  fill(
    $('#ohr') as HTMLElement,
    finished.length > 1
      ? el(
          'button',
          {
            class: 'btn sm',
            'data-tip': 'Close the commands that already ended',
            onclick: () => {
              r.jobs = r.jobs.filter((j) => j.state === 'running');
              r.activeJob = r.jobs.at(-1)?.id ?? null;
              schedule();
              scheduleLog();
            },
          },
          'Clear',
        )
      : null,
    stack
      ? dockButtons()
      : [
          el(
            'button',
            {
              class: 'iconbtn',
              'aria-label': S.omax ? 'Back to the split view' : 'Use the whole work area',
              'data-tip': S.omax ? 'Back to the split view' : 'Use the whole work area',
              onclick: () => toggleOutMax(),
            },
            ic(S.omax ? 'shrink' : 'grow', 15),
          ),
          el(
            'button',
            {
              class: 'iconbtn',
              'aria-label': open ? 'Close the output' : 'Open the output',
              'aria-expanded': open ? 'true' : 'false',
              'data-tip': open ? 'Close the output' : 'Open the output',
              onclick: () => setOutput(!open),
            },
            ic(open ? 'chev' : 'chevup', 16),
          ),
        ],
  );
  const running = job && job.state === 'running';
  const send = (text: string): void => sendInput(job, text);
  fill(
    $('#composer') as HTMLElement,
    running
      ? el(
          'div',
          { class: 'composer' + (job.ask ? ' ask' : '') },
          ...(job.inputClosed
            ? [el('span', { class: 'small mute grow' }, 'The command takes no more replies')]
            : [
                job.ask ? el('span', { class: 'small amber b nowrap' }, 'The command is asking you something') : null,
                el(
                  'label',
                  { class: 'grow', style: 'display:flex;min-width:60px' },
                  el('span', { class: 'sr' }, 'Reply to the running command'),
                  el('input', {
                    type: 'text',
                    'data-fid': 'composer',
                    placeholder: 'Type a reply and press Enter…',
                    value: S.composerText || '',
                    oninput: (ev: Event) => {
                      if (ev.target instanceof HTMLInputElement) S.composerText = ev.target.value;
                    },
                    onkeydown: (ev: KeyboardEvent) => {
                      if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) {
                        send(ev.target.value + '\n');
                        S.composerText = '';
                        ev.target.value = '';
                      }
                    },
                  }),
                ),
                el('button', { class: 'pillbtn green', onclick: () => send('y\n') }, 'Yes'),
                el('button', { class: 'pillbtn amber', onclick: () => send('n\n') }, 'No'),
                el('button', { class: 'pillbtn', onclick: () => send('\n') }, 'Enter ⏎'),
              ]),
          el('button', { class: 'btn danger sm', onclick: () => stopJob(job) }, ic('stop', 11), 'Stop'),
        )
      : [],
  );
}
