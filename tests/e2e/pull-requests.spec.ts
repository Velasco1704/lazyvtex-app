import type { Page } from '@playwright/test';
import { expect, initScript, test } from './support/fixtures';
import { shot, until } from './support/helpers';
import type { BitbucketMock, GithubMock, Json } from './support/mock/types';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'all' });

const ROOT = '/Users/daniel/dev/acme/store-theme';
const GITHUB = 'git@github.com:acme/store-theme.git';
const BITBUCKET = 'https://bitbucket.org/acme/store-theme.git';
const GOOD_TOKEN = 'made-up-api-token';
const VIEW =
  'gh pr view feature/header --repo acme/store-theme --json number,title,state,isDraft,url,baseRefName,headRefName,author,reviewDecision,mergeable,statusCheckRollup';

interface Seed {
  remotes: Record<string, string>;
  ahead?: number;
  gh?: Partial<GithubMock>;
  bb?: Partial<BitbucketMock>;
}
const seed = (arg: Seed & { root: string }): void => {
  window.__remotes = arg.remotes;
  window.__gh = { installed: true, account: 'acme-dev', prs: {}, calls: [], ...(arg.gh || {}) };
  window.__bb = {
    saved: null,
    accepts: 'made-up-api-token',
    prs: {},
    statuses: {},
    requests: [],
    saves: 0,
    ...(arg.bb || {}),
  };
  window.__repos = {
    [arg.root]: {
      cur: 'feature/header',
      changes: 0,
      ahead: arg.ahead || 0,
      behind: 0,
      tag: 'v1.4.2',
      since: 4,
      local: ['main', 'feature/header', 'fix/minicart'],
      remote: ['origin/main', 'origin/feature/header', 'origin/release/2.1'],
    },
  };
};
const seeded = (arg: Seed) => initScript(seed, { ...arg, root: ROOT });
const GITHUB_PR: Json = {
  number: 12,
  title: 'Header: keep the menu inside the viewport on small phones and tablets',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/acme/store-theme/pull/12',
  baseRefName: 'main',
  headRefName: 'feature/header',
  author: { login: 'acme-dev' },
  reviewDecision: 'CHANGES_REQUESTED',
  mergeable: 'MERGEABLE',
  statusCheckRollup: [
    {
      __typename: 'CheckRun',
      name: 'build',
      workflowName: 'CI',
      status: 'COMPLETED',
      conclusion: 'SUCCESS',
      detailsUrl: 'https://github.com/acme/store-theme/actions/runs/101',
    },
    {
      __typename: 'CheckRun',
      name: 'lint',
      workflowName: 'CI',
      status: 'COMPLETED',
      conclusion: 'FAILURE',
      detailsUrl: 'https://github.com/acme/store-theme/actions/runs/102',
    },
    { __typename: 'CheckRun', name: 'e2e', workflowName: 'CI', status: 'IN_PROGRESS', conclusion: '' },
    { __typename: 'StatusContext', context: 'vtex/preview', state: 'SUCCESS', targetUrl: 'https://ci.acme.test/9' },
  ],
};
const BITBUCKET_PR: Json = {
  id: 7,
  title: 'Header: keep the menu inside the viewport',
  state: 'OPEN',
  draft: false,
  links: { html: { href: 'https://bitbucket.org/acme/store-theme/pull-requests/7' } },
  source: { branch: { name: 'feature/header' } },
  destination: { branch: { name: 'main' } },
  author: { display_name: 'Ana Dev' },
  participants: [{ role: 'REVIEWER', state: 'approved', approved: true }],
};
const BITBUCKET_BUILDS: Json[] = [
  { name: 'Pipeline #41', state: 'SUCCESSFUL', url: 'https://bitbucket.org/acme/store-theme/pipelines/41' },
  { name: 'sonar', state: 'FAILED', url: 'https://ci.acme.test/sonar/7' },
];

const gitTab = async (page: Page, app: string): Promise<void> => {
  const row = page.locator('#pane .arow', { hasText: app });
  if (!(await page.locator('#pane .arow.on', { hasText: app }).count())) await row.locator('button.app').click();
  await page.locator('#tabs .tab[aria-label="Git"]').click();
  await page.waitForSelector('#pane .prb');
};
const ghCalls = (page: Page): Promise<string[]> => page.evaluate(() => window.__gh!.calls.map((c) => c.cmd));
const bbRequests = (page: Page) => page.evaluate(() => window.__bb!.requests);
const stateText = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__lazyvtex.S));
const noTokenAsked = async (page: Page): Promise<void> => {
  const asked = await page.evaluate(() => window.__gh!.calls);
  expect(asked.some((c) => /auth token|--show-token/.test(c.cmd))).toBe(false);
  expect(asked.some((c) => c.env.some((name) => /TOKEN/.test(name)))).toBe(false);
};

