import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';
import type { AgentFile, AgentLine } from './support/mock/types';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

interface Seeded {
  lead: string;
  quiet: string;
  asking: string;
  leadClaude: string;
  askingClaude: string;
}
interface Box {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const hideTerminal = (page: Page) =>
  page.evaluate(() => {
    const { S, applyLayout, render } = window.__lazyvtex;
    (S.config as unknown as { termOpen: boolean }).termOpen = false;
    applyLayout();
    render();
  });

const seed = (page: Page): Promise<Seeded> =>
  page.evaluate(async () => {
    const { S, createEnv, selectEnv, openSession, tx } = window.__lazyvtex,
      env = S.config.envs[0];
    const other = await createEnv({ name: 'QA', account: 'acme', workspace: '', folder: '/Users/daniel/dev/acme' });
    selectEnv(env);
    const lead = openSession(env, 'claude', { title: 'Fix the minicart total' })!,
      quiet = openSession(other, 'claude', { title: 'Review the header' })!,
      asking = openSession(env, 'claude', { title: 'Release notes' })!;
    const states: Record<string, string> = { [lead.id]: 'working', [quiet.id]: 'idle', [asking.id]: 'needs' };
    window.__agentStates = states;
    for (const s of [lead, quiet, asking])
      Object.defineProperty(s, 'state', { get: () => states[s.id], set: () => {}, configurable: true });
    const now = Date.now(),
      ago = (seconds: number) => now - seconds * 1000;
    window.__agentFiles = {
      [lead.claudeId!]: {
        main: {
          lines: [
            { at: ago(900), prompt: 'Fix the minicart total', tokens: [1200, 800, 90_000, 4000] },
            { at: ago(880), call: { id: 'r1', tool: 'Read', input: { file_path: '/apps/store/react/Minicart.tsx' } } },
            { at: ago(879), result: { id: 'r1' } },
            {
              at: ago(700),
              call: { id: 'a1', tool: 'Agent', input: { description: 'Map the checkout', subagent_type: 'Explore' } },
            },
            {
              at: ago(690),
              call: {
                id: 'a2',
                tool: 'Agent',
                input: { description: 'Write the fix', subagent_type: 'general-purpose' },
              },
            },
            { at: ago(689), result: { id: 'a2' }, agent: { id: 'writer', status: 'async_launched' } },
            {
              at: ago(650),
              call: { id: 'a3', tool: 'Agent', input: { description: 'Check the types', subagent_type: 'reviewer' } },
            },
            { at: ago(500), result: { id: 'a1' }, agent: { id: 'explore', status: 'completed' } },
            {
              at: ago(420),
              result: { id: 'a3', failed: true },
              agent: { id: 'types', status: 'completed', failed: true },
            },
            {
              at: ago(60),
              call: { id: 'b1', tool: 'Bash', input: { command: 'npm test', description: 'Run the tests' } },
            },
            { at: ago(50), result: { id: 'b1' }, tokens: [300, 2000, 400_000, 9000] },
          ],
        },
        subs: {
          explore: {
            model: 'claude-haiku-5-5',
            meta: { agentType: 'Explore', description: 'Map the checkout', toolUseId: 'a1', finished: true },
            lines: [
              { at: ago(699), call: { id: 'g1', tool: 'Grep', input: { pattern: 'orderForm.totalizers' } } },
              { at: ago(698), result: { id: 'g1' } },
              { at: ago(690), call: { id: 'g2', tool: 'Read', input: { file_path: '/apps/store/react/Totals.tsx' } } },
              { at: ago(688), result: { id: 'g2' }, tokens: [40, 900, 22_000, 3000] },
              { at: ago(505), tokens: [10, 300, 9000, 0] },
            ],
          },
          writer: {
            meta: { agentType: 'general-purpose', description: 'Write the fix', toolUseId: 'a2' },
            lines: [
              {
                at: ago(688),
                call: { id: 'w1', tool: 'Read', input: { file_path: '/apps/store/react/Minicart.tsx' } },
              },
              { at: ago(687), result: { id: 'w1' } },
              {
                at: ago(400),
                call: { id: 'w2', tool: 'Edit', input: { file_path: '/apps/store/react/Minicart.tsx' } },
              },
              { at: ago(399), result: { id: 'w2' } },
              { at: ago(200), call: { id: 'w3', tool: 'Bash', input: { command: 'yarn lint' } } },
              { at: ago(190), result: { id: 'w3', failed: true } },
              {
                at: ago(6),
                call: { id: 'w4', tool: 'Bash', input: { command: 'yarn test', description: 'Run the unit tests' } },
                tokens: [90, 4100, 310_000, 12_000],
              },
            ],
          },
          types: {
            meta: { agentType: 'reviewer', description: 'Check the types', toolUseId: 'a3', finished: true },
            lines: [
              { at: ago(649), call: { id: 't1', tool: 'Bash', input: { command: 'npx tsc --noEmit' } } },
              { at: ago(430), result: { id: 't1', failed: true }, tokens: [20, 500, 8000, 1500] },
            ],
          },
        },
        older: 2,
      },
      [quiet.claudeId!]: {
        main: { lines: [{ at: ago(4000), prompt: 'Review the header', tokens: [500, 900, 12_000, 2000] }] },
      },
      [asking.claudeId!]: {
        main: {
          lines: [
            { at: ago(120), prompt: 'Write the release notes', tokens: [700, 300, 30_000, 900] },
            { at: ago(100), call: { id: 'n1', tool: 'Bash', input: { command: 'git log --oneline' } } },
            { at: ago(99), result: { id: 'n1' } },
            { at: ago(30), call: { id: 'n2', tool: 'AskUserQuestion', input: { question: 'Which version is this?' } } },
          ],
        },
      },
    };
    tx(env).active = lead.id;
    return {
      lead: lead.id,
      quiet: quiet.id,
      asking: asking.id,
      leadClaude: lead.claudeId!,
      askingClaude: asking.claudeId!,
    };
  });

const addLines = (page: Page, session: string, file: string, lines: (Omit<AgentLine, 'at'> & { ago?: number })[]) =>
  page.evaluate(
    async ([sid, label, rows]) => {
      const files = window.__agentFiles![sid],
        target = label === 'main' ? files.main : files.subs![label];
      for (const row of rows) target.lines.push({ ...row, at: Date.now() - (row.ago ?? 0) * 1000 });
      await window.__lazyvtex.agents.refresh(true);
    },
    [session, file, lines] as const,
  );

const setState = (page: Page, id: string, state: string) =>
  page.evaluate(
    ([sid, next]) => {
      window.__agentStates![sid] = next;
      window.__lazyvtex.render();
    },
    [id, state] as const,
  );

const boxes = (page: Page, selector: string): Promise<Box[]> =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll<HTMLElement>(sel)].map((node) => {
        const r = node.getBoundingClientRect();
        return {
          id: node.dataset.node ?? node.dataset.key ?? node.dataset.agent ?? '',
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
        };
      }),
    selector,
  );

