import { expect, test } from './support/fixtures';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

interface Gap {
  readonly what: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
const gaps = (sel: string, items: string) => ({ sel, items }) as const;

test('every region keeps one inset, and nothing touches the edge of its bar', async ({ app: page, errors }) => {
  await page.evaluate(() => {
    const { S, schedule } = window.__lazyvtex;
    S.config.rpanel = 'git';
    schedule();
  });
  await page.waitForTimeout(300);
  const measure = (spec: ReturnType<typeof gaps>) =>
    page.evaluate(({ sel, items }): Gap[] => {
      const root = document.querySelector(sel);
      if (!root) throw new Error('No ' + sel);
      const box = root.getBoundingClientRect(),
        cs = getComputedStyle(root),
        r = {
          left: box.left + parseFloat(cs.borderLeftWidth),
          right: box.right - parseFloat(cs.borderRightWidth),
          top: box.top + parseFloat(cs.borderTopWidth),
          bottom: box.bottom - parseFloat(cs.borderBottomWidth),
        };
      return [...root.querySelectorAll(items)]
        .filter((n) => n.getBoundingClientRect().width > 0)
        .map((n) => {
          const b = n.getBoundingClientRect();
          return {
            what: (n.getAttribute('aria-label') || n.textContent || n.className).trim().slice(0, 24),
            left: Math.round(b.left - r.left),
            right: Math.round(r.right - b.right),
            top: Math.round(b.top - r.top),
            bottom: Math.round(r.bottom - b.bottom),
          };
        });
    }, spec);
  const edges = (list: Gap[]) => ({
    left: Math.min(...list.map((g) => g.left)),
    right: Math.min(...list.map((g) => g.right)),
  });

  await test.step('the list of environments: 12 on both sides, from the search to the footer', async () => {
    expect(await page.locator('#side .snav').count()).toBe(0);
    const rows = await measure(gaps('#side', '.srow, .shead, .grphead, .env, .sfoot .newenv'));
    expect(edges(rows)).toEqual({ left: 12, right: 12 });
  });
  await test.step('the main column: 16 on both sides in the header, the tabs and the pane', async () => {
    for (const [sel, items] of [
      ['#head', ':scope > *'],
      ['#tabs', '.tab, .termtoggle'],
      ['#pane', ':scope > *'],
    ] as const)
      expect(edges(await measure(gaps(sel, items))), sel).toEqual({ left: 16, right: 16 });
  });
  await test.step('the output: its log and the reply row line up with the pane', async () => {
    await page.locator('#pane .bbar button', { hasText: 'vtex ls' }).click();
    await page.waitForFunction(() => (document.querySelector('#log')?.getBoundingClientRect().width ?? 0) > 0);
    await page.waitForTimeout(200);
    const lefts = await page.evaluate(() =>
      ['#pane > :first-child', '#log', '#composer > *'].map((s) => {
        const n = document.querySelector(s);
        if (!n) return -1;
        const pad = s === '#log' ? parseFloat(getComputedStyle(n).paddingLeft) : 0;
        return Math.round(
          n.getBoundingClientRect().left + pad - document.querySelector('#work')!.getBoundingClientRect().left,
        );
      }),
    );
    expect(lefts[0]).toBe(16);
    expect(lefts[1]).toBe(16);
    if (lefts[2] !== -1) expect(lefts[2]).toBe(16);
  });
  await test.step('the narrow bars: 12 on both sides in the status bar and the side panel', async () => {
    expect(edges(await measure(gaps('#status', '.sti')))).toEqual({ left: 12, right: 12 });
    expect(edges(await measure(gaps('.rphead', 'button')))).toEqual({ left: 12, right: 12 });
  });
  await test.step('no control touches the top or the bottom of its bar', async () => {
    for (const [sel, items] of [
      ['#head', 'button, a'],
      ['#tabs', 'button'],
      ['#status', '.sti'],
      ['.rphead', 'button'],
    ] as const) {
      const list = await measure(gaps(sel, items));
      const tight = list.filter((g) => g.top < 3 || g.bottom < 3);
      expect(tight, sel).toEqual([]);
    }
  });
  expect(errors).toEqual([]);
});