test('GitHub: not signed in, the sign-in in a terminal, then signed in with no pull request', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({
    native: true,
    before: [seeded({ remotes: { 'store-theme': GITHUB }, gh: { account: null } })],
  });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  await expect(block).toHaveAttribute('data-state', 'signed-out');
  await expect(block.locator('.prb-host')).toHaveText('GitHub · acme/store-theme');
  await expect(block.locator('.prb-one')).toHaveText('Not signed in to GitHub.');
  await expect(block).toHaveCSS('height', '46px');
  await shot(page, 'p-signed-out');
  expect(await ghCalls(page)).toEqual(['gh auth status --hostname github.com']);

  await block.getByRole('button', { name: 'Sign in with GitHub' }).click();
  await until(page, () => window.__nt!.made.length === 1);
  const made = await page.evaluate(() => window.__nt!.made[0].opts);
  expect(made.env.LAZYVTEX_BOOT).toContain(
    'trap : INT; gh auth login --hostname github.com --web --git-protocol ssh; exit; trap - INT; exec "$LAZYVTEX_SHELL" -i',
  );
  expect(made.cwd).toBe('/Users/daniel');
  expect(
    await page.evaluate(() => window.__lazyvtex.tx(window.__lazyvtex.curEnv()).sessions.map((s) => s.kind)),
  ).toEqual(['shell']);

  await page.evaluate(() => {
    window.__gh!.account = 'acme-dev';
    window.__nt!.made[0].emit('exit', { code: 0 });
  });
  await expect(block).toHaveAttribute('data-state', 'none');
  await expect(block.locator('.prb-one')).toHaveText('No pull request for feature/header');
  await expect(block.getByRole('button', { name: 'Create pull request…' })).toBeVisible();
  await expect(block).toHaveCSS('height', '46px');
  expect(await ghCalls(page)).toEqual([
    'gh auth status --hostname github.com',
    'gh auth status --hostname github.com',
    VIEW,
  ]);
  await noTokenAsked(page);
  expect(errors).toEqual([]);
});

test('GitHub: the CLI is missing', async ({ openApp, errors }) => {
  const page = await openApp({ before: [seeded({ remotes: { 'store-theme': GITHUB }, gh: { installed: false } })] });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  await expect(block).toHaveAttribute('data-state', 'missing');
  await expect(block.locator('.prb-one')).toHaveText('The GitHub CLI is not installed.');
  await expect(block.locator('a')).toHaveAttribute('href', 'https://cli.github.com');
  expect(errors).toEqual([]);
});

