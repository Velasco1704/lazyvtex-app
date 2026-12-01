import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { until } from './support/helpers';

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const DIALOG = '#over .dialog[aria-label="Settings"]';
const FALLBACK = "ui-monospace, 'SF Mono', SFMono-Regular, 'JetBrains Mono', Menlo, Consolas, monospace";

const saved = (page: Page) =>
  page.evaluate(async () => {
    const text = await window.__lazyvtex.desktop.fs.readFile('/Users/daniel/.lazyvtex/config.json', 'utf8');
    return JSON.parse(String(text)).terminal ?? null;
  });
async function startClaude(page: Page): Promise<void> {
  await page.locator('#tabs .termtoggle').click();
  await page.waitForSelector('#tmount .tempty');
  if (!(await page.locator('#pane .arow.on', { hasText: 'acme.checkout-ui' }).count()))
    await page.locator('#pane .arow', { hasText: 'acme.checkout-ui' }).locator('button.app').click();
  await page.locator('#tmount button', { hasText: 'Start Claude Code' }).click();
}
async function openSettings(page: Page): Promise<void> {
  await page.keyboard.press(MOD + '+Comma');
  await page.waitForSelector(DIALOG);
}
const termRow = (page: Page, name: string) =>
  page
    .locator(DIALOG + ' section', { hasText: 'Thicker text' })
    .locator('.setrow', { has: page.locator('.setname', { hasText: new RegExp('^' + name + '$') }) });
const NO_GHOSTTY = 'No Ghostty configuration was found on this computer, so the terminals keep the look of LazyVtex.';
const FROM_GHOSTTY = 'Comes from your Ghostty configuration while its look is on.';
const MOCHA = {
  found: true,
  theme: 'catppuccin-mocha',
  font: 'JetBrainsMono Nerd Font',
  fontSize: 14,
  background: '#1e1e2e',
};
const NORD = { found: true, theme: 'nord', font: 'Fira Code', fontSize: 12, background: '#2e3440' };
const changes = (page: Page) =>
  page.evaluate(() =>
    window.__nt!.looks.filter((look, i, all) => i === 0 || JSON.stringify(look) !== JSON.stringify(all[i - 1])),
  );
const panel = (page: Page) =>
  page.evaluate(() => ({
    colour: document.documentElement.style.getPropertyValue('--term-bg'),
    mount: getComputedStyle(document.querySelector('#tmount')!).backgroundColor,
  }));
const ghosttySwitch = (page: Page) => page.locator(DIALOG + ' input[data-fid="set:term-ghostty"]');

