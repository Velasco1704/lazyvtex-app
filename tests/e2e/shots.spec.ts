import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

test.use({ consoleErrors: 'filtered' });

test('a release, a deploy and every tab and menu render without errors', async ({ app: page, errors }) => {
  await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.linkpair button').first().click();
  await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('.linkpair button').first().click();
  await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('button.app').click();
  await page.waitForTimeout(400);
  await shot(page, '1-projects');
  await page.evaluate(() => {
    const { curEnv, rt } = window.__lazyvtex;
    window.__repos!['/Users/daniel/dev/acme/store-theme'].changes = 0;
    rt(curEnv()).git = {};
  });
  await page.locator('#tabs .tab', { hasText: /^Release/ }).click();
  await page.waitForTimeout(300);
  await shot(page, '2-release');
  await page.locator('#pane .rgrid .cell', { hasText: /^1\.5\.0$/ }).click();
  await page.locator('#pane button', { hasText: 'Release 1.5.0' }).click();
  await page.waitForTimeout(150);
  await shot(page, '3-release-confirm');
  await page.locator('#over button', { hasText: 'Yes, release' }).click();
  await page.waitForTimeout(300);
  await shot(page, '4-release-prompt');
  await page.locator('#composer button', { hasText: 'Yes' }).click();
  await page.locator('#log', { hasText: 'want to release version 1.5.0' }).waitFor();
  await page.locator('#composer button', { hasText: 'Yes' }).click();
  await page.locator('#log', { hasText: 'Post release' }).waitFor();
  await page.waitForTimeout(500);
  await page.locator('#pane button', { hasText: 'Deploy 1.5.0' }).click();
  await page.waitForTimeout(150);
  await shot(page, '5-deploy-modal');
  await page.locator('#over button', { hasText: 'Yes, deploy' }).click();
  await page.waitForTimeout(500);
  await shot(page, '6-deployed');
  await page.getByRole('tab', { name: /Workspace/ }).click();
  await page.waitForTimeout(250);
  await shot(page, '7-workspace');
  await page.getByRole('tab', { name: /Installed apps/ }).click();
  await page.waitForTimeout(250);
  await shot(page, '8-apps');
  await page.locator('#tabs .tab', { hasText: /^Tools/ }).click();
  await page.waitForTimeout(250);
  await shot(page, '9-tools');
  await page.locator('#side button', { hasText: 'New environment' }).click();
  await page.waitForTimeout(200);
  await shot(page, '10-newenv');
  await page.keyboard.press('Escape');
  await page.locator('#head .pick', { hasText: 'Account' }).click();
  await page.waitForTimeout(150);
  await shot(page, '11-account-menu');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(150);
  await shot(page, '12-palette');
  expect(errors).toEqual([]);
});

test('a small window renders without errors', async ({ openApp, errors }) => {
  const small = await openApp({ viewport: { width: 1000, height: 640 } });
  await small.waitForTimeout(300);
  await shot(small, '13-small');
  expect(errors).toEqual([]);
});

test('without the desktop bridge the install gate shows', async ({ openApp, errors }) => {
  const inst = await openApp({ viewport: { width: 900, height: 640 }, noDesktop: true, ready: '.gate button' });
  await shot(inst, '14-install');
  expect(errors).toEqual([]);
});
