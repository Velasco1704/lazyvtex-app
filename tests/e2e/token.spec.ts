import { expect, initScript, test } from './support/fixtures';
import { shot } from './support/helpers';

test('"Copy token" copies the session token and shows it when the clipboard refuses', async ({ openApp, errors }) => {
  const page = await openApp({
    setup: (context) =>
      context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'null' }).catch(() => {}),
    after: [
      initScript(() => {
        window.__clip = [];
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (t: string) => {
              window.__clip!.push(t);
              if (window.__failClip) throw new Error('denied');
            },
          },
        });
      }, null),
    ],
  });
  const expected = await page.evaluate(async () => {
    const { S } = window.__lazyvtex;
    return JSON.parse(
      String(await window.__lazyvtex.desktop.fs.readFile(S.home + '/.vtex/session/session.json', 'utf8')),
    ).token;
  });
  await page.locator('#head button', { hasText: 'Copy token' }).click();
  await page.waitForSelector('#toast-root .toast');
  expect(await page.locator('#toast-root .toast').textContent()).toMatch(/^Token of acme copied · valid 22h \d{1,2}m$/);
  await shot(page, '20-copy-token', { x: 276, y: 0, width: 1084, height: 140 });
  await page.evaluate(() => {
    window.__failClip = true;
  });
  await page.locator('#head button', { hasText: 'Copy token' }).click();
  await page.waitForSelector('#over .dialog');
  const shown = await page.locator('#over input.t').inputValue();
  expect(shown === expected, 'the fallback dialog shows the token').toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.locator('#palette-root input').fill('token');
  await expect
    .poll(() => page.locator('#palette-root .pi').allTextContents())
    .toEqual(['Copy token of acmevtex local token']);
  const clip = await page.evaluate(() => window.__clip!);
  expect(clip[0] === expected, 'the clipboard gets the token of the session').toBe(true);
  expect(errors).toEqual([]);
});
