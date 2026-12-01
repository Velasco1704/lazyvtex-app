import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEnv, fakeProject, resetState } from '../../../app/shell/fake-state.js';
import { paletteItems } from '../../../app/shell/palette.js';
import { paneView, tabList } from '../../../app/shell/tabs.js';
import type { Env, TerminalSession } from '../../../app/state.js';
import { S, rt, tx } from '../../../app/state.js';
import type { ExecResult } from '../../../platform/desktop.js';
import { setDesktop } from '../../../platform/desktop.js';
import { fakeDesktop } from '../../../platform/fake-desktop.js';
import { fill } from '../../../ui/dom.js';
import { makeSession } from '../../terminal/sessions.js';
import { agentsUi, refreshAgents, resetAgents } from '../service.js';
import { graphProbe } from './graph.js';
import { paneAgents, resetAgentsPane } from './pane.js';

vi.mock('../../../app/config.js', () => ({ saveConfig: vi.fn() }));
vi.mock('../../../app/scheduler.js', () => ({ schedule: vi.fn(), render: vi.fn() }));
vi.mock('../../environments/index.js', async (original) => ({
  ...(await original<typeof import('../../environments/index.js')>()),
  selectEnv: vi.fn((env: Env) => {
    S.config.selected = env.id;
  }),
}));

const qa: Env = fakeEnv('qa', { name: 'COL QA', folder: '/work/col' }),
  prod: Env = fakeEnv('prod', { name: 'COL', folder: '/work/prod' });
let host: HTMLElement,
  answers: Record<string, string[]> = {};
const iso = (ago: number): string => new Date(Date.now() - ago * 1000).toISOString();
const sessionIn = (command: string): string => /\nS=(\S+)\n/.exec(command)?.[1] ?? '';
const reply = (command: string): ExecResult => ({
  stdout: ['@scan\t' + sessionIn(command), ...(answers[sessionIn(command)] ?? [])].join('\n') + '\n',
  stderr: '',
  code: 0,
});
function open(env: Env, title: string, state: TerminalSession['state'] = 'idle'): TerminalSession {
  const s = makeSession(env, 'claude', { dir: env.folder + '/store-theme', title });
  s.state = state;
  tx(env).sessions.push(s);
  return s;
}
const show = (): HTMLElement => {
  fill(host, paneAgents(qa));
  return host;
};
const read = async (): Promise<HTMLElement> => {
  await refreshAgents(true);
  return show();
};
const all = (selector: string): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(selector)];
const one = (selector: string): HTMLElement => {
  const node = host.querySelector<HTMLElement>(selector);
  if (!node) throw new Error('Nothing matches ' + selector);
  return node;
};
const text = (selector: string): string[] => all(selector).map((n) => n.textContent ?? '');
const key = (node: Element, name: string): boolean =>
  node.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
const withSubs = (): string[] => [
  '@file\tmain\t900\t' + iso(900) + '\t' + iso(5) + '\tclaude-fable-5-2',
  'G\tF\tmsg_1\t1500\t500\t10000\t400',
  'N\tBash\t4',
  'N\tAgent\t2',
  'N\tAskUserQuestion\t1',
  'A\t' + iso(300) + '\tscout\tcompleted\tok',
  'P\t' + iso(900) + '\tFix the minicart total',
  'U\t' + iso(800) + '\tspawn1\tAgent\t{"description":"Map the checkout"}',
  'U\t' + iso(8) + '\tb9\tBash\t{"command":"npm test","description":"Run the tests"}',
  'R\t' + iso(5) + '\tb9\terr',
  '@subs\t4',
  '@meta\tscout\t{"agentType":"Explore","description":"Map the checkout","toolUseId":"spawn1","model":"claude-haiku-5-5","finished":true}',
  '@file\tscout\t300\t' + iso(790) + '\t' + iso(310) + '\tclaude-haiku-5-5',
  'G\tF\tmsg_2\t40\t60\t900\t0',
  'N\tGrep\t2',
  'U\t' + iso(700) + '\tg1\tGrep\t{"pattern":"total"}',
  'R\t' + iso(698) + '\tg1\tok',
  'U\t' + iso(600) + '\tg2\tGrep\t{"pattern":"minicart"}',
  'R\t' + iso(599) + '\tg2\terr',
  '@meta\twriter\t{"agentType":"general-purpose","description":"Write the fix","toolUseId":"spawn2"}',
  '@file\twriter\t200\t' + iso(120) + '\t' + iso(3) + '\tclaude-fable-5-2',
  'G\tF\tmsg_3\t10\t20\t12000\t370',
  'N\tEdit\t1',
  'U\t' + iso(3) + '\te1\tEdit\t{"file_path":"/work/col/store-theme/react/Minicart.tsx"}',
];

