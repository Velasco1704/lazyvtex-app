import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

test.use({
  viewport: { width: 1360, height: 940 },
  consoleErrors: 'all',
  appOptions: { ready: '#pane .arow .branchbtn' },
});

test('release checks gate the release button, and the workspace picker filters and keeps favorites', async ({
  app: page,
  errors,
}) => {
  const checks = () => page.locator('#pane .checks').innerText();
  const relBtn = () => page.locator('#pane button.act', { hasText: /^Release / });
  const relIs = (enabled: boolean, why?: string) =>
    expect(relBtn(), why || 'release button should be ' + (enabled ? 'on' : 'off')).toBeEnabled({
      enabled,
      timeout: 3000,
    });
  const checksSay = (re: RegExp) =>
    page.waitForFunction(
      (src) => new RegExp(src).test(document.querySelector<HTMLElement>('#pane .checks')!.innerText),
      re.source,
    );

  await test.step('checks of checkout-ui', async () => {
    await page.locator('#tabs .tab', { hasText: /^Release/ }).click();
    await page.locator('#pane .apppick').click();
    await page.locator('#menu-root .mi', { hasText: 'checkout-ui' }).click();
    await checksSay(/behind origin\/main/);
    const t = await checks();
    expect(
      /Nothing left to commit/.test(t) &&
        !/release branch/.test(t) &&
        /1 commit behind origin\/main/.test(t) &&
        /Nothing under Unreleased/.test(t) &&
        /2 things to fix/.test(t),
      t,
    ).toBeTruthy();
    await relIs(false, 'release is off while checks fail');
    await shot(page, '24-checks-fail');
    await page.locator('#pane .chk button', { hasText: 'Pull' }).click();
    await page.waitForFunction(
      () =>
        !/behind/.test(document.querySelector<HTMLElement>('#pane .checks')!.innerText) &&
        /1 thing to fix/.test(document.querySelector<HTMLElement>('#pane .checks')!.innerText),
    );
    expect(
      !/origin\/main|release branch/.test(await checks()),
      'no line about branches when the push would work',
    ).toBeTruthy();
    await relIs(false, 'still off: the changelog is empty');
    await page.locator('#pane .checks label.check input').check();
    await relIs(true, 'release anyway turns it on');
    await page.locator('#pane .checks label.check input').uncheck();
    await relIs(false);
    await page.locator('#pane .rgrid .cell', { hasText: '0.8.3-beta.0' }).click();
    await checksSay(/everything is ready/);
    const beta = await checks();
    expect(/CHANGELOG not needed/.test(beta) && !/branch/i.test(beta), beta).toBeTruthy();
    await relIs(true);
  });

  await test.step('checks of store-theme', async () => {
    await page.locator('#pane .apppick').click();
    await page.locator('#menu-root .mi', { hasText: 'store-theme' }).click();
    await checksSay(/3 uncommitted changes/);
    expect(await page.locator('#pane .checks label.check').count(), 'no way around uncommitted changes').toBe(0);
    await relIs(false);
    await page.locator('#pane .rgrid .cell', { hasText: /^1\.4\.3$/ }).click();
    await page.evaluate(() => {
      const r = window.__repos!['/Users/daniel/dev/acme/store-theme'];
      r.changes = 0;
      r.cur = 'feature/header';
    });
    await page.locator('#pane .checks button', { hasText: 'Check again' }).click();
    await checksSay(/everything is ready/);
    const feature = await checks();
    expect(!/main|release branch|Switch branch/.test(feature), feature).toBeTruthy();
    await relIs(true, 'a stable release from a feature branch is allowed');
    await shot(page, '25-checks-branch');
    await page.evaluate(() => {
      window.__repos!['/Users/daniel/dev/acme/store-theme'].cur = 'main';
    });
    await page.locator('#pane .checks button', { hasText: 'Check again' }).click();
    await page.waitForFunction(
      () =>
        /everything is ready/.test(document.querySelector<HTMLElement>('#pane .checks')!.innerText) &&
        (document.querySelector('#pane .branchbtn') || { textContent: '' }).textContent === 'main',
    );
    const main = await checks();
    expect(/CHANGELOG.md has 3 lines under Unreleased/.test(main), main).toBeTruthy();
    await relIs(true);
    await shot(page, '26-checks-ok');
    await page.evaluate(() => {
      window.__offline = true;
    });
    await page.locator('#pane .checks button', { hasText: 'Check again' }).click();
    await checksSay(/Could not reach the remote/);
    await relIs(false);
    await page.evaluate(() => {
      window.__offline = false;
    });
  });

  await test.step('the workspace picker', async () => {
    await page.locator('#head .pick[title="Workspace"]').click();
    await page.waitForSelector('.wsmenu input');
    expect(
      await page.evaluate(() => document.activeElement === document.querySelector('.wsmenu input')),
      'search is focused',
    ).toBeTruthy();
    expect(await page.locator('.wsmenu .wsi').count()).toBe(30);
    await page.keyboard.type('task');
    expect(await page.locator('.wsmenu .wsi').count()).toBe(3);
    await page.locator('.wsmenu .wsi', { hasText: 'task338' }).locator('.star').click();
    expect(
      await page.evaluate(() => document.querySelector('.wsmenu')),
      'starring keeps the selector open',
    ).toBeTruthy();
    await page.locator('.wsmenu input').fill('');
    await page.waitForFunction(() =>
      /Favorites/.test(document.querySelector<HTMLElement>('.wsmenu .wlist')!.innerText),
    );
    expect(
      await page
        .locator('.wsmenu .wsi')
        .first()
        .innerText()
        .then((x) => x.trim().split('\n')[0]),
    ).toBe('task338');
    await page.locator('.wsmenu .wsi', { hasText: 'qa2' }).locator('.star').click();
    await shot(page, '27-ws-picker');
    await page.locator('.wsmenu input').fill('qa');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () =>
        !document.querySelector('.wsmenu') &&
        /workspace use qa2/.test(document.querySelector<HTMLElement>('#jobs')!.innerText),
    );
  });

  await test.step('the workspace tab', async () => {
    await page.getByRole('tab', { name: /Workspace/ }).click();
    await page.waitForSelector('#pane .wcap');
    expect(await page.locator('#pane .wcap').allInnerTexts()).toStrictEqual(['Favorites', 'Everything else']);
    expect(await page.locator('#pane .wrow').count()).toBe(30);
    await shot(page, '28-ws-tab');
    await page.locator('#pane input[type=search]').fill('check');
    await page.waitForFunction(() => document.querySelectorAll('#pane .wrow').length === 2);
    expect(
      await page.evaluate(
        () => document.activeElement && (document.activeElement as HTMLElement).dataset.fid === 'wsfilter',
      ),
      'typing keeps the focus',
    ).toBeTruthy();
    expect(/2 of 30/.test(await page.locator('#pane').innerText())).toBeTruthy();
    await page.locator('#pane input[type=search]').fill('zzz');
    await page.waitForFunction(() =>
      /No workspace matches/.test(document.querySelector<HTMLElement>('#pane')!.innerText),
    );
    await page.locator('#pane input[type=search]').fill('');
    await page.locator('#pane .seg button', { hasText: 'Favorites 2' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#pane .wrow').length === 2);
    await page.locator('#pane .wrow', { hasText: 'task338' }).locator('.star').click();
    await page.waitForFunction(() => document.querySelectorAll('#pane .wrow').length === 1);
    await page.locator('#pane .seg button', { hasText: 'Production' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#pane .wrow').length === 4);
    const saved = await page.evaluate(() => {
      const { S } = window.__lazyvtex;
      return S.config.favWs;
    });
    expect(saved).toStrictEqual({ acme: ['qa2'] });
  });
  expect(errors).toEqual([]);
});
