import { expect, test } from './support/fixtures';
import { until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered', appOptions: { native: true } });

test('the native terminal: placement, state, images, occluders, past conversations and the quick terminal', async ({
  app: page,
  errors,
}) => {
  const firstId = await test.step('a Claude Code session starts in a native terminal', async () => {
    await page.locator('#tabs .termtoggle').click();
    await page.waitForSelector('#tmount .tempty');
    expect(await page.locator('#tmount .tempty').innerText()).toMatch(/Start Claude Code/);
    if (!(await page.locator('#pane .arow.on', { hasText: 'acme.checkout-ui' }).count()))
      await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('button.app').click();
    await page.locator('#tmount button', { hasText: 'Start Claude Code' }).click();
    await until(page, () => window.__nt!.made.length === 1 && window.__nt!.made[0].rects.length > 0);
    const made = await page.evaluate(() => {
      const t = window.__nt!.made[0];
      return {
        o: t.opts,
        rect: t.rects[t.rects.length - 1],
        host: (() => {
          const r = document.querySelector('#tmount .xhost')!.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height };
        })(),
        xterm: !!document.querySelector('#tmount .xterm'),
      };
    });
    expect(made.o.command).toBe('/bin/zsh -f -c \'eval "$LAZYVTEX_BOOT"\'');
    expect(made.o.cwd).toBe('/Users/daniel');
    expect(made.o.watch).toBe(true);
    expect(made.o.imageDir).toMatch(/lazyvtex-images$/);
    expect(made.o.env.LAZYVTEX_BOOT).toMatch(/\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\/acme\/checkout-ui\n/);
    expect(made.o.env.LAZYVTEX_BOOT).toMatch(/claude --disallowedTools .*Bash\(vtex deploy \*\)/);
    expect(made.o.env.LAZYVTEX_BOOT).toMatch(/NODE_OPTIONS=.*preload\.cjs/);
    const id = (made.o.env.LAZYVTEX_BOOT.match(/ --session-id ([0-9a-f-]{36})\b/) || [])[1];
    expect(id, 'a new Claude Code session starts with its own --session-id').toBeTruthy();
    expect(made.o.env.LAZYVTEX_BOOT).not.toMatch(/--continue|--resume/);
    expect(made.xterm, 'no xterm.js terminal is built in the native app').toBe(false);
    expect(made.rect, 'the native terminal is placed exactly over .xhost').toEqual(made.host);
    return id;
  });

  await test.step('size, activity and the prompt state', async () => {
    await until(page, () => /90 × 30/.test(document.querySelector('#tsize')!.textContent as string));
    await page.evaluate(() => window.__nt!.made[0].emit('size', { cols: 101, rows: 33 }));
    await until(page, () => /101 × 33/.test(document.querySelector('#tsize')!.textContent as string));
    await page.evaluate(() => window.__nt!.made[0].emit('activity', { delta: 600 }));
    await until(page, () => /Working/.test(document.querySelector('#thead .stab.on')!.textContent as string));
    await page.evaluate(() => {
      window.__nt!.made[0].text = 'Edit react/Minicart.tsx?\n\n Do you want to make this edit?\n ❯ 1. Yes\n   2. No\n';
    });
    await until(page, () => /Needs you/.test(document.querySelector('#thead .stab.on')!.textContent as string));
    expect(await page.locator('#side .env.on').innerText()).toMatch(/Claude needs you/);
  });

  await test.step('images dropped into the terminal', async () => {
    await page.evaluate(() =>
      window.__lazyvtex.desktop.fs.writeFile('/var/folders/zz/T/lazyvtex-images/abc-pasted-101010.png', 'png-bytes'),
    );
    await page.evaluate(() =>
      window.__nt!.made[0].emit('images', {
        items: [{ path: '/var/folders/zz/T/lazyvtex-images/abc-pasted-101010.png', name: 'pasted-101010.png' }],
      }),
    );
    await until(
      page,
      () =>
        document.querySelector('#ttray') && /Image #1/.test(document.querySelector('#ttray')!.textContent as string),
    );
    expect(await page.evaluate(() => window.__nt!.made[0].pasted)).toEqual([
      '/var/folders/zz/T/lazyvtex-images/abc-pasted-101010.png ',
    ]);
    await page.evaluate(() => {
      window.__nt!.made[0].text = '> [Image #1] fix the header\n';
    });
    await page.waitForTimeout(3600);
    expect(
      await page.evaluate(() => document.querySelector<HTMLElement>('#ttray')!.style.display),
      'the image stays while the prompt still holds it',
    ).not.toBe('none');
    await page.evaluate(() => {
      window.__nt!.made[0].text = '> fix the header\n';
    });
    await until(page, () => document.querySelector<HTMLElement>('#ttray')!.style.display === 'none');
    await page.evaluate(() =>
      window.__lazyvtex.desktop.fs.writeFile('/var/folders/zz/T/lazyvtex-images/abc-pasted-111111.png', 'png-bytes'),
    );
    await page.evaluate(() =>
      window.__nt!.made[0].emit('images', {
        items: [{ path: '/var/folders/zz/T/lazyvtex-images/abc-pasted-111111.png', name: 'pasted-111111.png' }],
      }),
    );
    await until(
      page,
      () =>
        document.querySelector<HTMLElement>('#ttray')!.style.display !== 'none' &&
        /Image #2/.test(document.querySelector('#ttray')!.textContent as string),
    );
    await page.evaluate(() => window.__nt!.made[0].emit('enter'));
    await until(page, () => document.querySelector<HTMLElement>('#ttray')!.style.display === 'none');
    await page.evaluate(() => window.__nt!.made[0].emit('dropRejected'));
    await until(page, () =>
      /Only images can be dropped here/.test(document.getElementById('toast-root')!.textContent as string),
    );
  });

  await test.step('overlays punch holes in the native view', async () => {
    await page.evaluate(() => {
      window.__nt!.occluders.length = 0;
    });
    await page.keyboard.press('Meta+k');
    await until(page, () => window.__nt!.occluders.some((r) => r.length > 0));
    await page.keyboard.press('Escape');
    await until(page, () => {
      const o = window.__nt!.occluders;
      return o.length && o[o.length - 1].length === 0;
    });
  });

  await test.step('an ended session closes its terminal', async () => {
    await page.evaluate(() => window.__nt!.made[0].emit('exit', { code: 0 }));
    await until(page, () => /Ended/.test(document.querySelector('#thead .stab.on')!.textContent as string));
    await page.locator('#thead .stab.on .x').click();
    await until(page, () => window.__nt!.made[0].closed === true);
    await page.waitForSelector('#tmount .tempty');
  });

  await test.step('past conversations open again by their id', async () => {
    const appDir = '-Users-daniel-dev-acme-checkout-ui',
      older = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    await page.evaluate(
      ({ appDir, firstId, older }) => {
        window.__claudeHist = {
          [appDir]: [
            { id: firstId as string, at: Date.now() - 60000, title: 'Header spacing on mobile' },
            { id: older, at: Date.now() - 3 * 86400000, title: 'Minicart coupon total' },
          ],
        };
      },
      { appDir, firstId, older },
    );
    const app = page.locator('#side .anodewrap', { hasText: 'checkout-ui' });
    await app.locator('.hhead').click();
    await until(page, () => document.querySelectorAll('#side .anodewrap .hitem').length === 2);
    expect(await app.locator('.hitem .grow').allInnerTexts()).toEqual([
      'Header spacing on mobile',
      'Minicart coupon total',
    ]);
    expect(await app.locator('.hitem').nth(1).innerText()).toMatch(/3d 0h ago/);
    const whole = page.locator('#side .hhead', { hasText: 'History · whole folder' });
    expect(await whole.count(), 'the environment folder has its own history, apart from each app').toBe(1);
    await whole.click();
    await page.waitForSelector('#side .hlist >> text=No past conversations');
    await app.locator('.hitem', { hasText: 'Minicart coupon total' }).click();
    await until(page, () => window.__nt!.made.length === 2);
    const boot = await page.evaluate(() => window.__nt!.made[1].opts.env.LAZYVTEX_BOOT);
    expect(boot, 'a past conversation opens again by its id').toMatch(
      new RegExp('claude --disallowedTools .* --resume ' + older + '\\b'),
    );
    expect(boot).not.toMatch(/--session-id|--continue/);
    expect(boot).toMatch(/\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\/acme\/checkout-ui\n/);
    await until(page, () =>
      [...document.querySelectorAll('#side .anodewrap .snode:not(.hitem):not(.hhead)')].some((n) =>
        /Minicart coupon total/.test(n.textContent as string),
      ),
    );
    expect(await app.locator('.hitem .grow').allInnerTexts(), 'an open conversation is not listed twice').toEqual([
      'Header spacing on mobile',
    ]);
    await app.locator('.hitem', { hasText: 'Header spacing on mobile' }).hover();
    expect(await page.locator('#thead .stab.on button[role=tab]').getAttribute('title')).toMatch(
      /^Minicart coupon total\n/,
    );
  });

  await test.step('the quick terminal', async () => {
    const tabsBefore = await page.locator('#thead .stab').count(),
      madeBefore = await page.evaluate(() => window.__nt!.made.length);
    await page.keyboard.press('Meta+t');
    await page.waitForSelector('#quick-root .qterm .xhost');
    await until(page, (n) => window.__nt!.made.length === n + 1 && window.__nt!.made[n].rects.length > 0, madeBefore);
    const quick = await page.evaluate((n) => {
      const t = window.__nt!.made[n],
        r = document.querySelector('#quick-root .xhost')!.getBoundingClientRect(),
        p = document.querySelector('#quick-root .qterm')!.getBoundingClientRect();
      return {
        id: t.id,
        boot: t.opts.env.LAZYVTEX_BOOT,
        watch: t.opts.watch,
        rect: t.rects[t.rects.length - 1],
        host: { x: r.left, y: r.top, w: r.width, h: r.height },
        panel: { x: p.left, y: p.top, w: p.width, h: p.height },
      };
    }, madeBefore);
    expect(quick.boot, 'the quick terminal opens in the selected app').toMatch(
      /\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\/acme\/checkout-ui\n/,
    );
    expect(quick.boot, 'the quick terminal is a plain shell').not.toMatch(/claude /);
    expect(quick.watch).toBe(false);
    expect(quick.rect, 'the native terminal sits inside the floating panel').toEqual(quick.host);
    await until(
      page,
      (q) => {
        const o = window.__nt!.occluders;
        const last = o[o.length - 1] || [];
        return last.some(
          (r) =>
            r.skip === q.id && Math.round(r.w) === Math.round(q.panel.w) && Math.round(r.h) === Math.round(q.panel.h),
        );
      },
      quick,
    );
    expect(await page.locator('#thead .stab').count(), 'the quick terminal is not one of the tabs').toBe(tabsBefore);
    expect(await page.locator('#quick-root .qhead').innerText()).toMatch(
      /Quick terminal[\s\S]*~\/dev\/acme\/checkout-ui/,
    );

    await page.keyboard.press('Meta+t');
    await until(page, () => !document.querySelector('#quick-root .qterm'));
    await until(page, (n) => window.__nt!.made[n].hidden > 0 && !window.__nt!.made[n].closed, madeBefore);
    await until(
      page,
      (id) => {
        const o = window.__nt!.occluders;
        return !(o[o.length - 1] || []).some((r) => r.skip === id);
      },
      quick.id,
    );

    await page.keyboard.press('Meta+t');
    await page.waitForSelector('#quick-root .qterm .xhost');
    expect(await page.evaluate(() => window.__nt!.made.length), 'hiding keeps the same shell running').toBe(
      madeBefore + 1,
    );
    await page.evaluate((n) => window.__nt!.made[n].emit('exit', { code: 0 }), madeBefore);
    await until(page, () => !document.querySelector('#quick-root .qterm'));
    await until(page, (n) => window.__nt!.made[n].closed === true, madeBefore);
    await page.keyboard.press('Meta+t');
    await until(page, (n) => window.__nt!.made.length === n + 2, madeBefore);
    await page.keyboard.press('Meta+Shift+t');
    await until(
      page,
      (n) => window.__nt!.made.length === n + 3 && window.__nt!.made[n + 1].closed === true,
      madeBefore,
    );
    await page.waitForSelector('#quick-root .qterm .xhost');
    await until(page, (n) => window.__nt!.made[n + 2].rects.length > 0, madeBefore);
    expect(
      await page.evaluate((n) => window.__nt!.made[n + 2].opts.env.LAZYVTEX_BOOT, madeBefore),
      'the restarted shell opens in the same folder',
    ).toMatch(/\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\/acme\/checkout-ui\n/);
    await page.keyboard.press('Meta+t');
    await until(page, () => !document.querySelector('#quick-root .qterm'));
    await page.keyboard.press('Meta+Shift+t');
    await until(
      page,
      (n) => window.__nt!.made.length === n + 4 && window.__nt!.made[n + 2].closed === true,
      madeBefore,
    );
    await page.waitForSelector('#quick-root .qterm .xhost');
    await page.locator('#quick-root .qhead button[aria-label="Restart the quick terminal"]').click();
    await until(
      page,
      (n) => window.__nt!.made.length === n + 5 && window.__nt!.made[n + 3].closed === true,
      madeBefore,
    );
    expect(await page.locator('#thead .stab').count(), 'restarting never touches the tabs').toBe(tabsBefore);
    await page.locator('#quick-root .qhead button[aria-label="Hide the quick terminal"]').click();
    await until(page, () => !document.querySelector('#quick-root .qterm'));
  });

  expect(errors).toEqual([]);
});
