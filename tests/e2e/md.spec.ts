import { expect, test } from './support/fixtures';
import { confirmDialog, until } from './support/helpers';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

interface Call {
  method: string;
  path: string;
  query: Record<string, string>;
  body: string | null;
  token: boolean;
  range: string | null;
  argv: string;
}

test('Master Data: entities and who can read them, documents, schemas, triggers, indices and new entities', async ({
  app: page,
  errors,
}) => {
  const calls = (method?: string): Promise<Call[]> =>
    page.evaluate(
      (m) =>
        (window.__http || [])
          .filter((c) => !m || c.method === m)
          .map((c) => ({
            method: c.method,
            path: c.path,
            query: c.query,
            body: c.body,
            token: !!c.headers.vtexidclientautcookie,
            range: c.headers['rest-range'] || null,
            argv: c.cmd,
          })),
      method,
    );
  const writes = async () => (await calls()).filter((c) => c.method !== 'GET');
  const confirm = (label: string) => confirmDialog(page, label);
  const main = page.locator('#pane .mdmain');
  const field = (name: string) => main.locator('.mddrow[data-field="' + name + '"]');
  const props = () =>
    main.locator('.mdprow[data-prop]').evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.prop));

  await test.step('entities and who can use them', async () => {
    await page.locator('#tabs .tab[aria-label="Master Data"]').click();
    await page.waitForSelector('#pane .mdent');
    await expect(page.locator('#pane .mdent')).toHaveText(
      [/^Customer\s+CL$/, /^Reviews\s+RV$/, /^acme_reviews_review\s+v2$/],
      { useInnerText: true },
    );
    expect(await page.locator('#pane .mdcap').innerText()).toMatch(/acme/);
    const first = (await calls()).find((c) => c.path === '/api/dataentities')!;
    expect([first.method, first.path, first.token]).toEqual(['GET', '/api/dataentities', true]);
    expect(!/eyJ|VtexIdclientAutCookie/.test(first.argv), 'the token is never part of the command line').toBeTruthy();

    const access = () =>
      page
        .locator('#pane .mdent')
        .evaluateAll((l) =>
          l.map((n) => n.querySelector('.grow')!.textContent + ':' + (n as HTMLElement).dataset.access),
        );
    await until(
      page,
      () =>
        [...document.querySelectorAll<HTMLElement>('#pane .mdent')].every((n) => n.dataset.access !== 'unknown') &&
        !/Checking who can use/.test(document.querySelector<HTMLElement>('#pane .mdside')!.innerText),
    );
    expect(await access()).toEqual(['Customer:closed', 'Reviews:read', 'acme_reviews_review:read']);
    expect(
      await page.locator('#pane .mdent .mdlock').evaluateAll((l) => l.map((n) => n.getAttribute('aria-label'))),
    ).toEqual(['Closed', 'Open to read', 'Open to read']);
    expect(
      await page.locator('#pane .mdent', { hasText: 'Customer' }).locator('.mdlock').getAttribute('title'),
    ).toMatch(/Fields made public in the old Master Data v1 admin cannot be read through this API/);
    expect((await writes()).length, 'checking who can use each entity only reads').toBe(0);
    expect((await calls()).map((c) => c.path).sort()).toEqual([
      '/api/dataentities',
      '/api/dataentities/CL/schemas',
      '/api/dataentities/RV/schemas',
      '/api/dataentities/acme_reviews_review/schemas',
    ]);
    const onlyOpen = page.locator(
      '#pane .mdside button[aria-label="Show only the entities that are open without a login"]',
    );
    expect((await onlyOpen.innerText()).trim()).toBe('2');
    await onlyOpen.click();
    await until(page, () => document.querySelectorAll('#pane .mdent').length === 2);
    expect(await access()).toEqual(['Reviews:read', 'acme_reviews_review:read']);
    await onlyOpen.click();
    await until(page, () => document.querySelectorAll('#pane .mdent').length === 3);
    await page.evaluate(() => {
      window.__md!.schemas.CL[0].schema['v-security'] = { publicWrite: ['email', 'firstName'], publicRead: ['email'] };
    });
    await page.locator('#pane .mdside button[aria-label="Read the entities again"]').click();
    await until(page, () => {
      const n = [...document.querySelectorAll<HTMLElement>('#pane .mdent')].find((x) =>
        /Customer/.test(x.textContent as string),
      );
      return n && n.dataset.access === 'write';
    });
    expect(await page.locator('#pane .mdent', { hasText: 'Customer' }).locator('.mdlock').getAttribute('title')).toBe(
      'Open to write. Without a login anyone can create or change documents, writing: email, firstName. Without a login anyone can read: email.',
    );
    await page.locator('#pane .mdent', { hasText: 'Customer' }).click();
    await page.waitForSelector('#pane .mdaccess.write');
    expect(await page.locator('#pane .mdhead').innerText()).toMatch(
      /Customer\s*Open to write[\s\S]*Without a login anyone can create or change documents, writing: email, firstName\./,
    );
    await page.evaluate(() => {
      delete window.__md!.schemas.CL[0].schema['v-security'];
    });
    await page.locator('#pane .mdhead button[aria-label="Read this entity again"]').click();
    await page.waitForSelector('#pane .mdaccess.closed');
    expect(await page.locator('#pane .mdhead').innerText()).toMatch(/Closed[\s\S]*Nothing public shows up here\./);
    await page.evaluate(() => {
      window.__http!.length = 0;
    });
  });

  await test.step('documents: search, pages and filters', async () => {
    await page.locator('#pane input[data-fid="mdfilter"]').fill('rev');
    await until(page, () => document.querySelectorAll('#pane .mdent').length === 2);
    await page.locator('#pane .mdent', { hasText: 'acme_reviews_review' }).click();
    await until(page, () => document.querySelectorAll('#pane .dt-grid tbody tr.dt-row').length === 15);
    expect(await main.locator('.dt-grid tbody tr.dt-row').count()).toBe(15);
    expect(await main.locator('.dt-grid th.dt-head').allInnerTexts()).toEqual([
      'id',
      'productId',
      'author',
      'rating',
      'approved',
    ]);
    expect(await main.innerText()).toMatch(/1–15 of 23/);
    const search = (await calls()).find((c) => c.path.endsWith('/search'))!;
    expect([search.query._schema, search.query._fields, search.range]).toEqual([
      'v1',
      'id,productId,author,rating,approved',
      'resources=0-15',
    ]);
    await main.locator('button', { hasText: 'Next' }).click();
    await until(page, () => /16–23 of 23/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText));
    expect(await main.locator('button', { hasText: 'Next' }).isDisabled()).toBe(true);
    await main.locator('input[data-fid="mdwhere"]').fill('approved=true');
    await main.locator('input[data-fid="mdwhere"]').press('Enter');
    await until(page, () => /1–12 of 12/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText));
    await main.locator('input[data-fid="mdwhere"]').fill('not a filter');
    await main.locator('button', { hasText: 'Search' }).click();
    await until(page, () =>
      /VTEX answered 400: Invalid filter/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText),
    );
    await main.locator('input[data-fid="mdwhere"]').fill('');
    await main.locator('button', { hasText: 'Search' }).click();
    await until(page, () => /1–15 of 23/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText));
  });

  await test.step('a document: the form, validation, a confirmed PATCH and the JSON view', async () => {
    await main.locator('.dt-grid tbody tr.dt-row', { hasText: 'doc-03' }).click();
    await page.waitForSelector('#pane .mddocform');
    expect(await main.locator('.mddrow').evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.field))).toEqual([
      'productId',
      'author',
      'rating',
      'approved',
      'origin',
    ]);
    expect([
      await field('productId').locator('input').inputValue(),
      await field('author').locator('input').inputValue(),
      await field('rating').locator('input').inputValue(),
      await field('approved').locator('.seg button.on').innerText(),
      await field('origin').locator('textarea').inputValue(),
    ]).toEqual(['102', 'mar', '3', 'True', '']);
    expect(await field('productId').innerText()).toMatch(/productId\s*required\s*string/);
    expect(await main.locator('.mdsys').innerText()).toMatch(/id doc-03[\s\S]*createdIn 2026-11-25T10:00:00Z/);
    expect((await writes()).length).toBe(0);
    await main.locator('button', { hasText: 'Save changes…' }).click();
    await until(page, () => /Nothing changed/.test(document.querySelector<HTMLElement>('#pane .mdcard')!.innerText));
    await field('rating').locator('input').fill('x');
    expect(await field('rating').locator('.mdferr').innerText()).toBe('A whole number goes here');
    await main.locator('button', { hasText: 'Save changes…' }).click();
    await until(page, () =>
      /Fix the fields marked in red first/.test(document.querySelector<HTMLElement>('#pane .mdcard')!.innerText),
    );
    expect(await page.locator('#over .dialog').count()).toBe(0);
    await field('rating').locator('input').fill('1');
    await field('author').locator('input').fill('');
    await main.locator('button', { hasText: 'Save changes…' }).click();
    await page.waitForSelector('#over .dialog');
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /PATCH \/api\/dataentities\/acme_reviews_review\/documents\/doc-03 on the account acme\. Only the fields you changed are sent: rating\. The fields you removed \(author\) stay as they are\./,
    );
    await page.locator('#over .dialog button', { hasText: 'Cancel' }).click();
    expect((await writes()).length, 'cancelling sends nothing').toBe(0);
    await main.locator('button', { hasText: 'Save changes…' }).click();
    await confirm('Save changes');
    await until(page, () => (window.__http || []).some((c) => c.method === 'PATCH'));
    expect((await writes()).map((c) => [c.method, c.path, c.body, c.query._schema])).toEqual([
      ['PATCH', '/api/dataentities/acme_reviews_review/documents/doc-03', '{"rating":1}', 'v1'],
    ]);
    await until(page, () => {
      const r = document.querySelector<HTMLInputElement>('#pane .mddrow[data-field="rating"] input'),
        a = document.querySelector<HTMLInputElement>('#pane .mddrow[data-field="author"] input');
      return r && a && r.value === '1' && a.value === 'mar';
    });
    await main.locator('button[aria-label="Send null for author"]').click();
    await until(
      page,
      () =>
        document.querySelector<HTMLInputElement>('#pane .mddrow[data-field="author"] input')!.placeholder === 'null',
    );
    await main.locator('.mddoc .seg button', { hasText: 'JSON' }).click();
    await until(page, () => {
      const a = document.querySelector<HTMLTextAreaElement>('#pane textarea[data-fid="mddoc"]');
      return a && /"id": "doc-03"/.test(a.value);
    });
    const doc = JSON.parse(await main.locator('textarea[data-fid="mddoc"]').inputValue());
    expect(
      [doc.createdIn, doc.rating, doc.author],
      'the JSON view shows every field, with what the form changed',
    ).toEqual(['2026-11-25T10:00:00Z', 1, null]);
    expect(await main.locator('.mddoc [role=status]').innerText()).toMatch(/^Valid JSON · \d+ fields$/);
    expect((await main.locator('.mddoc .mdcode .chl .tk').count()) > 3, 'the document is colored').toBeTruthy();
    await main.locator('textarea[data-fid="mddoc"]').fill('{\n  "rating": }');
    await until(page, () =>
      /^Line 2, column 13: A value goes here$/.test(
        document.querySelector('#pane .mddoc [role=status]')!.textContent as string,
      ),
    );
    await main.locator('.mddoc .seg button', { hasText: 'Form' }).click();
    await until(page, () =>
      /Fix the JSON before going back to the form\. Line 2, column 13/.test(
        document.querySelector<HTMLElement>('#pane .mddoc')!.innerText,
      ),
    );
    await main.locator('button', { hasText: 'Save changes…' }).click();
    await until(page, () =>
      /This is not valid JSON\. Line 2, column 13/.test(document.querySelector<HTMLElement>('#pane .mddoc')!.innerText),
    );
    expect(await page.locator('#over .dialog').count()).toBe(0);
    await main.locator('.mddoc button[aria-label="Close the document"]').click();
  });

  await test.step('a new document is created and deleted after confirming', async () => {
    await main.locator('button', { hasText: 'New document' }).click();
    await page.waitForSelector('#pane textarea[data-fid="mddoc"]');
    expect(
      JSON.parse(await main.locator('textarea[data-fid="mddoc"]').inputValue()),
      'the view you used last is the one that opens',
    ).toEqual({ productId: '', rating: 0, author: '', approved: false, origin: {} });
    await main.locator('.mddoc .seg button', { hasText: 'Form' }).click();
    await page.waitForSelector('#pane .mddocform');
    expect(
      await main.locator('button[aria-label="Send null for author"]').count(),
      'a new document offers null only for fields that allow it',
    ).toBe(0);
    await main.locator('button', { hasText: 'Create document…' }).click();
    await until(page, () =>
      /productId is required\./.test(document.querySelector<HTMLElement>('#pane .mddoc')!.innerText),
    );
    expect(await page.locator('#over .dialog').count()).toBe(0);
    await field('productId').locator('input').fill('900');
    await field('rating').locator('input').fill('4');
    await field('approved').locator('.seg button', { hasText: 'True' }).click();
    await field('origin').locator('textarea').fill('{"account": ');
    expect(await field('origin').locator('.mdferr').innerText()).toBe('This is not valid JSON');
    await field('origin').locator('textarea').fill('{"account": "a"}');
    expect(await field('origin').locator('.mdferr').innerText()).toBe('');
    await main.locator('button', { hasText: 'Create document…' }).click();
    await confirm('Create it');
    await until(page, () => (window.__http || []).some((c) => c.method === 'POST'));
    expect(
      (await calls('POST')).map((c) => [c.path, c.body]),
      'fields left empty in the form are not sent',
    ).toEqual([
      [
        '/api/dataentities/acme_reviews_review/documents',
        '{"productId":"900","rating":4,"approved":true,"origin":{"account":"a"}}',
      ],
    ]);
    await until(page, () => /of 24/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText));
    await until(page, () => {
      const h = document.querySelector('#pane .mdcard h3');
      return h && /new-24/.test(h.textContent as string);
    });
    await main.locator('.mdcard button', { hasText: 'Delete' }).click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /DELETE \/api\/dataentities\/acme_reviews_review\/documents\/new-24 on the account acme/,
    );
    await confirm('Delete it');
    await until(
      page,
      () =>
        /of 23/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText) &&
        !document.querySelector('#pane .mdcard'),
    );
  });

  const before = await test.step('schemas: the list and the visual editor', async () => {
    await main.locator('.mdtabs button', { hasText: 'Schemas' }).click();
    await page.waitForSelector('#pane .mdsrow');
    expect(await main.innerText()).toMatch(/2 of 60 schemas/);
    expect(await main.locator('.mdsrow').first().innerText()).toMatch(/v1\s*5 properties · 2 indexed · 2 triggers/);
    expect(await main.locator('.mdtable tbody tr').nth(0).locator('td').allInnerTexts()).toEqual([
      'productId',
      'string',
      'yes',
      'yes',
      'yes',
    ]);
    expect(await main.locator('.mdtable tbody').innerText()).toMatch(/origin\.account\s+string/);
    expect(await main.innerText()).toMatch(/v-cache false[\s\S]*allowGetAll false[\s\S]*publicRead productId, rating/);
    await main
      .locator('.mdsrow', { hasText: 'v0' })
      .locator('button', { hasText: /^Edit$/ })
      .click();
    await page.waitForSelector('#pane .mdeditor.visual');
    expect(await props()).toEqual(['productId']);
    await main.locator('button', { hasText: 'Add property' }).click();
    await page.waitForSelector('#pane .mdprow[data-prop="newField"]');
    await main.locator('.mdprow[data-prop="newField"] input[aria-label="Name of newField"]').fill('productId');
    await page.keyboard.press('Enter');
    await until(page, () =>
      /There is already a property called productId/.test(document.getElementById('toast-root')!.textContent as string),
    );
    expect(await props(), 'a name that is taken changes nothing').toEqual(['productId', 'newField']);
    await main.locator('.mdprow[data-prop="newField"] input[aria-label="Name of newField"]').fill('sku');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#pane .mdprow[data-prop="sku"]');
    const sku = main.locator('.mdprow[data-prop="sku"]');
    await sku.locator('select').selectOption('integer');
    await sku.locator('input[aria-label="Indexed: sku"]').check();
    await sku.locator('input[aria-label="Required: sku"]').check();
    await sku.locator('input[aria-label="Can be null: sku"]').check();
    await sku.locator('button[aria-label="More about sku"]').click();
    await main.locator('.mdpmore input[aria-label="Minimum of sku"]').fill('1');
    await main.locator('.mdpmore input[aria-label="Minimum of sku"]').press('Enter');
    await main.locator('.mdpmore input[aria-label="Allowed values of sku"]').fill('1, 2, 3');
    await main.locator('.mdpmore input[aria-label="Allowed values of sku"]').press('Enter');
    await main.locator('.mdprow[data-prop="productId"] input[aria-label="Default field: productId"]').check();
    await main.locator('input[data-fid="mdstitle"]').fill('review v0');
    await main.locator('input[data-fid="mdstitle"]').press('Enter');
    await main.locator('.mdtri[aria-label="Cache documents (v-cache)"] button', { hasText: /^No$/ }).click();
    await main.locator('input[aria-label="publicRead"]').fill('productId, sku');
    await main.locator('input[aria-label="publicRead"]').press('Enter');
    await main.locator('button', { hasText: 'Add property' }).click();
    await main.locator('.mdprow[data-prop="newField"] select').selectOption('object');
    await main.locator('button', { hasText: 'Add a property inside newField' }).click();
    await page.waitForSelector('#pane .mdprow[data-prop="newField.newField"]');
    await main.locator('.mdprow[data-prop="newField.newField"] input[aria-label="Indexed: newField.newField"]').check();
    await main.locator('.mdprow[data-prop="newField"] input[aria-label="Name of newField"]').fill('origin');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#pane .mdprow[data-prop="origin.newField"]');
    const sentWhileEditing = (await writes()).length;

    await main.locator('.mdeditor .seg button', { hasText: 'JSON' }).click();
    await page.waitForSelector('#pane .mdeditor.json textarea[data-fid="mdschemajson"]');
    const built = JSON.parse(await main.locator('textarea[data-fid="mdschemajson"]').inputValue());
    expect(built).toEqual({
      properties: {
        productId: { type: 'string' },
        sku: { type: ['integer', 'null'], minimum: 1, enum: [1, 2, 3] },
        origin: { type: 'object', properties: { newField: { type: 'string' } } },
      },
      'v-indexed': ['sku', 'origin.newField'],
      required: ['sku'],
      'v-default-fields': ['productId'],
      title: 'review v0',
      'v-cache': false,
      'v-security': { publicRead: ['productId', 'sku'] },
    });
    expect(await main.locator('.mdeditor [role=status]').innerText()).toMatch(/^Valid schema · 3 properties$/);
    expect((await main.locator('.mdcode .chl span').count()) > 10, 'the JSON is colored').toBeTruthy();
    expect(
      (await main.locator('.mdcode .cgut').innerText()).trim().split('\n').length,
      'one line number per line',
    ).toBe((await main.locator('textarea[data-fid="mdschemajson"]').inputValue()).split('\n').length);
    await main.locator('textarea[data-fid="mdschemajson"]').fill('{\n  "properties": {},\n}');
    await until(page, () =>
      /^Line 3, column 1: Remove the comma before }$/.test(
        document.querySelector('#pane .mdeditor [role=status]')!.textContent as string,
      ),
    );
    expect(
      await main
        .locator('.mdcode .mdbad')
        .evaluate((n) => [(n as HTMLElement).style.display, (n as HTMLElement).style.top].join('|')),
      'the line with the mistake is marked',
    ).toBe('|50px');
    expect(await main.locator('.mdeditor button', { hasText: 'Format' }).isDisabled()).toBe(true);
    await main.locator('.mdeditor button', { hasText: 'Go to line 3' }).click();
    expect(
      await main
        .locator('textarea[data-fid="mdschemajson"]')
        .evaluate((t) => [document.activeElement === t, (t as HTMLTextAreaElement).selectionStart]),
      'the button puts the cursor on the mistake',
    ).toEqual([true, 22]);
    expect((await main.locator('.mdcode .chl .tk').count()) >= 1, 'property names have their own color').toBeTruthy();
    await main.locator('.mdeditor .seg button', { hasText: 'Visual' }).click();
    await until(page, () =>
      /Fix the JSON before going back to the visual editor\. Line 3, column 1/.test(
        document.querySelector<HTMLElement>('#pane .mdeditor')!.innerText,
      ),
    );
    expect(await main.locator('.mdeditor.json').count()).toBe(1);
    await main.locator('button', { hasText: 'Save schema…' }).click();
    await until(page, () =>
      /This is not valid JSON\. Line 3, column 1: Remove the comma before }\./.test(
        document.querySelector<HTMLElement>('#pane .mdeditor')!.innerText,
      ),
    );
    expect(await page.locator('#over .dialog').count()).toBe(0);
    await main.locator('textarea[data-fid="mdschemajson"]').fill('{"title": "x"}');
    await until(page, () =>
      /A schema needs a "properties" object/.test(
        document.querySelector('#pane .mdeditor [role=status]')!.textContent as string,
      ),
    );
    await main
      .locator('textarea[data-fid="mdschemajson"]')
      .fill('{"properties":{"productId":{"type":"string"},"sku":{"type":"string"}},"v-indexed":["sku"]}');
    await main.locator('.mdeditor button', { hasText: 'Format' }).click();
    await until(
      page,
      () =>
        document.querySelector<HTMLTextAreaElement>('#pane textarea[data-fid="mdschemajson"]')!.value.split('\n')
          .length === 13,
    );
    expect((await writes()).length).toBe(sentWhileEditing);
    const count = (await writes()).length;
    await main.locator('button', { hasText: 'Save schema…' }).click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /PUT \/api\/dataentities\/acme_reviews_review\/schemas\/v0 on the account acme\. It has 2 properties, 1 indexed and 0 triggers\./,
    );
    await confirm('Save it');
    await until(page, () =>
      /v0\s*2 properties · 1 indexed · 0 triggers/.test(
        document.querySelector<HTMLElement>('#pane .mdmain')!.innerText,
      ),
    );
    expect((await writes()).length).toBe(count + 1);
    expect(JSON.parse(String((await writes()).pop()!.body))).toEqual({
      properties: { productId: { type: 'string' }, sku: { type: 'string' } },
      'v-indexed': ['sku'],
    });
    return count;
  });

  await test.step('schemas: editing v1 keeps its triggers, discarding sends nothing', async () => {
    await main
      .locator('.mdsrow', { hasText: 'v1' })
      .locator('button', { hasText: /^Edit$/ })
      .click();
    await page.waitForSelector('#pane .mdeditor.visual');
    expect(await props()).toEqual(['productId', 'author', 'rating', 'approved', 'origin', 'origin.account']);
    expect(
      await main.locator('.mdprow[data-prop="productId"] input[aria-label="Required: productId"]').isChecked(),
    ).toBe(true);
    expect(await main.locator('.mdprow[data-prop="approved"] input[aria-label="Indexed: approved"]').isChecked()).toBe(
      true,
    );
    expect(
      await main.locator('.mdprow[data-prop="author"] input[aria-label="Default field: author"]').isChecked(),
    ).toBe(true);
    expect(await main.locator('.mdeditor').innerText()).toMatch(
      /This schema has 2 triggers\. They are kept as they are/,
    );
    await main.locator('.mdeditor button[aria-label="Close the editor"]').click();
    await until(page, () => !document.querySelector('#pane .mdeditor'));
    await main
      .locator('.mdsrow', { hasText: 'v1' })
      .locator('button', { hasText: /^Edit$/ })
      .click();
    await main.locator('.mdprow[data-prop="author"] button[aria-label="Remove author"]').click();
    await until(page, () => !document.querySelector('#pane .mdprow[data-prop="author"]'));
    await main.locator('.mdeditor .seg button', { hasText: 'JSON' }).click();
    const cut = JSON.parse(await main.locator('textarea[data-fid="mdschemajson"]').inputValue());
    expect(
      [Object.keys(cut.properties), cut['v-default-fields'], cut['v-triggers'].length, cut['v-security']],
      'removing a property keeps the triggers and the rest of the schema',
    ).toEqual([
      ['productId', 'rating', 'approved', 'origin'],
      ['id', 'productId', 'rating', 'approved'],
      2,
      { allowGetAll: false, publicRead: ['productId', 'rating'] },
    ]);
    await main.locator('.mdeditor button[aria-label="Close the editor"]').click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(/Discard the changes to this schema\?/);
    await page.locator('#over .dialog button', { hasText: 'Cancel' }).click();
    expect(await main.locator('.mdeditor').count()).toBe(1);
    await main.locator('.mdeditor button[aria-label="Close the editor"]').click();
    await confirm('Discard them');
    await until(page, () => !document.querySelector('#pane .mdeditor'));
    expect((await writes()).length, 'discarding sends nothing').toBe(before + 1);
    await main.locator('button', { hasText: 'New schema' }).click();
    await main.locator('input[data-fid="mdschemaname"]').fill('v1');
    await main.locator('button', { hasText: 'Create schema…' }).click();
    await until(page, () =>
      /already has a schema called v1/.test(document.querySelector<HTMLElement>('#pane .mdeditor')!.innerText),
    );
    await main.locator('.mdeditor button[aria-label="Close the editor"]').click();
    await main.locator('.mdsrow', { hasText: 'v1' }).locator('.mdpick').click();
  });

  await test.step('triggers: edit, add, save with the rest of the schema, discard', async () => {
    await main.locator('.mdtabs button', { hasText: 'Triggers' }).click();
    await page.waitForSelector('#pane .mdtrow');
    expect(
      await main
        .locator('.mdtrow')
        .allInnerTexts()
        .then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim())),
    ).toEqual([
      'on notify-moderator email when approved=false → Email to moderator@acme.com Edit Remove',
      'off sync-erp http when approved=true → POST https://erp.acme.com/reviews Edit Remove',
    ]);
    expect(await main.locator('.mddirty').count()).toBe(0);
    await main.locator('.mdtrow', { hasText: 'sync-erp' }).locator('input[type=checkbox]').check();
    await page.waitForSelector('#pane .mddirty');
    await main.locator('.mdtrow', { hasText: 'notify-moderator' }).locator('button', { hasText: 'Edit' }).click();
    expect(await main.locator('input[data-fid="mdtto"]').inputValue()).toBe('moderator@acme.com');
    expect(await main.locator('input[data-fid="mdtretryn"]').inputValue()).toBe('3');
    await main.locator('input[data-fid="mdtcond"]').fill('approved=false AND rating<3');
    await main.locator('input[data-fid="mdtto"]').fill('moderator@acme.com, boss@acme.com');
    await main.locator('.mdcard button', { hasText: 'Apply' }).click();
    await until(page, () =>
      /when approved=false AND rating<3 → Email to moderator@acme\.com, boss@acme\.com/.test(
        document.querySelector<HTMLElement>('#pane .mdmain')!.innerText,
      ),
    );

    await main.locator('button', { hasText: 'New trigger' }).click();
    await main.locator('input[data-fid="mdtname"]').fill('bad name');
    await main.locator('.mdcard button', { hasText: 'Add trigger' }).click();
    await until(page, () => document.querySelectorAll('#pane .mderrs li').length === 2);
    expect(await main.locator('.mderrs li').allInnerTexts()).toEqual([
      'The name can only have letters, numbers, "-" and "_", without spaces',
      'The address must start with http:// or https://',
    ]);
    await main.locator('input[data-fid="mdtname"]').fill('copy-to-log');
    await main.locator('.mdcard .seg button', { hasText: 'Save a document' }).click();
    await main.locator('input[data-fid="mdtentity"]').fill('LG');
    await main.locator('textarea[data-fid="mdtjson"]').fill('{"reviewId":"{!id}"}');
    await main.locator('.mdcard .seg button', { hasText: 'JSON' }).click();
    const raw = JSON.parse(await main.locator('textarea[data-fid="mdtraw"]').inputValue());
    expect(raw).toEqual({
      name: 'copy-to-log',
      active: false,
      action: { type: 'save', dataEntity: 'LG', json: { reviewId: '{!id}' } },
      retry: { times: 3, delay: { addMinutes: 10 } },
    });
    await main.locator('textarea[data-fid="mdtraw"]').fill(JSON.stringify({ ...raw, active: true, weight: 30 }));
    await main.locator('.mdcard .seg button', { hasText: 'Form' }).click();
    expect(await main.locator('input[data-fid="mdtweight"]').inputValue()).toBe('30');
    await main.locator('.mdcard button', { hasText: 'Add trigger' }).click();
    await until(page, () => document.querySelectorAll('#pane .mdtrow').length === 3);
    const beforeSave = (await writes()).length;
    await main.locator('button', { hasText: 'Save triggers…' }).click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /PUT \/api\/dataentities\/acme_reviews_review\/schemas\/v1 on the account acme\. Triggers after saving: notify-moderator \(on\), sync-erp \(on\), copy-to-log \(on\)\./,
    );
    await confirm('Save it');
    await until(page, (n) => (window.__http || []).filter((c) => c.method !== 'GET').length === n + 1, beforeSave);
    const put = JSON.parse(String((await writes()).pop()!.body));
    expect(Object.keys(put), 'the rest of the schema is sent untouched').toEqual([
      '$schema',
      'title',
      'type',
      'properties',
      'required',
      'v-indexed',
      'v-default-fields',
      'v-cache',
      'v-security',
      'v-triggers',
    ]);
    expect(
      put['v-triggers'].map((t: { name: string; active: boolean; condition?: string; action: { type: string } }) => [
        t.name,
        t.active,
        t.condition,
        t.action.type,
      ]),
    ).toEqual([
      ['notify-moderator', true, 'approved=false AND rating<3', 'email'],
      ['sync-erp', true, 'approved=true', 'http'],
      ['copy-to-log', true, undefined, 'save'],
    ]);
    expect(put['v-triggers'][0].action.to).toEqual(['moderator@acme.com', 'boss@acme.com']);
    expect(put['v-triggers'][0].retry).toEqual({ times: 3, delay: { addMinutes: 5 } });
    expect(put['v-triggers'][2]).toEqual({
      name: 'copy-to-log',
      active: true,
      action: { type: 'save', dataEntity: 'LG', json: { reviewId: '{!id}' } },
      retry: { times: 3, delay: { addMinutes: 10 } },
      weight: 30,
    });
    await until(
      page,
      () => !document.querySelector('#pane .mddirty') && document.querySelectorAll('#pane .mdtrow').length === 3,
    );
    await main.locator('.mdtrow', { hasText: 'copy-to-log' }).locator('button', { hasText: 'Remove' }).click();
    await page.waitForSelector('#pane .mddirty');
    await main.locator('.mddirty button', { hasText: 'Discard' }).click();
    await until(
      page,
      () => document.querySelectorAll('#pane .mdtrow').length === 3 && !document.querySelector('#pane .mddirty'),
    );
  });

  await test.step('indices', async () => {
    await main.locator('.mdtabs button', { hasText: 'Indices' }).click();
    await until(page, () => /by-product/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText));
    await main.locator('input[data-fid="mdiname"]').fill('by-author');
    await main.locator('input[data-fid="mdifields"]').fill('author, productId');
    await main.locator('button', { hasText: 'Create index…' }).click();
    await confirm('Create it');
    await until(page, () => /by-author/.test(document.querySelector<HTMLElement>('#pane .mdmain .box')!.innerText));
    expect((await writes()).pop()).toEqual({
      method: 'PUT',
      path: '/api/dataentities/acme_reviews_review/indices',
      query: {},
      body: '{"name":"by-author","multiple":false,"fields":"author,productId"}',
      token: true,
      range: null,
      argv: (await writes()).pop()!.argv,
    });
    await main.locator('.wrow', { hasText: 'by-product' }).locator('button', { hasText: 'Delete' }).click();
    await confirm('Delete it');
    await until(page, () => !/by-product/.test(document.querySelector<HTMLElement>('#pane .mdmain .box')!.innerText));
    expect(
      (await calls()).every((c) => c.token && !/eyJ/.test(c.argv)),
      'every request carries the login, none on the command line',
    ).toBeTruthy();
  });

  await test.step('offline, then back', async () => {
    await page.evaluate(() => {
      window.__offline = true;
    });
    await page.locator('#pane .mdside button[aria-label="Read the entities again"]').click();
    await until(page, () =>
      /Could not resolve host/.test(document.querySelector<HTMLElement>('#pane .mdside')!.innerText),
    );
    await page.evaluate(() => {
      window.__offline = false;
    });
    await page.locator('#pane .mdside button', { hasText: 'Try again' }).click();
    await until(page, () => !document.querySelector('#pane .mdside .hint'));
  });

  const madeBefore = await test.step('a new entity with its first schema', async () => {
    await page.locator('#pane .mdside button[aria-label="New entity"]').click();
    await page.waitForSelector('#pane .mdeditor.visual');
    expect(await main.locator('.mdeditor').innerText()).toMatch(
      /New entity[\s\S]*an entity starts to exist when its first schema is saved/,
    );
    expect(await main.locator('input[data-fid="mdschemaname"]').inputValue()).toBe('v1');
    expect(await main.locator('.mdeditor [aria-label="Start from"] button').allInnerTexts()).toEqual([
      'Blank',
      'Contact form',
      'Product reviews',
    ]);
    const made = async () => (await writes()).length;
    const madeBefore = await made();
    await main.locator('button', { hasText: 'Create entity…' }).click();
    await until(page, () =>
      /Give the entity a name/.test(document.querySelector<HTMLElement>('#pane .mdeditor')!.innerText),
    );
    await main.locator('input[data-fid="mdentname"]').fill('cl');
    await main.locator('button', { hasText: 'Create entity…' }).click();
    await until(page, () =>
      /This account already has an entity called CL/.test(
        document.querySelector<HTMLElement>('#pane .mdeditor')!.innerText,
      ),
    );
    await main.locator('input[data-fid="mdentname"]').fill('store reviews');
    await main.locator('button', { hasText: 'Create entity…' }).click();
    await until(page, () =>
      /Start the name with a letter and use only letters, numbers and "_"/.test(
        document.querySelector<HTMLElement>('#pane .mdeditor')!.innerText,
      ),
    );
    expect(await page.locator('#over .dialog').count()).toBe(0);
    expect(await made(), 'a name that is not valid sends nothing').toBe(madeBefore);
    await main.locator('input[data-fid="mdentname"]').fill('store_reviews');
    await main.locator('.mdeditor [aria-label="Start from"] button', { hasText: 'Product reviews' }).click();
    await page.waitForSelector('#pane .mdprow[data-prop="rating"]');
    expect(await props()).toEqual(['productId', 'author', 'rating', 'title', 'text', 'approved']);
    await main.locator('.mdprow[data-prop="title"] button[aria-label="Remove title"]').click();
    await main.locator('button', { hasText: 'Add property' }).click();
    await main.locator('.mdprow[data-prop="newField"] input[aria-label="Name of newField"]').fill('verified');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#pane .mdprow[data-prop="verified"]');
    await main.locator('.mdprow[data-prop="verified"] select').selectOption('boolean');
    await main.locator('button', { hasText: 'Create entity…' }).click();
    await page.waitForSelector('#over .dialog');
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /Create the entity store_reviews[\s\S]*PUT \/api\/dataentities\/store_reviews\/schemas\/v1 on the account acme\. This creates the data entity store_reviews with its first schema v1: 6 properties, 3 indexed\. An entity cannot be renamed or removed from here afterwards\./,
    );
    expect(await page.locator('#over .dialog').innerText()).not.toMatch(/reindex/);
    await page.locator('#over .dialog button', { hasText: 'Cancel' }).click();
    expect(await made(), 'cancelling creates nothing').toBe(madeBefore);
    await main.locator('button', { hasText: 'Create entity…' }).click();
    await confirm('Create it');
    await until(page, () => {
      const on = document.querySelector('#pane .mdent.on');
      return (
        on &&
        /store_reviews/.test(on.textContent as string) &&
        /1 of 60 schemas/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText)
      );
    });
    const created = (await writes()).pop()!;
    expect([created.method, created.path]).toEqual(['PUT', '/api/dataentities/store_reviews/schemas/v1']);
    expect([
      Object.keys(JSON.parse(String(created.body)).properties),
      JSON.parse(String(created.body)).required,
      JSON.parse(String(created.body))['v-security'],
    ]).toEqual([
      ['productId', 'author', 'rating', 'text', 'approved', 'verified'],
      ['productId', 'rating', 'text'],
      { allowGetAll: false },
    ]);
    expect(await made()).toBe(madeBefore + 1);
    expect(await main.locator('.mdsrow').innerText()).toMatch(/v1\s*6 properties · 3 indexed · 0 triggers/);

    await main.locator('button', { hasText: 'New schema' }).click();
    await page.waitForSelector('#pane .mdeditor [aria-label="Start from"] button');
    expect(await main.locator('.mdeditor [aria-label="Start from"] button').allInnerTexts()).toEqual([
      'Blank',
      'Contact form',
      'Product reviews',
      'Copy of v1',
    ]);
    await main.locator('.mdeditor [aria-label="Start from"] button', { hasText: 'Copy of v1' }).click();
    await page.waitForSelector('#pane .mdprow[data-prop="verified"]');
    await main.locator('input[data-fid="mdschemaname"]').fill('v2');
    await main.locator('.mdprow[data-prop="verified"] input[aria-label="Indexed: verified"]').check();
    await main.locator('button', { hasText: 'Create schema…' }).click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /PUT \/api\/dataentities\/store_reviews\/schemas\/v2 on the account acme\. It has 6 properties, 4 indexed and 0 triggers\. The whole schema is sent again/,
    );
    await confirm('Save it');
    await until(page, () => /2 of 60 schemas/.test(document.querySelector<HTMLElement>('#pane .mdmain')!.innerText));
    return madeBefore;
  });

  await test.step('a new entity that is left asks before it is discarded', async () => {
    const made = async () => (await writes()).length;
    await page.locator('#pane .mdside button[aria-label="New entity"]').click();
    await page.waitForSelector('#pane input[data-fid="mdentname"]');
    await main.locator('input[data-fid="mdentname"]').fill('another_one');
    await page.locator('#pane .mdent', { hasText: 'Customer' }).click();
    expect(await page.locator('#over .dialog').innerText()).toMatch(
      /Discard the new entity\?[\s\S]*The entity another_one has not been created\./,
    );
    await confirm('Discard it');
    await until(page, () => {
      const on = document.querySelector('#pane .mdent.on');
      return on && /Customer/.test(on.textContent as string) && !document.querySelector('#pane .mdeditor');
    });
    await page.locator('#pane .mdside button[aria-label="New entity"]').click();
    await page.waitForSelector('#pane .mdeditor');
    await main.locator('.mdeditor button[aria-label="Close the editor"]').click();
    await until(page, () => !document.querySelector('#pane .mdeditor'));
    expect(await made(), 'only the two confirmed saves were sent').toBe(madeBefore + 2);
  });

  await test.step('a write confirmed for one account is dropped when the login changes', async () => {
    await page.locator('#pane .mdent', { hasText: 'acme_reviews_review' }).click();
    await main.locator('.mdtabs button', { hasText: 'Documents' }).click();
    await main.locator('.dt-grid tbody tr.dt-row', { hasText: 'doc-05' }).click();
    await page.waitForSelector('#pane .mddoc .seg');
    await main.locator('.mddoc .seg button', { hasText: 'JSON' }).click();
    await until(page, () => {
      const a = document.querySelector<HTMLTextAreaElement>('#pane textarea[data-fid="mddoc"]');
      return a && /"id": "doc-05"/.test(a.value);
    });
    const stale = JSON.parse(await main.locator('textarea[data-fid="mddoc"]').inputValue());
    await main.locator('textarea[data-fid="mddoc"]').fill(JSON.stringify({ ...stale, rating: 2 }, null, 2));
    await main.locator('button', { hasText: 'Save changes…' }).click();
    await page.waitForSelector('#over .dialog');
    const sentBefore = (await calls()).length;
    await page.evaluate(() => {
      const { curEnv, rt } = window.__lazyvtex;
      rt(curEnv()).session.account = 'storebeta';
    });
    await page.locator('#over .dialog button', { hasText: 'Save changes' }).click();
    await until(page, () =>
      /changed from acme to storebeta while you were confirming\. Nothing was sent\./.test(
        document.getElementById('toast-root')!.textContent as string,
      ),
    );
    await page.waitForTimeout(200);
    expect((await calls()).length, 'a write confirmed for one account is never sent with the login of another').toBe(
      sentBefore,
    );
    await page.evaluate(() => {
      const { curEnv, rt } = window.__lazyvtex;
      rt(curEnv()).session.account = 'acme';
    });
  });

  expect(errors).toEqual([]);
});

