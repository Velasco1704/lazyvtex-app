import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

const T = '/Users/daniel/dev/acme/store-theme';
const CLOSE_KEYS = process.platform === 'darwin' ? '⌘W' : 'Ctrl W';

const open = async (page: Page, path: string) => {
  await page.evaluate(([root, p]) => window.__lazyvtex.openEditor(window.__lazyvtex.curEnv(), root, p), [T, path]);
  await until(
    page,
    (p) => {
      const { editor, curEnv } = window.__lazyvtex;
      return editor.tabs(curEnv()).some((t) => t.active && t.path === p) && !!document.querySelector('.edhost');
    },
    path,
  );
};
const closed = (page: Page) => until(page, () => !document.querySelector('#menu-root .menu'));
const settled = (page: Page) =>
  until(page, () => {
    const menu = document.querySelector('#menu-root .menu');
    return !!menu && menu.getAnimations().length === 0;
  });
const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!at) return null;
    if (at.classList.contains('menu')) return 'menu';
    return at.closest('#menu-root') ? (at.querySelector('.grow')?.textContent ?? null) : at.className;
  });
const light = (page: Page) =>
  page.evaluate(() => {
    const glow = document.querySelector<HTMLElement>('#menu-root .menu > .ghi');
    if (!glow) return null;
    const box = glow.getBoundingClientRect();
    return {
      shown: glow.classList.contains('show'),
      danger: glow.classList.contains('danger'),
      top: Math.round(box.top),
      height: Math.round(box.height),
    };
  });
const rowBox = (page: Page, label: string) =>
  page.evaluate((name) => {
    const row = [...document.querySelectorAll<HTMLElement>('#menu-root .mi')].find(
      (r) => r.querySelector('.grow')?.textContent === name,
    );
    if (!row) return null;
    const box = row.getBoundingClientRect();
    return { top: Math.round(box.top), height: Math.round(box.height) };
  }, label);
const frame = (page: Page) =>
  page.evaluate(() => {
    const menu = document.querySelector<HTMLElement>('#menu-root .menu');
    if (!menu) return null;
    const box = menu.getBoundingClientRect(),
      look = getComputedStyle(menu);
    return {
      left: Math.round(box.left),
      top: Math.round(box.top),
      right: Math.round(box.right),
      bottom: Math.round(box.bottom),
      side: menu.dataset.side,
      align: menu.dataset.align,
      origin: look.transformOrigin
        .split(' ')
        .map((part) => Math.round(parseFloat(part)))
        .join(' '),
      size: Math.round(box.width) + ' ' + Math.round(box.height),
    };
  });