beforeEach(() => {
  resetState([qa, prod]);
  resetAgents();
  resetAgentsPane();
  answers = {};
  rt(qa).projects = [fakeProject('/work/col/store-theme', 'store-theme')];
  S.tab = 'agents';
  host = document.createElement('div');
  document.body.replaceChildren(host);
  setDesktop(
    fakeDesktop({
      native: true,
      terminal: {
        create: () => {
          throw new Error('no native terminal is created in this test');
        },
        setOccluders: () => Promise.resolve(),
      },
      childProcess: {
        exec: (command: string) => Promise.resolve(reply(command)),
        spawn: () => {
          throw new Error('nothing is spawned in this test');
        },
      },
    }),
  );
});
afterEach(() => {
  resetAgentsPane();
  resetAgents();
  setDesktop(null);
});

describe('the Agents tab without a session', () => {
  it('says so and offers the button that starts Claude Code', () => {
    show();
    expect(one('.agempty').textContent).toContain('No Claude Code session is running');
    expect(one('.agpane').classList.contains('none')).toBe(true);
    one('.agempty button.primary').click();
    expect(tx(qa).sessions.map((s) => s.kind)).toEqual(['claude']);
    expect(show().querySelector('.agempty')).toBe(null);
    expect(text('.agtitle')).toEqual(['Claude Code in store-theme']);
  });
});

