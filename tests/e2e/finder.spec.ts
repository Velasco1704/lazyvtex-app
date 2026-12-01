import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 560 } });

test('Go to a file: the finder, recent files, the palette entry and the Files view', async ({ app: page, errors }) => {
  await test.step('the finder opens on Cmd+P and finds files by words', async () => {
    if (
      !(await page.evaluate(() =>
        /store-theme/.test(
          (document.querySelector<HTMLElement>('#pane .arow.on') || ({} as HTMLElement)).innerText || '',
        ),
      ))
    ) {
      await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('button.app').click();
      await page.waitForFunction(() =>
        /store-theme/.test(
          (document.querySelector<HTMLElement>('#pane .arow.on') || ({} as HTMLElement)).innerText || '',
        ),
      );
    }
    await page.keyboard.press('Meta+p');
    await page.waitForSelector('.palette.finder .fi');
    const first = await page.evaluate(() => ({
      focus: document.activeElement!.getAttribute('aria-label'),
      rows: document.querySelectorAll('.finder .fi').length,
      apps: [...new Set([...document.querySelectorAll('.finder .qapp')].map((n) => n.textContent))],
      head: document.querySelector<HTMLElement>('.finder .phead')!.innerText,
      w: Math.round(document.querySelector('.finder')!.getBoundingClientRect().width),
    }));
    expect(first.focus).toBe('Go to a file');
    expect(first.rows > 5).toBeTruthy();
    expect(first.apps.length >= 1, 'rows say which app').toBeTruthy();
    expect(first.head).toMatch(/files/);
    await shot(page, 'f1');
    await page.keyboard.type('mini total');
    await until(page, () => {
      const r = [...document.querySelectorAll('.finder .fi .qname')].map((n) => n.textContent);
      return r.length >= 1 && r.every((x) => x === 'MinicartTotal.tsx');
    });
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('.finder .fi.on .qname b.hit')].map((n) => n.textContent),
      ),
    ).toEqual(['Mini', 'Total']);
    await shot(page, 'f2');
    const rows = await page.locator('.finder .fi').count();
    await page.keyboard.press('ArrowDown');
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('.finder .fi')].findIndex((n) => n.classList.contains('on')),
      ),
    ).toBe(rows > 1 ? 1 : 0);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.edtab.on');
    expect(await page.locator('.finder').count()).toBe(0);
    expect(await page.locator('#tabs .tab.on').getAttribute('aria-label')).toBe('Editor');
    expect(await page.evaluate(() => window.__lazyvtex.editor.text(window.__lazyvtex.curEnv()))).toBe(
      'export const MinicartTotal = () => null\n',
    );
  });

  await test.step('recent files, toggling, no match and the palette entry', async () => {
    await page.keyboard.press('Meta+p');
    await page.waitForSelector('.finder .fi');
    expect(await page.locator('.finder .fi').first().innerText()).toMatch(/MinicartTotal\.tsx[\s\S]*recent/);
    await page.keyboard.press('Meta+p');
    await until(page, () => !document.querySelector('.finder'));
    await page.keyboard.press('Meta+p');
    await page.waitForSelector('.finder');
    await page.keyboard.type('zzzz');
    await until(page, () => /No file matches/.test(document.querySelector<HTMLElement>('.finder .list')!.innerText));
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('.finder'));
    await page.keyboard.press('Meta+k');
    await page.waitForSelector('.palette input');
    await page.keyboard.type('go to a file');
    await until(page, () => /Go to a file/.test(document.querySelector<HTMLElement>('.palette .pi.on')!.innerText));
    await page.keyboard.press('Enter');
    await page.waitForSelector('.palette.finder');
    await page.keyboard.press('Escape');
  });

  await test.step('Cmd+P works from inside the terminal', async () => {
    await page.locator('#tabs .termtoggle').click();
    await page.locator('#tcard button', { hasText: 'Open a shell' }).click();
    await page.waitForSelector('.xhost .xterm');
    await page.locator('.xhost .xterm').click();
    await page.keyboard.press('Meta+p');
    await page.waitForSelector('.palette.finder');
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('.finder'));
    await page.keyboard.press('Meta+j');
  });

  await test.step('the Files view of the Git tab', async () => {
    await page.locator('#tabs .tab', { hasText: /^Git/ }).click();
    await page.locator('#pane .seg button', { hasText: 'Files' }).click();
    await page.waitForSelector('#pane .ffind .line');
    const f = await page.evaluate(() => {
      const b = document.querySelector('#pane .field.big')!.getBoundingClientRect(),
        l = document.querySelector('#pane .ffind .box')!.getBoundingClientRect();
      return {
        h: Math.round(b.height),
        gap: Math.round(l.top - b.bottom),
        text: document.querySelector<HTMLElement>('#pane .field.big')!.innerText,
      };
    });
    expect(f.h, 'the search field is not squashed').toBe(40);
    expect(f.gap).toBe(10);
    expect(f.text).toMatch(/\d+ files/);
    await page.locator('#pane .field.big input').fill('mini total');
    await until(
      page,
      () =>
        document.querySelectorAll('#pane .ffind .line').length === 1 &&
        /1 of \d+/.test(document.querySelector<HTMLElement>('#pane .field.big')!.innerText),
    );
    await shot(page, 'f3');
    await page.locator('#pane .field.big input').press('Enter');
    await page.waitForSelector('.edtab.on');
    await page.locator('#tabs .tab', { hasText: /^Git/ }).click();
    await page.locator('#pane .field.big button[aria-label="Clear the search"]').click();
    await until(
      page,
      () =>
        document.querySelectorAll('#pane .ffind .line').length > 5 &&
        document.querySelector<HTMLInputElement>('#pane .field.big input')!.value === '',
    );
    await page.locator('#pane .field.big .kbdbtn').click();
    await page.waitForSelector('.palette.finder');
    await page.keyboard.press('Escape');
  });

  expect(errors).toEqual([]);
});
