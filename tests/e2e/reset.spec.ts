import { expect, test } from './support/fixtures';

test.use({ viewport: { width: 1440, height: 900 } });

test('a workspace reset asks first, commands run in their folder, output keeps colours, install asks first', async ({
  app: page,
  errors,
}) => {
  await test.step('reset the current workspace', async () => {
    await page.getByRole('tab', { name: /Workspace/ }).click();
    await page.waitForSelector('#pane .wrow.on');
    expect(await page.locator('#pane .wrow.on').innerText()).toMatch(/danielv[\s\S]*dev[\s\S]*this environment/);
    expect(await page.locator('#pane .seg').innerText()).toMatch(/All 30/);
    await page.locator('#pane input[data-fid="wsfilter"]').fill('danielv');
    await page.waitForFunction(
      () => document.querySelectorAll('#pane .wrow').length === 1 && document.querySelector('#pane .wrow.on'),
    );
    await page.locator('#pane input[data-fid="wsfilter"]').fill('');
    expect(await page.locator('#head').innerText()).toMatch(/danielv\s*dev/);
    await page.locator('#pane button', { hasText: /^Reset danielv…/ }).click();
    await page.waitForSelector('#over .dialog');
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /linked apps included[\s\S]*vtex workspace reset danielv(?! --yes)/,
    );
    await page
      .locator('#over .dialog button', { hasText: /^Run|Reset|Yes/ })
      .last()
      .click();
    await page.waitForFunction(() => window.__resets && window.__resets.length === 1, null, { timeout: 8000 });
    await page.waitForFunction(() => /finished/.test(document.querySelector('#log')!.textContent as string), null, {
      timeout: 8000,
    });
    expect(await page.locator('#log').innerText()).toMatch(
      /\$ vtex workspace reset danielv\n[\s\S]*answered yes: you confirmed it in LazyVtex[\s\S]*was reset successfully[\s\S]*finished/,
    );
    expect(await page.evaluate(() => window.__argv!.filter((a) => a[0] === 'workspace' && a[1] === 'reset'))).toEqual([
      ['workspace', 'reset', 'danielv'],
    ]);
    await page.evaluate(() => {
      const { curEnv, currentWs, startJob, workspaceActions } = window.__lazyvtex;
      return startJob(curEnv(), {
        args: ['workspace', 'reset', 'danielv', '--yes'],
        onDone: workspaceActions(curEnv(), currentWs(curEnv())!, true).find((a) => /^Reset/.test(a.label))!.onDone,
      });
    });
    await page.waitForFunction(
      () => /ended without confirming the reset/.test(document.querySelector('#log')!.textContent as string),
      null,
      { timeout: 8000 },
    );
  });

  await test.step('commands run in the folder of the app', async () => {
    await page.getByRole('tab', { name: /Projects/ }).click();
    await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.linkpair button').first().click();
    await page.waitForFunction(() => window.__where!.some((w) => w.cmd === 'link'));
    const where = await page.evaluate(() => window.__where!);
    const link = where.find((w) => w.cmd === 'link')!;
    expect(link.cwd).toBe('/Users/daniel/dev/acme/store-theme');
    expect(link.pwd).toBe('/Users/daniel/dev/acme/store-theme');
    expect(
      where.every((w) => w.pwd === w.cwd && w.oldpwd === undefined),
      JSON.stringify(where.filter((w) => w.pwd !== w.cwd)),
    ).toBeTruthy();
    if (!(await page.locator('#pane .arow.on', { hasText: 'acme.checkout-ui' }).count()))
      await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('button.app').click();
    await page.waitForFunction(
      () =>
        /Link options/.test((document.querySelector('#pane .bbar') || {}).textContent || '') &&
        /checkout-ui/.test((document.querySelector('#pane .arow.on') || {}).textContent || ''),
    );
    expect(await page.locator('#pane .bbar').innerText()).toMatch(
      /^checkout-ui\s+vtex ls\s+Link options…\s+Install in danielv/,
    );
  });

  await test.step('vtex ls keeps its colours in the output', async () => {
    await page.locator('#ohead button[aria-label="Close the output"]').click();
    await page.waitForFunction(
      () =>
        document.body.dataset.out === 'closed' && getComputedStyle(document.querySelector('#log')!).display === 'none',
    );
    const n0 = await page.evaluate(() => window.__argv!.length);
    await page.locator('#pane .bbar button', { hasText: 'vtex ls' }).click();
    await page.waitForFunction(
      (n) =>
        window.__argv!.length > n &&
        window.__argv![window.__argv!.length - 1].join(' ') === 'ls' &&
        document.body.dataset.out === 'open',
      n0,
    );
    await page.waitForFunction(() => /^\$ vtex ls\n/.test(document.querySelector<HTMLElement>('#log')!.innerText));
    await page.waitForFunction(() =>
      /You have no linked apps/.test(document.querySelector<HTMLElement>('#log')!.innerText),
    );
    const spans = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#log span')].map((n) => [
        n.textContent,
        n.style.color,
        n.style.fontWeight,
      ]),
    );
    expect(spans).toEqual([
      ['acme', 'rgb(143, 208, 255)', ''],
      ['danielv', 'rgb(251, 191, 36)', ''],
      ['vtex', 'rgb(255, 71, 133)', ''],
      ['2.130.0', '', '700'],
      ['You have no linked apps', 'rgb(74, 222, 154)', ''],
    ]);
    expect(await page.locator('#log').innerText()).toMatch(
      /Edition Apps in acme at workspace danielv\nvtex\.store  2\.130\.0\n/,
    );
    const envs = await page.evaluate(() => window.__where!);
    expect(envs.find((w) => w.cmd === 'ls')!.force).toBe('3');
    expect(envs.every((w) => w.nocolor === undefined)).toBeTruthy();
    expect(
      envs.find((w) => w.cmd === 'workspace list')!.force,
      'what the app reads itself is asked without colours',
    ).toBe('0');
  });

  await test.step('install asks first, and Show folder opens the folder', async () => {
    const n1 = await page.evaluate(() => window.__argv!.length);
    await page.locator('#pane .bbar button', { hasText: 'Install in danielv' }).click();
    await page.waitForSelector('#over .dialog');
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /Install checkout-ui in danielv[\s\S]*Installs acme\.checkout-ui@0\.8\.2 in the workspace danielv of acme[\s\S]*vtex install[\s\S]*Cancel[\s\S]*Yes, install it/,
    );
    expect(await page.evaluate(() => window.__argv!.length), 'nothing runs before you confirm').toBe(n1);
    await page.locator('#over .dialog button', { hasText: 'Cancel' }).click();
    await page.locator('#pane .bbar button', { hasText: 'Install in danielv' }).click();
    await page.locator('#over .dialog button', { hasText: 'Yes, install it' }).click();
    await page.waitForFunction((n) => window.__argv!.length === n + 1 && window.__argv![n].join(' ') === 'install', n1);
    await page.waitForFunction(() =>
      /^\$ vtex install\n\s*in ~\/dev\/acme\/checkout-ui\n/.test(
        document.querySelector<HTMLElement>('#log')!.innerText,
      ),
    );
    await page.locator('#pane .bbar button', { hasText: 'Show folder' }).click();
    await page.waitForFunction(() => (window.__opened || []).length === 1);
    expect(await page.evaluate(() => window.__opened![0])).toBe('/usr/bin/open /Users/daniel/dev/acme/checkout-ui');
    expect(await page.locator('#pane .stats').innerText()).toMatch(/with commits after its last release/);
  });

  expect(errors.length).toBe(0);
});
