import type { Child } from '../ui/dom.js';
import { el } from '../ui/dom.js';
import { ic } from '../ui/icons.js';
import { setDock, setDrawer, setTerminal, stacked, toggleMax } from './layout.js';
import { agentState, runningJobs } from './selectors.js';
import type { DockMode } from './state.js';
import { S, curEnv } from './state.js';

export function segView(): HTMLDivElement {
  const env = curEnv(),
    mode = document.body.dataset.drawer === 'closed' ? '' : S.config.dock === 'terminal' ? 'terminal' : 'output';
  const run = env ? runningJobs(env).length : 0,
    agent = env ? agentState(env) : null;
  const b = (id: DockMode, label: string, mark: Child): HTMLButtonElement =>
    el(
      'button',
      {
        class: mode === id ? 'on' : '',
        role: 'tab',
        'aria-selected': mode === id ? 'true' : 'false',
        onclick: () => setDock(id),
      },
      label,
      mark,
    );
  return el(
    'div',
    { class: 'seg dseg', role: 'tablist', 'aria-label': 'Panel' },
    b('output', 'Output', run ? el('span', { class: 'dot blue', title: run + ' running' }) : null),
    b(
      'terminal',
      'Terminal',
      agent === 'needs'
        ? el('span', { class: 'dot amber', title: 'Claude needs you' })
        : agent === 'working'
          ? el('span', { class: 'ring', title: 'Claude is working' })
          : null,
    ),
  );
}
export const dockButtons = (): (HTMLButtonElement | null)[] => [
  el(
    'button',
    {
      class: 'iconbtn',
      'aria-label': S.max ? 'Back to the split view' : 'Use the whole window',
      'data-tip': S.max ? 'Back to the split view' : 'Use the whole window',
      onclick: () => toggleMax(),
    },
    ic(S.max ? 'shrink' : 'grow', 15),
  ),
  stacked() && !S.max
    ? el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'Close the panel',
          'data-tip': 'Close the panel',
          onclick: () => setDrawer(false),
        },
        ic('chev', 16),
      )
    : null,
  !stacked() && !S.max
    ? el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'Hide the terminal',
          'data-tip':
            'Hide the terminal (' + (S.platform === 'darwin' ? '⌘J' : 'Ctrl J') + '). Its sessions keep running',
          onclick: () => setTerminal(false),
        },
        ic('right', 16),
      )
    : null,
];