describe('the fleet', () => {
  it('shows every session as a card with its title, model, place, status, time and tokens', async () => {
    const a = open(qa, 'Fix the minicart total', 'working'),
      b = open(prod, 'Review the header', 'needs');
    answers[a.claudeId ?? ''] = withSubs();
    answers[b.claudeId ?? ''] = ['@file\tmain\t50\t' + iso(60) + '\t' + iso(30) + '\tclaude-opus-4-5-20251101'];
    await read();
    expect(text('.agtitle')).toEqual(['Fix the minicart total', 'Review the header']);
    expect(text('.agmeta')).toEqual(['Fable 5.2 · COL QA · store-theme', 'Opus 4.5 · COL · store-theme']);
    expect(text('.agcard .agword')).toEqual(['Running', 'Needs you']);
    expect(text('.agcard .agtok')).toEqual(['25.8k tokens', '0 tokens']);
    expect(one('.agcard .agtok').title).toBe('1.6k in · 580 out · 22.9k cache read · 770 cache written');
    expect(one('.agcard .agtime').textContent).toMatch(/^15m 0\ds$/);
    expect(text('.agmain .agtime')[1]).toBe('30s');
    expect(all('.agcard .agstat .agglyph').map((g) => g.className)).toEqual(['agglyph running', 'agglyph waiting']);
  });
  it('sums the fleet in a bar that readers hear when it changes', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    open(prod, 'Review the header', 'needs');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    const totals = one('.agtotals');
    expect([totals.getAttribute('aria-live'), totals.getAttribute('role')]).toEqual(['polite', 'status']);
    expect(text('.agtotal')).toEqual(['4 agents', '2 running', '1 needs you', '25.8k tokens']);
    expect(one('.agtotals')).toBe(show().querySelector('.agtotals'));
  });
  it('puts the ring and its phrase under each card, the most urgent first', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    open(prod, 'Review the header');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    expect(text('.agphrase')).toEqual(['1/2 running', 'No sub-agents']);
    expect(all('.agpie').map((p) => p.getAttribute('d'))).toEqual(['M0 0L0 -4A4 4 0 0 1 0 4Z', '']);
  });
  it('opens the tree of the first agent, with its sub-agents as tree items that spell their status out', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    open(prod, 'Review the header');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    const [first, second] = all('.agcard'),
      tree = one('.agtree');
    expect([first?.getAttribute('aria-expanded'), second?.getAttribute('aria-expanded')]).toEqual(['true', 'false']);
    expect(first?.getAttribute('aria-controls')).toBe(tree.id);
    expect(second?.hasAttribute('aria-controls')).toBe(false);
    expect([tree.getAttribute('role'), tree.getAttribute('aria-label')]).toEqual([
      'tree',
      'Sub-agents of Fix the minicart total',
    ]);
    expect(all('.agsubcard').map((c) => [c.getAttribute('role'), c.getAttribute('aria-label')])).toEqual([
      ['treeitem', 'Explore, Done: Map the checkout'],
      ['treeitem', 'general-purpose, Running: Write the fix'],
    ]);
    expect(text('.agsubcard .agword')).toEqual(['Done', 'Running']);
    expect(text('.agsubcard .agtok')).toEqual(['1k tokens', '12.4k tokens']);
    expect(text('.agsubcard .agtime')[0]).toBe('8m 00s');
    expect(one('.agolder').textContent).toBe('2 older sub-agents are not listed');
    expect(all('.agmain').map((m) => m.className)).toEqual(['agmain open', 'agmain dim']);
  });
  it('folds the open tree on a second click and opens another one on a click', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    open(prod, 'Review the header');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    all('.agcard')[0]?.click();
    show();
    expect(host.querySelector('.agtree')).toBe(null);
    expect(all('.agmain').map((m) => m.className)).toEqual(['agmain', 'agmain']);
    all('.agcard')[1]?.click();
    show();
    expect(all('.agcard').map((c) => c.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    expect(one('.agtree').getAttribute('role')).toBe('status');
    expect(one('.agnone').textContent).toBe('No sub-agents yet. They show up here when this session starts one.');
    expect(one('.agnone')).toBe(show().querySelector('.agnone'));
    expect(one('.agmain.open .agslot').children.length + one('.agside').children.length).toBe(1);
  });
  it('keeps every card in its place across renders, so nothing plays twice', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    const before = [...all('.agmain'), ...all('.agsubcard'), one('.agfleet'), one('.agpane')];
    a.state = 'needs';
    show();
    expect([...all('.agmain'), ...all('.agsubcard'), one('.agfleet'), one('.agpane')]).toEqual(before);
    expect(text('.agcard .agword')).toEqual(['Needs you']);
  });
  it('moves between the main agents with the arrows, Home and End, and keeps one of them in the tab order', async () => {
    open(qa, 'One');
    open(qa, 'Two');
    open(prod, 'Three');
    await read();
    const cards = all('.agcard');
    expect(cards.map((c) => c.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    cards[0]?.focus();
    expect(key(cards[0] ?? host, 'ArrowDown')).toBe(false);
    expect(document.activeElement).toBe(cards[1]);
    expect(cards.map((c) => c.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
    expect(all('.agterm').map((c) => c.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
    key(cards[1] ?? host, 'End');
    expect(document.activeElement).toBe(cards[2]);
    key(cards[2] ?? host, 'ArrowDown');
    expect(document.activeElement).toBe(cards[2]);
    key(cards[2] ?? host, 'Home');
    expect(document.activeElement).toBe(cards[0]);
    key(cards[0] ?? host, 'ArrowUp');
    expect(document.activeElement).toBe(cards[0]);
    expect(key(cards[0] ?? host, 'j')).toBe(true);
  });
  it('opens the steps of a sub-agent in a small window that Esc closes, with the focus back on its card', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    const scout = all('.agsubcard')[0];
    expect([scout?.getAttribute('aria-haspopup'), scout?.getAttribute('aria-expanded')]).toEqual(['dialog', 'false']);
    scout?.click();
    show();
    const steps = one('.agsteps');
    expect([steps.getAttribute('role'), steps.getAttribute('aria-label')]).toEqual([
      'dialog',
      'Steps of Explore: Map the checkout',
    ]);
    expect(all('.agsubcard')[0]?.getAttribute('aria-expanded')).toBe('true');
    expect(all('.agstep').map((row) => [...row.children].slice(1).map((c) => c.textContent))).toEqual([
      ['Grep', 'total', '2s'],
      ['Grep', 'minicart', 'Failed'],
    ]);
    expect(all('.agstep').map((row) => row.className)).toEqual(['agstep done', 'agstep failed']);
    scout?.focus();
    key(steps, 'Escape');
    show();
    expect(host.querySelector('.agsteps')).toBe(null);
    expect(document.activeElement).toBe(all('.agsubcard')[0]);
    all('.agsubcard')[1]?.click();
    show();
    expect(text('.agstep .agend')).toEqual(['Running']);
    key(all('.agsubcard')[1] ?? host, 'Escape');
    show();
    expect(agentsUi().steps).toBe(null);
  });
  it('closes the steps on a click anywhere else', async () => {
    const a = open(qa, 'Fix the minicart total', 'working');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    all('.agsubcard')[0]?.click();
    show();
    one('.agsteps .agstep').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(agentsUi().steps).not.toBe(null);
    one('.agbar').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(agentsUi().steps).toBe(null);
  });
  it('shows a session in its terminal on a double click or from its Open terminal control', async () => {
    open(qa, 'One');
    const b = open(prod, 'Two');
    await read();
    const term = all('.agterm')[1];
    expect(term?.getAttribute('aria-label')).toBe('Open terminal of Two');
    term?.click();
    expect([S.config.selected, tx(prod).active]).toEqual(['prod', b.id]);
    S.config.selected = 'qa';
    all('.agcard')[1]?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(S.config.selected).toBe('prod');
    const open0 = all('.agcard')[0]?.getAttribute('aria-expanded');
    all('.agcard')[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    show();
    expect(all('.agcard')[0]?.getAttribute('aria-expanded')).toBe(open0);
  });
  it('says why a session has nothing to read', async () => {
    const s = makeSession(qa, 'claude', { resume: true });
    tx(qa).sessions.push(s);
    show();
    expect(one('.agnone').textContent).toBe(
      'This conversation was continued without its id, so its transcript cannot be read.',
    );
    open(qa, 'Fresh');
    tx(qa).sessions.shift();
    show();
    expect(one('.agnone').textContent).toBe('Reading the transcript of this session…');
  });
  it('lets the clock of a running agent tick without a render, and stops the one of an agent that ended', async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['setInterval', 'clearInterval', 'Date'] });
    const a = open(qa, 'Fix the minicart total', 'working');
    answers[a.claudeId ?? ''] = withSubs();
    await read();
    const times = all('.agtime').map((n) => n.textContent);
    expect(all('.agtime').map((n) => !!n.dataset.agsince)).toEqual([true, false, true]);
    await vi.advanceTimersByTimeAsync(2100);
    const later = all('.agtime').map((n) => n.textContent);
    expect([later[0] !== times[0], later[1], later[2] !== times[2]]).toEqual([true, times[1], true]);
    vi.useRealTimers();
  });
});

describe('the graph', () => {
  const graph = async (): Promise<TerminalSession> => {
    const a = open(qa, 'Fix the minicart total', 'needs');
    open(prod, 'Review the header');
    answers[a.claudeId ?? ''] = withSubs();
    agentsUi().view = 'graph';
    await read();
    return a;
  };
  it('is chosen with the switch of the bar', async () => {
    open(qa, 'One');
    await read();
    expect(all('.agswitch button').map((b) => [b.textContent, b.getAttribute('aria-selected')])).toEqual([
      ['Fleet', 'true'],
      ['Graph', 'false'],
    ]);
    all('.agswitch button')[1]?.click();
    show();
    expect(host.querySelector('.agfleet')).toBe(null);
    expect(one('.aggraph').getAttribute('aria-label')).toBe('Agent graph');
  });
  it('draws the session, its sub-agents, the tools they call and you, each as a button that says what it is', async () => {
    await graph();
    expect(all('.aggnode').map((n) => [n.dataset.node, n.dataset.kind, n.dataset.status])).toEqual([
      ['lead', 'lead', 'waiting'],
      ['sub:scout', 'agent', 'done'],
      ['sub:writer', 'agent', 'working'],
      ['tool:Bash', 'tool', 'idle'],
      ['tool:Grep', 'tool', 'idle'],
      ['tool:Edit', 'tool', 'working'],
      ['you', 'user', 'idle'],
    ]);
    expect(one('.aggnode[data-node="sub:writer"]').getAttribute('aria-label')).toBe(
      'general-purpose, agent, working. Write the fix. Now: Edit: react/Minicart.tsx. In the last minute called Edit once. 12.4k tokens.',
    );
    expect(text('.aggnode[data-node="lead"] .aggline')).toEqual(['Fable 5.2 · Needs you']);
    expect(text('.aggnode[data-node="sub:scout"] .aggline')).toEqual(['Done']);
    expect(one('.aggnode[data-node="lead"] .aggbadge').children.length).toBe(1);
    expect(one('.aggnode[data-node="sub:scout"] .aggbadge').children.length).toBe(0);
    expect(all('.agglink').length).toBe(7);
  });
  it('gives the same picture as text in a list that only readers get', async () => {
    await graph();
    const items = text('.agsr li');
    expect(items.length).toBe(7);
    expect(items[1]).toBe('Explore, agent, done. Map the checkout. No calls in the last minute. 1k tokens.');
    expect(items[3]).toBe('Bash, tool, idle. Tool · 4 calls. Called once in the last minute.');
    expect(one('.aggsvg').getAttribute('aria-hidden')).toBe('true');
  });
  it('announces who needs you or failed with chips that open that node', async () => {
    await graph();
    expect(one('.aggchips').getAttribute('aria-live')).toBe('polite');
    expect(text('.aggchip')).toEqual(['Fix the minicart total needs you']);
    one('.aggchip').click();
    show();
    expect(agentsUi().node).toBe('lead');
  });
  it('opens a card on a click with what the node is, what it does and its latest calls, and Esc closes it', async () => {
    await graph();
    const writer = one('.aggnode[data-node="sub:writer"]');
    expect(writer.getAttribute('aria-expanded')).toBe('false');
    writer.click();
    show();
    const card = one('.aggcard');
    expect([card.getAttribute('role'), card.getAttribute('aria-label')]).toEqual(['dialog', 'general-purpose']);
    await Promise.resolve();
    expect(document.activeElement).toBe(one('.aggcard button[aria-label="Close"]'));
    expect(text('.aggkind')).toEqual(['Agentworking']);
    expect(text('.aggdetail')).toEqual(['Write the fix']);
    expect(text('.aggdoing')).toEqual(['Now Edit: react/Minicart.tsx']);
    expect(text('.aggstats')).toEqual(['1 call in the last minute · 12.4k tokens']);
    expect(all('.aggcall').map((c) => [...c.children].map((x) => x.textContent))).toEqual([
      ['Edit: react/Minicart.tsx', 'Running'],
    ]);
    expect(one('.aggnode[data-node="sub:writer"]').getAttribute('aria-expanded')).toBe('true');
    key(card, 'Escape');
    show();
    expect(host.querySelector('.aggcard')).toBe(null);
    expect(document.activeElement).toBe(one('.aggnode[data-node="sub:writer"]'));
    one('.aggnode[data-node="tool:Bash"]').click();
    show();
    expect(all('.aggcall').map((c) => [...c.children].map((x) => x.textContent))).toEqual([
      ['Bash: Run the tests', 'Failed'],
    ]);
  });
  it('keeps its root and its nodes across renders', async () => {
    const a = await graph();
    const before = [one('.aggraph'), one('.aggstage'), ...all('.aggnode'), ...host.querySelectorAll('.agglink')];
    a.state = 'working';
    show();
    expect([one('.aggraph'), one('.aggstage'), ...all('.aggnode'), ...host.querySelectorAll('.agglink')]).toEqual(
      before,
    );
    expect(one('.aggnode[data-node="lead"]').dataset.status).toBe('working');
    expect(host.querySelector('.aggchip')).toBe(null);
  });
  it('lights a link up for each new call when nothing may move, and for an old call not at all', async () => {
    const a = await graph();
    expect(graphProbe().sent).toBe(3);
    expect(graphProbe().travelling).toBe(0);
    answers[a.claudeId ?? ''] = [
      '@file\tmain\t950\t' + iso(900) + '\t' + iso(1) + '\tclaude-fable-5-2',
      'N\tBash\t1',
      'U\t' + iso(1) + '\tb10\tBash\t{"command":"git status"}',
    ];
    await read();
    expect(graphProbe().sent).toBe(4);
    answers[a.claudeId ?? ''] = ['@file\tmain\t990\t' + iso(900) + '\t' + iso(0) + '\t', 'R\t' + iso(0) + '\tb10\tok'];
    await read();
    expect(graphProbe().sent).toBe(5);
    await read();
    expect(graphProbe().sent).toBe(5);
  });
  it('lets you pick the session it draws when there is more than one', async () => {
    await graph();
    expect(all('.aggopt').map((o) => [o.textContent, o.getAttribute('aria-selected')])).toEqual([
      ['Fix the minicart total', 'true'],
      ['Review the header', 'false'],
    ]);
    all('.aggopt')[1]?.click();
    show();
    expect(all('.aggnode').map((n) => n.dataset.node)).toEqual(['lead', 'you']);
    expect(text('.aggnode[data-node="lead"] .aggname')).toEqual(['Review the header']);
  });
});

describe('the tab and its commands', () => {
  it('counts the sessions that are still alive on the tab and draws the pane in it', () => {
    const a = open(qa, 'One');
    open(prod, 'Two');
    tx(qa).sessions.push(makeSession(qa, 'shell', {}));
    const tab = (): unknown => tabList(qa).find(([id]) => id === 'agents');
    expect(tab()).toEqual(['agents', 'Agents', 2, 'bot', '#f5a8d8']);
    a.exited = true;
    expect(tab()).toEqual(['agents', 'Agents', 1, 'bot', '#f5a8d8']);
    fill(host, paneView(qa));
    expect(text('.agpane .agtitle')).toEqual(['One', 'Two']);
  });
  it('opens the fleet or the graph from the commands', () => {
    open(qa, 'One');
    S.tab = 'projects';
    const run = (label: RegExp): void =>
      paletteItems()
        .find((item) => label.test(item.label))
        ?.run();
    run(/^Agents: graph/);
    expect([S.tab, agentsUi().view]).toEqual(['agents', 'graph']);
    S.tab = 'projects';
    run(/^Agents: every Claude Code session/);
    expect([S.tab, agentsUi().view]).toEqual(['agents', 'fleet']);
  });
});