const overlaps = (all: Box[]): string[] => {
  const hits: string[] = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i],
        b = all[j];
      if (a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top + 0.5 && b.bottom > a.top + 0.5)
        hits.push(a.id + ' and ' + b.id);
    }
  return hits;
};

const wireEnds = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('.agfleet')!.getBoundingClientRect(),
      card = document.querySelector('.agmain.open .agcard')!.getBoundingClientRect(),
      subs = [...document.querySelectorAll('.agsubcard')].map((c) => c.getBoundingClientRect());
    return [...document.querySelectorAll<SVGPathElement>('.agwire')].map((path, i) => {
      const from = path.getPointAtLength(0),
        to = path.getPointAtLength(path.getTotalLength()),
        sub = subs[i];
      return {
        fromX: Math.abs(from.x - (card.right - root.left)),
        fromY: Math.abs(from.y - (card.top + card.height / 2 - root.top)),
        toX: Math.abs(to.x - (sub.left - root.left)),
        toY: Math.abs(to.y - (sub.top + sub.height / 2 - root.top)),
      };
    });
  });

const openAgents = async (page: Page) => {
  await page.locator('#tabs .tab[aria-label="Agents"]').click();
  await page.waitForSelector('#pane .agpane');
};

test('the fleet: every session as a card, its tree of sub-agents and their steps', async ({ app: page, errors }) => {
  let ids: Seeded;

  await test.step('without a session the tab says so and starts one', async () => {
    await openAgents(page);
    await page.waitForSelector('#pane .agempty');
    expect(await page.evaluate(() => (window.__agentReads || []).length)).toBe(0);
    await page.waitForTimeout(350);
    await shot(page, 'a-empty');
    await page.locator('.agempty button', { hasText: 'Start Claude Code' }).click();
    await until(page, () => document.querySelectorAll('#pane .agcard').length === 1);
    expect(await page.locator('#pane .agtitle').innerText()).toMatch(/^Claude Code in /);
    expect(await page.locator('#tabs .tab[aria-label="Agents"] .n').innerText()).toBe('1');
    await page.evaluate(() => {
      const { closeSession, curEnv, tx } = window.__lazyvtex;
      closeSession(curEnv(), tx(curEnv()).sessions[0]);
    });
    await page.waitForSelector('#pane .agempty');
  });

  await test.step('three sessions of two environments, and the tree of the first one', async () => {
    ids = await seed(page);
    await hideTerminal(page);
    await until(page, () => document.querySelectorAll('#pane .agsubcard').length === 3);
    expect(await page.locator('.agmeta').allInnerTexts()).toEqual([
      'Fable 5.2 · main · checkout-ui',
      'Fable 5.2 · main · checkout-ui',
      'Fable 5.2 · QA · acme',
    ]);
    expect(await page.locator('.agcard .agword').allInnerTexts()).toEqual(['Running', 'Needs you', 'Idle']);
    expect(await page.locator('.agtotal').allInnerTexts()).toEqual([
      '6 agents',
      '2 running',
      '1 needs you',
      '926k tokens',
    ]);
    expect(await page.locator('.agphrase').allInnerTexts()).toEqual(['1/3 failed', 'No sub-agents', 'No sub-agents']);
    expect(await page.locator('.agolder').innerText()).toBe('2 older sub-agents are not listed');
    expect(await page.locator('.agtree').getAttribute('aria-label')).toBe('Sub-agents of Fix the minicart total');
  });

  await test.step('cards have one height each, on one grid, and a status change moves nothing', async () => {
    const heights = async (sel: string) => [
      ...new Set((await boxes(page, sel)).map((b) => Math.round(b.bottom - b.top))),
    ];
    expect(await heights('.agcard')).toEqual([84]);
    expect(await heights('.agsubcard')).toEqual([54]);
    const lefts = [...new Set((await boxes(page, '.agsubcard')).map((b) => Math.round(b.left)))];
    expect(lefts.length).toBe(1);
    await page.waitForTimeout(700);
    const before = [...(await boxes(page, '.agmain')), ...(await boxes(page, '.agsubcard'))];
    await setState(page, ids.lead, 'needs');
    expect(await page.locator('.agcard .agword').first().innerText()).toBe('Needs you');
    expect([...(await boxes(page, '.agmain')), ...(await boxes(page, '.agsubcard'))]).toEqual(before);
    await setState(page, ids.lead, 'working');
    expect(
      await page.locator('.agl2').evaluateAll((rows) => rows.map((r) => getComputedStyle(r).fontVariantNumeric)),
    ).toContain('tabular-nums');
  });

  await test.step('connectors leave the open card and meet each sub-agent exactly', async () => {
    const ends = await wireEnds(page);
    expect(ends.length).toBe(3);
    for (const end of ends) {
      expect(end.fromX).toBeLessThan(0.75);
      expect(end.fromY).toBeLessThan(0.75);
      expect(end.toX).toBeLessThan(0.75);
      expect(end.toY).toBeLessThan(0.75);
    }
    expect(
      await page.evaluate(() => {
        const wires = document.querySelector('.agwires')!;
        return [wires.getAttribute('aria-hidden'), getComputedStyle(wires).pointerEvents];
      }),
    ).toEqual(['true', 'none']);
    expect(await page.locator('.agwire.muted').count()).toBe(0);
  });

  await test.step('the others fade back, and the pointer brings one forward', async () => {
    await page.mouse.move(700, 700);
    await page.waitForTimeout(450);
    const fade = () => page.locator('.agmain').evaluateAll((all) => all.map((m) => getComputedStyle(m).opacity));
    expect(await fade()).toEqual(['1', '0.5', '0.5']);
    await page.locator('.agmain').nth(1).hover();
    await page.waitForTimeout(450);
    expect(await fade()).toEqual(['1', '1', '0.5']);
    await page.mouse.move(700, 700);
    await page.evaluate(() => window.__lazyvtex.render());
    await page.waitForTimeout(450);
    expect(
      await page.locator('.agswitch .gpill').evaluate((pill) => getComputedStyle(pill).backgroundColor),
      'the pill of the switch keeps its colour after a render',
    ).not.toBe('rgba(0, 0, 0, 0)');
    await shot(page, 'a-fleet');
  });

  await test.step('a render keeps the cards and replays nothing', async () => {
    await page.evaluate(() => {
      for (const node of document.querySelectorAll('.agmain, .agsubcard, .agwire, .agfleet'))
        (node as unknown as { kept: boolean }).kept = true;
      window.__lazyvtex.render();
      window.__lazyvtex.render();
    });
    const state = await page.evaluate(() => ({
      kept: [...document.querySelectorAll('.agmain, .agsubcard, .agwire, .agfleet')].every(
        (node) => (node as unknown as { kept?: boolean }).kept,
      ),
      playing: document
        .getAnimations()
        .filter(
          (a) =>
            (a.effect as KeyframeEffect).target?.closest?.('.agtree, .agwires') &&
            a.playState === 'running' &&
            a.effect?.getComputedTiming().iterations !== Infinity,
        ).length,
      rising: document.querySelectorAll('.agsubcard.rise').length,
    }));
    expect(state).toEqual({ kept: true, playing: 0, rising: 0 });
  });

  await test.step('a sub-agent that starts rises in with its own connector', async () => {
    await page.evaluate((sid) => {
      const file: AgentFile = {
        meta: { agentType: 'Explore', description: 'Find the tests', toolUseId: 'a9' },
        lines: [{ at: Date.now() - 1000, call: { id: 'f1', tool: 'Glob', input: { pattern: '**/*.test.tsx' } } }],
      };
      window.__agentFiles![sid].subs!.finder = file;
      return window.__lazyvtex.agents.refresh(true);
    }, ids.leadClaude);
    await until(page, () => document.querySelectorAll('#pane .agsubcard').length === 4);
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('.agsubcard')].map((n) => !!(n as unknown as { kept?: boolean }).kept),
      ),
    ).toEqual([true, true, true, false]);
    await page.waitForTimeout(900);
    const ends = await wireEnds(page);
    expect(ends.length).toBe(4);
    expect(Math.max(...ends.map((e) => Math.max(e.fromX, e.fromY, e.toX, e.toY)))).toBeLessThan(0.75);
    expect(await page.locator('.agphrase').first().innerText()).toBe('1/4 failed');
    expect(await page.locator('.agtotal').first().innerText()).toBe('7 agents');
  });

  await test.step('the steps of a sub-agent open under its card and Esc closes them', async () => {
    const card = page.locator('.agsubcard', { hasText: 'Write the fix' });
    await card.click();
    await page.waitForSelector('.agsteps');
    expect(await page.locator('.agsteps').getAttribute('aria-label')).toBe('Steps of general-purpose: Write the fix');
    expect(await card.getAttribute('aria-expanded')).toBe('true');
    expect(await page.locator('.agstep').evaluateAll((rows) => rows.map((r) => r.textContent))).toEqual([
      'Readreact/Minicart.tsx1s',
      'Editreact/Minicart.tsx1s',
      'Bashyarn lintFailed',
      'BashRun the unit testsRunning',
    ]);
    await page.waitForTimeout(700);
    const under = await page.evaluate(() => {
      const steps = document.querySelector('.agsteps')!.getBoundingClientRect(),
        from = document.querySelector('.agsubcard[aria-expanded="true"]')!.getBoundingClientRect(),
        pane = document.querySelector('#pane')!.getBoundingClientRect();
      return [steps.top - from.bottom, steps.left - from.left, steps.right <= pane.right];
    });
    expect(under).toEqual([6, 0, true]);
    await shot(page, 'a-steps');
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('.agsteps'));
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe(ids.lead + '/writer');
    await card.click();
    await page.waitForSelector('.agsteps');
    await page.locator('.agbar').click({ position: { x: 5, y: 5 } });
    await until(page, () => !document.querySelector('.agsteps'));
  });

  await test.step('a tree that folds leaves bottom first while its connectors pull back', async () => {
    await page.locator('.agcard').first().click();
    await until(page, () => !document.querySelector('.agtree'));
    const leaving = await page.evaluate(() => ({
      tree: !!document.querySelector('.agtree'),
      ghosts: document.querySelectorAll('.agghost .agsubghost').length,
      hidden: document.querySelector('.agghost')?.getAttribute('aria-hidden'),
      delays: [...document.querySelectorAll('.agsubghost')].map((g) => getComputedStyle(g).animationDelay),
      wires: [document.querySelectorAll('.agwire').length, document.querySelectorAll('.agwireout').length],
    }));
    expect(leaving).toEqual({
      tree: false,
      ghosts: 4,
      hidden: 'true',
      delays: ['0.09s', '0.06s', '0.03s', '0s'],
      wires: [0, 4],
    });
    await until(page, () => !document.querySelector('.agghost') && !document.querySelector('.agwireout'));
    expect(await page.locator('.agmain.dim').count()).toBe(0);
    await page.locator('.agcard').first().click();
    await until(page, () => document.querySelectorAll('.agsubcard').length === 4);
  });

  await test.step('the keyboard moves between the main agents and on into the open tree', async () => {
    await page.locator('.agcard').first().focus();
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement?.closest('.agmain')?.getAttribute('data-agent'))).toBe(
      ids.asking,
    );
    await page.keyboard.press('End');
    expect(await page.evaluate(() => document.activeElement?.closest('.agmain')?.getAttribute('data-agent'))).toBe(
      ids.quiet,
    );
    await page.keyboard.press('Enter');
    await until(page, () => document.activeElement?.getAttribute('aria-expanded') === 'true');
    expect(await page.locator('.agnone').innerText()).toMatch(/^No sub-agents yet/);
    await page.waitForTimeout(500);
    const centred = await page.evaluate(() => {
      const tree = document.querySelector('.agtree')!.getBoundingClientRect(),
        card = document.querySelector('.agmain.open .agcard')!.getBoundingClientRect();
      return Math.abs(tree.top + tree.height / 2 - (card.top + card.height / 2));
    });
    expect(centred, 'the tree stands centred on its agent').toBeLessThanOrEqual(1);
    await page.keyboard.press('Space');
    await until(page, () => !document.querySelector('.agtree'));
    expect(await page.locator('.agmain.dim').count()).toBe(0);
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await until(page, () => document.querySelectorAll('.agsubcard').length === 4);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(
      'Open terminal of Fix the minicart total',
    );
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('treeitem');
    const ring = await page.evaluate(() => {
      const s = getComputedStyle(document.activeElement!);
      return [s.outlineStyle, s.outlineWidth];
    });
    expect(ring).toEqual(['solid', '2px']);
  });

  await test.step('a double click shows the session in the terminal of its environment', async () => {
    await page.locator('.agcard').nth(2).dblclick();
    await until(page, () => document.body.dataset.term === 'open');
    const shown = await page.evaluate(() => {
      const { S, curEnv, activeSession } = window.__lazyvtex;
      return [curEnv().name, activeSession(curEnv())?.id, S.tab];
    });
    expect(shown).toEqual(['QA', ids.quiet, 'agents']);
    await hideTerminal(page);
    await page.locator('.agterm').first().click();
    await until(page, () => window.__lazyvtex.curEnv().name === 'main');
    expect(await page.evaluate(() => window.__lazyvtex.activeSession(window.__lazyvtex.curEnv())?.id)).toBe(ids.lead);
    await hideTerminal(page);
  });

  await test.step('the files are read every few seconds, and only while this tab is shown', async () => {
    const reads = () => page.evaluate(() => window.__agentReads!.length);
    const offsets = await page.evaluate((sid) => {
      const mine = window.__agentReads!.filter((r) => r.session === sid);
      return [mine[0].offsets, mine[mine.length - 1].offsets.main > 0];
    }, ids.leadClaude);
    expect(offsets, 'the first read starts at the top, the next ones where it stopped').toEqual([{}, true]);
    await page.locator('#tabs .tab[aria-label="Projects"]').click();
    await page.waitForSelector('#pane .arow');
    const away = await reads();
    await page.waitForTimeout(4600);
    expect(await reads()).toBe(away);
    await openAgents(page);
    await until(page, (n: number) => window.__agentReads!.length > n, away);
  });

  expect(errors).toEqual([]);
});

