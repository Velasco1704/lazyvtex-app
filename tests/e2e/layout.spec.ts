import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

const readConfig = () =>
  window.__lazyvtex.desktop.fs
    .readFile('/Users/daniel/.lazyvtex/config.json', 'utf8')
    .then((x) => JSON.parse(String(x)));

test('groups, the sidebar, every window size and the code editor', async ({ app: page, errors }) => {
  const vis = (sel: string) =>
    page.evaluate((s) => {
      const n = document.querySelector(s);
      return !!n && getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().width > 0;
    }, sel);
  const sideW = () => page.evaluate(() => Math.round(document.querySelector('#side')!.getBoundingClientRect().width));

  await test.step('the projects pane', async () => {
    const order = await page.evaluate(() => [...document.querySelector('#pane')!.children].map((n) => n.className));
    expect(order[0]).toBe('bbar');
    expect(await page.locator('#pane .glance').count()).toBe(0);
    expect(await page.locator('#pane', { hasText: 'Release a new version of' }).count()).toBe(0);
    expect(await page.locator('#pane .bbar').innerText()).toMatch(/Link options…[\s\S]*Setup…[\s\S]*Show folder/);
    const brand = await page.evaluate(() => {
      const b = document.querySelector('.brand')!.getBoundingClientRect(),
        t = document.querySelector('.brand span:last-child')!.getBoundingClientRect();
      return Math.round(b.right - t.right);
    });
    expect(brand, 'LazyVtex sits at the right padding of the sidebar').toBe(12);
  });

  await test.step('groups of environments', async () => {
    await page.evaluate(async () => {
      const { S, createEnv, selectEnv } = window.__lazyvtex;
      await createEnv({ name: 'QA', account: 'acme', workspace: '', folder: '/Users/daniel/dev/acme' });
      await createEnv({ name: 'Producción', account: 'acme', workspace: '', folder: '/Users/daniel/dev/acme' });
      selectEnv(S.config.envs[0]);
    });
    await page.locator('#side button', { hasText: 'New group' }).click();
    await page.locator('#over input.t').fill('Retail');
    await page.locator('#over button', { hasText: 'Create group' }).click();
    await page.waitForSelector('#side .grp');
    expect(await page.locator('#side .grp').innerText()).toMatch(/Retail[\s\S]*0[\s\S]*Drag an environment here/);
    await page.locator('#side .env', { hasText: 'QA' }).click();
    await page.locator('#head button[aria-label="Environment options"]').click();
    await page.locator('#menu-root .mi', { hasText: 'Move to a group' }).click();
    await page.locator('#menu-root .mi', { hasText: 'Retail' }).click();
    await until(page, () => /QA/.test(document.querySelector('#side .grp .grpbody')!.textContent as string));
    await page.evaluate(() => {
      const src = [...document.querySelectorAll('#side .loose .env')].find((n) =>
          /Producción/.test(n.textContent as string),
        )!,
        dst = document.querySelector('#side .grp')!;
      const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      dst.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      dst.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      src.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }));
    });
    await until(page, () => document.querySelectorAll('#side .grp .grpbody .env').length === 2);
    expect(await page.locator('#side').innerText()).toMatch(
      /Retail[\s\S]*QA[\s\S]*Producción[\s\S]*Not in a group[\s\S]*main[\s\S]*Drag one onto a group/,
    );
    await page.locator('#side .grpbtn').click();
    await until(page, () => !document.querySelector('#side .grpbody'));
    await page.waitForTimeout(400);
    const saved = await page.evaluate(readConfig);
    expect(saved.groups).toEqual([{ id: 'retail', name: 'Retail', open: false }]);
    expect(saved.envs.map((e: { group?: string }) => e.group || null)).toEqual([null, 'retail', 'retail']);
    await page.locator('#side .grpbtn').click();
    await until(page, () => document.querySelector('#side .grpbody'));
    await page.evaluate(() => {
      const src = [...document.querySelectorAll('#side .grp .env')].find((n) =>
          /Producción/.test(n.textContent as string),
        )!,
        dst = document.querySelector('#side .loose')!;
      const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      dst.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      dst.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await until(page, () => document.querySelectorAll('#side .grp .grpbody .env').length === 1);
    await page.evaluate(() => {
      const { S, moveToGroup } = window.__lazyvtex;
      return moveToGroup(S.config.envs[2], 'retail');
    });
    await page.locator('#side .env', { hasText: 'main' }).click();
    await page.waitForTimeout(200);
    await shot(page, 'l1-groups');
    await page.locator('#side .grpbtn[title^="Retail ·"]').click({ button: 'right' });
    await page.locator('#menu-root .mi', { hasText: 'Remove group' }).click();
    await until(
      page,
      () => !document.querySelector('#side .grp') && document.querySelectorAll('#side .env').length === 3,
    );
    await page.evaluate(() => {
      const { S, moveToGroup } = window.__lazyvtex;
      S.config.groups.push({ id: 'retail', name: 'Retail', open: true });
      moveToGroup(S.config.envs[1], 'retail');
      moveToGroup(S.config.envs[2], 'retail');
    });
  });

  await test.step('the sidebar resizes and collapses', async () => {
    expect(await sideW()).toBe(264);
    const edge = (await page.locator('#sresizer').boundingBox())!;
    await page.mouse.move(edge.x + edge.width / 2, 400);
    await page.mouse.down();
    await page.mouse.move(340, 400, { steps: 4 });
    await page.mouse.up();
    expect(await sideW()).toBe(340);
    await page.mouse.move(340, 400);
    await page.mouse.down();
    await page.mouse.move(40, 400, { steps: 4 });
    await page.mouse.up();
    expect(await sideW(), 'it does not get narrower than its content').toBe(232);
    await page.locator('#sresizer').dblclick();
    expect(await sideW()).toBe(264);
    await page.locator('#side button[aria-label="Collapse the list of environments"]').click();
    await until(page, () => document.querySelector('#side.rail .rtile'));
    expect(await sideW()).toBe(52);
    expect(
      await page.evaluate(() => {
        const h = document.querySelector('#head')!.getBoundingClientRect(),
          b = document.querySelector('.body')!.getBoundingClientRect();
        return (
          Math.round(h.left) === 0 &&
          Math.round(h.width) === 1440 &&
          Math.round(b.left) === 52 &&
          getComputedStyle(document.querySelector('#sresizer')!).display === 'none'
        );
      }),
    ).toBe(true);
    await page.waitForTimeout(350);
    expect(
      await page.evaluate(() =>
        window.__lazyvtex.desktop.fs
          .readFile('/Users/daniel/.lazyvtex/config.json', 'utf8')
          .then((x) => JSON.parse(String(x)).sideCollapsed),
      ),
    ).toBe(true);
    await shot(page, 'l1b-collapsed');
    await page.locator('#head [data-sidetoggle]').click();
    await until(page, () => document.querySelector('#side:not(.rail) .env'));
    expect(await sideW()).toBe(264);
    await page.keyboard.press('Meta+b');
    await until(page, () => document.querySelector('#side.rail'));
    await page.keyboard.press('Meta+b');
    await until(page, () => document.querySelector('#side:not(.rail) .env'));
  });

  await test.step('regular, wide and ultrawide windows', async () => {
    expect(await page.evaluate(() => document.body.dataset.size)).toBe('regular');
    expect(await vis('#out')).toBeTruthy();
    expect(!(await vis('#tcard'))).toBeTruthy();
    expect(await page.locator('#head').innerText()).toMatch(/Login valid/);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.body.dataset.size)).toBe('wide');
    expect(await vis('#out')).toBeTruthy();
    expect(await vis('#tcard')).toBeTruthy();
    expect(!(await vis('#ohead .dseg'))).toBeTruthy();
    const wide = await page.evaluate(() => ({
      work: Math.round(document.querySelector('.work')!.getBoundingClientRect().width),
      dock: Math.round(document.querySelector('#dock')!.getBoundingClientRect().width),
      t: Math.round(document.querySelector('#tcard')!.getBoundingClientRect().height),
      o: Math.round(document.querySelector('#out')!.getBoundingClientRect().height),
    }));
    expect(wide.work <= 1120 && wide.dock >= 520 && wide.t > wide.o, JSON.stringify(wide)).toBeTruthy();
    await page.locator('#tmount button', { hasText: 'Start Claude Code' }).click();
    await until(
      page,
      () =>
        window.__pty &&
        window.__pty.length === 1 &&
        /Claude Code/.test((document.querySelector('#tmount .xterm-rows') || {}).textContent || ''),
    );
    await page.locator('#pane .arow', { hasText: 'acme.reviews-api' }).locator('.linkpair button').first().click();
    await page.waitForTimeout(500);
    await shot(page, 'l2-wide');
    await page.setViewportSize({ width: 2560, height: 1200 });
    await page.waitForTimeout(200);
    const ultra = await page.evaluate(() => ({
      work: Math.round(document.querySelector('.work')!.getBoundingClientRect().width),
      dock: Math.round(document.querySelector('#dock')!.getBoundingClientRect().width),
    }));
    expect(ultra.work <= 1120 && ultra.dock > 1000, JSON.stringify(ultra)).toBeTruthy();
  });

  await test.step('a medium window puts the panels in a drawer', async () => {
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => [document.body.dataset.size, document.body.dataset.drawer])).toEqual([
      'medium',
      'closed',
    ]);
    expect(await vis('#drawerbar')).toBeTruthy();
    expect(!(await vis('#out'))).toBeTruthy();
    expect(!(await vis('#tcard'))).toBeTruthy();
    expect(await page.locator('#drawerbar').innerText()).toMatch(
      /OUTPUT[\s\S]*TERMINAL[\s\S]*link[\s\S]*reviews-api[\s\S]*Running/i,
    );
    expect(await page.locator('#head').innerText()).toMatch(
      /^(?![\s\S]*Copy token)[\s\S]*acme[\s\S]*danielv[\s\S]*Store[\s\S]*Admin/,
    );
    await shot(page, 'l3-medium');
    await page.locator('#drawerbar .dchip').first().click();
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => [document.body.dataset.drawer, document.body.dataset.dock])).toEqual([
      'open',
      'output',
    ]);
    expect(await vis('#out')).toBeTruthy();
    await page.locator('#ohead button[aria-label="Close the panel"]').click();
    expect(await page.evaluate(() => document.body.dataset.drawer)).toBe('closed');
  });

  await test.step('a compact window and the smallest one', async () => {
    await page.setViewportSize({ width: 720, height: 860 });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.body.dataset.size)).toBe('compact');
    expect(await page.evaluate(() => Math.round(document.querySelector('#side')!.getBoundingClientRect().width))).toBe(
      52,
    );
    expect(await page.locator('#side .rtile').count()).toBe(3);
    expect(
      await page.evaluate(() => {
        const h = document.querySelector('#head')!.getBoundingClientRect();
        return Math.round(h.left) === 0 && Math.round(h.width) === 720 && h.height <= 52;
      }),
    ).toBe(true);
    expect(await page.locator('#head .pick.merged').innerText()).toMatch(/acme \/ danielv/);
    expect(await page.locator('#pane .bbar').innerText()).toMatch(/Link options…[\s\S]*More/);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= 720 &&
          [...document.querySelectorAll('#pane .arow')].every((r) => r.getBoundingClientRect().right <= 720),
      ),
      'nothing spills sideways',
    ).toBe(true);
    await page.keyboard.press('Meta+j');
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.body.dataset.drawer)).toBe('open');
    await page.locator('#ohead .dseg button', { hasText: 'Terminal' }).click();
    await until(page, () =>
      /Claude Code/.test((document.querySelector('#tmount .xterm-rows') || {}).textContent || ''),
    );
    await page.waitForTimeout(250);
    await shot(page, 'l4-compact');
    await page.locator('#head [data-sidetoggle]').click();
    await until(page, () => document.querySelector('#side.over .env'));
    await shot(page, 'l5-compact-side');
    await page.locator('#side .env', { hasText: 'QA' }).click();
    await until(page, () => {
      const { curEnv } = window.__lazyvtex;
      return curEnv().name === 'QA' && document.querySelector('#side.rail');
    });
    await page.locator('#head .pick.merged').click();
    await page.locator('#menu-root .mi', { hasText: 'Workspace:' }).click();
    await page.waitForSelector('#menu-root .wsmenu');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 560 });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.body.dataset.short)).toBe('1');
    await page.setViewportSize({ width: 560, height: 420 });
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= 560 && document.documentElement.scrollHeight <= 420,
      ),
      'the smallest window does not spill',
    ).toBe(true);
    await shot(page, 'l6-min');
  });

  await test.step('the code editor', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
    await page.locator('#side .env', { hasText: 'main' }).click();
    await page.evaluate(() => {
      const { curEnv, openEditor } = window.__lazyvtex;
      return openEditor(curEnv(), '/Users/daniel/dev/acme/store-theme', 'store/blocks/header.jsonc');
    });
    await page.waitForSelector('.edhost .view-line');
    await until(page, () =>
      [...document.querySelectorAll('.edhost .view-line span[class*="mtk"]')].some(
        (n) => getComputedStyle(n).color === 'rgb(199, 238, 255)',
      ),
    );
    const coloured = (rgb: string) =>
      page.evaluate(
        (colour) =>
          [...document.querySelectorAll<HTMLElement>('.edhost .view-line span span')]
            .filter((n) => n.textContent!.trim() && getComputedStyle(n).color === colour)
            .map((n) => n.textContent!.replace(/\u00a0/g, ' ')),
        rgb,
      );
    const ed = await page.evaluate(() => {
      const host = document.querySelector('.edhost')!.getBoundingClientRect(),
        pane = document.querySelector('#pane')!.getBoundingClientRect();
      return {
        gut: document.querySelectorAll('.edhost .line-numbers').length,
        mono: getComputedStyle(document.querySelector('.edhost .view-line')!).fontFamily.includes('ui-monospace'),
        stat: document.querySelector('.edstat')!.textContent as string,
        inside: host.left > pane.left && host.right < pane.right && host.bottom < pane.bottom && host.width > 300,
        focused: !!document.activeElement?.closest('.edhost'),
      };
    });
    await expect
      .poll(() => coloured('rgb(199, 238, 255)'))
      .toEqual(['"header"', '"blocks"', '"header-layout.desktop"', '"children"']);
    await expect.poll(async () => (await coloured('rgb(158, 230, 195)')).length).toBe(3);
    expect(ed.gut === 9 && ed.mono && ed.inside && ed.focused, JSON.stringify(ed)).toBeTruthy();
    expect(ed.stat).toMatch(/Ln 1, Col 1.*Spaces: 2.*UTF-8.*JSON with Comments/);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
    await page.keyboard.type('// note: 42 true');
    await expect.poll(() => coloured('rgb(127, 138, 151)')).toEqual(['// note: 42 true']);
    expect(await page.locator('.edstat').innerText()).toMatch(/Ln 9, Col 17/);
    await shot(page, 'l7-editor');
    await page.keyboard.press('Control+s');
    await until(page, () => !!document.querySelector('.edtab.on') && !document.querySelector('.edtab.dirty'));
    expect(
      String(
        await page.evaluate(() =>
          window.__lazyvtex.desktop.fs.readFile('/Users/daniel/dev/acme/store-theme/store/blocks/header.jsonc', 'utf8'),
        ),
      ).endsWith('// note: 42 true'),
    ).toBeTruthy();
  });

  expect(errors.length).toBe(0);
});