test('GitHub: a pull request with failing and passing checks, in the Git tab and in the side panel', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({
    before: [seeded({ remotes: { 'store-theme': GITHUB }, gh: { prs: { 'feature/header': GITHUB_PR } } })],
  });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  await expect(block).toHaveAttribute('data-state', 'pr');
  await expect(block.locator('.prb-num')).toHaveText('#12');
  await expect(block.locator('.prb-state')).toHaveText('Open');
  await expect(block.locator('.prb-into')).toHaveText('into main');
  await expect(block.locator('.prb-review')).toHaveText('Changes requested');
  await expect(block.locator('a.prb-open')).toHaveAttribute('href', 'https://github.com/acme/store-theme/pull/12');
  const title = await block.locator('.prb-title .ell').evaluate((n) => ({
    cut: n.scrollWidth > n.clientWidth,
    full: n.parentElement!.title,
    oneLine: n.getBoundingClientRect().height < 24,
  }));
  expect(title.oneLine && title.full === GITHUB_PR.title, JSON.stringify(title)).toBe(true);
  const closed = await block.evaluate((n) => n.getBoundingClientRect().height);
  expect(closed).toBe(46);

  await test.step('the counts open into the list of checks', async () => {
    const counts = block.locator('.prb-checksbtn');
    await expect(counts).toHaveAttribute('aria-label', 'Checks: 2 passed, 1 failed, 1 running. Show the list');
    await counts.click();
    await expect(block.locator('.prb-check')).toHaveCount(4);
    expect(
      await block
        .locator('.prb-check')
        .evaluateAll((rows) =>
          rows.map((row) => [
            row.querySelector('.prb-checkname')!.textContent,
            row.querySelector('.prb-checkstate')!.textContent,
            row.querySelector('a')?.getAttribute('href') ?? null,
          ]),
        ),
    ).toEqual([
      ['CI / lint', 'Failed', 'https://github.com/acme/store-theme/actions/runs/102'],
      ['CI / e2e', 'Running', null],
      ['CI / build', 'Passed', 'https://github.com/acme/store-theme/actions/runs/101'],
      ['vtex/preview', 'Passed', 'https://ci.acme.test/9'],
    ]);
    await expect(block.locator('.prb-checksbtn')).toHaveAttribute('aria-expanded', 'true');
    await shot(page, 'p-pr-checks');
    await block.locator('.prb-checksbtn').click();
    await expect(block.locator('.prb-check')).toHaveCount(0);
    expect(await block.evaluate((n) => n.getBoundingClientRect().height)).toBe(closed);
  });

  await test.step('the side panel shows the same pull request under the row of the branch, without asking again', async () => {
    await page.locator('#head button[aria-label="Show the side panel"]').click();
    const side = page.locator('#rpanel .prb');
    await expect(side).toHaveAttribute('data-state', 'pr');
    await expect(side.locator('.prb-num')).toHaveText('#12');
    await expect(side.locator('.prb-state')).toHaveText('Open');
    await expect(side.locator('a.prb-open')).toHaveAttribute('aria-label', 'Open pull request #12 in the browser');
    const order = await page.evaluate(() => {
      const kids = [...document.querySelector('#rpanel .rpbody')!.children].map((n) => n.className.split(' ')[0]);
      const box = document.querySelector('#rpanel .prb')!.getBoundingClientRect(),
        panel = document.querySelector('#rpanel')!.getBoundingClientRect();
      return { kids: kids.slice(0, 2), inside: box.left >= panel.left && box.right <= panel.right };
    });
    expect(order).toEqual({ kids: ['rpbranch', 'prb'], inside: true });
    const drawn = await page.evaluate(() =>
      [...document.querySelectorAll('.prb')].map((b) => {
        const box = b.getBoundingClientRect(),
          open = b.querySelector('a.prb-open')!.getBoundingClientRect(),
          num = b.querySelector('.prb-num')!.getBoundingClientRect(),
          badge = b.querySelector('.prb-state')!.getBoundingClientRect();
        return {
          place: b.getAttribute('data-place'),
          height: box.height,
          openInside: open.left >= box.left && open.right <= box.right,
          apart: num.right <= badge.left || num.bottom <= badge.top,
        };
      }),
    );
    expect(drawn, 'nothing leaves the block or overlaps, in the narrow tab and in the panel').toEqual([
      { place: 'pane', height: 46, openInside: true, apart: true },
      { place: 'panel', height: 98, openInside: true, apart: true },
    ]);
    await shot(page, 'p-pr-side-panel');
    expect((await ghCalls(page)).filter((c) => c.startsWith('gh pr view'))).toEqual([VIEW]);
  });

  await test.step('the manual control reads it again and keeps the block the same height', async () => {
    await page.evaluate(() => {
      window.__gh!.prs['feature/header'] = { ...window.__gh!.prs['feature/header'], reviewDecision: 'APPROVED' };
    });
    await block.getByRole('button', { name: 'Refresh the pull request' }).click();
    await expect(block.locator('.prb-review')).toHaveText('Approved');
    expect((await ghCalls(page)).filter((c) => c.startsWith('gh pr view')).length).toBe(2);
    expect(await block.evaluate((n) => n.getBoundingClientRect().height)).toBe(closed);
  });

  await test.step('a failure keeps the last good data and says why in one line', async () => {
    await page.evaluate(() => {
      window.__gh!.fail = 'error connecting to api.github.com';
    });
    await block.getByRole('button', { name: 'Refresh the pull request' }).click();
    await expect(block.locator('.prb-err')).toHaveText('error connecting to api.github.com');
    await expect(block.locator('.prb-num')).toHaveText('#12');
    await expect(block).toHaveAttribute('data-state', 'pr');
  });

  await test.step('the palette opens the pull request of the selected app', async () => {
    await page.evaluate(() => window.__lazyvtex.openPalette());
    await page.locator('.palette input').fill('pull request of store-theme');
    await expect(page.locator('.palette .pi .grow')).toHaveText([
      'Pull request of store-theme',
      'Pull request of store-theme: refresh',
      'Pull request of store-theme: open #12 in the browser',
    ]);
    await page.keyboard.press('Escape');
  });
  await noTokenAsked(page);
  expect(errors).toEqual([]);
});

