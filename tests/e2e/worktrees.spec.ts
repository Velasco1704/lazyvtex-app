import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

test('git worktrees are found, can be stood on, opened in their own environment and appear by themselves', async ({
  app: page,
  errors,
}) => {
  expect(await page.locator('#pane .sechead h2').first().textContent()).toBe('3 apps in ~/dev/acme');
  await expect
    .poll(() => page.locator('#pane .arow code.white').allTextContents())
    .toEqual(['acme.checkout-ui', 'acme.reviews-api', 'acme.store-theme']);
  await expect.poll(() => page.locator('#pane .arow button.badge').allTextContents()).toEqual(['worktrees: 2']);
  await shot(page, '17-worktrees');

  const copies = page.locator('#pane .arow button.copies');
  await copies.click();
  await page.waitForSelector('#menu-root .mi');
  await expect
    .poll(() => page.locator('#menu-root .mi').allTextContents())
    .toEqual([
      'Main copystore-theme',
      'feature/feat-astore-theme-worktrees/feat-a',
      'feature/feat-bstore-theme-worktrees/feat-b',
    ]);
  expect(await page.locator('#menu-root .mi.on').textContent()).toBe('Main copystore-theme');
  await shot(page, '18-worktrees-menu');

  await page.locator('#menu-root .mi', { hasText: 'feature/feat-a' }).click();
  await expect(page.locator('#pane .arow .badge.wt')).toHaveText('worktree feature/feat-a');
  expect(
    await page.evaluate(() => (window.__lazyvtex.rt(window.__lazyvtex.curEnv()).projects ?? []).map((p) => p.dir)),
  ).toEqual([
    '/Users/daniel/dev/acme/checkout-ui',
    '/Users/daniel/dev/acme/reviews-api',
    '/Users/daniel/dev/acme/store-theme-worktrees/feat-a',
  ]);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const text = await window.__lazyvtex.desktop.fs.readFile('/Users/daniel/.lazyvtex/config.json', 'utf8');
        return JSON.parse(String(text)).envs[0].copies;
      }),
    )
    .toEqual({ '/Users/daniel/dev/acme/store-theme': '/Users/daniel/dev/acme/store-theme-worktrees/feat-a' });
  await expect(copies).toHaveText('worktrees: 2');

  await copies.click();
  await page.locator('#menu-root .mi', { hasText: 'Open feature/feat-a in its own environment…' }).click();
  await page.waitForSelector('#over input.t');
  const prefill = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLInputElement>('#over input.t')]
      .map((i) => i.value)
      .concat(document.querySelector('#over code.grow')!.textContent as string),
  );
  expect(prefill).toEqual(['feature/feat-a', 'featurefeata', '~/dev/acme/store-theme-worktrees/feat-a']);
  await page.keyboard.press('Escape');

  await copies.click();
  await page.locator('#menu-root .mi', { hasText: 'Main copy' }).click();
  await expect(page.locator('#pane .arow .badge.wt')).toHaveCount(0);

  await page.evaluate(async () => {
    const fs = window.__lazyvtex.desktop.fs;
    const repo = '/Users/daniel/dev/acme/store-theme';
    const manifest = await fs.readFile(repo + '/manifest.json', 'utf8');
    await fs.writeFile(repo + '/.git/worktrees/fix-cart/gitdir', repo + '/.claude/worktrees/fix-cart/.git\n', 'utf8');
    await fs.writeFile(repo + '/.git/worktrees/fix-cart/HEAD', 'ref: refs/heads/claude/fix-cart\n', 'utf8');
    await fs.writeFile(repo + '/.claude/worktrees/fix-cart/manifest.json', manifest, 'utf8');
  });
  await expect(copies).toHaveText('worktrees: 3', { timeout: 12000 });
  await copies.click();
  await expect(page.locator('#menu-root .mi', { hasText: 'claude/fix-cart' })).toHaveText(
    'claude/fix-cartstore-theme/.claude/worktrees/fix-cart',
  );
  await page.keyboard.press('Escape');

  await page.locator('#tabs .tab', { hasText: /^Release/ }).click();
  await page.waitForSelector('#pane .apppick');
  await page.locator('#pane .apppick').click();
  await expect
    .poll(() => page.locator('#menu-root .mi').allTextContents())
    .toEqual(['checkout-ui0.8.2', 'reviews-api2.1.0', 'store-theme1.4.2']);
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    const { S, curEnv, rt, scanProjects, schedule } = window.__lazyvtex;
    const e = curEnv();
    e.folder = '/Users/daniel/dev/acme/store-theme-worktrees/feat-a';
    rt(e).projects = null;
    scanProjects(e);
    S.tab = 'projects';
    schedule();
  });
  await page.waitForSelector('#pane .arow .badge >> text=/worktree/');
  const lone = await page.locator('#pane .arow').allTextContents();
  expect(lone).toHaveLength(1);
  expect(lone[0]).toMatch(
    /^acme\.store-themeworktree feature\/feat-a\.\/ · store, styles.*Code1\.4\.2manifest\.jsonLast release.*In danielv1\.4\.0older than codeLink-c$/,
  );
  expect(errors).toEqual([]);
});