test('menus have rows with icons, shortcuts, ticks and danger, the whole keyboard and a place that fits', async ({
  app: page,
  errors,
}) => {
  await open(page, 'manifest.json');

  await test.step('the menu of a tab opens at the pointer, with icons, a shortcut and rows that are off', async () => {
    const tab = page.locator('.edtab', { hasText: 'manifest.json' });
    const at = await tab.boundingBox(),
      pointer = { x: Math.round(at!.x) + 30, y: Math.round(at!.y) + 12 };
    await page.mouse.click(pointer.x, pointer.y, { button: 'right' });
    await page.waitForSelector('#menu-root .menu');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#menu-root .menu')!).animationName)).toBe(
      'menuin',
    );
    await settled(page);
    const drawn = await page.evaluate(() => {
      const menu = document.querySelector<HTMLElement>('#menu-root .menu')!,
        rows = [...menu.querySelectorAll<HTMLElement>(':scope > .mi')];
      return {
        role: menu.getAttribute('role'),
        rows: rows.map((r) => [
          r.querySelector('.grow')!.textContent,
          r.querySelector('.mico svg') ? 'icon' : r.querySelector('.mico') ? 'slot' : 'none',
          r.querySelector('kbd.mkey')?.textContent ?? '',
          r.getAttribute('aria-disabled') ?? '',
        ]),
        labels: [...new Set(rows.map((r) => Math.round(r.querySelector('.grow')!.getBoundingClientRect().left)))],
        heights: [...new Set(rows.map((r) => r.offsetHeight))],
        keys: getComputedStyle(menu.querySelector('kbd.mkey')!).boxShadow,
      };
    });
    expect(drawn).toEqual({
      role: 'menu',
      rows: [
        ['Close', 'icon', CLOSE_KEYS, ''],
        ['Close others', 'slot', '', 'true'],
        ['Close to the right', 'slot', '', 'true'],
        ['Close all', 'slot', '', ''],
        ['Copy path', 'icon', '', ''],
        ['Copy relative path', 'slot', '', ''],
        ['Show in Finder', 'icon', '', ''],
      ],
      labels: [expect.any(Number)],
      heights: [32],
      keys: 'none',
    });
    const box = await frame(page);
    expect([box?.left, box?.top, box?.side, box?.align]).toEqual([pointer.x, pointer.y, 'bottom', 'start']);
    expect(await focused(page), 'opened with the pointer, no row looks picked').toBe('menu');
    expect((await light(page))?.shown).toBe(false);
  });

  await test.step('the arrows walk the rows, skip the ones that are off and wrap; the highlight follows them', async () => {
    await page.keyboard.press('ArrowDown');
    expect(await focused(page)).toBe('Close');
    await page.keyboard.press('ArrowDown');
    expect(await focused(page), 'two rows are off').toBe('Close all');
    await expect.poll(() => light(page)).toEqual({ shown: true, danger: false, ...(await rowBox(page, 'Close all')) });
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    expect(await focused(page), 'it wraps').toBe('Show in Finder');
    await page.keyboard.press('Home');
    expect(await focused(page)).toBe('Close');
    await page.keyboard.press('End');
    expect(await focused(page)).toBe('Show in Finder');
    await page.keyboard.type('copy r');
    expect(await focused(page), 'typed letters').toBe('Copy relative path');
    await page.waitForTimeout(250);
    await shot(page, 'm-tab-menu');
  });

  await test.step('the pointer moves the same highlight and the same focus', async () => {
    await page.locator('#menu-root .mi', { hasText: 'Copy path' }).hover();
    expect(await focused(page)).toBe('Copy path');
    await expect.poll(() => light(page)).toEqual({ shown: true, danger: false, ...(await rowBox(page, 'Copy path')) });
    expect(await page.evaluate(() => document.querySelectorAll('#menu-root .menu > .ghi').length)).toBe(1);
    await page.locator('#menu-root .mi', { hasText: 'Close others' }).hover();
    expect(await focused(page), 'a row that is off takes neither').toBe('menu');
    expect((await light(page))?.shown).toBe(false);
    await page.locator('#menu-root .mi', { hasText: 'Close others' }).click({ force: true });
    expect(await page.locator('#menu-root .menu').count(), 'and a click on it does nothing').toBe(1);
  });

  await test.step('Escape closes it and the focus goes back to the tab', async () => {
    await page.keyboard.press('Escape');
    await closed(page);
    expect(await focused(page)).toContain('edtab');
    expect((await page.evaluate(() => window.__lazyvtex.editor.tabs(window.__lazyvtex.curEnv()))).length).toBe(1);
  });

  await test.step('the languages open above their button, from its corner, with a drawn tick', async () => {
    const button = page.locator('.edstat .edlang');
    const at = await button.boundingBox();
    await button.click();
    await page.waitForSelector('#menu-root .menu');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#menu-root .menu')!).animationName)).toBe(
      'menuin-up',
    );
    await settled(page);
    const box = await frame(page);
    expect(
      [box?.side, box?.align, box?.right, box?.bottom],
      'its right edge lines up: the button is near the side',
    ).toEqual(['top', 'end', Math.round(at!.x + at!.width), Math.round(at!.y) - 6]);
    expect(box?.origin, 'it grows from the corner next to the button').toBe(box?.size);
    const ticks = await page.evaluate(() => {
      const menu = document.querySelector<HTMLElement>('#menu-root .menu')!,
        rows = [...menu.querySelectorAll<HTMLElement>(':scope > .mi')],
        on = rows.filter((r) => r.getAttribute('aria-checked') === 'true'),
        chosen = on[0]!,
        other = rows.find((r) => r.getAttribute('aria-checked') === 'false')!,
        seen = chosen.getBoundingClientRect(),
        port = menu.getBoundingClientRect(),
        right = (r: Element): number => Math.round(r.querySelector('.grow')!.getBoundingClientRect().right);
      return {
        chosen: on.map((r) => r.querySelector('.grow')!.textContent),
        role: chosen.getAttribute('role'),
        drawn: !!chosen.querySelector('.mtick svg path[pathLength="1"]'),
        colour: getComputedStyle(chosen.querySelector('.mtick')!).color,
        background: getComputedStyle(chosen).backgroundColor,
        emptySlot: !!other.querySelector('.mtick') && !other.querySelector('.mtick svg'),
        sameColumn: right(chosen) === right(other),
        inView: seen.top >= port.top && seen.bottom <= port.bottom,
        name: menu.getAttribute('aria-label'),
        opener: document.querySelector('.edstat .edlang')!.getAttribute('aria-expanded'),
      };
    });
    expect(ticks).toEqual({
      chosen: ['JSON'],
      role: 'menuitemradio',
      drawn: true,
      colour: 'rgb(199, 238, 255)',
      background: 'rgba(0, 0, 0, 0)',
      emptySlot: true,
      sameColumn: true,
      inView: true,
      name: 'Language of this tab',
      opener: 'true',
    });
    expect(await focused(page), 'a choice starts on its chosen row').toBe('JSON');
    await page.waitForTimeout(350);
    await shot(page, 'm-language-menu');
    await page.keyboard.press('Escape');
    await closed(page);
    expect(await focused(page), 'the focus is back on the button').toContain('edlang');
    expect(await button.getAttribute('aria-expanded')).toBe('false');
  });

  await test.step('typed letters and Enter pick a language without the mouse', async () => {
    await page.locator('.edstat .edlang').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#menu-root .menu');
    expect(await focused(page), 'opened with the keyboard, the chosen row has the focus').toBe('JSON');
    await page.keyboard.type('le');
    expect(await focused(page)).toBe('Less');
    await page.keyboard.press('Enter');
    await closed(page);
    await until(page, () => document.querySelector('.edstat .edlang')?.textContent === 'Less');
  });

  await test.step('a menu near the corner of the window turns up and to the left of the pointer', async () => {
    await page.evaluate(() =>
      document
        .querySelector('#side .env')!
        .dispatchEvent(new MouseEvent('contextmenu', { clientX: 1420, clientY: 880, bubbles: true, cancelable: true })),
    );
    await page.waitForSelector('#menu-root .menu');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#menu-root .menu')!).animationName)).toBe(
      'menuin-up',
    );
    await settled(page);
    const box = await frame(page);
    expect([box?.right, box?.bottom, box?.side, box?.align]).toEqual([1420, 880, 'top', 'end']);
    expect(box?.origin, 'it grows from the corner at the pointer').toBe(box?.size);
    await shot(page, 'm-context-flipped');
    await page.keyboard.press('Escape');
    await closed(page);
  });

  await test.step('the highlight of a danger row is tinted red', async () => {
    await page.locator('#head .pick', { hasText: 'Account' }).click();
    await page.waitForSelector('#menu-root .menu');
    const plain = page.locator('#menu-root .mi', { hasText: 'Who am I' }),
      danger = page.locator('#menu-root .mi.red');
    expect(await danger.allTextContents()).toEqual(['Log out…']);
    await plain.hover();
    await page.waitForTimeout(200);
    const calm = await page.evaluate(
      () => getComputedStyle(document.querySelector('#menu-root .menu > .ghi')!).backgroundColor,
    );
    await danger.hover();
    await expect.poll(async () => (await light(page))?.danger).toBe(true);
    await page.waitForTimeout(250);
    const tinted = await page.evaluate(() => {
      const glow = getComputedStyle(document.querySelector('#menu-root .menu > .ghi')!).backgroundColor,
        text = getComputedStyle(document.querySelector('#menu-root .mi.red')!).color;
      return [glow, text];
    });
    expect(tinted[0]).not.toBe(calm);
    expect(tinted[0]).toMatch(/^color\(srgb 1 0\.54\d* 0\.58\d* \/ 0\.14\)$/);
    expect(tinted[1]).toBe('rgb(255, 138, 148)');
    await shot(page, 'm-danger-row');
    await page.keyboard.press('Escape');
    await closed(page);
  });

  await test.step('a menu closes when the window changes size', async () => {
    await page.locator('header button', { hasText: 'acme' }).first().click();
    await page.waitForSelector('#menu-root .menu');
    await page.setViewportSize({ width: 1400, height: 880 });
    await closed(page);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await test.step('the picker of workspaces gives the focus back too', async () => {
    await page.locator('#head .pick', { hasText: 'Workspace' }).click();
    await page.waitForSelector('.wsmenu input');
    await page.keyboard.press('Escape');
    await closed(page);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('title'))).toBe('Workspace');
  });
  expect(errors).toEqual([]);
});

