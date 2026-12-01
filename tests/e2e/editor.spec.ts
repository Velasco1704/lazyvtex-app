import type { Page } from '@playwright/test';
import { expect, initScript, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'all' });

const T = '/Users/daniel/dev/acme/store-theme';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const TOP = process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home';
const END = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End';
const MENU_IGNORES_CLICKS_FOR = 250;
const BLOCK_COMMENT = process.platform === 'linux' ? 'Control+Shift+A' : 'Shift+Alt+A';

const write = (page: Page, path: string, text: string) =>
  page.evaluate(([p, t]) => window.__lazyvtex.desktop.fs.writeFile(p, t, 'utf8'), [T + '/' + path, text]);
const read = (page: Page, path: string) =>
  page.evaluate(async (p) => String(await window.__lazyvtex.desktop.fs.readFile(p, 'utf8')), T + '/' + path);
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
const text = (page: Page) => page.evaluate(() => window.__lazyvtex.editor.text(window.__lazyvtex.curEnv()));
const tabs = (page: Page) => page.evaluate(() => window.__lazyvtex.editor.tabs(window.__lazyvtex.curEnv()));
const names = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('.edtab .ednm')].map((n) => n.textContent));
const focusEditor = async (page: Page) => {
  await page.locator('.edhost').click({ position: { x: 300, y: 21 } });
  await until(page, () => !!document.activeElement?.closest('.edhost'));
};

test('a file opens in a tab of the Editor section, coloured by Monaco', async ({ app: page, errors }) => {
  expect(await page.evaluate(() => document.querySelector('.monaco-editor'))).toBe(null);
  expect(await page.evaluate(() => window.__lazyvtex.editor.surface())).toBe(null);
  await open(page, 'store/blocks/header.jsonc');
  await page.waitForSelector('.edhost .monaco-editor .view-line');
  expect(await page.evaluate(() => window.__lazyvtex.editor.surface())).toBe('monaco');
  expect(await page.locator('#tabs .tab.on').getAttribute('aria-label')).toBe('Editor');
  expect(await names(page)).toEqual(['header.jsonc']);
  await until(page, () =>
    [...document.querySelectorAll('.edhost .view-line span[class*="mtk"]')].some(
      (n) => getComputedStyle(n).color === 'rgb(199, 238, 255)',
    ),
  );
  const look = await page.evaluate(() => {
    const colours = new Set(
      [...document.querySelectorAll('.edhost .view-line span[class*="mtk"]')].map((n) => getComputedStyle(n).color),
    );
    const line = document.querySelector<HTMLElement>('.edhost .view-line')!;
    return {
      colours: colours.size,
      background: getComputedStyle(document.querySelector('.edhost .monaco-editor-background')!).backgroundColor,
      font: getComputedStyle(line).fontFamily,
      status: document.querySelector<HTMLElement>('.edstat')!.innerText.replace(/\s+/g, ' '),
      focused: !!document.activeElement?.closest('.edhost'),
    };
  });
  expect(look.colours, 'keys, strings and punctuation have their own colour').toBeGreaterThanOrEqual(3);
  expect(look.background).toBe('rgb(16, 18, 20)');
  expect(look.font).toContain('ui-monospace');
  expect(look.status).toBe('Ln 1, Col 1 Spaces: 2 LF UTF-8 JSON with Comments');
  expect(look.focused, 'the editor has the focus').toBe(true);
  await shot(page, 'e1-editor');
  expect(errors).toEqual([]);
});

