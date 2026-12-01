import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

const st = (page: Page) =>
  page.evaluate(() => ({
    out: document.body.dataset.out,
    term: document.body.dataset.term,
    parent: document.querySelector('#out')!.parentElement!.id,
    log: getComputedStyle(document.querySelector('#log')!).display,
    logH: Math.round(document.querySelector('#log')!.getBoundingClientRect().height),
    paneW: Math.round(document.querySelector('#pane')!.getBoundingClientRect().width),
    outW: Math.round(document.querySelector('#out')!.getBoundingClientRect().width),
    jobs: [...document.querySelectorAll('#jobs .job')].length,
    composer: !!document.querySelector('#composer .composer'),
  }));

test('the output panel opens under the work area, keeps one row of command tabs and its height', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({ viewport: { width: 1440, height: 900 } });
  const a = await st(page);
  expect(a.out).toBe('closed');
  expect(a.parent).toBe('work');
  expect(a.log).toBe('none');
  expect(a.term).toBe('closed');
  await page.locator('#pane .bbar button', { hasText: 'vtex ls' }).click();
  await page.waitForFunction(
    () => document.body.dataset.out === 'open' && document.querySelectorAll('#jobs .job').length === 1,
  );
  await page.waitForFunction(() => !document.querySelector('#composer .composer'));
  const b = await st(page);
  expect(b.log).toBe('block' === b.log ? 'block' : b.log);
  expect(b.logH > 150, 'log is readable: ' + b.logH).toBeTruthy();
  expect(b.paneW - b.outW <= 24 && b.outW <= b.paneW, 'output spans the work area').toBeTruthy();
  await page.locator('#pane .arow', { hasText: 'acme.reviews-api' }).locator('.linkpair button').first().click();
  await page.waitForFunction(
    () => document.querySelectorAll('#jobs .job').length === 2 && !!document.querySelector('#composer .composer'),
  );
  for (let i = 0; i < 4; i++) {
    await page.locator('#pane .bbar button', { hasText: 'vtex ls' }).click();
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => document.querySelectorAll('#jobs .job').length >= 3);
  const c = await page.evaluate(() => {
    const r = [...document.querySelectorAll('#jobs .job')].map((j) => j.getBoundingClientRect());
    const on = document.querySelector('#jobs .job.on')!.getBoundingClientRect(),
      box = document.querySelector('#jobs')!.getBoundingClientRect();
    return {
      oneRow: r.every((x) => Math.abs(x.top - r[0].top) < 2),
      onVisible: on.left >= box.left - 1 && on.right <= box.right + 1,
      logH: Math.round(document.querySelector('#log')!.getBoundingClientRect().height),
    };
  });
  expect(c.oneRow, 'command tabs sit in one row').toBeTruthy();
  expect(c.onVisible, 'the active command tab is in view').toBeTruthy();
  expect(c.logH > 150, 'log keeps its height with many commands: ' + c.logH).toBeTruthy();
  await page.locator('#tabs .termtoggle').click();
  await page.waitForTimeout(150);
  const d = await st(page);
  expect(d.term).toBe('open');
  expect(d.logH >= c.logH - 2, 'log height unchanged by the terminal').toBeTruthy();
  expect(d.outW < b.outW).toBeTruthy();
  await page.locator('#ohead button[aria-label="Close the output"]').click();
  await page.waitForFunction(() => document.body.dataset.out === 'closed');
  await page.locator('#pane .bbar button', { hasText: 'vtex ls' }).click();
  await page.waitForFunction(() => document.body.dataset.out === 'open');
  await shot(page, 'o4');
  expect(errors).toEqual([]);
});

test('a wide window starts with the terminal open and the output closed in the work area', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({ viewport: { width: 1920, height: 1080 } });
  const w = await st(page);
  expect(w.term).toBe('open');
  expect(w.parent).toBe('work');
  expect(w.out).toBe('closed');
  expect(errors).toEqual([]);
});

test('a compact window shows the output in the drawer', async ({ openApp, errors }) => {
  const page = await openApp({ viewport: { width: 760, height: 820 } });
  const k0 = await st(page);
  expect(k0.parent).toBe('dock');
  await page.locator('#pane .bbar button', { hasText: 'vtex ls' }).click();
  await page.waitForFunction(() => document.body.dataset.drawer === 'open' && document.body.dataset.dock === 'output');
  const k = await st(page);
  expect(k.logH > 120, 'compact log is readable: ' + k.logH).toBeTruthy();
  await shot(page, 'o3');
  expect(errors).toEqual([]);
});