test('the graph: a session, its sub-agents and the tools they call, with a pulse for every call', async ({
  app: page,
  errors,
}) => {
  const ids = await seed(page);
  await hideTerminal(page);
  await openAgents(page);
  await page.locator('.agswitch button', { hasText: 'Graph' }).click();
  await until(page, () => document.querySelectorAll('.aggnode.in').length === 9);
  const probe = () => page.evaluate(() => window.__lazyvtex.agents.graph());
  const rest = () => until(page, () => !window.__lazyvtex.agents.graph().running);

  await test.step('the lead is in the middle, sub-agents on the inner orbit, tools and you around them', async () => {
    await rest();
    await page.waitForTimeout(500);
    const at = await page.evaluate(() => {
      const stage = document.querySelector('.aggstage')!.getBoundingClientRect(),
        far = (id: string) => {
          const dot = document.querySelector('.aggnode[data-node="' + id + '"] .aggdot')!.getBoundingClientRect();
          return Math.hypot(
            dot.left + dot.width / 2 - (stage.left + stage.width / 2),
            (dot.top + dot.height / 2 - (stage.top + stage.height / 2)) * (stage.width / stage.height),
          );
        };
      return {
        ids: [...document.querySelectorAll<HTMLElement>('.aggnode')].map((n) => n.dataset.node),
        lead: far('lead'),
        subs: ['sub:explore', 'sub:writer', 'sub:types'].map(far),
        tools: ['tool:Bash', 'tool:Read', 'tool:Grep', 'tool:Edit', 'you'].map(far),
        height: stage.height,
        ratio: stage.height / stage.width,
      };
    });
    expect(at.ids).toEqual([
      'lead',
      'sub:explore',
      'sub:writer',
      'sub:types',
      'tool:Bash',
      'tool:Read',
      'tool:Edit',
      'tool:Grep',
      'you',
    ]);
    expect(at.lead).toBeLessThan(30);
    expect(Math.max(...at.subs)).toBeLessThan(Math.min(...at.tools));
    expect(at.height).toBeGreaterThanOrEqual(360);
    expect(at.height).toBeLessThanOrEqual(520);
    expect(
      await page.locator('.aggnode[data-node="tool:Bash"] .aggdot').evaluate((d) => getComputedStyle(d).borderRadius),
    ).not.toBe(
      await page.locator('.aggnode[data-node="sub:writer"] .aggdot').evaluate((d) => getComputedStyle(d).borderRadius),
    );
  });

  await test.step('every node and its label stays inside the panel and apart from the others', async () => {
    const stage = (await boxes(page, '.aggstage'))[0],
      all = await boxes(page, '.aggnode');
    for (const box of all) {
      expect(box.left, box.id).toBeGreaterThanOrEqual(stage.left);
      expect(box.right, box.id).toBeLessThanOrEqual(stage.right);
      expect(box.top, box.id).toBeGreaterThanOrEqual(stage.top);
      expect(box.bottom, box.id).toBeLessThanOrEqual(stage.bottom);
    }
    expect(overlaps(all)).toEqual([]);
  });

  await test.step('links thicken with the calls of the last twenty seconds', async () => {
    await page.waitForTimeout(900);
    const widths = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll<SVGLineElement>('.agglink')].map((l) => [
          l.dataset.link,
          parseFloat(getComputedStyle(l).strokeWidth),
        ]),
      ),
    );
    expect(widths['sub:writer>tool:Bash']).toBe(4);
    expect(widths['lead>tool:Read']).toBe(1.25);
    expect(widths['you>lead']).toBe(1.25);
    expect(Object.keys(widths).length).toBe(12);
    expect(await page.locator('.agglink.quiet').count()).toBeGreaterThan(5);
    expect(await page.locator('.agglink[data-link="sub:writer>tool:Bash"].quiet').count()).toBe(1);
  });

  await test.step('a failed sub-agent is red and an agent that needs you turns amber, with a badge and words', async () => {
    const types = page.locator('.aggnode[data-node="sub:types"]');
    expect(await types.getAttribute('data-status')).toBe('error');
    expect(await types.locator('.aggline').innerText()).toBe('Failed');
    expect(await types.locator('.aggbadge svg').count()).toBe(1);
    await setState(page, ids.lead, 'needs');
    const lead = page.locator('.aggnode[data-node="lead"]');
    expect(await lead.getAttribute('data-status')).toBe('waiting');
    expect(await lead.locator('.aggline').innerText()).toBe('Fable 5.2 · Needs you');
    expect(await lead.locator('.aggbadge svg').count()).toBe(1);
    await page.waitForTimeout(350);
    expect(await lead.locator('.aggdot').evaluate((d) => getComputedStyle(d).color)).toBe('rgb(251, 191, 36)');
    expect(await page.locator('.aggchips[aria-live="polite"] .aggchip').allInnerTexts()).toEqual([
      'Fix the minicart total needs you',
      'reviewer failed',
    ]);
    expect(await page.locator('.agsr li').count()).toBe(9);
    expect(await page.locator('.agsr li').first().innerText()).toMatch(/^Fix the minicart total, agent, needs you\./);
  });

  await test.step('a new call sends a dot along its link and its answer comes back hollow, red when it failed', async () => {
    const before = await probe();
    await addLines(page, ids.leadClaude, 'main', [
      { call: { id: 'p1', tool: 'Read', input: { file_path: '/a/b.ts' } } },
    ]);
    await until(page, (n: number) => window.__lazyvtex.agents.graph().sent === n + 1, before.sent);
    await page.waitForSelector('.aggpulse.call', { state: 'attached' });
    await until(page, () => document.querySelector('.agglink[data-link="lead>tool:Read"].lit'));
    expect((await probe()).running).toBe(true);
    await shot(page, 'a-graph');
    await addLines(page, ids.leadClaude, 'main', [{ result: { id: 'p1', failed: true } }]);
    await page.waitForSelector('.aggpulse.error.hollow', { state: 'attached' });
    await until(page, () => document.querySelector('.agglink[data-link="lead>tool:Read"].fail'));
    await until(page, () => !document.querySelector('.aggpulse'));
    await rest();
    expect((await probe()).travelling).toBe(0);
    expect(await page.locator('.aggnode[data-node="tool:Read"] .aggripple').count()).toBeLessThanOrEqual(1);
  });

  await test.step('a render, another tab and back: the same graph, and the loop rests while it is away', async () => {
    await page.evaluate(() => {
      for (const node of document.querySelectorAll('.aggraph, .aggstage, .aggnode, .agglink'))
        (node as unknown as { kept: boolean }).kept = true;
      window.__lazyvtex.render();
    });
    await addLines(page, ids.leadClaude, 'writer', [
      { call: { id: 'p2', tool: 'Bash', input: { command: 'yarn build' } } },
      { call: { id: 'p3', tool: 'Bash', input: { command: 'yarn test' } } },
      { call: { id: 'p4', tool: 'Bash', input: { command: 'yarn lint' } } },
    ]);
    await page.waitForSelector('.aggpulse.call', { state: 'attached' });
    await page.locator('#tabs .tab[aria-label="Projects"]').click();
    await page.waitForSelector('#pane .arow');
    await until(page, () => !window.__lazyvtex.agents.graph().running);
    const away = await probe();
    await page.waitForTimeout(400);
    expect((await probe()).frames).toBe(away.frames);
    await openAgents(page);
    await page.waitForSelector('.aggstage .aggnode');
    const kept = await page.evaluate(() =>
      [...document.querySelectorAll('.aggraph, .aggstage, .aggnode, .agglink')].every(
        (node) => (node as unknown as { kept?: boolean }).kept,
      ),
    );
    expect(kept).toBe(true);
    await rest();
  });

  await test.step('a click opens a card with what the node is, what it does and its latest calls', async () => {
    const node = page.locator('.aggnode[data-node="sub:writer"]');
    await node.click();
    await page.waitForSelector('.aggcard');
    expect(await page.locator('.aggcard').getAttribute('role')).toBe('dialog');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Close');
    expect(await page.locator('.aggcardname').innerText()).toBe('general-purpose');
    expect(await page.locator('.aggdetail').innerText()).toBe('Write the fix');
    expect(await page.locator('.aggdoing').innerText()).toBe('Now Bash: yarn lint');
    expect((await page.locator('.aggcall').allInnerTexts()).length).toBe(5);
    const inside = await page.evaluate(() => {
      const card = document.querySelector('.aggcard')!.getBoundingClientRect(),
        stage = document.querySelector('.aggstage')!.getBoundingClientRect();
      return (
        card.left >= stage.left && card.right <= stage.right && card.top >= stage.top && card.bottom <= stage.bottom
      );
    });
    expect(inside).toBe(true);
    await page.waitForTimeout(1300);
    expect(
      await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
      'a tick keeps the focus',
    ).toBe('Close');
    await shot(page, 'a-graph-card');
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('.aggcard'));
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-node'))).toBe('sub:writer');
  });

  await test.step('a question to you comes back amber', async () => {
    await page.locator('.aggopt', { hasText: 'Release notes' }).click();
    await until(
      page,
      () => document.querySelector('.aggnode[data-node="lead"] .aggname')?.textContent === 'Release notes',
    );
    await until(page, () => document.querySelector('.agglink[data-link="lead>you"]'));
    expect(await page.locator('.aggopt.on').innerText()).toBe('Release notes');
    expect(
      await page.locator('.aggpick').evaluate((pick) => {
        const pill = pick.querySelector('.gpill');
        return pill ? getComputedStyle(pill).backgroundColor : '';
      }),
    ).toBe('rgb(52, 58, 66)');
    await addLines(page, ids.askingClaude, 'main', [{ result: { id: 'n2' } }]);
    await page.waitForSelector('.aggpulse.ask.hollow', { state: 'attached' });
    await rest();
  });

  expect(errors).toEqual([]);
});