test('the menus of a narrow window line up their icons, and nothing moves when motion is reduced', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({ viewport: { width: 620, height: 800 } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#head .pick.merged').click();
  await page.waitForSelector('#menu-root .menu');
  const merged = await page.evaluate(() => {
    const menu = document.querySelector<HTMLElement>('#menu-root .menu')!,
      rows = [...menu.querySelectorAll<HTMLElement>(':scope > .mi')];
    return {
      icons: rows.map((r) => !!r.querySelector('.mico svg')),
      labels: [...new Set(rows.map((r) => Math.round(r.querySelector('.grow')!.getBoundingClientRect().left)))].length,
      animation: getComputedStyle(menu).animationName,
      name: menu.getAttribute('aria-label'),
    };
  });
  expect(merged).toEqual({
    icons: [true, true, true],
    labels: 1,
    animation: 'none',
    name: 'Account, workspace and folder',
  });
  await page.locator('#menu-root .mi').nth(2).hover();
  const glide = await page.evaluate(
    () => getComputedStyle(document.querySelector('#menu-root .menu > .ghi')!).transitionDuration,
  );
  expect(Math.max(...glide.split(',').map((part) => parseFloat(part)))).toBeLessThan(0.001);
  await shot(page, 'm-compact-menu');
  await page.keyboard.press('Escape');
  await until(page, () => !document.querySelector('#menu-root .menu'));
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('pick merged');
  await page.locator('#head .pick.merged').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#menu-root .menu');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#menu-root .wsmenu input');
  await page.keyboard.press('Escape');
  await until(page, () => !document.querySelector('#menu-root .menu'));
  expect(await page.evaluate(() => document.activeElement?.className)).toBe('pick merged');
  expect(errors).toEqual([]);
});
