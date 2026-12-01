import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';
import type { DesktopBridge } from './support/mock/types';

test.use({
  viewport: { width: 1500, height: 940 },
  consoleErrors: 'all',
  appOptions: { ready: '#pane .arow .branchbtn' },
});

const T = '/Users/daniel/dev/acme/store-theme';

test('the Git tab and the side panel: changes, the editor, discard, commit, history, revert and the file tree', async ({
  app: page,
  errors,
}) => {
  const pane = () => page.locator('#pane').innerText();
  const rows = () => page.locator('#pane .frow').count();
  const until = (fn: () => Promise<unknown>, what: string) =>
    expect.poll(fn, { message: 'never happened: ' + what, timeout: 10_000, intervals: [50] }).toBeTruthy();
  const TOP = process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home';
  const inEditor = () => page.evaluate(() => !!document.activeElement?.closest('.edhost'));
  const editorText = () => page.evaluate(() => String(window.__lazyvtex.editor.text(window.__lazyvtex.curEnv())));
  const backToGit = async () => {
    await page.locator('#tabs .tab[aria-label="Git"]').click();
    await page.waitForSelector('#pane .gbar, #pane .seg');
  };
  const read = (p: string) =>
    page.evaluate(
      async (path) => String(await ((await window.claude.use('desktop')) as DesktopBridge).fs.readFile(path, 'utf8')),
      p,
    );

  await test.step('the side panel', async () => {
    await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.chlink').click();
    await page.waitForSelector('#pane .frow');
    expect(await rows()).toBe(3);
    expect(/Git\s*3/i.test(await page.locator('#tabs').innerText()), 'the tab counts the changes').toBeTruthy();
    await page.locator('#head button[aria-label="Show the side panel"]').click();
    await page.waitForSelector('#rpanel .rphead');
    await page.waitForSelector('#rpanel .rprow');
    const rp = await page.evaluate(() => ({
      title: document.querySelector('#rpanel .rptitle')!.textContent as string,
      rows: [...document.querySelectorAll('#rpanel .rprow')].map((r) => r.querySelector('button')!.title),
      on: document.body.hasAttribute('data-rpanel'),
    }));
    expect(
      rp.on && /Source control/.test(rp.title) && rp.rows.length > 0,
      'the side panel opens on source control with the changes: ' + JSON.stringify(rp),
    ).toBeTruthy();
    await page.locator('#tabs .tab', { hasText: /^Projects/ }).click();
    await page.locator('#rpanel .rprow button').first().click();
    await until(
      async () =>
        await page.evaluate(() => {
          const { S, curEnv, rt } = window.__lazyvtex;
          return S.tab === 'git' && rt(curEnv()).gitView === 'changes';
        }),
      'a change opens in the Git tab',
    );
    expect(
      await page.evaluate(() => {
        const { curEnv, gitStatus, rt, selProject } = window.__lazyvtex;
        return rt(curEnv()).gitSel[gitStatus(curEnv(), selProject(curEnv())).root];
      }),
    ).toBe(rp.rows[0]);
    await page.locator('#rpanel .rptab[aria-label="History"]').click();
    await page.waitForSelector('#rpanel .rpc');
    await page.locator('#rpanel .rpc').nth(1).click();
    await until(
      async () =>
        await page.evaluate(() => {
          const { curEnv, rt } = window.__lazyvtex;
          return (
            rt(curEnv()).gitView === 'history' &&
            document.querySelector('#rpanel .rpc.on') === document.querySelectorAll('#rpanel .rpc')[1]
          );
        }),
      'a commit opens in the History view',
    );
    await page.locator('#rpanel .rptab[aria-label="Explorer"]').click();
    await page.waitForSelector('#rpanel .ftree .trow');
    await page.locator('#rpanel button[aria-label="Hide the side panel"]').click();
    await until(
      async () =>
        await page.evaluate(
          () => !document.body.hasAttribute('data-rpanel') && !document.querySelector('#rpanel .rphead'),
        ),
      'the side panel hides',
    );
  });

  await test.step('changes and the editor', async () => {
    await page.locator('#tabs .tab', { hasText: /^Git/ }).click();
    await page.locator('#pane .seg button', { hasText: 'Changes' }).click();
    await page.waitForSelector('#pane .frow');
    const t = await pane();
    expect(
      /header\.jsonc/.test(t) && /\+2/.test(t) && /zoom\.jsonc/.test(t) && /Commit 3 files/.test(t),
      t,
    ).toBeTruthy();
    await page.waitForSelector('#pane .dl.add');
    expect([await page.locator('#pane .dl.add').count(), await page.locator('#pane .dl.del').count()]).toStrictEqual([
      2, 1,
    ]);
    expect((await page.locator('#pane .dl.add .tx').first().innerText()).replace(/\s+/g, ' ').trim()).toBe(
      '+ "blocks": ["header-layout.desktop", "header-layout.mobile"]',
    );
    await shot(page, '29-git-changes');
    await page.locator('#pane .frow', { hasText: 'zoom.jsonc' }).locator('.fname').click();
    await until(
      async () =>
        (await page.locator('#pane .dl.add').count()) === 5 && (await page.locator('#pane .dl.del').count()) === 0,
      'untracked diff',
    );
    await page.locator('#pane .frow', { hasText: 'header.jsonc' }).locator('button[aria-label^="Edit"]').click();
    await page.waitForSelector('.edhost .view-line');
    expect(await page.locator('#tabs .tab.on').getAttribute('aria-label')).toBe('Editor');
    await until(inEditor, 'the editor has the focus');
    expect((await editorText()).startsWith('{\n  "header"')).toBeTruthy();
    await page.keyboard.press(TOP);
    await page.keyboard.type('// edited\n');
    await until(async () => (await page.locator('.edtab.on.dirty').count()) === 1, 'the tab shows it is not saved');
    await page.locator('.edtab.on .edx').click();
    expect(
      (await page.locator('#over .dialog').isVisible()) && (await page.locator('.edtab.on').isVisible()),
      'closing asks before losing edits',
    ).toBeTruthy();
    await page.locator('#over .dialog button', { hasText: 'Cancel' }).click();
    await until(inEditor, 'the editor has the focus again');
    await page.keyboard.press('Control+s');
    await until(async () => (await page.locator('.edtab.dirty').count()) === 0, 'saved');
    expect((await read(T + '/store/blocks/header.jsonc')).startsWith('// edited\n{')).toBeTruthy();
    await page.evaluate(
      async (path) =>
        ((await window.claude.use('desktop')) as DesktopBridge).fs.writeFile(path, 'from another editor\n', 'utf8'),
      T + '/store/blocks/header.jsonc',
    );
    await page.keyboard.press('Tab');
    await page.keyboard.press('Control+s');
    await page.waitForSelector('.edbar button >> text=Overwrite it');
    expect(await read(T + '/store/blocks/header.jsonc'), 'nothing was written yet').toBe('from another editor\n');
    await shot(page, '30-git-editor');
    await page.locator('.edbar button', { hasText: 'Overwrite it' }).click();
    await until(
      async () => (await read(T + '/store/blocks/header.jsonc')).startsWith('// edited\n  {\n'),
      'overwritten, and Tab typed two spaces: ' +
        JSON.stringify(await read(T + '/store/blocks/header.jsonc')).slice(0, 60),
    );
    await page.locator('.edtab.on .edx').click();
    await until(async () => (await page.locator('.edtab').count()) === 0, 'editor closed');
    await backToGit();
  });

  await test.step('discard and commit', async () => {
    await page.locator('#pane .frow', { hasText: 'vtex.menu.css' }).hover();
    await page.locator('#pane .frow', { hasText: 'vtex.menu.css' }).locator('button[aria-label^="Discard"]').click();
    await page.waitForSelector('#over .dialog.danger');
    expect(/lost for good/.test(await page.locator('#over .dialog').innerText())).toBeTruthy();
    await page.locator('#over button', { hasText: 'Yes, discard them' }).click();
    await until(async () => (await rows()) === 2, 'discarded');
    expect(
      /git restore --source=HEAD --staged --worktree -- styles\/css\/vtex\.menu\.css/.test(
        await page.locator('#jobs').innerText(),
      ),
    ).toBeTruthy();
    await page.locator('#pane .frow', { hasText: 'zoom.jsonc' }).locator('input[type=checkbox]').uncheck();
    await page.waitForSelector('#pane button >> text=Commit 1 file');
    expect(
      await page.locator('#pane button', { hasText: 'Commit 1 file' }).isDisabled(),
      'needs a message',
    ).toBeTruthy();
    await page.locator('#pane textarea.msg').fill('Header: show the mobile layout');
    await until(() => page.locator('#pane button', { hasText: 'Commit 1 file' }).isEnabled(), 'commit enabled');
    await page.locator('#pane button', { hasText: 'Commit 1 file' }).click();
    await until(async () => (await rows()) === 1, 'committed');
    const spawned = await page.evaluate(() => window.__argv!.filter((x) => x[0] === 'add' || x[0] === 'commit'));
    expect(spawned).toStrictEqual([
      ['add', '-A', '--', 'store/blocks/header.jsonc'],
      ['commit', '-m', 'Header: show the mobile layout', '--', 'store/blocks/header.jsonc'],
    ]);
    expect(await page.locator('#pane textarea.msg').inputValue(), 'the message is cleared').toBe('');
  });

  await test.step('history and revert', async () => {
    await page.locator('#pane .seg button', { hasText: 'History' }).click();
    await page.waitForSelector('#pane .crow');
    await page.waitForFunction(
      () =>
        /Last release/.test(document.querySelector<HTMLElement>('#pane')!.innerText) &&
        /Header: show the mobile layout/.test(document.querySelector<HTMLElement>('#pane')!.innerText),
    );
    const t = await pane();
    expect(
      /Last release\s*v1\.4\.2/.test(t) &&
        /It is in\s*main\s*feature\/header\s*origin\/release\/2\.1/.test(t.replace(/\n/g, ' ')) &&
        /main has it, plus 5 commits after it/.test(t),
      t.slice(0, 900),
    ).toBeTruthy();
    expect(
      /Newest test version\s*v1\.5\.0-beta\.0/.test(t) && /main does not have this release/.test(t),
      'beta tag',
    ).toBeTruthy();
    expect(
      await page
        .locator('#pane .crow')
        .first()
        .innerText()
        .then((x) => /Header: show the mobile layout/.test(x) && /you are here/.test(x)),
    ).toBe(true);
    const target = page.locator('#pane .crow', { hasText: 'Minicart total with coupons' });
    await target.click();
    await page.waitForFunction(() => document.querySelectorAll('#pane .dfile').length === 2);
    const revert = page.locator('#pane button', { hasText: 'Revert this commit' });
    expect(
      (await revert.isDisabled()) && /To revert: commit or discard your 1 change first/.test(await pane()),
      'no revert over uncommitted work',
    ).toBeTruthy();
    await page.evaluate((r) => {
      window.__repos![r].changes = 0;
    }, T);
    await until(() => revert.isEnabled(), 'revert turns on once the folder is clean (found by polling)');
    await shot(page, '31-git-history');
    await page.locator('#pane .crow', { hasText: 'Merge branch' }).click();
    await until(() => revert.isDisabled(), 'merge commits are off');
    await target.click();
    await until(() => revert.isEnabled(), 'back on');
    await revert.click();
    await page.waitForSelector('#over .dialog.danger');
    expect(
      /Adds a new commit that undoes exactly what/.test(await page.locator('#over .dialog').innerText()),
    ).toBeTruthy();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__argv!.filter((x) => x[0] === 'revert').length), 'Escape cancels').toBe(0);
    await revert.click();
    await page.locator('#over button', { hasText: /^Yes, revert/ }).click();
    await page.waitForFunction(() => {
      const n = document.querySelector<HTMLElement>('#pane .crow');
      return !!n && /Revert "Minicart total with coupons"/.test(n.innerText);
    });
    expect(
      await page.evaluate(() => !!document.querySelector('#pane .crow')),
      'the list stays on screen while it reloads',
    ).toBeTruthy();
    const rv = await page.evaluate(() => window.__argv!.filter((x) => x[0] === 'revert'));
    expect(rv.length).toBe(1);
    expect(rv[0].slice(0, 2)).toStrictEqual(['revert', '--no-edit']);
    expect(
      rv[0][2].startsWith('cccc') && rv[0][2].length > 30,
      'the full hash of the picked commit: ' + rv[0][2],
    ).toBeTruthy();
  });

  await test.step('files: search, tree and keyboard', async () => {
    await page.locator('#pane .seg button', { hasText: 'Files' }).click();
    await page.waitForSelector('#pane .field.big input');
    await page.locator('#pane .field.big input').fill('mini total');
    await until(async () => (await page.locator('#pane .box .line').count()) === 1, 'file filter');
    await page.locator('#pane .box .line').click();
    await page.waitForSelector('.edtab.on.edpreview');
    expect(await editorText()).toBe('export const MinicartTotal = () => null\n');
    await backToGit();
    await page.locator('#pane .field.big button[aria-label="Clear the search"]').click();
    await page.waitForSelector('#pane .ftree .tdir');
    const tree = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#pane .trow')]
        .filter((r) => r.dataset.depth === '0')
        .map((r) => [r.classList.contains('tdir') ? 'd' : 'f', r.querySelector('.tname')!.textContent as string]),
    );
    const firstFile = tree.findIndex((x) => x[0] === 'f');
    expect(
      firstFile > 0 && tree.slice(firstFile).every((x) => x[0] === 'f'),
      'folders come before files: ' + JSON.stringify(tree),
    ).toBeTruthy();
    expect(
      tree.some((x) => x[1] === 'styles/css'),
      'a folder that only holds a folder shows as one row: ' + JSON.stringify(tree),
    ).toBeTruthy();
    const reactRow = page.locator('#pane .tdir[data-fid="ft:react"]');
    if ((await reactRow.getAttribute('aria-expanded')) !== 'true') await reactRow.click();
    await page.waitForSelector('#pane .tfile[data-fid="ft:react/MinicartTotal.tsx"]');
    expect(await page.locator('#pane .tfile[data-fid="ft:react/MinicartTotal.tsx"] .ficon').innerText()).toBe('TSX');
    expect(await page.locator('#pane .tfile[data-fid="ft:manifest.json"] .ficon').innerText()).toBe('VT');
    await page.locator('#pane .tdir[data-fid="ft:react"]').focus();
    await page.keyboard.press('ArrowLeft');
    await until(
      async () => (await page.locator('#pane .tdir[data-fid="ft:react"]').getAttribute('aria-expanded')) === 'false',
      'ArrowLeft closes a folder',
    );
    expect(
      await page.evaluate(
        () => document.activeElement && (document.activeElement as HTMLElement).dataset.fid === 'ft:react',
      ),
      'the folder keeps the focus after it closes',
    ).toBeTruthy();
    await page.keyboard.press('ArrowRight');
    await until(
      async () => (await page.locator('#pane .tfile[data-fid="ft:react/MinicartTotal.tsx"]').count()) === 1,
      'ArrowRight opens it again',
    );
    await page.keyboard.press('ArrowDown');
    expect(
      await page.evaluate(() => /^ft:react\//.test((document.activeElement as HTMLElement).dataset.fid as string)),
      'ArrowDown moves into the folder',
    ).toBeTruthy();
    await page.locator('#pane .ftop button[aria-label="Collapse all folders"]').click();
    await until(async () => (await page.locator('#pane .tdir[aria-expanded="true"]').count()) === 0, 'collapse all');
    await page.locator('#pane .tfile[data-fid="ft:manifest.json"]').click();
    await until(
      async () => (await page.locator('.edtab.on.edpreview .ednm').innerText()) === 'manifest.json',
      'a file opens from the tree, in the place of the preview tab',
    );
    expect(await page.locator('.edtab').count()).toBe(1);
    await backToGit();
  });

  await test.step('the app picker', async () => {
    await page.locator('#pane .apppick').click();
    const picker = await page.evaluate(() =>
      [...document.querySelectorAll('#menu-root .mi')].map((m) => [
        m.querySelector('.grow')!.textContent,
        m.getAttribute('aria-checked'),
        document.activeElement === m,
      ]),
    );
    expect(
      picker.length > 1 &&
        picker.filter((x) => x[1] === 'true').length === 1 &&
        picker.find((x) => x[1] === 'true')![2],
      'one app is checked and focused: ' + JSON.stringify(picker),
    ).toBeTruthy();
    await page.locator('#menu-root .mi', { hasText: 'reviews-api' }).click();
    await until(
      async () => (await page.locator('#pane .apppick .apn').textContent()) === 'reviews-api',
      'the picker shows the app picked',
    );
    await page.locator('#pane .seg button', { hasText: 'Changes' }).click();
    await page.waitForFunction(() => /Nothing to commit/.test(document.querySelector<HTMLElement>('#pane')!.innerText));
  });
  expect(errors).toEqual([]);
});