test('Master Data: a render while a property name has the focus keeps what was typed, and Enter renames', async ({
  app: page,
  errors,
}) => {
  const main = page.locator('#pane .mdmain');
  const props = () =>
    main.locator('.mdprow[data-prop]').evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.prop));
  const name = main.locator('input[aria-label="Name of productId"]');
  await page.locator('#tabs .tab[aria-label="Master Data"]').click();
  await page.locator('#pane .mdent', { hasText: 'acme_reviews_review' }).click();
  await main.locator('.mdtabs button', { hasText: 'Schemas' }).click();
  await page.waitForSelector('#pane .mdsrow');
  await main
    .locator('.mdsrow', { hasText: 'v0' })
    .locator('button', { hasText: /^Edit$/ })
    .click();
  await page.waitForSelector('#pane .mdeditor.visual');
  await name.fill('prod');
  const before = await name.elementHandle();
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        window.__lazyvtex.schedule();
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
  );
  expect(await before.evaluate((n) => n.isConnected), 'the render replaced the field').toBe(false);
  expect(await props(), 'a render does not rename the property').toEqual(['productId']);
  expect(
    await name.evaluate((n) => [(n as HTMLInputElement).value, document.activeElement === n]),
    'what was typed stays in the field, which keeps the focus',
  ).toEqual(['prod', true]);
  await page.keyboard.type('uct');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#pane .mdprow[data-prop="product"]');
  expect(await props()).toEqual(['product']);
  expect(errors).toEqual([]);
});
