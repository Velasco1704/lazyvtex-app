import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

test('the terminal and output panels resize with the mouse and the keyboard, and remember it', async ({
  app: page,
  errors,
}) => {
  const w = () => page.evaluate(() => Math.round(document.querySelector('#dock')!.getBoundingClientRect().width));
  const h = () => page.evaluate(() => Math.round(document.querySelector('#dock')!.getBoundingClientRect().height));
  const bar = async () => {
    const b = (await page.locator('#resizer').boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const drag = async (dx: number, dy: number) => {
    const p = await bar();
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 5 });
    await page.mouse.up();
  };
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#dock')!).display)).toBe('none');
  await page.locator('#tabs .termtoggle').click();
  await page.waitForTimeout(100);
  expect(await w()).toBe(548);
  await drag(-100, 0);
  expect(await w()).toBe(649);
  await drag(2000, 0);
  expect(await w()).toBe(320);
  await drag(-3000, 0);
  expect(await w()).toBe(736);
  expect(await page.evaluate(() => Math.round(document.querySelector('.work')!.getBoundingClientRect().width))).toBe(
    359,
  );
  await shot(page, '15-resized');
  await page.locator('#resizer').dblclick();
  expect(await w()).toBe(548);
  await page.locator('#resizer').focus();
  await page.keyboard.press('ArrowLeft');
  expect(await w()).toBe(572);
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() => {
      const { S } = window.__lazyvtex;
      return S.config.termWidth;
    }),
  ).toBe(572);

  const oh = () => page.evaluate(() => Math.round(document.querySelector('#out')!.getBoundingClientRect().height));
  expect(await oh()).toBe(35);
  await page.locator('#ohead button[aria-label="Open the output"]').click();
  await page.waitForTimeout(100);
  expect(await oh()).toBe(280);
  const ob = (await page.locator('#oresizer').boundingBox())!;
  await page.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
  await page.mouse.down();
  await page.mouse.move(ob.x + ob.width / 2, ob.y - 120, { steps: 5 });
  await page.mouse.up();
  expect(await oh()).toBe(403);
  expect(
    await page.evaluate(() => {
      const { S } = window.__lazyvtex;
      return S.config.outPanelH;
    }),
  ).toBe(403);
  await page.locator('#ohead button[aria-label="Use the whole work area"]').click();
  await page.waitForTimeout(100);
  expect(
    await page.evaluate(() => [
      getComputedStyle(document.querySelector('#pane')!).display,
      Math.round(document.querySelector('#out')!.getBoundingClientRect().height) > 600,
      getComputedStyle(document.querySelector('#dock')!).display !== 'none',
    ]),
  ).toEqual(['none', true, true]);
  await page.locator('#ohead button[aria-label="Back to the split view"]').click();
  await page.waitForTimeout(100);

  const rw = () => page.evaluate(() => Math.round(document.querySelector('#rpanel')!.getBoundingClientRect().width));
  expect(await rw()).toBe(0);
  await page.keyboard.press('Meta+Shift+B');
  await page.waitForTimeout(100);
  expect(await rw()).toBe(280);
  const rb = (await page.locator('#rresizer').boundingBox())!;
  await page.mouse.move(rb.x + rb.width / 2, rb.y + 200);
  await page.mouse.down();
  await page.mouse.move(rb.x + rb.width / 2 - 60, rb.y + 200, { steps: 5 });
  await page.mouse.up();
  expect(Math.abs((await rw()) - 340) <= 2, 'the side panel follows the pointer: ' + (await rw())).toBeTruthy();
  await page.locator('#rresizer').dblclick({ position: { x: 4, y: 200 } });
  expect(await rw()).toBe(280);
  await page.keyboard.press('Meta+Shift+B');
  await page.waitForTimeout(100);
  expect(await rw()).toBe(0);

  await page.setViewportSize({ width: 1000, height: 700 });
  await page.waitForTimeout(150);
  expect(
    await page.evaluate(() => [
      document.body.dataset.size,
      document.body.dataset.drawer,
      getComputedStyle(document.querySelector('#resizer')!).display,
      document.querySelector('#out')!.parentElement!.id,
    ]),
  ).toEqual(['medium', 'closed', 'none', 'dock']);
  await page.keyboard.press('Meta+j');
  await page.waitForTimeout(150);
  expect(await h()).toBe(281);
  await drag(0, -120);
  expect(await h()).toBe(402);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.querySelector('#out')!.parentElement!.id)).toBe('work');
  expect(errors).toEqual([]);
});
