import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

const reach = (page: Page) =>
  page.evaluate(() => {
    const tree = document.querySelector('#side .etree.branch'),
      path = tree?.querySelector<SVGPathElement>(':scope > svg.bsvg path.reach'),
      anchor = tree?.querySelector(':scope > [data-reach] [data-anchor]');
    if (!tree || !path || !anchor) return null;
    const box = anchor.getBoundingClientRect(),
      end = path.getPointAtLength(path.getTotalLength()),
      top = tree.getBoundingClientRect().top;
    return {
      d: path.getAttribute('d'),
      app: tree.querySelector(':scope > [data-reach] .an')?.textContent,
      offBy: Math.abs(end.y - (box.top + box.height / 2 - top)),
      beforeText: tree.getBoundingClientRect().left + end.x <= box.left,
      running: path.getAnimations().length,
    };
  });
const pick = (page: Page, app: string) => page.locator('#side .anode', { hasText: app }).click();

test('the tree of the sidebar branches from a trunk and traces a line to the chosen app', async ({
  app: page,
  errors,
}) => {
  await test.step('every app hangs from the trunk of its environment', async () => {
    await page.waitForSelector('#side .etree.branch > svg.bsvg path.base');
    const drawn = await page.evaluate(() => ({
      elbows: document.querySelector('#side .etree.branch > svg.bsvg path.base')?.getAttribute('d')?.match(/Q/g)
        ?.length,
      twigs: document.querySelectorAll('#side .etree.branch > [data-twig], #side .etree.branch > .twigs > [data-twig]')
        .length,
      hidden: document.querySelector('#side .etree.branch > svg.bsvg')?.getAttribute('aria-hidden'),
    }));
    expect(drawn.twigs).toBeGreaterThan(2);
    expect(drawn.elbows).toBe(drawn.twigs);
    expect(drawn.hidden).toBe('true');
  });

  await test.step('the accent line ends at the chosen app, and is drawn again only when the choice changes', async () => {
    await pick(page, 'reviews-api');
    await until(page, () => document.querySelector('#side .etree > [data-reach] .an')?.textContent === 'reviews-api');
    const first = await reach(page);
    expect(first?.offBy).toBeLessThan(1);
    expect(first?.beforeText).toBe(true);
    await pick(page, 'store-theme');
    await until(page, () => document.querySelector('#side .etree > [data-reach] .an')?.textContent === 'store-theme');
    const second = await reach(page);
    expect(second?.d).not.toBe(first?.d);
    expect(second?.offBy).toBeLessThan(1);
    expect(second?.running, 'the new line is being drawn').toBe(1);
    await page.evaluate(() => window.__lazyvtex.render());
    expect((await reach(page))?.running, 'a render in the middle keeps drawing it').toBe(1);
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__lazyvtex.render());
    const again = await reach(page);
    expect(again?.app).toBe('store-theme');
    expect(again?.offBy, 'the line still ends at the app once everything has settled').toBeLessThan(1);
    expect(again?.running, 'once drawn, a render with the same choice does not draw it again').toBe(0);
  });

  await test.step('one mark sits next to the current environment', async () => {
    const mark = await page.evaluate(() => {
      const marks = document.querySelectorAll('#side .envs > .bmark'),
        row = document.querySelector('#side .env.on [data-anchor]');
      const m = marks[0]?.getBoundingClientRect(),
        r = row?.getBoundingClientRect();
      return { count: marks.length, offBy: m && r ? Math.abs(m.top + m.height / 2 - (r.top + r.height / 2)) : null };
    });
    expect(mark.count).toBe(1);
    expect(mark.offBy).toBeLessThan(1);
  });

  await test.step('a list that closes folds away instead of vanishing, also when a render lands in the middle', async () => {
    const head = page.locator('#side .etree > .twigs .hhead');
    const closing = () =>
      page.evaluate(() => {
        const ghost = document.querySelector<HTMLElement>('#side .etree > .twigs [data-shut] > [data-ghost]');
        return {
          open: !!document.querySelector('#side .etree > .twigs .hlist.branch:not([data-ghost] *)'),
          ghost: !!ghost,
          folding: ghost?.parentElement?.getAnimations().length ?? 0,
          hidden: ghost?.getAttribute('aria-hidden') ?? null,
          rows: ghost?.querySelectorAll('.snode').length ?? 0,
        };
      });
    await head.click();
    await until(page, () => !!document.querySelector('#side .etree > .twigs .hlist.branch [data-twig]'));
    await page.waitForTimeout(450);
    await head.click();
    await until(page, () => !document.querySelector('#side .etree > .twigs .hlist.branch:not([data-ghost] *)'));
    const first = await closing();
    expect(first).toEqual({ open: false, ghost: true, folding: 1, hidden: 'true', rows: first.rows });
    expect(first.rows).toBeGreaterThan(0);
    await page.evaluate(() => window.__lazyvtex.render());
    expect((await closing()).folding, 'a render in the middle keeps folding').toBe(1);
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__lazyvtex.render());
    expect(await closing()).toEqual({ open: false, ghost: false, folding: 0, hidden: null, rows: 0 });
  });
  expect(errors).toEqual([]);
});
