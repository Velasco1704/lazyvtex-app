import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

test.use({ appOptions: { ready: '#pane .arow .branchbtn' } });

test('the branch picker lists, filters, stashes, tracks and creates branches', async ({ app: page, errors }) => {
  await expect.poll(() => page.locator('#pane .arow .branchbtn').allTextContents()).toEqual(['main', 'main', 'main']);
  await page.evaluate(() => {
    const { curEnv, rt, schedule } = window.__lazyvtex;
    window.__repos!['/Users/daniel/dev/acme/store-theme'].changes = 2;
    for (const k in rt(curEnv()).git!) delete rt(curEnv()).git![k];
    schedule();
  });
  await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.linkpair button').first().click();
  await page.waitForTimeout(150);
  await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.branchbtn').click();
  await page.waitForSelector('#over .brow');
  const ring = await page.evaluate(() => {
    const i = document.querySelector<HTMLInputElement>('#over .fld-box input')!;
    return {
      focused: document.activeElement === i,
      inner: getComputedStyle(i).outlineStyle,
      outer: getComputedStyle(i.closest('.fld-box')!).boxShadow,
    };
  });
  expect(
    ring.focused && ring.inner === 'none',
    'the branch filter must show one focus ring, on the field only: ' + JSON.stringify(ring),
  ).toBe(true);
  await shot(page, '22-branches');
  await expect
    .poll(() => page.locator('#over .brow').allTextContents())
    .toEqual([
      'maincurrent1 days ago',
      'feature/header↑2 · 2 days ago',
      'fix/minicartin worktree feat-a3 days ago',
      'origin/release/2.13 weeks ago',
    ]);
  await expect.poll(() => page.locator('#over .brow:disabled').allTextContents()).toEqual(['maincurrent1 days ago']);
  await page.locator('#over input[type=search]').fill('header');
  await expect.poll(() => page.locator('#over .brow').allTextContents()).toEqual(['feature/header↑2 · 2 days ago']);

  await page.locator('#over .check input').check();
  await page.locator('#over .brow', { hasText: 'feature/header' }).click();
  await page.waitForSelector('#pane .arow:has-text("acme.store-theme") .branchbtn >> text=feature/header');
  const switched = [
    'link  store-theme',
    'git stash push --include-untracked -m LazyVtex: before switching to feature/header  stash',
    'git switch feature/header  feature/header',
  ];
  await expect.poll(() => page.locator('#jobs .job .t').allTextContents()).toEqual(switched);

  await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('.branchbtn').click();
  await page.waitForSelector('#over .brow');
  await page.locator('#over .brow', { hasText: 'origin/release/2.1' }).click();
  await page.waitForSelector('#pane .arow:has-text("acme.checkout-ui") .branchbtn >> text=release/2.1');

  await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('.branchbtn').click();
  await page.waitForSelector('#over .brow');
  await page.locator('#over button', { hasText: 'New branch' }).click();
  await page.locator('#over input[aria-label="New branch name"]').fill('feat/new-banner');
  await page.locator('#over button', { hasText: 'Create and switch' }).click();
  await page.waitForSelector('#pane .arow:has-text("acme.checkout-ui") .branchbtn >> text=feat/new-banner');

  await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('.branchbtn').click();
  await page.waitForSelector('#over .brow');
  await expect(page.locator('#over .brow', { hasText: 'fix/minicart' })).toBeDisabled();
  await page.locator('#over button', { hasText: 'Close' }).click();
  await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.branchbtn').click();
  await page.waitForSelector('#over .brow');
  const held = page.locator('#over .brow', { hasText: 'fix/minicart' });
  await expect(held).toBeEnabled();
  expect(await held.getAttribute('title')).toBe(
    'Checked out in /Users/daniel/dev/acme/store-theme-worktrees/feat-a. Click to work on that copy.',
  );
  await held.click();
  await page.waitForSelector('#pane .arow:has-text("acme.store-theme") .badge.wt');
  expect(await page.locator('#pane .arow:has-text("acme.store-theme") .badge.wt').innerText()).toBe(
    'worktree feature/feat-a',
  );
  expect(await page.locator('#over .dialog').count()).toBe(0);

  await page.locator('#tabs .tab', { hasText: /^Release/ }).click();
  await page.waitForSelector('#pane .branchbtn');
  expect(
    (await page.locator('#pane .apppick .apn').textContent()) +
      ' | ' +
      (await page.locator('#pane .branchbtn').textContent()),
  ).toBe('checkout-ui | feat/new-banner');
  await expect
    .poll(() => page.locator('#jobs .job .t').allTextContents())
    .toEqual([
      ...switched,
      'git switch --track origin/release/2.1  release/2.1',
      'git switch -c feat/new-banner  feat/new-banner',
    ]);
  expect(errors).toEqual([]);
});