test('the comment shortcuts of VS Code, on any keyboard layout and from the context menu', async ({
  app: page,
  errors,
}) => {
  const CODE = 'function a() {\n  one();\n\n  two();\n}\n';
  await write(page, 'react/a.ts', CODE);
  await open(page, 'react/a.ts');
  await focusEditor(page);

  await test.step('every line of the selection, at the common indentation, skipping empty lines', async () => {
    await page.keyboard.press(MOD + '+a');
    await page.keyboard.press(MOD + '+/');
    expect(await text(page)).toBe('// function a() {\n//   one();\n\n//   two();\n// }\n');
    await page.keyboard.press(MOD + '+/');
    expect(await text(page)).toBe(CODE);
    await page.keyboard.press(TOP);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+End');
    await page.keyboard.press(MOD + '+/');
    expect(await text(page)).toBe('function a() {\n  // one();\n\n  // two();\n}\n');
  });

  await test.step('the comment is removed only when every line has it', async () => {
    await page.keyboard.press(TOP);
    await page.keyboard.press(MOD + '+a');
    await page.keyboard.press(MOD + '+/');
    expect(await text(page)).toBe('// function a() {\n//   // one();\n\n//   // two();\n// }\n');
    await page.keyboard.press(MOD + '+/');
    expect(await text(page)).toBe('function a() {\n  // one();\n\n  // two();\n}\n');
  });

  await test.step('the key that types "/" with Shift, as on a Spanish keyboard', async () => {
    await page.keyboard.press(TOP);
    const prevented = await page.evaluate(() => {
      const ev = new KeyboardEvent('keydown', {
        key: '/',
        code: 'Digit7',
        shiftKey: true,
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.activeElement!.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    expect(prevented).toBe(true);
    expect(await text(page)).toBe('// function a() {\n  // one();\n\n  // two();\n}\n');
    await page.keyboard.press(MOD + '+/');
    expect((await text(page))!.startsWith('function a() {\n')).toBe(true);
  });

  await test.step('a block comment', async () => {
    await page.keyboard.press(TOP);
    await page.keyboard.press('Shift+End');
    await page.keyboard.press(BLOCK_COMMENT);
    expect((await text(page))!.startsWith('/* function a() { */\n')).toBe(true);
    await page.keyboard.press(BLOCK_COMMENT);
    expect((await text(page))!.startsWith('function a() {\n')).toBe(true);
  });

  await test.step('the context menu has both', async () => {
    await page.keyboard.press(TOP);
    await page
      .locator('.edhost .view-line')
      .first()
      .click({ button: 'right', position: { x: 30, y: 8 } });
    const line = page.locator('.monaco-menu .action-label', { hasText: 'Toggle Line Comment' });
    await line.waitFor();
    expect(await page.locator('.monaco-menu .action-label', { hasText: 'Toggle Block Comment' }).count()).toBe(1);
    await page.waitForTimeout(MENU_IGNORES_CLICKS_FOR);
    await shot(page, 'e2-editor-menu');
    await line.click();
    await until(page, () => window.__lazyvtex.editor.text(window.__lazyvtex.curEnv())!.startsWith('// function a()'));
  });

  await test.step('JSON with comments', async () => {
    await open(page, 'store/blocks/header.jsonc');
    await focusEditor(page);
    await page.keyboard.press(TOP);
    await page.keyboard.press(MOD + '+/');
    expect((await text(page))!.startsWith('// {\n  "header"')).toBe(true);
    await until(page, () =>
      [...document.querySelectorAll('.edhost .view-line')].some((l) => l.textContent!.replace(/ /g, ' ') === '// {'),
    );
    const colourOf = (start: string) =>
      page.evaluate((from) => {
        const line = [...document.querySelectorAll<HTMLElement>('.edhost .view-line')].find((l) =>
          l
            .textContent!.replace(/\u00a0/g, ' ')
            .trimStart()
            .startsWith(from),
        );
        const token = [...line!.querySelectorAll('span span')].find((n) => n.textContent!.trim() !== '');
        return getComputedStyle(token!).color;
      }, start);
    await expect.poll(() => colourOf('// {')).toBe('rgb(127, 138, 151)');
    await expect.poll(() => colourOf('"header"')).toBe('rgb(199, 238, 255)');
    await page.keyboard.press(MOD + '+/');
    expect((await text(page))!.startsWith('{\n  "header"')).toBe(true);
    await open(page, 'manifest.json');
    await focusEditor(page);
    await page.keyboard.press(MOD + '+/');
    expect((await text(page))!.startsWith('// {"vendor"')).toBe(true);
  });
  expect(errors).toEqual([]);
});

test('tabs: save, separate histories, closing, preview tabs and the app shortcuts', async ({ app: page, errors }) => {
  const env = () => page.evaluate(() => window.__lazyvtex.curEnv().id);
  const LONG = Array.from({ length: 400 }, (_, i) => 'line ' + (i + 1)).join('\n') + '\n';
  await write(page, 'docs/long.txt', LONG);
  expect(await env()).toBe('main');

  await test.step('⌘S writes the file and clears the dot', async () => {
    await open(page, 'react/MinicartTotal.tsx');
    await focusEditor(page);
    await page.keyboard.press(TOP);
    await page.keyboard.type('// total\n');
    await until(page, () => !!document.querySelector('.edtab.on.dirty'));
    expect(await read(page, 'react/MinicartTotal.tsx')).toBe('export const MinicartTotal = () => null\n');
    await page.keyboard.press(MOD + '+s');
    await until(page, () => !document.querySelector('.edtab.dirty'));
    expect(await read(page, 'react/MinicartTotal.tsx')).toBe('// total\nexport const MinicartTotal = () => null\n');
    expect(await page.locator('.edhead .btn.primary').isDisabled()).toBe(true);
  });

  await test.step('each tab keeps its own undo history and scroll position', async () => {
    await page.keyboard.type('one');
    await open(page, 'docs/long.txt');
    await focusEditor(page);
    await page.keyboard.press(END);
    await page.keyboard.type('the end');
    await until(page, () => document.querySelectorAll('.edtab.dirty').length === 2);
    const lastLine = () =>
      page.evaluate(() =>
        Math.max(...[...document.querySelectorAll('.edhost .line-numbers')].map((n) => Number(n.textContent))),
      );
    await expect.poll(lastLine).toBeGreaterThan(390);
    await page.locator('.edtab', { hasText: 'MinicartTotal.tsx' }).click();
    await until(page, () => !!document.activeElement?.closest('.edhost'));
    await expect.poll(lastLine).toBeLessThan(60);
    await page.keyboard.press(MOD + '+z');
    await until(page, () => document.querySelectorAll('.edtab.dirty').length === 1);
    expect(await text(page)).toBe('// total\nexport const MinicartTotal = () => null\n');
    await page.keyboard.press(MOD + '+Shift+]');
    await until(page, () => document.querySelector('.edtab.on .ednm')?.textContent === 'long.txt');
    await expect.poll(lastLine, 'the scroll position came back with the tab').toBeGreaterThan(390);
    expect((await text(page))!.endsWith('the end')).toBe(true);
    await page.keyboard.press(MOD + '+Shift+[');
    await until(page, () => document.querySelector('.edtab.on .ednm')?.textContent === 'MinicartTotal.tsx');
    await page.keyboard.press('Control+Tab');
    await until(page, () => document.querySelector('.edtab.on .ednm')?.textContent === 'long.txt');
  });

  await test.step('⌘W asks before closing a tab with changes', async () => {
    await page.keyboard.press(MOD + '+w');
    await page.waitForSelector('#over .dialog');
    expect(await page.locator('#over .dialog h2').innerText()).toBe('Save the changes to long.txt?');
    expect(await page.locator('#over .dialog button').allInnerTexts()).toEqual(['Cancel', "Don't save", 'Save']);
    await shot(page, 'e3-editor-close');
    await page.locator('#over .dialog button', { hasText: 'Cancel' }).click();
    expect(await names(page)).toEqual(['MinicartTotal.tsx', 'long.txt']);
    await focusEditor(page);
    await page.keyboard.press(MOD + '+w');
    await page.locator('#over .dialog button', { hasText: "Don't save" }).click();
    await until(page, () => document.querySelectorAll('.edtab').length === 1);
    expect(await read(page, 'docs/long.txt')).toBe(LONG);
    await until(page, () => !!document.activeElement?.closest('.edhost'));
    await page.keyboard.press(MOD + '+w');
    await until(page, () => document.querySelectorAll('.edtab').length === 0);
    expect(await page.locator('.edempty h2').innerText()).toBe('No file is open');
    await shot(page, 'e4-editor-empty');
  });

  await test.step('a file opened with one click is a preview tab, and the next one takes its place', async () => {
    await page.locator('.edempty button', { hasText: 'Browse the files' }).click();
    await page.waitForSelector('#pane .ftree .tfile[data-fid="ft:manifest.json"]');
    await page.locator('#pane .tfile[data-fid="ft:manifest.json"]').click();
    await page.waitForSelector('.edtab.edpreview');
    expect(await names(page)).toEqual(['manifest.json']);
    const previewTab = await page.evaluate(() => {
      const node = document.querySelector('.edtab')!,
        tab = node.getBoundingClientRect(),
        list = document.querySelector('.edtabs')!.getBoundingClientRect(),
        look = getComputedStyle(node);
      return {
        fillsTheStrip: Math.round(tab.top - list.top) === 0 && Math.round(tab.height - list.height) === 0,
        corner: look.borderTopLeftRadius,
        left: look.paddingLeft,
        font: look.fontFamily === getComputedStyle(document.querySelector('.edstrip')!).fontFamily,
      };
    });
    expect(previewTab).toEqual({ fillsTheStrip: true, corner: '0px', left: '16px', font: true });
    expect(
      await page.evaluate(() => getComputedStyle(document.querySelector('.edtab.edpreview .ednm')!).fontStyle),
    ).toBe('italic');
    await page.locator('#tabs .tab[aria-label="Git"]').click();
    await page.locator('#pane .tfile[data-fid="ft:CHANGELOG.md"]').click();
    await until(page, () => document.querySelector('.edtab .ednm')?.textContent === 'CHANGELOG.md');
    expect(await names(page)).toEqual(['CHANGELOG.md']);
    await page.locator('.edtab').dblclick();
    await until(page, () => !document.querySelector('.edtab.edpreview'));
    await page.locator('#tabs .tab[aria-label="Git"]').click();
    await page.locator('#pane .tfile[data-fid="ft:manifest.json"]').click();
    await until(page, () => document.querySelectorAll('.edtab').length === 2);
    expect((await tabs(page)).map((t) => [t.path, t.preview])).toEqual([
      ['CHANGELOG.md', false],
      ['manifest.json', true],
    ]);
    await focusEditor(page);
    await page.keyboard.type(' ');
    await until(page, () => !document.querySelector('.edtab.edpreview'));
    await page.locator('.edtab.on').click({ button: 'middle' });
    await page.locator('#over .dialog button', { hasText: "Don't save" }).click();
    await until(page, () => document.querySelectorAll('.edtab').length === 1);
  });

  await test.step('the shortcuts of the app win over the editor', async () => {
    await focusEditor(page);
    await page.keyboard.press(MOD + '+k');
    await page.waitForSelector('#palette-root .palette input');
    expect(await page.locator('#palette-root .finder').count()).toBe(0);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#palette-root .palette'));
    await focusEditor(page);
    await page.keyboard.press(MOD + '+p');
    await page.waitForSelector('#palette-root .finder');
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#palette-root .finder'));
    await focusEditor(page);
    const rail = () => page.evaluate(() => document.body.hasAttribute('data-rail'));
    const before = await rail();
    await page.keyboard.press(MOD + '+b');
    await until(page, (was) => document.body.hasAttribute('data-rail') !== was, before);
    await page.keyboard.press(MOD + '+b');
    await until(page, (was) => document.body.hasAttribute('data-rail') === was, before);
    const term = await page.evaluate(() => document.body.dataset.term);
    await page.keyboard.press(MOD + '+j');
    await until(page, (was) => document.body.dataset.term !== was, term);
    await page.keyboard.press(MOD + '+j');
    await until(page, (was) => document.body.dataset.term === was, term);
    expect(await text(page), 'none of them typed into the file').toContain('# Changelog');
  });
  expect(errors).toEqual([]);
});

test('a file that changed on disk, a deleted one, and the language of a tab', async ({ app: page, errors }) => {
  await open(page, 'styles/css/vtex.menu.css');
  await page.waitForSelector('.edhost .view-line');
  expect(await page.locator('.edstat .edlang').innerText()).toBe('CSS');

  await test.step('a tab with no changes loads the new text when the window gets the focus', async () => {
    await write(page, 'styles/css/vtex.menu.css', '.menuItem {\n  padding: 0;\n}\n');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await until(
      page,
      () => window.__lazyvtex.editor.text(window.__lazyvtex.curEnv()) === '.menuItem {\n  padding: 0;\n}\n',
    );
    expect(await page.locator('.edbar').count()).toBe(0);
    expect((await tabs(page))[0].dirty).toBe(false);
  });

  await test.step('a tab with changes shows a bar instead', async () => {
    await focusEditor(page);
    await page.keyboard.press(TOP);
    await page.keyboard.type('/* mine */\n');
    await write(page, 'styles/css/vtex.menu.css', '.theirs {}\n');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForSelector('.edbar');
    expect(await page.locator('.edbar button').allInnerTexts()).toEqual([
      'Load the new one',
      'Overwrite it',
      'Keep mine',
    ]);
    await shot(page, 'e5-editor-conflict');
    await page.locator('.edbar button', { hasText: 'Keep mine' }).click();
    await until(page, () => !document.querySelector('.edbar'));
    expect((await text(page))!.startsWith('/* mine */\n.menuItem')).toBe(true);
    await write(page, 'styles/css/vtex.menu.css', '.theirs { color: red }\n');
    await page.keyboard.press(MOD + '+s');
    await page.waitForSelector('.edbar');
    expect(await read(page, 'styles/css/vtex.menu.css'), 'nothing was written yet').toBe('.theirs { color: red }\n');
    await page.locator('.edbar button', { hasText: 'Load the new one' }).click();
    await until(page, () => window.__lazyvtex.editor.text(window.__lazyvtex.curEnv()) === '.theirs { color: red }\n');
    expect((await tabs(page))[0].dirty).toBe(false);
  });

  await test.step('a deleted file keeps its tab, with the name struck through', async () => {
    await page.evaluate(() => {
      const fs = window.__lazyvtex.desktop.fs,
        gone = '/Users/daniel/dev/acme/store-theme/styles/css/vtex.menu.css';
      const readFile = fs.readFile.bind(fs),
        exists = fs.exists.bind(fs);
      fs.readFile = (p, e) => (p === gone ? Promise.reject(new Error('ENOENT')) : readFile(p, e));
      fs.exists = (p) => (p === gone ? Promise.resolve(false) : exists(p));
    });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForSelector('.edtab.deleted');
    expect(
      await page.evaluate(() => getComputedStyle(document.querySelector('.edtab.deleted .ednm')!).textDecorationLine),
    ).toBe('line-through');
    expect(await page.locator('.edhead .ednote').innerText()).toBe('Deleted from disk');
  });

  await test.step('a click on the language changes it for that tab', async () => {
    await page.locator('.edstat .edlang').click();
    await page.locator('#menu-root .menu .mi', { hasText: /^Less$/ }).click();
    await until(page, () => document.querySelector('.edstat .edlang')?.textContent === 'Less');
    expect((await tabs(page))[0].language).toBe('less');
  });
  expect(errors).toEqual([]);
});

test('the line endings and the indentation of a file are kept on save', async ({ app: page, errors }) => {
  await write(page, 'docs/win.txt', 'all:\r\n\tbuild\r\n');
  await open(page, 'docs/win.txt');
  await focusEditor(page);
  expect(await page.locator('.edstat').innerText()).toMatch(/Tab Size: 2\s+CRLF/);
  await page.keyboard.press(TOP);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('test');
  await page.keyboard.press(MOD + '+s');
  await until(page, () => !!document.querySelector('.edtab.on') && !document.querySelector('.edtab.dirty'));
  expect(await read(page, 'docs/win.txt')).toBe('all:\r\n\tbuild\r\n\ttest\r\n');
  expect(errors).toEqual([]);
});

test('the cursor sits where the text is, also after spaces', async ({ app: page, errors }) => {
  await write(page, 'docs/spaces.txt', 'a b c d e f g h i j k l m n o p\nabcdefghijklmnopqrstuvwxyzabcde\n');
  await open(page, 'docs/spaces.txt');
  await focusEditor(page);
  await page.keyboard.press(TOP);
  await page.keyboard.press('End');
  await until(page, () => /Ln 1, Col 32/.test(document.querySelector('.edstat')!.textContent!));
  await page.waitForTimeout(150);
  const at = await page.evaluate(() => {
    const lines = [...document.querySelectorAll<HTMLElement>('.edhost .view-line')].sort(
      (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
    );
    const width = (line: HTMLElement) => line.querySelector('span')!.getBoundingClientRect().width;
    const cursor = document.querySelector<HTMLElement>('.edhost .cursor')!.getBoundingClientRect();
    const first = lines[0].querySelector('span')!.getBoundingClientRect();
    return { spaced: width(lines[0]), solid: width(lines[1]), gap: Math.abs(cursor.left - first.right) };
  });
  expect(Math.abs(at.spaced - at.solid), 'a space is as wide as a letter').toBeLessThan(0.5);
  expect(at.gap, 'the cursor is at the end of the text').toBeLessThan(1.5);
  expect(errors).toEqual([]);
});

test.describe('where Monaco cannot start', () => {
  test.use({
    appOptions: {
      before: [
        initScript(() => {
          Object.defineProperty(window, '__lazyMonaco', { get: () => undefined, set: () => {} });
        }, null),
      ],
    },
  });
  test('the file opens in a plain text area that still saves', async ({ app: page, errors }) => {
    await open(page, 'react/MinicartTotal.tsx');
    await page.waitForSelector('.edhost.plain textarea.edplain');
    expect(await page.evaluate(() => window.__lazyvtex.editor.surface())).toBe('plain');
    expect(await page.locator('textarea.edplain').inputValue()).toBe('export const MinicartTotal = () => null\n');
    await until(page, () => document.activeElement === document.querySelector('textarea.edplain'));
    await page.keyboard.type('// plain\n');
    await until(page, () => !!document.querySelector('.edtab.dirty'));
    await page.keyboard.press(MOD + '+s');
    await until(page, () => !document.querySelector('.edtab.dirty'));
    expect(await read(page, 'react/MinicartTotal.tsx')).toBe('// plain\nexport const MinicartTotal = () => null\n');
    expect(await page.locator('.edstat').innerText()).toMatch(/Ln 2, Col 1.*TypeScript/s);
    expect(errors).toEqual([]);
  });
});

test('images, Markdown and files that are not text', async ({ app: page, errors }) => {
  const C = '/Users/daniel/dev/acme/checkout-ui';
  const openIn = async (root: string, path: string) => {
    await page.evaluate(([r, p]) => window.__lazyvtex.openEditor(window.__lazyvtex.curEnv(), r, p), [root, path]);
    await until(
      page,
      (p) => window.__lazyvtex.editor.tabs(window.__lazyvtex.curEnv()).some((t) => t.active && t.path === p),
      path,
    );
  };
  const status = () => page.locator('.edstat').innerText();

  await test.step('an image opens in a viewer, fitted, and a click shows its real size', async () => {
    await openIn(C, 'screenshots/shipping-after.png');
    await page.waitForSelector('.edviewer.fit img');
    expect(await page.evaluate(() => window.__lazyvtex.editor.surface()), 'Monaco did not start for an image').toBe(
      null,
    );
    await until(page, () => document.querySelector<HTMLImageElement>('.edviewer img')!.naturalWidth === 10);
    await expect.poll(status).toMatch(/10 × 6\s+\d+ bytes\s+Fit\s+PNG/);
    await page.locator('.edhead button[aria-label="Zoom in"]').click();
    await page.locator('.edhead button[aria-label="Zoom in"]').click();
    await expect.poll(status).toMatch(/200%/);
    expect(await page.evaluate(() => document.querySelector('.edviewer img')!.getBoundingClientRect().width)).toBe(20);
    await page.locator('.edhead button[aria-label="Fit to the window"]').click();
    await page.locator('.edviewer img').click();
    await expect.poll(status).toMatch(/100%/);
    expect(await page.evaluate(() => document.querySelector('.edviewer img')!.getBoundingClientRect().width)).toBe(10);
    await page.locator('.edhead button[aria-label="Zoom in"]').click();
    await page.locator('.edhead button[aria-label="Zoom in"]').click();
    await page.locator('.edhead button[aria-label="Zoom in"]').click();
    await page.locator('.edhead button[aria-label="Zoom in"]').click();
    await shot(page, 'e6-editor-image');
  });

  await test.step('an SVG has a switch to its source', async () => {
    await write(
      page,
      'icons/cart.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>\n',
    );
    await openIn(T, 'icons/cart.svg');
    await until(page, () => document.querySelector<HTMLImageElement>('.edviewer img')?.naturalWidth === 40);
    await expect.poll(status).toMatch(/40 × 20[\s\S]*SVG/);
    await page.locator('.edhead .seg button', { hasText: 'Source' }).click();
    await page.waitForSelector('.edhost .view-line');
    expect(await page.locator('.edstat .edlang').innerText()).toBe('XML');
    expect((await text(page))!.startsWith('<svg xmlns')).toBe(true);
    await page.locator('.edhead .seg button', { hasText: 'Image' }).click();
    await page.waitForSelector('.edviewer img');
  });

  await test.step('Markdown has a switch between its source and a preview', async () => {
    await open(page, 'CHANGELOG.md');
    await page.waitForSelector('.edhost .view-line');
    await page.locator('.edhead .seg button', { hasText: 'Preview' }).click();
    await page.waitForSelector('.edmd');
    expect(await page.locator('.edmd .h1').innerText()).toBe('Changelog');
    expect(await page.locator('.edmd li').first().innerText()).toBe('Header overlaps the menu on mobile');
    await shot(page, 'e7-editor-markdown');
    await page.locator('.edhead .seg button', { hasText: 'Source' }).click();
    await page.waitForSelector('.edhost .view-line');
    await until(page, () => !!document.activeElement?.closest('.edhost'));
  });

  await test.step('a binary file and a text file over 5 MB are not loaded', async () => {
    await write(page, 'docs/guide.pdf', '%PDF-1.7\u0000\u0001\u0002');
    await openIn(T, 'docs/guide.pdf');
    await page.waitForSelector('.edcard');
    expect(await page.locator('.edcard h2').innerText()).toBe('PDF document');
    expect(await page.locator('.edcard .edwhy').innerText()).toBe('It is not text, so it is not shown here.');
    expect(await page.locator('.edcard button').allInnerTexts()).toEqual([
      'Open with the default app',
      'Show in Finder',
    ]);
    await shot(page, 'e8-editor-card');
    await page.locator('.edcard button', { hasText: 'Show in Finder' }).click();
    await until(page, () => (window.__opened || []).some((cmd) => cmd.includes('docs/guide.pdf')));
    await page.evaluate(() => {
      const fs = window.__lazyvtex.desktop.fs,
        big = '/Users/daniel/dev/acme/store-theme/logs/app.log',
        stat = fs.stat.bind(fs);
      fs.stat = (p) => (p === big ? Promise.resolve({ isFile: true, isDirectory: false, size: 7 * 1048576 }) : stat(p));
    });
    await openIn(T, 'logs/app.log');
    await until(page, () => document.querySelector('.edcard h2')?.textContent === 'Large file');
    expect(await page.locator('.edcard .edwhy').innerText()).toBe('It is 7.0 MB, and files over 5 MB are not loaded.');
    expect(await names(page)).toEqual(['shipping-after.png', 'cart.svg', 'CHANGELOG.md', 'guide.pdf', 'app.log']);
  });
  expect(errors).toEqual([]);
});

test('a Markdown file has a Preview button and renders GitHub-flavoured Markdown', async ({ app: page, errors }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!/^(file|data|blob|about):/.test(r.url())) outside.push(r.url());
  });
  await write(
    page,
    'docs/img/shot.png',
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAGCAYAAAD68A/GAAAAFklEQVR42mP8z8Dwn4EIwDiqkL4KAbERBAHbHeJ5AAAAAElFTkSuQmCC',
  );
  await write(
    page,
    'docs/GUIDE.md',
    [
      '# Store theme',
      '',
      'A **bold**, *italic*, ~~old~~ and `inline` start. Visit <https://vtex.com>.',
      '',
      '> [!WARNING]',
      '> Mind the **gap**.',
      '',
      '- [x] done',
      '- [ ] todo',
      '  1. nested',
      '',
      '| Left | Center | Right |',
      '|:-----|:------:|------:|',
      '| a | b | c |',
      '',
      '```json',
      '{ "name": "theme" }',
      '```',
      '',
      '<script>window.__hacked = 1</script>',
      '',
      '[bad](javascript:window.__hacked=1) ![shot](img/shot.png) ![remote](https://remote.test/a.png)',
      '',
      ...Array.from({ length: 60 }, (_, n) => 'Paragraph ' + n + ' of the guide.\n'),
    ].join('\n'),
  );
  await open(page, 'docs/GUIDE.md');

  await test.step('the header shows a labelled Preview button next to Source', async () => {
    const views = page.locator('.edhead .seg.edview button');
    expect(await views.allInnerTexts()).toEqual(['Source', 'Preview']);
    expect(await views.evaluateAll((b) => b.map((x) => x.querySelector('svg') !== null))).toEqual([true, true]);
    await views.filter({ hasText: 'Preview' }).click();
    await page.waitForSelector('.edmd');
    expect(await views.evaluateAll((b) => b.map((x) => x.getAttribute('aria-pressed')))).toEqual(['false', 'true']);
  });

  await test.step('the preview renders the document the way GitHub does', async () => {
    const md = page.locator('.edmd');
    expect(await md.locator('h3.h1').innerText()).toBe('Store theme');
    expect(await md.locator('del').innerText()).toBe('old');
    expect(await md.locator('blockquote.warn.alert .mdalert').innerText()).toBe('Warning');
    expect(
      await md
        .locator('li.task input[type="checkbox"]')
        .evaluateAll((b) => b.map((x) => [(x as HTMLInputElement).checked, (x as HTMLInputElement).disabled])),
    ).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(await md.locator('ul.tasks ol li').innerText()).toBe('nested');
    expect(await md.locator('td').evaluateAll((c) => c.map((x) => getComputedStyle(x).textAlign))).toEqual([
      'left',
      'center',
      'right',
    ]);
    expect(await md.locator('pre[data-lang="json"] .tk').innerText()).toBe('"name"');
    expect(await md.locator('p', { hasText: 'window.__hacked = 1' }).innerText()).toBe(
      '<script>window.__hacked = 1</script>',
    );
    await until(page, () => document.querySelector<HTMLImageElement>('.edmd img')?.naturalWidth === 10);
    expect(await md.locator('img').getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(await md.locator('a.mdimglink').innerText()).toBe('remote');
    expect(await md.locator('a').evaluateAll((a) => a.map((x) => x.getAttribute('href')))).toEqual([
      'https://vtex.com',
      'https://remote.test/a.png',
    ]);
    await shot(page, 'e7b-editor-markdown-gfm');
  });

  await test.step('a click on a link or the remote image never navigates or loads anything', async () => {
    await page.locator('.edmd a.mdimglink').click();
    await page.locator('.edmd a', { hasText: 'vtex.com' }).click();
    expect(await page.evaluate(() => location.protocol)).toBe('file:');
    expect(await page.evaluate(() => (window as unknown as { __hacked?: number }).__hacked)).toBe(undefined);
    expect(outside).toEqual([]);
  });

  await test.step('⇧⌘V goes back to the source and to the preview again, with its scroll kept', async () => {
    await page.evaluate(() => document.querySelector('.edmdwrap')!.scrollTo(0, 80));
    const top = await page.evaluate(() => document.querySelector('.edmdwrap')!.scrollTop);
    expect(top).toBe(80);
    await page.keyboard.press(MOD + '+Shift+KeyV');
    await page.waitForSelector('.edhost .view-line');
    await until(page, () => !!document.activeElement?.closest('.edhost'));
    await page.keyboard.press(MOD + '+Shift+KeyV');
    await page.waitForSelector('.edmd');
    await until(page, (t) => document.querySelector('.edmdwrap')!.scrollTop === t, top);
  });
  expect(errors).toEqual([]);
});

test('the same file open in two environments keeps both tabs working', async ({ app: page, errors }) => {
  await write(page, 'docs/shared.ts', 'const shared = 1;\n');
  await open(page, 'docs/shared.ts');
  await focusEditor(page);
  await page.keyboard.press(END);
  await page.keyboard.type('// mine');
  await page.evaluate(async () => {
    const { createEnv } = window.__lazyvtex;
    await createEnv({ name: 'QA', account: 'acme', workspace: '', folder: '/Users/daniel/dev/acme' });
  });
  await until(page, () => window.__lazyvtex.curEnv().name === 'QA');
  await open(page, 'docs/shared.ts');
  expect(await text(page)).toBe('const shared = 1;\n');
  await page.evaluate(() => {
    const { S, selectEnv } = window.__lazyvtex;
    const first = S.config.envs[0];
    if (first) selectEnv(first);
  });
  await until(page, () => window.__lazyvtex.curEnv().name === 'main');
  await page.evaluate(() => window.__lazyvtex.render());
  expect(await text(page)).toBe('const shared = 1;\n// mine');
  expect((await tabs(page)).map((t) => [t.path, t.dirty])).toEqual([['docs/shared.ts', true]]);
  await expect(page.locator('.edhost .view-lines')).toContainText('// mine');
  expect(errors).toEqual([]);
});

test('a byte order mark at the start of a file is kept on save', async ({ app: page, errors }) => {
  await write(page, 'docs/bom.ts', '﻿const a = 1;\n');
  await open(page, 'docs/bom.ts');
  await focusEditor(page);
  await page.keyboard.press(END);
  await page.keyboard.type('x');
  await page.keyboard.press(MOD + '+s');
  await until(page, () => !document.querySelector('.edtab.on.dirty'));
  expect(await read(page, 'docs/bom.ts')).toBe('﻿const a = 1;\nx');
  expect(errors).toEqual([]);
});

test('the Monaco script is in the page compressed and is not unpacked until a file opens', async ({
  app: page,
  errors,
}) => {
  const before = await page.evaluate(() => {
    const source = document.getElementById('monaco-source');
    return {
      defined: typeof Reflect.get(window, '__lazyMonaco'),
      kept: source?.getAttribute('type'),
      packed: source?.dataset.packed,
      small: (source?.textContent ?? '').length < 2_000_000,
    };
  });
  expect(before).toEqual({ defined: 'undefined', kept: 'text/plain', packed: 'gzip', small: true });
  await open(page, 'manifest.json');
  expect(await page.evaluate(() => window.__lazyvtex.editor.surface())).toBe('monaco');
  expect(await page.evaluate(() => typeof Reflect.get(window, '__lazyMonaco'))).toBe('function');
  expect(errors).toEqual([]);
});

test('the plus next to the tabs goes to the files of the app to open another one, and stays in reach', async ({
  app: page,
  errors,
}) => {
  const place = () =>
    page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const add = box('.edadd'),
        strip = box('.edstrip'),
        last = [...document.querySelectorAll('.edtab')].at(-1)!.getBoundingClientRect(),
        list = document.querySelector('.edtabs')!;
      return {
        afterTheLastTab: Math.round(add.left - last.right),
        insideTheStrip: add.right <= strip.right && add.left >= strip.left && add.width >= 24,
        tabsOverflow: list.scrollWidth > list.clientWidth,
      };
    });
  await open(page, 'CHANGELOG.md');
  const tab = await page.evaluate(() => {
    const look = getComputedStyle(document.querySelector('.edtab')!);
    return {
      strip: Math.round(document.querySelector('.edstrip')!.getBoundingClientRect().height),
      left: look.paddingLeft,
      right: look.paddingRight,
    };
  });
  expect(tab).toEqual({ strip: 40, left: '16px', right: '12px' });
  expect(await place()).toEqual({ afterTheLastTab: 7, insideTheStrip: true, tabsOverflow: false });
  expect(await page.locator('.edadd').getAttribute('title')).toBe('Browse the files of checkout-ui');
  await page.locator('.edadd').click();
  await page.waitForSelector('#pane .ftree .tfile[data-fid="ft:manifest.json"]');
  expect(await page.locator('#tabs .tab.on').getAttribute('aria-label')).toBe('Git');
  expect(await page.locator('.finder').count()).toBe(0);
  await page.locator('#pane .tfile[data-fid="ft:manifest.json"]').click();
  await until(page, () => document.querySelectorAll('.edtab').length === 2);
  expect((await tabs(page)).map((t) => [t.path, t.preview, t.active])).toEqual([
    ['CHANGELOG.md', false, false],
    ['manifest.json', true, true],
  ]);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    await write(page, 'notes/a-file-with-a-long-name-' + n + '.txt', 'note ' + n + '\n');
    await open(page, 'notes/a-file-with-a-long-name-' + n + '.txt');
  }
  const crowded = await place();
  expect([crowded.insideTheStrip, crowded.tabsOverflow]).toEqual([true, true]);
  await shot(page, 'e4-editor-tab-plus');
  expect(errors).toEqual([]);
});

test('an empty find box of the editor starts its text at the left', async ({ app: page, errors }) => {
  await write(page, 'notes/find.txt', 'one\n\n');
  await open(page, 'notes/find.txt');
  await focusEditor(page);
  await page.keyboard.press(END);
  await page.keyboard.press(MOD + '+f');
  await page.waitForSelector('.find-widget.visible .find-part textarea.input.empty');
  const box = await page.evaluate(() => {
    const look = getComputedStyle(document.querySelector('.find-widget .find-part textarea.input')!);
    return { align: look.textAlign, corner: look.borderTopLeftRadius, dashed: look.borderTopStyle === 'dashed' };
  });
  expect(box).toEqual({ align: 'start', corner: '0px', dashed: false });
  expect(errors).toEqual([]);
});