test.describe('native app', () => {
  test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered', appOptions: { native: true } });

  test('the terminal font, size and weight are sent to the native terminals and saved', async ({
    app: page,
    errors,
  }) => {
    const looks = () => changes(page);

    await test.step('the defaults reach the terminal engine before the first terminal opens', async () => {
      await startClaude(page);
      await until(page, () => window.__nt!.made.length === 1);
      expect(await looks()).toEqual([{ font: '', fontSize: 13, thicker: true, inherit: true }]);
    });

    await test.step('the dialog lists the installed fonts and every change is sent at once', async () => {
      await openSettings(page);
      const font = page.locator(DIALOG + ' select[aria-label="Terminal font"]');
      await expect
        .poll(() => font.locator('option').allTextContents())
        .toEqual(['Default', 'Fira Code', 'JetBrains Mono', 'Menlo']);
      await expect(page.locator(DIALOG + ' button[data-fid="set:term-defaults"]')).toBeDisabled();
      await expect(ghosttySwitch(page)).toBeDisabled();
      await expect(ghosttySwitch(page)).not.toBeChecked();
      await expect(termRow(page, 'Use the look of my Ghostty').locator('.sethint')).toHaveText(NO_GHOSTTY);
      await font.selectOption('Fira Code');
      await page.locator(DIALOG + ' [aria-label="Larger terminal text"]').click();
      await page.locator(DIALOG + ' [aria-label="Larger terminal text"]').click();
      await termRow(page, 'Thicker text').click();
      expect(await termRow(page, 'Text size').locator('.setsize').innerText()).toBe('15 px');
      await expect.poll(looks).toEqual([
        { font: '', fontSize: 13, thicker: true, inherit: true },
        { font: 'Fira Code', fontSize: 13, thicker: true, inherit: true },
        { font: 'Fira Code', fontSize: 14, thicker: true, inherit: true },
        { font: 'Fira Code', fontSize: 15, thicker: true, inherit: true },
        { font: 'Fira Code', fontSize: 15, thicker: false, inherit: true },
      ]);
      await expect.poll(() => saved(page)).toEqual({ font: 'Fira Code', fontSize: 15, thicker: false, inherit: true });
      expect((await panel(page)).colour).toBe('');
    });

    await test.step('the editor keeps its own size', async () => {
      expect(
        await page
          .locator(DIALOG + ' .setsize')
          .first()
          .innerText(),
      ).toBe('12.5 px');
    });

    await test.step('the defaults come back with the button of the Terminal section', async () => {
      await page.locator(DIALOG + ' button[data-fid="set:term-defaults"]').click();
      await expect
        .poll(async () => (await looks()).at(-1))
        .toEqual({ font: '', fontSize: 13, thicker: true, inherit: true });
      await expect(page.locator(DIALOG + ' button[data-fid="set:term-defaults"]')).toBeDisabled();
      await expect.poll(() => saved(page)).toEqual({ font: '', fontSize: 13, thicker: true, inherit: true });
    });
    expect(errors).toEqual([]);
  });

  test('the terminals take the look of the Ghostty configuration the host found', async ({ app: page, errors }) => {
    const sent = () => page.evaluate(() => window.__nt!.looks.length);
    const deep = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.background = 'var(--deep)';
      document.body.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    });

    await test.step('the panel around the terminal takes the background of the theme', async () => {
      await page.evaluate((found) => {
        window.__nt!.ghostty = found;
      }, MOCHA);
      await startClaude(page);
      await until(page, () => window.__nt!.made.length === 1);
      expect((await changes(page)).at(-1)).toEqual({ font: '', fontSize: 13, thicker: true, inherit: true });
      await expect.poll(() => panel(page)).toEqual({ colour: '#1e1e2e', mount: 'rgb(30, 30, 46)' });
    });

    await test.step('the switch is on, names what was found and locks the rows it replaces', async () => {
      await openSettings(page);
      await expect(ghosttySwitch(page)).toBeChecked();
      await expect(ghosttySwitch(page)).toBeEnabled();
      await expect(ghosttySwitch(page)).toHaveAttribute('role', 'switch');
      await expect(ghosttySwitch(page)).toHaveClass(/switch/);
      await expect(termRow(page, 'Use the look of my Ghostty').locator('.sethint')).toHaveText(
        'The terminals use the theme catppuccin-mocha and the font JetBrainsMono Nerd Font at 14 px of your Ghostty configuration.',
      );
      const font = page.locator(DIALOG + ' select[aria-label="Terminal font"]');
      await expect(font).toBeDisabled();
      expect(await font.locator('option').allTextContents()).toEqual(['JetBrainsMono Nerd Font']);
      await expect(page.locator(DIALOG + ' [aria-label="Larger terminal text"]')).toBeDisabled();
      await expect(page.locator(DIALOG + ' [aria-label="Smaller terminal text"]')).toBeDisabled();
      await expect(page.locator(DIALOG + ' input[data-fid="set:term-thicker"]')).toBeDisabled();
      expect(await termRow(page, 'Text size').locator('.setsize').innerText()).toBe('14 px');
      for (const name of ['Font', 'Text size', 'Thicker text'])
        await expect(termRow(page, name).locator('.sethint')).toHaveText(FROM_GHOSTTY);
    });

    await test.step('an edit of the Ghostty file shows when the window gets the focus', async () => {
      const before = await sent();
      await page.evaluate((found) => {
        window.__nt!.ghostty = found;
        window.dispatchEvent(new Event('focus'));
      }, NORD);
      await expect.poll(sent).toBe(before + 1);
      await expect.poll(() => panel(page)).toEqual({ colour: '#2e3440', mount: 'rgb(46, 52, 64)' });
      await expect(termRow(page, 'Use the look of my Ghostty').locator('.sethint')).toHaveText(
        'The terminals use the theme nord and the font Fira Code at 12 px of your Ghostty configuration.',
      );
    });

    await test.step('the page follows a look the host read again by itself', async () => {
      const before = await sent();
      await page.evaluate((found) => window.__nt!.tellLook?.({ ...found, background: '#3b4252' }), NORD);
      await expect.poll(() => panel(page)).toEqual({ colour: '#3b4252', mount: 'rgb(59, 66, 82)' });
      expect(await sent()).toBe(before);
    });

    await test.step('switched off, the terminal has the look of LazyVtex and its rows work again', async () => {
      await termRow(page, 'Use the look of my Ghostty').click();
      await expect(ghosttySwitch(page)).not.toBeChecked();
      await expect
        .poll(async () => (await changes(page)).at(-1))
        .toEqual({ font: '', fontSize: 13, thicker: true, inherit: false });
      await expect.poll(() => panel(page)).toEqual({ colour: '', mount: deep });
      await expect.poll(() => saved(page)).toEqual({ font: '', fontSize: 13, thicker: true, inherit: false });
      await expect(page.locator(DIALOG + ' select[aria-label="Terminal font"]')).toBeEnabled();
      await page.locator(DIALOG + ' [aria-label="Larger terminal text"]').click();
      expect(await termRow(page, 'Text size').locator('.setsize').innerText()).toBe('14 px');
      await expect(termRow(page, 'Use the look of my Ghostty').locator('.sethint')).toHaveText(
        'Found the theme nord and the font Fira Code at 12 px in your Ghostty configuration. The terminals keep the look of LazyVtex.',
      );
    });

    await test.step('a terminal that opens reads the look again', async () => {
      const before = await sent();
      await page.locator(DIALOG + ' .dfoot button', { hasText: 'Close' }).click();
      await page.evaluate(() => {
        const { curEnv, openSession } = window.__lazyvtex;
        const env = curEnv();
        if (env) openSession(env, 'shell', { project: null });
      });
      await until(page, () => window.__nt!.made.length === 2);
      expect(await sent()).toBe(before + 1);
    });
    expect(errors).toEqual([]);
  });
});