test('a narrow window and reduced motion: the tree under its card, a taller graph, and links that light up', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({ viewport: { width: 404, height: 900 }, ready: '#tabs .tab' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const ids = await seed(page);
  await page.evaluate(() => {
    const { S, applyLayout, render } = window.__lazyvtex;
    (S.config as unknown as { drawerOpen: boolean }).drawerOpen = false;
    applyLayout();
    render();
  });
  await openAgents(page);
  await until(page, () => document.querySelectorAll('#pane .agsubcard').length === 3);
  await until(page, () => document.querySelector('.agfleet.narrow'));

  await test.step('the tree opens under its card, with connectors down the left', async () => {
    await page.waitForTimeout(300);
    const where = await page.evaluate(() => {
      const root = document.querySelector('.agfleet')!.getBoundingClientRect(),
        open = document.querySelector('.agmain.open')!,
        card = open.querySelector('.agcard')!.getBoundingClientRect(),
        tree = document.querySelector('.agtree')!,
        box = tree.getBoundingClientRect(),
        subs = [...document.querySelectorAll('.agsubcard')].map((c) => c.getBoundingClientRect()),
        next = document.querySelectorAll('.agmain')[1].getBoundingClientRect(),
        pane = document.querySelector('#pane')!;
      return {
        inside: open.contains(tree),
        under: box.top > card.bottom,
        indent: subs[0].left - card.left,
        pushed: next.top > box.bottom,
        ends: [...document.querySelectorAll<SVGPathElement>('.agwire')].map((path, i) => {
          const to = path.getPointAtLength(path.getTotalLength());
          return [
            Math.abs(to.x - (subs[i].left - root.left)) < 0.75,
            Math.abs(to.y - (subs[i].top + subs[i].height / 2 - root.top)) < 0.75,
          ];
        }),
        sideways: pane.scrollWidth > pane.clientWidth,
      };
    });
    expect(where).toEqual({
      inside: true,
      under: true,
      indent: 30,
      pushed: true,
      ends: [
        [true, true],
        [true, true],
        [true, true],
      ],
      sideways: false,
    });
    await shot(page, 'a-fleet-narrow');
  });

  await test.step('the graph turns taller than wide and keeps every label inside and apart', async () => {
    await page.locator('.agswitch button', { hasText: 'Graph' }).click();
    await until(page, () => document.querySelectorAll('.aggnode.in').length >= 8);
    await until(page, () => document.querySelector('.aggstage.compact'));
    await page.waitForTimeout(300);
    const stage = (await boxes(page, '.aggstage'))[0],
      all = await boxes(page, '.aggnode');
    expect(stage.right - stage.left).toBeGreaterThanOrEqual(320);
    expect(stage.right - stage.left).toBeLessThan(360);
    expect(stage.bottom - stage.top).toBeGreaterThan(stage.right - stage.left);
    for (const box of all) {
      expect(box.left, box.id).toBeGreaterThanOrEqual(stage.left);
      expect(box.right, box.id).toBeLessThanOrEqual(stage.right);
      expect(box.top, box.id).toBeGreaterThanOrEqual(stage.top);
      expect(box.bottom, box.id).toBeLessThanOrEqual(stage.bottom);
    }
    expect(overlaps(all)).toEqual([]);
    expect(
      await page.evaluate(
        () => document.querySelector('#pane')!.scrollWidth <= document.querySelector('#pane')!.clientWidth,
      ),
    ).toBe(true);
    expect(await page.locator('.aggnode[data-node="lead"] .aggline').innerText()).toBe('Working');
    await shot(page, 'a-graph-narrow');
  });

  await test.step('nothing travels: a link lights up for each call', async () => {
    const before = await page.evaluate(() => window.__lazyvtex.agents.graph());
    await addLines(page, ids.leadClaude, 'main', [
      { call: { id: 'q1', tool: 'Read', input: { file_path: '/a/c.ts' } } },
    ]);
    await until(page, (n: number) => window.__lazyvtex.agents.graph().sent === n + 1, before.sent);
    const now = await page.evaluate(() => ({
      pulses: document.querySelectorAll('.aggpulse').length,
      lit: !!document.querySelector('.agglink[data-link="lead>tool:Read"].lit'),
      probe: window.__lazyvtex.agents.graph(),
    }));
    expect([now.pulses, now.lit, now.probe.running, now.probe.travelling]).toEqual([0, true, false, 0]);
    expect(now.probe.frames).toBe(before.frames);
    await until(page, () => !document.querySelector('.agglink.lit'));
  });

  await test.step('the card docks to the bottom of the graph', async () => {
    await page.locator('.aggnode[data-node="lead"]').click();
    await page.waitForSelector('.aggcard.docked');
    await page.waitForTimeout(150);
    const docked = await page.evaluate(() => {
      const card = document.querySelector('.aggcard')!.getBoundingClientRect(),
        stage = document.querySelector('.aggstage')!.getBoundingClientRect();
      return [
        Math.round(stage.bottom - card.bottom),
        Math.round(card.left - stage.left),
        Math.round(stage.right - card.right),
      ];
    });
    expect(docked).toEqual([8, 8, 8]);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('.aggcard'));
  });

  expect(errors).toEqual([]);
});