test('GitHub: push first, then create a pull request with its confirmation', async ({ openApp, errors }) => {
  const page = await openApp({ before: [seeded({ remotes: { 'store-theme': GITHUB }, ahead: 2 })] });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  const dialog = page.locator('#over .dialog');
  const creates = async (): Promise<string[]> => (await ghCalls(page)).filter((c) => c.startsWith('gh pr create'));

  await test.step('a branch that is ahead must be pushed first, with the push of the Git tab', async () => {
    await expect(block).toHaveAttribute('data-state', 'push-first');
    await expect(block.locator('.prb-hint')).toHaveText('Push your commits first');
    await expect(block.getByRole('button', { name: 'Create pull request…' })).toHaveCount(0);
    await block.getByRole('button', { name: 'Push' }).click();
    await expect(block).toHaveAttribute('data-state', 'none');
    expect(await page.evaluate(() => (window.__argv || []).filter((a) => a[0] === 'push'))).toEqual([['push']]);
    expect((await ghCalls(page)).filter((c) => c.startsWith('gh pr view')).length).toBe(2);
  });

  await test.step('the dialog starts with the last commit and the default branch', async () => {
    await block.getByRole('button', { name: 'Create pull request…' }).click();
    await expect(dialog).toHaveAttribute('aria-label', 'Create pull request');
    await expect(dialog.locator('[data-fid="pr:title"]')).toHaveValue('Add zoom to the PDP gallery');
    await expect(dialog.locator('[data-fid="pr:base"]')).toHaveText('main');
    await expect(dialog.locator('.prd-branch')).toHaveText('feature/header');
    await expect(dialog.locator('[data-fid="pr:title"]')).toBeFocused();
    await dialog.locator('[data-fid="pr:title"]').fill('Header: keep the menu inside the viewport');
    await dialog
      .locator('[data-fid="pr:body"]')
      .fill('The menu no longer overflows.\n\nCloses the report of the QA team.');
    await dialog.locator('label.prd-draft').click();
    await expect(dialog.locator('[data-fid="pr:draft"]')).toBeChecked();
    await expect(dialog.locator('[data-fid="pr:title"]')).toHaveValue('Header: keep the menu inside the viewport');
    await shot(page, 'p-create');
  });

  const command =
    await test.step('the confirmation shows the host, the repository, both branches and the exact command', async () => {
      await dialog.getByRole('button', { name: 'Review…' }).click();
      await expect(dialog).toHaveAttribute('aria-label', 'Confirm the pull request');
      expect(
        await dialog
          .locator('.prd-facts dt')
          .evaluateAll((names) => names.map((dt) => [dt.textContent, dt.nextElementSibling!.textContent])),
      ).toEqual([
        ['Host', 'GitHub (github.com)'],
        ['Repository', 'acme/store-theme'],
        ['From', 'feature/header'],
        ['Into', 'main'],
        ['Title', 'Header: keep the menu inside the viewport'],
        ['Draft', 'Yes'],
      ]);
      const shown = (await dialog.locator('.preview').innerText()).replace(/^\$ /, '');
      expect(shown).toMatch(
        /^gh pr create --repo acme\/store-theme --base main --head feature\/header --title 'Header: keep the menu inside the viewport' --body-file \/var\/folders\/zz\/T\/lazyvtex-pr\/body-\d+-1\.md --draft$/,
      );
      await expect(dialog.getByRole('button', { name: 'Back' })).toBeFocused();
      await shot(page, 'p-confirm');
      return shown;
    });

  await test.step('nothing is sent while it is not confirmed', async () => {
    expect(await creates()).toEqual([]);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#over .dialog'));
    expect(await creates()).toEqual([]);
    expect(await page.evaluate(() => window.__trashed || [])).toEqual([]);
    await expect(block).toHaveAttribute('data-state', 'none');
  });

  await test.step('a double click on "Review…" does not confirm what was never read', async () => {
    await block.getByRole('button', { name: 'Create pull request…' }).click();
    await dialog.locator('[data-fid="pr:title"]').fill('Header: keep the menu inside the viewport');
    await dialog.locator('[data-fid="pr:body"]').fill('One\nTwo\nThree');
    await dialog.locator('[data-fid="pr:draft"]').check();
    const box = await dialog.getByRole('button', { name: 'Review…' }).boundingBox();
    const x = box!.x + box!.width / 2,
      y = box!.y + box!.height / 2;
    await page.mouse.click(x, y);
    const yes = await dialog.getByRole('button', { name: 'Yes, create it' }).boundingBox();
    const yx = yes!.x + yes!.width / 2,
      yy = yes!.y + yes!.height / 2;
    await page.waitForTimeout(120);
    await page.mouse.click(yx, yy);
    await page.mouse.click(yx, yy);
    await expect(dialog.getByRole('button', { name: 'Yes, create it' })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await creates()).toEqual([]);
    await expect(dialog.getByRole('button', { name: 'Yes, create it' })).not.toHaveAttribute('aria-disabled', 'true');
    expect(await creates()).toEqual([]);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#over .dialog'));
    expect(await creates()).toEqual([]);
  });

  await test.step('confirmed, it runs exactly that command and the block shows the new pull request', async () => {
    await block.getByRole('button', { name: 'Create pull request…' }).click();
    await dialog.locator('[data-fid="pr:title"]').fill('Header: keep the menu inside the viewport');
    await dialog.locator('[data-fid="pr:body"]').fill('The menu no longer overflows.');
    await dialog.locator('[data-fid="pr:draft"]').check();
    await dialog.getByRole('button', { name: 'Review…' }).click();
    const again = (await dialog.locator('.preview').innerText()).replace(/^\$ /, '');
    expect(again).toBe(command.replace('-1.md', '-3.md').replace(/body-\d+/, again.match(/body-\d+/)![0]));
    await dialog.getByRole('button', { name: 'Yes, create it' }).click();
    await until(page, () => !document.querySelector('#over .dialog'));
    expect(await creates()).toEqual([again]);
    const call = await page.evaluate(() => window.__gh!.calls.find((c) => c.cmd.startsWith('gh pr create')));
    expect(call?.cwd).toBe('/Users/daniel/dev/acme/store-theme');
    expect(await page.evaluate(() => window.__gh!.prs['feature/header'].body)).toBe('The menu no longer overflows.');
    expect(await page.evaluate(() => window.__trashed || [])).toEqual([again.match(/--body-file (\S+)/)![1]]);
    await expect(page.locator('.toast')).toHaveText('Pull request #13 created');
    await expect(block).toHaveAttribute('data-state', 'pr');
    await expect(block.locator('.prb-num')).toHaveText('#13');
    await expect(block.locator('.prb-state')).toHaveText('Draft');
    await expect(block.locator('.prb-review')).toHaveText('Review required');
    await expect(block.locator('a.prb-open')).toHaveAttribute('href', 'https://github.com/acme/store-theme/pull/13');
  });
  await noTokenAsked(page);
  expect(errors).toEqual([]);
});

