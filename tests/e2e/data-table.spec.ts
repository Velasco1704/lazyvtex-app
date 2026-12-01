import { expect, initScript, test } from './support/fixtures';
import { requests, shot, until } from './support/helpers';

test('the data table: the documents of a Master Data entity as a spreadsheet nobody edits in place', async ({
  openApp,
  errors,
}) => {
  const page = await openApp({
    viewport: { width: 1440, height: 900 },
    after: [
      initScript(() => {
        window.__clip = [];
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (t: string) => {
              window.__clip!.push(t);
            },
          },
        });
      }, null),
    ],
  });
  const tray = page.locator('#pane .dt');
  const cell = (r: number, c: number) => page.locator('#pane td.dt-cell[data-r="' + r + '"][data-c="' + c + '"]');
  const at = (r: number, c: number) =>
    page.evaluate(
      ([row, col]) => {
        const td = document.querySelector('#pane td.dt-cell[data-r="' + row + '"][data-c="' + col + '"]')!;
        td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const box = td.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      },
      [r, c],
    );
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await at(...from),
      b = await at(...to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
  };
  const chosen = () =>
    page
      .locator('#pane td.dt-cell[aria-selected="true"]')
      .evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.r + ':' + (n as HTMLElement).dataset.c));
  const focused = () =>
    page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return a && a.matches('td.dt-cell') ? a.dataset.r + ':' + a.dataset.c : 'none';
    });
  const column = (c: number) => page.locator('#pane td.dt-cell[data-c="' + c + '"]').allInnerTexts();
  const sorts = () => page.locator('#pane th.dt-head').evaluateAll((l) => l.map((n) => n.getAttribute('aria-sort')));
  const header = (label: string) => page.locator('#pane button.dt-sort', { hasText: label });
  const documentReads = async () =>
    (await requests(page)).filter((r) => /\/documents\//.test(r.path)).map((r) => r.method + ' ' + r.path);
  const writes = async () => (await requests(page)).filter((r) => r.method !== 'GET' && r.method !== 'HEAD');
  const scroller = page.locator('#pane .dt-scroll');
  const box = (sel: string) =>
    page.evaluate((s) => {
      const r = document.querySelector('#pane ' + s)!.getBoundingClientRect();
      return {
        left: Math.round(r.left),
        top: Math.round(r.top),
        right: Math.round(r.right),
        width: Math.round(r.width),
      };
    }, sel);

  await test.step('the documents are a grid inside a tray', async () => {
    await page.locator('#tabs .tab[aria-label="Master Data"]').click();
    await page.locator('#pane .mdent', { hasText: 'acme_reviews_review' }).click();
    await until(page, () => document.querySelectorAll('#pane .dt-grid tbody tr.dt-row').length === 15);
    expect(
      await page
        .locator('#pane .dt-grid')
        .evaluate((n) =>
          ['role', 'aria-label', 'aria-rowcount', 'aria-colcount', 'aria-readonly'].map((a) => n.getAttribute(a)),
        ),
    ).toEqual(['grid', 'Documents', '16', '6', 'true']);
    expect(await page.locator('#pane th.dt-head').evaluateAll((l) => l.map((n) => n.className))).toEqual([
      'dt-head dt-t-title dt-c0',
      'dt-head dt-t-text',
      'dt-head dt-t-text',
      'dt-head dt-t-number',
      'dt-head dt-t-tag',
    ]);
    expect(await page.locator('#pane td.dt-cell[tabindex="0"]').count(), 'one roving tab stop').toBe(1);
    expect(await tray.locator('.dt-title').innerText()).toBe('Documents');
    expect(await tray.locator('.dt-note').innerText()).toBe('15 rows');
    expect(await tray.locator('button.dt-add, button.dt-tool:not([data-act="copy"])').count()).toBe(0);
    const look = await page.evaluate(() => {
      const css = (sel: string) => getComputedStyle(document.querySelector('#pane ' + sel)!);
      const gaps = (sel: string) => {
        const cell = document.querySelector('#pane ' + sel)!.getBoundingClientRect(),
          text = document.querySelector('#pane ' + sel + ' .dt-v')!.getBoundingClientRect();
        return [text.left - cell.left > 40, Math.round(cell.right - text.right)];
      };
      return {
        tray: css('.dt').borderRadius,
        card: css('.dt-card').borderRadius,
        number: [gaps('td.dt-t-number'), css('td.dt-t-number .dt-v').fontVariantNumeric],
        line: [css('td.dt-cell').borderBottomWidth, css('td.dt-cell').borderRightWidth],
        row: Math.round(document.querySelector('#pane tr.dt-row')!.getBoundingClientRect().height),
        tones: [...document.querySelectorAll<HTMLElement>('#pane .dt-tag')].slice(0, 2).map((n) => n.dataset.tone),
        select: css('td.dt-cell').userSelect,
      };
    });
    expect(look).toEqual({
      tray: '16px',
      card: '12px',
      number: [[true, 11], 'tabular-nums'],
      line: ['1px', '1px'],
      row: 30,
      tones: ['green', 'gray'],
      select: 'none',
    });
    await shot(page, 'd-1-rest');
  });

  await test.step('a drag selects a range, drawn as one rectangle, and opens nothing', async () => {
    await drag([1, 1], [3, 3]);
    expect(await chosen()).toEqual(['1:1', '1:2', '1:3', '2:1', '2:2', '2:3', '3:1', '3:2', '3:3']);
    expect(await focused()).toBe('1:1');
    const shadow = (r: number, c: number) => cell(r, c).evaluate((n) => getComputedStyle(n).boxShadow);
    const lines = (text: string) => (text.match(/1px/g) || []).length;
    expect(
      [await shadow(1, 2), await shadow(2, 2), await shadow(2, 3), await shadow(3, 3)].map(lines),
      'only the outer cells carry a line: one at the top, none inside, one at the right, two at the corner',
    ).toEqual([1, 0, 1, 2]);
    expect(await shadow(1, 1), 'the active cell has its own ring').toMatch(/2px/);
    const washes = await page.evaluate(() => {
      const wash = (sel: string) => getComputedStyle(document.querySelector('#pane ' + sel)!).backgroundImage;
      return [wash('td.dt-cell[data-r="2"][data-c="2"]'), wash('td.dt-cell[data-r="1"][data-c="1"]')];
    });
    expect(washes[0], 'the range is tinted and the active cell is not').not.toBe(washes[1]);
    expect(await tray.locator('.dt-note').innerText()).toBe('15 rows · 9 cells · Sum 9');
    expect(await page.locator('#pane .mdcard').count()).toBe(0);
    expect(await documentReads()).toEqual([]);
    await shot(page, 'd-2-range');
    await cell(5, 4).click({ modifiers: ['Shift'] });
    expect((await chosen()).length, 'Shift and a click grow the range from the active cell').toBe(20);
    expect(await focused()).toBe('1:1');
    expect(await documentReads()).toEqual([]);
  });

  await test.step('the keyboard moves, grows, jumps and copies', async () => {
    await page.keyboard.press('Escape');
    expect(await chosen()).toEqual(['1:1']);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowLeft');
    expect([await focused(), await chosen()]).toEqual(['2:0', ['2:0']]);
    expect(
      await page.evaluate(() => {
        const look = getComputedStyle(document.activeElement!);
        return [look.borderRadius, look.outlineStyle];
      }),
      'the active cell keeps square corners and one ring when the keyboard moves it',
    ).toEqual(['0px', 'none']);
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    expect(await chosen()).toEqual(['2:0', '2:1', '2:2', '3:0', '3:1', '3:2']);
    await page.keyboard.press('ControlOrMeta+c');
    await until(page, () => window.__clip!.length === 1);
    expect(await page.evaluate(() => window.__clip![0])).toBe('doc-03\t102\tmar\ndoc-04\t103\tana');
    await page.locator('#toast-root .toast', { hasText: '6 cells copied' }).waitFor();
    await tray.locator('button.dt-tool[data-act="copy"]').click();
    await until(page, () => window.__clip!.length === 2);
    expect(await focused(), 'the tray button leaves the grid as it was').toBe('none');
    expect((await chosen()).length).toBe(6);
    await cell(3, 2).click({ modifiers: ['Shift'] });
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    expect(await focused()).toBe('14:0');
    await page.keyboard.press('ControlOrMeta+ArrowRight');
    expect(await focused()).toBe('14:4');
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => document.activeElement!.closest('.dt-grid')),
      'Tab leaves the grid after its last cell',
    ).toBeNull();
    await page.keyboard.press('Shift+Tab');
    expect(await focused()).toBe('14:4');
    await page.keyboard.press('Shift+Tab');
    expect(await focused()).toBe('14:3');
    await page.keyboard.press('ControlOrMeta+a');
    expect((await chosen()).length).toBe(75);
    await page.keyboard.press('Escape');
    for (const key of ['x', 'F2', 'Delete', 'Backspace', 'ControlOrMeta+x', 'ControlOrMeta+z'])
      await page.keyboard.press(key);
    expect(await page.locator('#pane .dt-input, #pane .dt-pick').count(), 'no cell is edited in place').toBe(0);
    expect(await page.evaluate(() => window.__clip!.length)).toBe(2);
  });

  await test.step('the active cell stays in view and the header stays on top', async () => {
    const frame = await box('.dt-scroll');
    const seen = await page.evaluate(() => {
      const view = document.querySelector('#pane .dt-scroll')!.getBoundingClientRect(),
        cell = document.activeElement!.getBoundingClientRect(),
        head = document.querySelector('#pane th.dt-head')!.getBoundingClientRect();
      return {
        scrolled: document.querySelector('#pane .dt-scroll')!.scrollTop > 0,
        inside: cell.bottom <= view.bottom + 1 && cell.top >= head.bottom - 1,
        headTop: Math.round(head.top - view.top),
        dropped: document.querySelector('#pane .dt-scroll')!.classList.contains('dt-dropped'),
      };
    });
    expect(seen).toEqual({ scrolled: true, inside: true, headTop: 0, dropped: true });
    await page.keyboard.press('ControlOrMeta+ArrowUp');
    expect(await focused()).toBe('0:3');
    expect(await scroller.evaluate((n) => n.scrollTop), 'the first row comes out from under the header').toBe(0);
    expect((await box('th.dt-head')).top).toBe(frame.top);
  });

  await test.step('a header sorts, says the direction and turns its arrow', async () => {
    const arrow = () =>
      header('rating')
        .locator('.dt-arrow')
        .evaluate((n) => [getComputedStyle(n).opacity, getComputedStyle(n).rotate]);
    const same = await header('rating').elementHandle();
    await header('rating').click();
    expect(await sorts()).toEqual(['none', 'none', 'none', 'ascending', 'none']);
    expect((await column(3)).join('')).toBe('111222333444555');
    expect((await column(0)).slice(0, 4)).toEqual(['doc-01', 'doc-06', 'doc-11', 'doc-02']);
    await expect.poll(arrow).toEqual(['1', 'none']);
    await header('rating').click();
    expect(await sorts()).toEqual(['none', 'none', 'none', 'descending', 'none']);
    expect((await column(3)).join('')).toBe('555444333222111');
    await expect.poll(arrow).toEqual(['1', '180deg']);
    expect(
      await header('rating').evaluate((n, before) => n === before, same),
      'the header is not rebuilt, so the arrow turns instead of jumping',
    ).toBe(true);
    await shot(page, 'd-3-sorted');
    await header('rating').click();
    expect(await sorts()).toEqual(['none', 'none', 'none', 'none', 'none']);
    expect((await column(0)).slice(0, 3)).toEqual(['doc-01', 'doc-02', 'doc-03']);
    expect(await documentReads(), 'sorting reads nothing again').toEqual([]);
  });

  await test.step('rows are checked one by one or all at once', async () => {
    const all = page.locator('#pane thead input[type="checkbox"]');
    const state = () =>
      all.evaluate((n) => {
        const input = n as HTMLInputElement;
        return [input.checked, input.indeterminate, input.getAttribute('aria-checked')];
      });
    expect(await page.locator('#pane tbody input[type="checkbox"]').first().getAttribute('aria-label')).toBe(
      'Select row doc-01',
    );
    await page.locator('#pane tbody input[type="checkbox"]').nth(1).click();
    await page.locator('#pane tbody input[type="checkbox"]').nth(3).click();
    expect(await state()).toEqual([false, true, 'mixed']);
    expect(
      await page.locator('#pane tr.dt-picked').evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.id)),
    ).toEqual(['doc-02', 'doc-04']);
    expect(await tray.locator('.dt-note').innerText()).toBe('15 rows · 2 checked');
    await drag([6, 1], [8, 2]);
    await shot(page, 'd-4-checked');
    await all.click();
    expect(await state()).toEqual([true, false, null]);
    expect(await page.locator('#pane tr.dt-picked').count()).toBe(15);
    await all.click();
    expect(await state()).toEqual([false, false, null]);
    await page.locator('#pane tbody input[type="checkbox"]').nth(1).click();
    expect(await page.locator('#pane .mdcard').count(), 'a checkbox opens nothing').toBe(0);
  });

  await test.step('a render keeps the sort, the checked row, the range, the focus and the scroll', async () => {
    await header('author').click();
    await drag([9, 1], [10, 2]);
    await scroller.evaluate((n) => {
      n.scrollTop = 60;
    });
    await until(page, () => document.querySelector('#pane .dt-scroll')!.classList.contains('dt-dropped'));
    const before = await cell(9, 1).elementHandle();
    await page.evaluate(() => window.__lazyvtex.render());
    expect(await cell(9, 1).evaluate((n, old) => n !== old, before), 'the render rebuilt the table').toBe(true);
    expect(await sorts()).toEqual(['none', 'none', 'ascending', 'none', 'none']);
    expect(await chosen()).toEqual(['9:1', '9:2', '10:1', '10:2']);
    expect(await focused()).toBe('9:1');
    expect(
      await page.locator('#pane tr.dt-picked').evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.id)),
    ).toEqual(['doc-02']);
    await expect.poll(() => scroller.evaluate((n) => n.scrollTop)).toBe(60);
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe('9:2');
    await header('author').click();
    await header('author').click();
    await page.locator('#pane tbody input[type="checkbox"]').nth(1).click();
    await scroller.evaluate((n) => {
      n.scrollTop = 0;
    });
  });

  await test.step('Enter, a click or a double click open the document, and a write still asks first', async () => {
    await drag([4, 1], [4, 2]);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#pane .mddocform');
    expect(await documentReads()).toEqual(['GET /api/dataentities/acme_reviews_review/documents/doc-05']);
    expect(
      await page
        .locator('#pane tr[aria-current="true"]')
        .evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.id)),
    ).toEqual(['doc-05']);
    expect(await focused(), 'the grid keeps the focus when the document shows under it').toBe('4:1');
    await cell(6, 2).dblclick();
    await until(page, () => /doc-07/.test(document.querySelector('#pane .mdcard h3')!.textContent as string));
    expect(await documentReads(), 'a double click reads the document once').toEqual([
      'GET /api/dataentities/acme_reviews_review/documents/doc-05',
      'GET /api/dataentities/acme_reviews_review/documents/doc-07',
    ]);
    await cell(1, 0).click();
    await until(page, () => /doc-02/.test(document.querySelector('#pane .mdcard h3')!.textContent as string));
    await page.waitForSelector('#pane .mddocform');
    expect((await writes()).length).toBe(0);
    await page.locator('#pane .mddrow[data-field="author"] input').fill('eva');
    await page.locator('#pane .mdmain button', { hasText: 'Save changes…' }).click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /PATCH \/api\/dataentities\/acme_reviews_review\/documents\/doc-02 on the account acme/,
    );
    expect((await writes()).length, 'nothing is sent before the confirmation').toBe(0);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#over .dialog'));
    expect((await writes()).length).toBe(0);
    await page.locator('#pane .mdcard button[aria-label="Close the document"]').click();
    await until(page, () => !document.querySelector('#pane .mdcard'));
  });

  await test.step('a narrow window scrolls the table sideways under a first column that stays', async () => {
    await page.setViewportSize({ width: 900, height: 700 });
    await until(page, () => {
      const view = document.querySelector('#pane .dt-scroll');
      return !!view && view.scrollWidth > view.clientWidth + 40;
    });
    const widths = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#pane th.dt-head')].map((n) => Math.round(n.offsetWidth)),
    );
    expect(widths.slice(0, 4), 'the columns keep their widths instead of squeezing').toEqual([220, 180, 180, 110]);
    const first = await box('td.dt-c0');
    await drag([2, 1], [2, 1]);
    await page.keyboard.press('ControlOrMeta+ArrowRight');
    await until(page, () => document.querySelector('#pane .dt-scroll')!.classList.contains('dt-shifted'));
    const seen = await page.evaluate(() => {
      const view = document.querySelector('#pane .dt-scroll')!,
        cell = document.activeElement!.getBoundingClientRect();
      return [view.scrollLeft > 0, Math.round(cell.right) <= Math.round(view.getBoundingClientRect().right)];
    });
    expect(seen, 'the last column came into view').toEqual([true, true]);
    expect((await box('td.dt-c0')).left, 'the first column did not move').toBe(first.left);
    expect((await box('th.dt-check')).left).toBe((await box('.dt-scroll')).left);
    await shot(page, 'd-5-narrow');
    await page.keyboard.press('ControlOrMeta+ArrowLeft');
    await page.keyboard.press('ArrowRight');
    const hidden = await page.evaluate(() => {
      const cell = document.activeElement!.getBoundingClientRect(),
        pinned = document.querySelector('#pane td.dt-c0')!.getBoundingClientRect();
      return Math.round(cell.left) < Math.round(pinned.right);
    });
    expect(hidden, 'the active cell is not left under the first column').toBe(false);
    const left = await scroller.evaluate((n) => {
      n.scrollLeft = 90;
      return n.scrollLeft;
    });
    await page.evaluate(() => window.__lazyvtex.render());
    await expect.poll(() => scroller.evaluate((n) => n.scrollLeft), 'the sideways scroll survives a render').toBe(left);
  });

  expect((await writes()).length, 'the table sent no write at all').toBe(0);
  expect(errors).toEqual([]);
});
