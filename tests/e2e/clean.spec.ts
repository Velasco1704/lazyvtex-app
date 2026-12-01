import { expect, initScript, test } from './support/fixtures';
import { shot } from './support/helpers';

test('"Link -c" links with a clean cache and the palette offers both links', async ({ openApp, errors }) => {
  const page = await openApp({
    after: [
      initScript(() => {
        window.__spawns = [];
      }, null),
    ],
  });
  await page.evaluate(() => {
    const real = window.__lazyvtex.desktop.childProcess.spawn;
    window.__lazyvtex.desktop.childProcess = {
      ...window.__lazyvtex.desktop.childProcess,
      spawn: (c, a, o) => {
        window.__spawns!.push({ args: a, cwd: o && o.cwd });
        return real(c, a, o);
      },
    };
  });
  expect(await page.locator('#pane .linkpair').count()).toBe(4);
  await shot(page, '21-link-clean', { x: 276, y: 120, width: 660, height: 300 });
  const stopShown = await page.evaluateHandle(() => ({
    seen: new Promise<boolean>((resolve) => {
      const shows = () =>
        [...document.querySelectorAll('#pane .arow')].some(
          (r) => /acme\.checkout-ui/.test(r.textContent as string) && /Stop/.test(r.textContent as string),
        );
      const watch = new MutationObserver(() => {
        if (!shows()) return;
        watch.disconnect();
        resolve(true);
      });
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });
      setTimeout(() => resolve(false), 30000);
    }),
  }));
  await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('button.clean').click();
  expect(await stopShown.evaluate((watch) => watch.seen), 'the row of checkout-ui shows Stop while it links').toBe(
    true,
  );
  await page.locator('#pane .arow', { hasText: 'acme.reviews-api' }).locator('.linkpair button').first().click();
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__spawns!.filter((s) => s.args[0] === 'link'))).toEqual([
    { args: ['link', '--clean'], cwd: '/Users/daniel/dev/acme/checkout-ui' },
    { args: ['link'], cwd: '/Users/daniel/dev/acme/reviews-api' },
  ]);
  await page.keyboard.press('Control+k');
  await page.locator('#palette-root input').fill('store-theme');
  await expect
    .poll(() => page.locator('#palette-root .pi').allTextContents())
    .toEqual([
      'Link store-themevtex link',
      'Link store-theme with -c (clean cache)vtex link --clean',
      'Switch branch of store-theme…git switch',
      'Changes and history of store-themeopens the Git tab',
    ]);
  expect(errors).toEqual([]);
});