test('the description is written with the toolbar, previewed, and sent into the branch picked from the list', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({ before: [seeded({ remotes: { 'store-theme': GITHUB } })] });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  const dialog = page.locator('#over .dialog');
  const body = dialog.locator('[data-fid="pr:body"]');
  const into = dialog.locator('[data-fid="pr:base"]');
  const selectBack = async (count: number): Promise<void> => {
    for (let i = 0; i < count; i++) await page.keyboard.press('Shift+ArrowLeft');
  };
  await block.getByRole('button', { name: 'Create pull request…' }).click();
  await expect(dialog).toHaveAttribute('aria-label', 'Create pull request');

  await test.step('the toolbar formats the selection and the focus stays in the description', async () => {
    await expect(dialog.getByRole('toolbar', { name: 'Formatting' }).getByRole('button')).toHaveCount(9);
    await body.click();
    await page.keyboard.type('Keeps the menu inside the viewport');
    await selectBack(34);
    await dialog.getByRole('button', { name: 'Heading' }).click();
    await expect(body).toHaveValue('### Keeps the menu inside the viewport');
    await expect(body).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Checked on phones');
    await selectBack(17);
    await dialog.getByRole('button', { name: 'Task list' }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Run npm test');
    await selectBack(8);
    await dialog.getByRole('button', { name: 'Code' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' and ');
    await page.keyboard.type('fast');
    await selectBack(4);
    await page.keyboard.press('ControlOrMeta+b');
    await expect(body).toHaveValue(/and \*\*fast\*\*$/);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(body).toHaveValue(/and fast$/);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(body).toHaveValue(
      '### Keeps the menu inside the viewport\n\n- [ ] Checked on phones\nRun `npm test` and **fast**',
    );
    await expect(page.locator('.palette')).toHaveCount(0);
    await shot(page, 'p-editor-write');
  });

  await test.step('Preview draws the Markdown in place of the text area, with no jump, and Write comes back', async () => {
    const before = await dialog.locator('.mde').boundingBox();
    await dialog.getByRole('tab', { name: 'Preview' }).click();
    const preview = dialog.locator('.mde-preview.apimd');
    await expect(preview.locator('h1, h2, h3, h4, h5, h6')).toHaveText('Keeps the menu inside the viewport');
    await expect(preview.locator('code').first()).toHaveText('npm test');
    await expect(preview.locator('b, strong')).toHaveText('fast');
    await expect(dialog.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
    const after = await dialog.locator('.mde').boundingBox();
    expect(after!.height).toBeGreaterThanOrEqual(before!.height - 1);
    await shot(page, 'p-editor-preview');
    await dialog.getByRole('tab', { name: 'Write' }).click();
    await expect(body).toBeFocused();
    await expect(body).toHaveValue(
      '### Keeps the menu inside the viewport\n\n- [ ] Checked on phones\nRun `npm test` and **fast**',
    );
  });

  await test.step('Into is a list of the branches of origin, filtered, and Escape closes only the list', async () => {
    await expect(into).toHaveText('main');
    await into.click();
    const list = dialog.getByRole('listbox', { name: 'Branches of origin' });
    await expect(list.getByRole('option')).toHaveText(['maindefault', 'release/2.1']);
    await expect(dialog.locator('[data-fid="pr:base-q"]')).toBeFocused();
    await shot(page, 'p-into-open');
    await page.keyboard.type('zzz');
    await expect(dialog.locator('.prd-pop')).toContainText('No branch matches');
    await page.keyboard.press('Escape');
    await expect(dialog.locator('.prd-pop')).toHaveCount(0);
    await expect(dialog).toHaveAttribute('aria-label', 'Create pull request');
    await expect(into).toBeFocused();
    await into.click();
    await page.keyboard.type('rel');
    await expect(list.getByRole('option')).toHaveText(['release/2.1']);
    await list.getByRole('option', { name: 'release/2.1' }).click();
    await expect(into).toHaveText('release/2.1');
    await expect(dialog.locator('.prd-pop')).toHaveCount(0);
  });

  await test.step('the confirmation and gh receive that branch and exactly that description', async () => {
    await dialog.getByRole('button', { name: 'Review…' }).click();
    await expect(dialog).toHaveAttribute('aria-label', 'Confirm the pull request');
    await expect(dialog.locator('.prd-facts')).toContainText('release/2.1');
    const shown = (await dialog.locator('.preview').innerText()).replace(/^\$ /, '');
    expect(shown).toContain(' --base release/2.1 --head feature/header ');
    await dialog.getByRole('button', { name: 'Yes, create it' }).click();
    await until(page, () => !document.querySelector('#over .dialog'));
    const made = await page.evaluate(() => window.__gh!.prs['feature/header']);
    expect([made.baseRefName, made.body]).toEqual([
      'release/2.1',
      '### Keeps the menu inside the viewport\n\n- [ ] Checked on phones\nRun `npm test` and **fast**',
    ]);
    expect((await ghCalls(page)).some((c) => /\bfetch\b|ls-remote/.test(c))).toBe(false);
  });
  await noTokenAsked(page);
  expect(errors).toEqual([]);
});

test('Bitbucket: no credential, a refused one is not saved, a good one is, and the pull request shows', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({
    native: true,
    before: [
      seeded({
        remotes: { 'store-theme': BITBUCKET },
        bb: { prs: { 'acme/store-theme': [BITBUCKET_PR] }, statuses: { '7': BITBUCKET_BUILDS } },
      }),
    ],
  });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  const settings = page.locator('#over .dialog[aria-label="Settings"]');
  const accounts = settings.locator('[data-set="accounts"]');
  const row = accounts.locator('[data-account="bitbucket"] .sethint');
  await expect(block).toHaveAttribute('data-state', 'signed-out');
  await expect(block.locator('.prb-host')).toHaveText('Bitbucket · acme/store-theme');
  await expect(block.locator('.prb-one')).toHaveText('Not signed in to Bitbucket.');
  expect(await bbRequests(page)).toEqual([]);

  await test.step('the sign-in is in the Accounts section of Settings', async () => {
    await block.getByRole('button', { name: 'Sign in to Bitbucket…' }).click();
    await expect(accounts.locator('h3')).toHaveText('Accounts');
    await expect(accounts.locator('[data-account="github"] .sethint')).toHaveText(
      'Signed in as acme-dev with the GitHub CLI. The token stays in gh.',
    );
    await expect(row).toContainText('Not signed in.');
    await expect(accounts.locator('.acct-help a')).toHaveAttribute(
      'href',
      'https://id.atlassian.com/manage-profile/security/api-tokens',
    );
    await expect(accounts.locator('.acct-scopes code')).toHaveText([
      'read:pullrequest:bitbucket',
      'write:pullrequest:bitbucket',
      'read:repository:bitbucket',
      'read:user:bitbucket',
    ]);
    const seen = await accounts.evaluate((n) => {
      const body = document.querySelector('.setbody')!.getBoundingClientRect(),
        box = n.getBoundingClientRect();
      return box.top >= body.top - 1 && box.top < body.bottom;
    });
    expect(seen, 'the dialog opens scrolled to the accounts').toBe(true);
  });

  await test.step('a credential Bitbucket refuses is not saved', async () => {
    await accounts.locator('[data-fid="acct:bb-email"]').fill('ana@acme.test');
    await accounts.locator('[data-fid="acct:bb-token"]').fill('a-wrong-token');
    await expect(accounts.locator('[data-fid="acct:bb-token"]')).toHaveAttribute('type', 'password');
    await shot(page, 'p-accounts');
    await accounts.getByRole('button', { name: 'Check and save' }).click();
    await expect(accounts.locator('.acct-err')).toHaveText(
      'Bitbucket refused this email and API token (401). Nothing was saved.',
    );
    expect(await page.evaluate(() => [window.__bb!.saves, window.__bb!.saved])).toEqual([0, null]);
    expect((await bbRequests(page)).map((r) => [r.method, r.url, r.unsaved])).toEqual([
      ['GET', 'https://api.bitbucket.org/2.0/user', 'ana@acme.test'],
    ]);
    expect(await stateText(page)).not.toContain('a-wrong-token');
  });

  await test.step('a good one is checked, saved in the Keychain and cleared from the page', async () => {
    await accounts.locator('[data-fid="acct:bb-token"]').fill(GOOD_TOKEN);
    await accounts.getByRole('button', { name: 'Check and save' }).click();
    await expect(row).toHaveText(
      'Signed in as ana@acme.test. The API token is in the macOS Keychain and cannot be read back.',
    );
    await expect(accounts.locator('[data-fid="acct:bb-token"]')).toHaveCount(0);
    expect(await page.evaluate(() => [window.__bb!.saves, window.__bb!.saved])).toEqual([
      1,
      { label: 'ana@acme.test' },
    ]);
    await expect(accounts.getByRole('button', { name: 'Replace' })).toBeVisible();
    await expect(accounts.getByRole('button', { name: 'Remove' })).toBeVisible();
    await shot(page, 'p-accounts-saved');
    const config = await page.evaluate(async () =>
      String(await window.__lazyvtex.desktop.fs.readFile('/Users/daniel/.lazyvtex/config.json', 'utf8')),
    );
    for (const where of [await stateText(page), config, await page.content()]) expect(where).not.toContain(GOOD_TOKEN);
    await settings.getByRole('button', { name: 'Close' }).click();
  });

  await test.step('the pull request of the branch shows with its review and its builds', async () => {
    await expect(block).toHaveAttribute('data-state', 'pr');
    await expect(block.locator('.prb-num')).toHaveText('#7');
    await expect(block.locator('.prb-review')).toHaveText('Approved');
    await expect(block.locator('.prb-checksbtn')).toHaveAttribute(
      'aria-label',
      'Checks: 1 passed, 1 failed. Show the list',
    );
    await expect(block.locator('a.prb-open')).toHaveAttribute(
      'href',
      'https://bitbucket.org/acme/store-theme/pull-requests/7',
    );
    const asked = (await bbRequests(page)).slice(2);
    expect(asked.map((r) => [r.name, r.method, new URL(r.url).pathname, r.unsaved])).toEqual([
      ['bitbucket', 'GET', '/2.0/repositories/acme/store-theme/pullrequests', null],
      ['bitbucket', 'GET', '/2.0/repositories/acme/store-theme/pullrequests/7/statuses', null],
    ]);
    for (const r of await bbRequests(page)) {
      expect(new URL(r.url).origin).toBe('https://api.bitbucket.org');
      expect(Object.keys(r.headers).some((k) => /authorization|cookie/i.test(k))).toBe(false);
    }
    expect(await page.evaluate(() => (window.__http || []).length), 'nothing went through curl').toBe(0);
  });

  await test.step('a request that does not arrive keeps the pull request and says why', async () => {
    await page.evaluate(() => {
      window.__offline = true;
    });
    await block.getByRole('button', { name: 'Refresh the pull request' }).click();
    await expect(block.locator('.prb-err')).toHaveText(
      'Could not reach Bitbucket: Could not resolve host: api.bitbucket.org',
    );
    await expect(block.locator('.prb-num')).toHaveText('#7');
    await page.evaluate(() => {
      window.__offline = false;
    });
    await block.getByRole('button', { name: 'Refresh the pull request' }).click();
    await expect(block.locator('.prb-err')).toHaveCount(0);
  });

  await test.step('removing it asks once more and signs out', async () => {
    await page.locator('header [aria-label="Settings and shortcuts"]').click();
    await accounts.getByRole('button', { name: 'Remove' }).click();
    await expect(row).toHaveText('Remove the credential of ana@acme.test from the Keychain?');
    expect(await page.evaluate(() => window.__bb!.saved)).toEqual({ label: 'ana@acme.test' });
    await accounts.getByRole('button', { name: 'Yes, remove it' }).click();
    await expect(row).toContainText('Not signed in.');
    expect(await page.evaluate(() => window.__bb!.saved)).toBe(null);
    await settings.getByRole('button', { name: 'Close' }).click();
    await expect(block).toHaveAttribute('data-state', 'signed-out');
  });
  expect(await ghCalls(page)).toEqual(['gh auth status --hostname github.com']);
  expect(errors).toEqual([]);
});

test('Bitbucket: create a pull request with its confirmation', async ({ openApp, errors }) => {
  const page = await openApp({
    native: true,
    before: [seeded({ remotes: { 'store-theme': BITBUCKET }, bb: { saved: { label: 'ana@acme.test' } } })],
  });
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  const dialog = page.locator('#over .dialog');
  const posts = async () => (await bbRequests(page)).filter((r) => r.method !== 'GET');
  await expect(block).toHaveAttribute('data-state', 'none');
  await block.getByRole('button', { name: 'Create pull request…' }).click();
  await expect(dialog.locator('.prd-where')).toHaveText('Bitbucketacme/store-theme');
  await expect(dialog.locator('[data-fid="pr:title"]')).toHaveValue('Add zoom to the PDP gallery');
  await dialog.locator('[data-fid="pr:body"]').fill('The menu no longer overflows.');
  await dialog.locator('[data-fid="pr:base"]').click();
  await dialog.getByRole('option', { name: 'release/2.1' }).click();
  await expect(dialog.locator('[data-fid="pr:base"]')).toHaveText('release/2.1');
  await dialog.getByRole('button', { name: 'Review…' }).click();
  await expect(dialog.locator('.prd-call')).toHaveText(
    'POST https://api.bitbucket.org/2.0/repositories/acme/store-theme/pullrequests',
  );
  await expect(dialog.locator('.prd-facts')).toContainText('Bitbucket (bitbucket.org)');
  await expect(dialog.locator('.prd-facts')).toContainText('release/2.1');
  expect(await posts()).toEqual([]);
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(dialog.locator('[data-fid="pr:base"]')).toHaveText('release/2.1');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await until(page, () => !document.querySelector('#over .dialog'));
  expect(await posts(), 'a request that was not confirmed is never started').toEqual([]);

  await block.getByRole('button', { name: 'Create pull request…' }).click();
  await dialog.locator('[data-fid="pr:body"]').fill('The menu no longer overflows.');
  await dialog.getByRole('button', { name: 'Review…' }).click();
  await dialog.getByRole('button', { name: 'Yes, create it' }).click();
  await until(page, () => !document.querySelector('#over .dialog'));
  const sent = await posts();
  expect(sent.map((r) => [r.name, r.method, r.url, r.unsaved])).toEqual([
    ['bitbucket', 'POST', 'https://api.bitbucket.org/2.0/repositories/acme/store-theme/pullrequests', null],
  ]);
  expect(JSON.parse(String(sent[0].body))).toEqual({
    title: 'Add zoom to the PDP gallery',
    description: 'The menu no longer overflows.',
    source: { branch: { name: 'feature/header' } },
    destination: { branch: { name: 'main' } },
  });
  await expect(page.locator('.toast')).toHaveText('Pull request #41 created');
  await expect(block).toHaveAttribute('data-state', 'pr');
  await expect(block.locator('.prb-num')).toHaveText('#41');
  await expect(block.locator('a.prb-open')).toHaveAttribute(
    'href',
    'https://bitbucket.org/acme/store-theme/pull-requests/41',
  );
  expect(await ghCalls(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a host that is not supported is named and offers nothing, and an app without origin says so', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({
    before: [
      initScript(() => {
        window.__remotes = {
          'store-theme': 'git@ssh.dev.azure.com:v3/acme/Store/store-theme',
          'checkout-ui': 'git@gitlab.com:acme/checkout-ui.git',
        };
      }, null),
    ],
  });
  const block = page.locator('#pane .prb');
  const shows = async (app: string, state: string, host: string | null, line: string): Promise<void> => {
    await page.locator('#tabs .tab', { hasText: /^Projects/ }).click();
    await gitTab(page, app);
    await expect(block).toHaveAttribute('data-state', state);
    await expect(block.locator('.prb-one')).toHaveText(line);
    if (host) await expect(block.locator('.prb-host')).toHaveText(host);
    else await expect(block.locator('.prb-host')).toHaveCount(0);
    await expect(block.locator('button, a')).toHaveCount(1);
  };
  await shows('acme.store-theme', 'unsupported', 'Azure DevOps', 'Azure DevOps is not supported yet.');
  await shows('acme.checkout-ui', 'unsupported', 'gitlab.com', 'This host is not supported yet.');
  await shows('acme.reviews-api', 'no-origin', null, 'This app has no origin remote.');
  expect(await page.evaluate(() => (window.__gh ? window.__gh.calls.length : 0))).toBe(0);
  expect(await page.evaluate(() => (window.__http || []).length)).toBe(0);
  expect(errors).toEqual([]);
});

test('the Claude artifact has no Keychain: the Bitbucket rows say it needs the macOS app', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({ before: [seeded({ remotes: { 'store-theme': BITBUCKET } })] });
  expect(await page.evaluate(() => 'secrets' in window.__lazyvtex.desktop)).toBe(false);
  await gitTab(page, 'acme.store-theme');
  const block = page.locator('#pane .prb');
  await expect(block).toHaveAttribute('data-state', 'needs-app');
  await expect(block.locator('.prb-one')).toHaveText('Signing in to Bitbucket needs the macOS app.');
  await expect(block.locator('button, a')).toHaveCount(1);
  await page.locator('header [aria-label="Settings and shortcuts"]').click();
  const accounts = page.locator('#over .dialog [data-set="accounts"]');
  await expect(accounts.locator('[data-account="bitbucket"] .sethint')).toHaveText(
    'Signing in to Bitbucket needs the macOS app.',
  );
  await expect(accounts.locator('.acct-form')).toHaveCount(0);
  await expect(accounts.locator('[data-account="bitbucket"] button')).toHaveCount(0);
  await expect(accounts.locator('[data-account="github"] .sethint')).toContainText('Signed in as acme-dev');
  expect(errors).toEqual([]);
});
