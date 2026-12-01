import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'all' });

const T = '/Users/daniel/dev/acme/store-theme';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const DIALOG = '#over .dialog[aria-label="Settings"]';

test('the settings open with the keyboard and the mouse, change the editor at once and list the shortcuts', async ({
  app: page,
  errors,
}) => {
  const look = () =>
    page.evaluate(() => {
      const line = document.querySelector('.edhost .view-line'),
        map = document.querySelector('.edhost .minimap');
      return {
        font: line ? getComputedStyle(line).fontSize : null,
        row: line ? Math.round(line.getBoundingClientRect().height) : null,
        minimap: !!map && map.getBoundingClientRect().width > 0,
        numbers: document.querySelectorAll('.edhost .line-numbers').length > 0,
      };
    });
  const saved = () =>
    page.evaluate(async () => {
      const text = await window.__lazyvtex.desktop.fs.readFile('/Users/daniel/.lazyvtex/config.json', 'utf8');
      return JSON.parse(String(text)).editor ?? null;
    });
  const toggle = (name: string) => page.locator(DIALOG + ' label.setrow', { hasText: name }).click();

  await page.evaluate(([root]) => window.__lazyvtex.openEditor(window.__lazyvtex.curEnv(), root, 'CHANGELOG.md'), [T]);
  await page.waitForSelector('.edhost .monaco-editor .view-line');
  await page.locator('.edhost').click({ position: { x: 300, y: 21 } });
  await until(page, () => !!document.activeElement?.closest('.edhost'));
  expect(await look()).toEqual({ font: '12.5px', row: 19, minimap: true, numbers: true });

  await test.step('the shortcut opens the dialog from inside the code editor, and closes it again', async () => {
    await page.keyboard.press(MOD + '+Comma');
    await page.waitForSelector(DIALOG);
    await page.keyboard.press(MOD + '+Comma');
    await until(page, () => !document.querySelector('#over .dialog'));
    await until(page, () => !!document.activeElement?.closest('.edhost'));
    await page.keyboard.press(MOD + '+Comma');
    await page.waitForSelector(DIALOG);
  });

  await test.step('the shortcuts of the app, the editor and the terminal are listed', async () => {
    expect(await page.locator(DIALOG + ' h4').allTextContents()).toEqual(['General', 'Editor', 'Terminal']);
    expect(await page.locator(DIALOG + ' .keyrow').count()).toBe(20);
    const row = page.locator(DIALOG + ' .keyrow', { hasText: 'Settings and shortcuts' });
    expect(await page.evaluate(() => window.__lazyvtex.desktop.os.platform())).toBe('darwin');
    expect(await row.locator('kbd').allTextContents()).toEqual(['⌘,']);
  });

  await test.step('a preference changes the open editor at once and is saved', async () => {
    await page.locator(DIALOG + ' [aria-label="Larger text"]').click();
    await page.locator(DIALOG + ' [aria-label="Larger text"]').click();
    await until(page, () => getComputedStyle(document.querySelector('.edhost .view-line')!).fontSize === '14.5px');
    expect(
      await page
        .locator(DIALOG + ' .setsize')
        .first()
        .innerText(),
    ).toBe('14.5 px');
    await toggle('Minimap');
    await toggle('Line numbers');
    await toggle('Wrap long lines');
    await expect.poll(look).toEqual({ font: '14.5px', row: 22, minimap: false, numbers: false });
    await expect.poll(saved).toEqual({ fontSize: 14.5, wordWrap: true, minimap: false, lineNumbers: false });
    await shot(page, 'e5-settings');
  });

  await test.step('the defaults come back with one button', async () => {
    await page.locator(DIALOG + ' button[data-fid="set:defaults"]').click();
    await expect.poll(look).toEqual({ font: '12.5px', row: 19, minimap: true, numbers: true });
    await expect(page.locator(DIALOG + ' button[data-fid="set:defaults"]')).toBeDisabled();
  });

  await test.step('Escape closes it, and the button of the header and the palette open it', async () => {
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#over .dialog'));
    await page.locator('header [aria-label="Settings and shortcuts"]').click();
    await page.waitForSelector(DIALOG);
    const fits = await page.evaluate(() => {
      const box = document.querySelector('#over .dialog')!.getBoundingClientRect(),
        body = document.querySelector('.setbody')!;
      return box.top >= 0 && box.bottom <= window.innerHeight && body.scrollHeight >= body.clientHeight;
    });
    expect(fits).toBe(true);
    const focused = await page.evaluate(async () => {
      const close = [...document.querySelectorAll<HTMLButtonElement>('#over .dialog button')].find(
        (b) => b.textContent === 'Close',
      );
      close?.click();
      window.__lazyvtex.openPalette();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return document.activeElement?.getAttribute('aria-label');
    });
    expect(focused, 'the editor does not take the focus from the commands opened right after').toBe(
      'Search any action',
    );
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('.palette'));
    await page.keyboard.press(MOD + '+k');
    await page.locator('.palette input').fill('settings and');
    await page.keyboard.press('Enter');
    await page.waitForSelector(DIALOG);
  });
  expect(errors).toEqual([]);
});
