import { expect, test } from './support/fixtures';
import { until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

test('controls take the shape and the motion of Affect UI and keep the colours of the app', async ({
  app: page,
  errors,
}) => {
  await test.step('the tokens: one easing curve, and the colours untouched', async () => {
    const tokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return ['--ease', '--accent', '--bg', '--primary', '--onprimary'].map((name) =>
        root.getPropertyValue(name).trim(),
      );
    });
    expect(tokens).toEqual(['cubic-bezier(0.22, 1, 0.36, 1)', '#c7eeff', '#141619', '#e6e8eb', '#141619']);
  });

  await test.step('a menu is a rounded card that scales in', async () => {
    await page.locator('header button', { hasText: 'acme' }).first().click();
    await page.waitForSelector('#menu-root .menu');
    const menu = await page.evaluate(() => {
      const m = getComputedStyle(document.querySelector('#menu-root .menu')!),
        item = getComputedStyle(document.querySelector('#menu-root .menu .mi')!);
      return [m.borderRadius, m.padding, m.animationName, m.animationDuration, item.borderRadius];
    });
    expect(menu).toEqual(['14px', '5px', 'menuin', '0.22s', '9px']);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#menu-root .menu'));
  });

  await test.step('the settings use switches, and a dialog sits in a tray', async () => {
    await page.keyboard.press(MOD + '+Comma');
    await page.waitForSelector('#over .dialog[aria-label="Settings"]');
    const look = await page.evaluate(() => {
      const dialog = getComputedStyle(document.querySelector('#over .dialog')!),
        input = document.querySelector<HTMLInputElement>('#over .setrow input[data-fid="set:minimap"]')!,
        sw = getComputedStyle(input),
        thumb = getComputedStyle(input, '::after'),
        key = getComputedStyle(document.querySelector('#over .keyrow kbd')!);
      return {
        dialog: [dialog.borderRadius, dialog.boxShadow.includes('0px 0px 0px 4px')],
        role: input.getAttribute('role'),
        track: [sw.width, sw.height, sw.borderRadius, sw.appearance, sw.backgroundColor],
        thumb: [thumb.width, thumb.height, thumb.translate],
        key: [
          key.borderTopWidth,
          key.borderRadius,
          key.boxShadow.startsWith('rgba(255, 255, 255, 0.11) 0px 0px 0px 1px inset'),
        ],
      };
    });
    expect(look.dialog).toEqual(['16px', true]);
    expect(look.role).toBe('switch');
    expect(look.track).toEqual(['32px', '20px', '999px', 'none', 'rgb(230, 232, 235)']);
    expect(look.thumb).toEqual(['16px', '16px', '12px']);
    expect(look.key).toEqual(['0px', '5px', true]);
    await page.locator('#over .setrow', { hasText: 'Minimap' }).click();
    await page.mouse.move(4, 4);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const input = document.querySelector<HTMLInputElement>('#over .setrow input[data-fid="set:minimap"]')!;
          return [input.checked, getComputedStyle(input).backgroundColor, getComputedStyle(input, '::after').translate];
        }),
      )
      .toEqual([false, 'rgba(255, 255, 255, 0.14)', 'none']);
    await page.locator('#over .setrow', { hasText: 'Minimap' }).click();
    await page.keyboard.press('Escape');
  });

  await test.step('a small button has the rounded corners of Affect UI', async () => {
    const button = await page.evaluate(() => {
      const b = getComputedStyle(
        [...document.querySelectorAll('#pane .btn')].find((n) => n.textContent === 'Look again')!,
      );
      return [b.borderRadius, b.letterSpacing !== 'normal'];
    });
    expect(button).toEqual(['9px', true]);
  });

  await test.step('a pill slides to the chosen tab, and keeps sliding when a render lands in the middle', async () => {
    const pill = () =>
      page.evaluate(() => {
        const bar = document.querySelector('#tabs .tabscroll')!,
          p = bar.querySelector<HTMLElement>(':scope > .gpill'),
          on = bar.querySelector<HTMLElement>(':scope > .tab.on');
        if (!p || !on) return null;
        return {
          count: bar.querySelectorAll(':scope > .gpill').length,
          at: [p.style.left, p.style.width, p.style.height],
          tab: [on.offsetLeft + 'px', on.offsetWidth + 'px', on.offsetHeight + 'px'],
          tabBackground: getComputedStyle(on).backgroundColor,
          pillBackground: getComputedStyle(p).backgroundColor,
          sliding: p.getAnimations().length,
          name: on.textContent,
        };
      });
    await page.locator('#tabs .tab', { hasText: 'Projects' }).click();
    await page.waitForTimeout(500);
    const before = await pill();
    expect(before?.count).toBe(1);
    expect(before?.at).toEqual(before?.tab);
    expect(before?.tabBackground).toBe('rgba(0, 0, 0, 0)');
    expect(before?.pillBackground).toBe('rgba(255, 255, 255, 0.08)');
    expect(before?.sliding).toBe(0);
    await page.locator('#tabs .tab', { hasText: 'Tools' }).click();
    await until(page, () => /Tools/.test(document.querySelector('#tabs .tab.on')?.textContent ?? ''));
    const after = await pill();
    expect(after?.at).toEqual(after?.tab);
    expect(after?.at).not.toEqual(before?.at);
    expect(after?.sliding, 'the pill is on its way').toBe(1);
    await page.evaluate(() => window.__lazyvtex.render());
    expect((await pill())?.sliding, 'a render in the middle keeps it sliding').toBe(1);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__lazyvtex.render());
    expect((await pill())?.sliding, 'once there, a render does not move it again').toBe(0);
    const flicker = await page.evaluate(() => {
      window.__lazyvtex.render();
      const on = document.querySelector<HTMLElement>('#tabs .tab.on')!;
      return { changing: on.getAnimations().length, background: getComputedStyle(on).backgroundColor };
    });
    expect(flicker, 'a render does not flash the chosen tab over its pill').toEqual({
      changing: 0,
      background: 'rgba(0, 0, 0, 0)',
    });
  });

  await test.step('one highlight glides between the rows of a menu', async () => {
    await page.locator('header button', { hasText: 'acme' }).first().click();
    await page.waitForSelector('#menu-root .menu.glides > .ghi', { state: 'attached' });
    const rows = page.locator('#menu-root .menu .mi');
    const light = () =>
      page.evaluate(() => {
        const l = document.querySelector<HTMLElement>('#menu-root .menu > .ghi')!,
          box = l.getBoundingClientRect();
        return { shown: l.classList.contains('show'), top: Math.round(box.top), height: Math.round(box.height) };
      });
    const rowBox = async (i: number) => {
      const b = await rows.nth(i).boundingBox();
      return { top: Math.round(b!.y), height: Math.round(b!.height) };
    };
    expect((await light()).shown).toBe(false);
    await rows.nth(1).hover();
    await expect.poll(light).toEqual({ shown: true, ...(await rowBox(1)) });
    await rows.nth(3).hover();
    await expect.poll(light).toEqual({ shown: true, ...(await rowBox(3)) });
    expect(await page.evaluate(() => document.querySelectorAll('#menu-root .menu > .ghi').length)).toBe(1);
    expect(await rows.nth(3).evaluate((n) => getComputedStyle(n).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    await page.keyboard.press('Escape');
  });
  expect(errors).toEqual([]);
});