test.describe('xterm', () => {
  test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

  test('the terminal font, size and weight change the open xterm terminals', async ({ app: page, errors }) => {
    const rows = () =>
      page.evaluate(() => {
        const r = document.querySelector('#tmount .xterm-rows');
        return r ? { family: getComputedStyle(r).fontFamily, size: getComputedStyle(r).fontSize } : null;
      });
    await startClaude(page);
    await page.waitForSelector('#tmount .xterm-rows');
    await expect.poll(rows).toEqual({
      family: FALLBACK.replace("'SF Mono'", '"SF Mono"').replace("'JetBrains Mono'", '"JetBrains Mono"'),
      size: '13px',
    });

    await openSettings(page);
    const font = page.locator(DIALOG + ' select[aria-label="Terminal font"]');
    expect(await font.locator('option').allTextContents()).toContain('Menlo');
    await font.selectOption('Menlo');
    await page.locator(DIALOG + ' [aria-label="Smaller terminal text"]').click();
    await expect.poll(rows).toEqual({
      family: 'Menlo, ' + FALLBACK.replace("'SF Mono'", '"SF Mono"').replace("'JetBrains Mono'", '"JetBrains Mono"'),
      size: '12px',
    });
    await expect.poll(() => saved(page)).toEqual({ font: 'Menlo', fontSize: 12, thicker: true, inherit: true });
    await expect(ghosttySwitch(page)).toBeDisabled();
    await expect(termRow(page, 'Use the look of my Ghostty').locator('.sethint')).toHaveText(NO_GHOSTTY);
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--term-bg'))).toBe('');
    expect(errors).toEqual([]);
  });
});
