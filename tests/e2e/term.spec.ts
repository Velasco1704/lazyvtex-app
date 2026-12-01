import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({
  viewport: { width: 1440, height: 900 },
  consoleErrors: 'filtered',
  appOptions: { permissions: ['clipboard-read', 'clipboard-write'] },
});

test('the xterm terminal: sessions, Claude Code, pasted images, the image viewer, folders and the quick terminal', async ({
  app: page,
  errors,
}) => {
  await test.step('the panel opens and closes', async () => {
    expect(await page.evaluate(() => document.body.dataset.term)).toBe('closed');
    await page.locator('#tabs .termtoggle').click();
    expect(await page.evaluate(() => document.body.dataset.term)).toBe('open');
    expect(
      await page.locator('#tabs .termtoggle').count(),
      'the toggle is gone while the panel is open; the panel has its own hide button',
    ).toBe(0);
    await page.locator('#thead button[aria-label="Hide the terminal"]').click();
    expect(await page.evaluate(() => document.body.dataset.term)).toBe('closed');
    await page.locator('#tabs .termtoggle').click();
    expect(await page.evaluate(() => document.body.dataset.term)).toBe('open');
    await page.waitForSelector('#tmount .tempty');
    await shot(page, 't1-empty');
  });

  await test.step('Claude Code starts in the selected app', async () => {
    if (!(await page.locator('#pane .arow.on', { hasText: 'acme.checkout-ui' }).count()))
      await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('button.app').click();
    await page.waitForSelector('#pane .arow.on:has-text("acme.checkout-ui")');
    await page.locator('#tmount button', { hasText: 'Start Claude Code' }).click();
    await until(page, () => window.__pty && window.__pty.length === 1 && document.querySelector('#tmount .xterm'));
    const spawn = await page.evaluate(() => ({
      file: window.__pty![0].file,
      args: window.__pty![0].args.slice(0, -1),
      script: window.__pty![0].script,
      cwd: window.__pty![0].opts.cwd,
      cols: window.__pty![0].opts.cols,
    }));
    expect(spawn.file).toBe('/bin/zsh');
    expect(spawn.args).toEqual(['-f', '-c']);
    expect(spawn.cwd).toBe('/Users/daniel');
    expect(spawn.script).toMatch(/\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\/acme\/checkout-ui\n/);
    expect(spawn.script).toMatch(
      /\nexec "\$LAZYVTEX_SHELL" -lc 'cd -- "\$LAZYVTEX_DIR" .*; trap : INT; claude --disallowedTools .*Bash\(vtex deploy \*\).*Bash\(vtex deploy\).*; trap - INT; exec "\$LAZYVTEX_SHELL" -i'$/,
    );
    expect(spawn.script).toMatch(/export LAZYVTEX_SHELL="\$\{SHELL:-\/bin\/sh\}"/);
    expect(spawn.script).toMatch(
      /export PATH=\/usr\/local\/bin:\/usr\/bin":\$HOME\/\.local\/bin:\$HOME\/\.claude\/local"/,
    );
    expect(spawn.script).toMatch(/NODE_OPTIONS=.*--require .*\/Users\/daniel\/\.lazyvtex\/term\/preload\.cjs/);
    expect(spawn.script).toMatch(/unset LAZYVTEX_VTEX_HOME/);
    expect(
      await page.evaluate(() =>
        window.__lazyvtex.desktop.fs
          .readFile('/Users/daniel/.lazyvtex/term/preload.cjs', 'utf8')
          .then((t) => (t as string).includes('LAZYVTEX_VTEX_HOME')),
      ),
    ).toBeTruthy();
    await until(
      page,
      () =>
        document.querySelector('#tmount .xterm-rows') &&
        /Claude Code/.test(document.querySelector('#tmount .xterm-rows')!.textContent as string),
    );
    await until(page, () => window.__pty![0].sizes.some((s) => (s[0] as number) > 30 && s[0] !== 80));
    expect(await page.locator('#thead .stab.on').innerText()).toMatch(/checkout-ui/);
    const tree = await page.evaluate(() =>
      [...document.querySelectorAll('#side .etree .anodewrap')].map((w) => ({
        app: w.querySelector('.an')!.textContent,
        kids: [...w.querySelectorAll('.snode')].map((n) => n.textContent),
      })),
    );
    expect(
      tree.map((x) => x.app),
      'the apps of the environment hang under it in the sidebar',
    ).toEqual(['checkout-ui', 'reviews-api', 'store-theme']);
    expect(tree[0].kids.join(' | '), 'the session hangs under the app it runs in').toMatch(/Claude Code/);
    await page.locator('#side .anode', { hasText: 'store-theme' }).click();
    await until(page, () => {
      const { curEnv, pickedProject } = window.__lazyvtex;
      return (
        pickedProject(curEnv()) &&
        pickedProject(curEnv())!.name === 'store-theme' &&
        document.querySelector('#side .anode.on .an')!.textContent === 'store-theme'
      );
    });
    await page.locator('#side .anode', { hasText: 'checkout-ui' }).click();
    await until(page, () => {
      const { curEnv, pickedProject } = window.__lazyvtex;
      return pickedProject(curEnv()) && pickedProject(curEnv())!.name === 'checkout-ui';
    });
    expect(await page.locator('#tstatus').innerText()).toMatch(
      /~\/dev\/acme\/checkout-ui[\s\S]*main[\s\S]*VTEX session[\s\S]*acme \/ danielv/,
    );
  });

  await test.step('typing and shortcuts', async () => {
    await page.locator('#tmount .xterm').click();
    await page.keyboard.type('fix the shipping step');
    await until(page, () => window.__pty![0].written.includes('fix the shipping step'));
    const rail = () => page.evaluate(() => document.querySelector('#side')!.classList.contains('rail'));
    const sent = await page.evaluate(() => window.__pty![0].written.length);
    await page.keyboard.press('Meta+b');
    await until(page, () => document.querySelector('#side.rail'));
    await page.keyboard.press('Meta+b');
    await until(page, () => document.querySelector('#side:not(.rail) .env'));
    expect(
      await page.evaluate(() => window.__pty![0].written.length),
      'the shortcut is not typed into the terminal',
    ).toBe(sent);
    expect(
      await page.evaluate(() => document.activeElement!.classList.contains('xterm-helper-textarea')),
      'the terminal keeps the cursor',
    ).toBeTruthy();
    await page.getByRole('tab', { name: /Workspace/ }).click();
    await page.locator('#pane input[data-fid="wsfilter"]').focus();
    await page.keyboard.press('Meta+b');
    await until(page, () => document.querySelector('#side.rail'));
    await page.keyboard.press('Meta+b');
    await until(page, () => document.querySelector('#side:not(.rail) .env'));
    expect(await rail()).toBe(false);
    await page.getByRole('tab', { name: /Projects/ }).click();
    await page.locator('#tmount .xterm').click();
  });

  await test.step('pasted images', async () => {
    await page.evaluate(async () => {
      const png = Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAGCAYAAAD68A/GAAAAFklEQVR42mP8z8Dwn4EIwDiqkL4KAbERBAHbHeJ5AAAAAElFTkSuQmCC',
        ),
        (c) => c.charCodeAt(0),
      );
      const dt = new DataTransfer();
      dt.items.add(new File([png], 'image.png', { type: 'image/png' }));
      document
        .querySelector('#tmount .xterm-helper-textarea')!
        .dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('#ttray .titem');
    expect(await page.locator('#ttray').innerText()).toMatch(
      /IN THIS PROMPT[\s\S]*1 image[\s\S]*Image #1[\s\S]*pasted-\d{6}\.png/i,
    );
    const typed = await page.evaluate(() => window.__pty![0].written);
    expect(typed).toMatch(/\/var\/folders\/zz\/T\/lazyvtex-images\/\w+-pasted-\d{6}\.png /);
    expect(
      await page.evaluate(() => {
        const { curEnv, tx } = window.__lazyvtex;
        const g = tx(curEnv()).images[0];
        return window.__lazyvtex.desktop.fs
          .readFile(g.path)
          .then((b) => b instanceof Uint8Array && b.length > 50 && g.url.startsWith('blob:'));
      }),
    ).toBeTruthy();
    await until(page, () => {
      const { curEnv, tx } = window.__lazyvtex;
      return tx(curEnv()).images[0].w === 10;
    });
    await until(page, () => /10 × 6/.test(document.querySelector('#ttray')!.textContent as string));
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'hello');
      document
        .querySelector('#tmount .xterm-helper-textarea')!
        .dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await until(page, () => window.__pty![0].written.includes('hello'));
    expect(await page.locator('#ttray .titem').count()).toBe(1);
    await shot(page, 't2-pasted');
  });

  await test.step('Claude works, then needs you, and its images show up', async () => {
    await page.locator('#tmount .xterm').click();
    await page.keyboard.press('Enter');
    await until(page, () => !document.querySelector('#ttray .titem'));
    await until(page, () => /Working/.test(document.querySelector('#thead .stab.on')!.textContent as string));
    expect(await page.locator('#side .env.on').innerText()).toMatch(/Claude is working/);
    await shot(page, 't3-working');
    await until(page, () => /Needs you/.test(document.querySelector('#thead .stab.on')!.textContent as string));
    expect(await page.locator('#side .env.on').innerText()).toMatch(/Claude needs you/);
    await until(page, () => {
      const { curEnv, tx } = window.__lazyvtex;
      return tx(curEnv()).images.some((g) => g.from === 'claude' && g.name === 'shipping-after.png');
    });
  });

  await test.step('the image viewer', async () => {
    await page.locator('#thead .imgbtn').click();
    await page.waitForSelector('#timgs .ipreview');
    expect(await page.locator('#timgs').innerText()).toMatch(
      /2 in this environment[\s\S]*YOU PASTED[\s\S]*FROM CLAUDE[\s\S]*shipping-after\.png/i,
    );
    await shot(page, 't4-images');
    await page.locator('#timgs .ipreview').click();
    await page.waitForSelector('#over .viewer');
    const head = () => page.locator('#over .viewer .ehead').innerText();
    const first = await head();
    expect(first).toMatch(/IMAGE \d OF 2/i);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(80);
    expect(await head()).not.toBe(first);
    await page.locator('#over .vzoom button', { hasText: '100%' }).click();
    expect(await page.locator('#over .vzoom .pct').innerText()).toBe('100%');
    await shot(page, 't5-viewer');
    await page.locator('#over button', { hasText: 'Send to Claude again' }).click();
    await until(page, () => /shipping-after\.png|pasted-\d+\.png/.test(window.__pty![0].written.slice(-90)));
    expect(await page.locator('#over .viewer').count()).toBe(0);
  });

  await test.step('a shell session, closing tabs and the whole window', async () => {
    await page.locator('#thead button[aria-label="New session"]').click();
    await page.locator('#menu-root .mi', { hasText: 'Shell' }).first().click();
    await until(
      page,
      () =>
        window.__pty!.length === 2 &&
        !/claude --/.test(window.__pty![1].script) &&
        /exec "\$LAZYVTEX_SHELL" -i'$/.test(window.__pty![1].script),
    );
    expect(await page.locator('#thead .stab').count()).toBe(2);
    await page.locator('#thead .stab.on .x').click();
    await until(page, () => window.__pty![1].killed && document.querySelectorAll('#thead .stab').length === 1);
    await page.locator('#thead .stab.on .x').click();
    await page.waitForSelector('#over .dialog');
    expect(await page.locator('#over .dialog').innerText()).toMatch(/Claude Code stops/);
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__pty![0].killed)).toBe(false);
    await page.locator('#thead button[aria-label="Use the whole window"]').click();
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.work')!).display)).toBe('none');
    await page.waitForTimeout(250);
    await shot(page, 't6-max');
    await page.locator('#thead button[aria-label="Back to the split view"]').click();
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.work')!).display)).not.toBe('none');
  });

  await test.step('a link job runs next to the session', async () => {
    await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.linkpair button').first().click();
    await until(page, () => {
      const { runningCount } = window.__lazyvtex;
      return runningCount() === 2;
    });
    const cols = await page.evaluate(() => {
      const { activeSession, curEnv } = window.__lazyvtex;
      return activeSession(curEnv())!.term.cols;
    });
    expect(cols > 30).toBeTruthy();
  });

  await test.step('another environment has its own VTEX home', async () => {
    await page.evaluate(async () => {
      const { createEnv } = window.__lazyvtex;
      await createEnv({ name: 'qa', account: 'acme', workspace: '', folder: '/Users/daniel/dev/acme' });
    });
    await until(page, () => {
      const { curEnv } = window.__lazyvtex;
      return curEnv().name === 'qa' && document.querySelector('#tmount .tempty');
    });
    await page.locator('#tmount button', { hasText: 'Open a shell' }).click();
    await until(page, () => window.__pty!.length === 3);
    expect(await page.evaluate(() => window.__pty![2].script)).toMatch(
      /export LAZYVTEX_VTEX_HOME=\/Users\/daniel\/\.lazyvtex\/envs\/qa/,
    );
    await page.locator('#side .env', { hasText: 'main' }).click();
    await until(page, () => /Claude Code/.test(document.querySelector('#tmount .xterm-rows')!.textContent as string));
  });

  await test.step('with no app selected a session starts in the whole folder', async () => {
    await page.locator('#pane .arow.on button.app').click();
    await until(
      page,
      () =>
        !document.querySelector('#pane .arow.on') &&
        document.querySelector('#pane .nosel') &&
        document.querySelector('#pane .bbar .bfor')!.textContent === 'danielv' &&
        [...document.querySelectorAll('#pane .bbar button')].map((b) => b.textContent).join() === 'vtex ls',
    );
    expect(await page.locator('#pane .nosel').innerText()).toMatch(
      /No app selected[\s\S]*start in ~\/dev\/acme, with all its apps/,
    );
    const before = await page.evaluate(() => window.__pty!.length);
    await page.locator('#thead button[aria-label="New session"]').click();
    expect(await page.locator('#menu-root').innerText()).toMatch(
      /^In the whole folder · acme, all 3 apps[\s\S]*Claude Code in one app/,
    );
    await page
      .locator('#menu-root .mi', { hasText: /^Claude Code$/ })
      .first()
      .click();
    await until(page, (n) => window.__pty!.length === n + 1, before);
    expect(await page.evaluate(() => window.__pty![window.__pty!.length - 1].script)).toMatch(
      /\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\/acme\n/,
    );
    expect(await page.locator('#thead .stab.on').innerText()).toMatch(/acme/);
    expect(await page.locator('#tstatus').innerText()).toMatch(/~\/dev\/acme\n/);
    await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('button.app').click();
    await until(
      page,
      () =>
        document.querySelector('#pane .arow.on') &&
        /Link options/.test(document.querySelector('#pane .bbar')!.textContent as string),
    );
    await page.locator('#thead button[aria-label="New session"]').click();
    expect(await page.locator('#menu-root').innerText()).toMatch(
      /^New session in store-theme[\s\S]*In the whole folder · acme, all 3 apps/,
    );
    await page.keyboard.press('Escape');
    await page.locator('#pane .arow.on button.app').click();
    await until(page, () => !document.querySelector('#pane .arow.on'));
    await page.locator('#tabs .tab', { hasText: /^Git/ }).click();
    await page.waitForSelector('#pane .gcols, #pane .frow, #pane .apppick');
  });

  await test.step('the quick terminal', async () => {
    const tabsBefore = await page.locator('#thead .stab').count();
    await page.keyboard.press('Meta+t');
    await page.waitForSelector('#quick-root .qterm .xterm');
    expect(await page.locator('#thead .stab').count(), 'the quick terminal is not one of the tabs').toBe(tabsBefore);
    await until(
      page,
      () => document.activeElement && document.activeElement.closest && !!document.activeElement.closest('#quick-root'),
    );
    await page.keyboard.type('exit');
    await page.keyboard.press('Enter');
    await until(page, () => !document.querySelector('#quick-root .qterm'));
    await page.keyboard.press('Meta+t');
    await page.waitForSelector('#quick-root .qterm .xterm');
    await page.keyboard.press('Meta+t');
    await until(page, () => !document.querySelector('#quick-root .qterm'));
  });

  expect(errors.length).toBe(0);
});
