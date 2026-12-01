import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

const readConfig = () =>
  window.__lazyvtex.desktop.fs
    .readFile('/Users/daniel/.lazyvtex/config.json', 'utf8')
    .then((x) => JSON.parse(String(x)));

test('a client with countries: groups inside groups, and Claude Code in the folder of the client', async ({
  app: page,
  errors,
}) => {
  const newGroup = async (name: string) => {
    await page.locator('#over input.t').fill(name);
    await page.locator('#over button', { hasText: 'Create group' }).click();
    await until(page, () => !document.querySelector('#over .dialog'));
  };
  const groupMenu = async (path: string, item: string) => {
    await page.locator('#side .grpbtn[title^="' + path + ' ·"]').click({ button: 'right' });
    await page.locator('#menu-root .mi', { hasText: item }).click();
  };

  await test.step('a group inside a group, with an environment at the third level', async () => {
    await page.evaluate(async () => {
      const { S, createEnv, selectEnv } = window.__lazyvtex;
      await createEnv({ name: 'COL QA', account: 'acme', workspace: '', folder: '/Users/daniel/dev/acme' });
      selectEnv(S.config.envs[0]);
    });
    await page.locator('#side button', { hasText: 'New group' }).click();
    await newGroup('Globex');
    await groupMenu('Globex', 'New group inside…');
    expect(await page.locator('#over h2').innerText()).toBe('New group in Globex');
    await newGroup('COL');
    await until(page, () => document.querySelector('#side .envs > .grp > .grpbody > .grp'));
    await page.locator('#side .env', { hasText: 'COL QA' }).click();
    await page.locator('#head button[aria-label="Environment options"]').click();
    await page.locator('#menu-root .mi', { hasText: 'Move to a group' }).click();
    await page.locator('#menu-root .mi', { hasText: 'Globex › COL' }).click();
    await until(page, () => /COL QA/.test(document.querySelector('#side .grp .grp .grpbody')?.textContent ?? ''));
    expect(
      await page.evaluate(() => [...document.querySelectorAll('#side .gcount')].map((n) => n.textContent)),
    ).toEqual(['1', '1']);
  });

  await test.step('the folder of the client, and Claude Code started in it', async () => {
    await groupMenu('Globex', 'Choose its folder…');
    await page.locator('#over .browser button.line', { hasText: 'dev' }).click();
    await until(page, () => /\/dev$/.test(document.querySelector<HTMLInputElement>('#over input')?.value ?? ''));
    await page.locator('#over button', { hasText: 'Use this folder' }).click();
    await until(page, () => document.querySelector('#side button[aria-label="Start Claude Code in ~/dev"]'));
    expect(await page.locator('#side .gfolder').innerText()).toMatch(/History · dev/);
    const before = await page.evaluate(() => (window.__pty || []).length);
    await page.locator('#side button[aria-label="Start Claude Code in ~/dev"]').click();
    await until(page, (n) => (window.__pty || []).length === n + 1, before);
    const started = await page.evaluate(() => {
      const { S, curEnv, tx } = window.__lazyvtex;
      const s = tx(curEnv()).sessions.at(-1)!;
      return { env: curEnv().name, cwd: s.cwd, name: s.name, script: window.__pty!.at(-1)!.script, home: S.home };
    });
    expect([started.env, started.cwd, started.name]).toEqual(['COL QA', '/Users/daniel/dev', 'dev']);
    expect(started.script).toMatch(/\nexport LAZYVTEX_DIR=\/Users\/daniel\/dev\n/);
    expect(await page.locator('#side .gfolder .snode').first().innerText()).toMatch(/Claude Code/);
    await page.locator('#thead button[aria-label="New session"]').click();
    expect(await page.locator('#menu-root').innerText()).toMatch(/In the folder of Globex · ~\/dev/);
    await page.keyboard.press('Escape');
    await shot(page, 'g1-nested-groups');
  });

  await test.step('it is all saved, and removing the inner group keeps its environment in the outer one', async () => {
    await page.waitForTimeout(400);
    const saved = await page.evaluate(readConfig);
    expect(saved.groups).toEqual([
      { id: 'globex', name: 'Globex', open: true, folder: '/Users/daniel/dev' },
      { id: 'col', name: 'COL', open: true, parent: 'globex' },
    ]);
    await groupMenu('Globex › COL', 'Remove group');
    await until(page, () => document.querySelectorAll('#side .grp').length === 1);
    expect(await page.locator('#side .envs > .grp > .grpbody').innerText()).toMatch(/COL QA/);
    await page.waitForTimeout(400);
    expect((await page.evaluate(readConfig)).envs.map((e: { group?: string }) => e.group || null)).toEqual([
      null,
      'globex',
    ]);
  });

  await test.step('an environment is renamed from its right-click menu, without selecting it', async () => {
    await page.locator('#side .env', { hasText: 'main' }).click();
    await page.locator('#side .env', { hasText: 'COL QA' }).click({ button: 'right' });
    await page.locator('#menu-root .mi', { hasText: 'Rename…' }).click();
    await page.locator('#over input.t').fill('Colombia QA');
    await page.locator('#over button', { hasText: 'Rename' }).click();
    await until(page, () => /Colombia QA/.test(document.querySelector('#side .grp')?.textContent ?? ''));
    expect(await page.evaluate(() => window.__lazyvtex.curEnv().name)).toBe('main');
    await page.locator('#side .env', { hasText: 'Colombia QA' }).click({ button: 'right' });
    expect(await page.locator('#menu-root').innerText()).toMatch(/Remove environment…/);
    await page.keyboard.press('Escape');
  });
  expect(errors).toEqual([]);
});
