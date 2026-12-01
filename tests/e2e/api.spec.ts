import type { Locator, Page } from '@playwright/test';
import { expect, initScript, test, type OpenApp } from './support/fixtures';
import { until } from './support/helpers';
import type { DesktopBridge } from './support/mock/types';

test.use({ viewport: { width: 1440, height: 900 }, consoleErrors: 'filtered' });

const param = (name: string, where: string, required: boolean, example: string, description = '') => ({
  name,
  in: where,
  required,
  description,
  schema: { type: 'string', example },
});
const ref = (name: string) => ({ $ref: '#/components/parameters/' + name });
const servers = [
  {
    url: 'https://{accountName}.{environment}.com.br',
    variables: {
      accountName: { default: 'apiexamples' },
      environment: { enum: ['vtexcommercestable'], default: 'vtexcommercestable' },
    },
  },
];
const common = [ref('dataEntityName'), ref('Content-Type'), ref('Accept')];
const MASTERDATA = {
  openapi: '3.0.0',
  info: { title: 'Master Data API - v2' },
  servers,
  paths: {
    '/api/dataentities/{dataEntityName}/search': {
      get: {
        tags: ['Search'],
        summary: 'Search documents',
        description:
          'Retrieves the documents of a data entity.\r\n\r\n## Permissions\r\n\r\nAny user needs the [License Manager resources](https://help.vtex.com/resources) or gets a `403`.\r\n\r\n| **Product** | **Resource** |\r\n| --- | --- |\r\n| Dynamic Storage | **Read only documents** |\r\n\r\n> ❗ Never share *your* keys, see [this](javascript:alert(1)).\r\n\r\n- one\r\n- two',
        parameters: [
          ...common,
          ref('REST-Range'),
          ref('_fields'),
          ref('_where'),
          param('VtexIdclientAutCookie', 'header', true, 'eyJhbGciOi'),
          param('X-VTEX-API-AppKey', 'header', true, '{{X-VTEX-API-AppKey}}'),
          param('X-VTEX-API-AppToken', 'header', true, '{{X-VTEX-API-AppToken}}'),
          param('Host', 'header', true, 'apiexamples.myvtex.com'),
          param('Cookie', 'header', true, 'Vtex_CHKO_Auth=example'),
        ],
      },
    },
    '/api/dataentities/{dataEntityName}/documents': {
      post: {
        tags: ['Documents'],
        summary: 'Create new document',
        description: 'Creates a document.',
        parameters: common,
        requestBody: { required: true, content: { 'application/json': { example: { productId: '100', rating: 5 } } } },
      },
    },
    '/api/dataentities/{dataEntityName}/documents/{id}': {
      get: { tags: ['Documents'], summary: 'Get document', parameters: [...common, ref('id')] },
      delete: { tags: ['Documents'], summary: 'Delete document', deprecated: true, parameters: [...common, ref('id')] },
    },
  },
  components: {
    parameters: {
      dataEntityName: param('dataEntityName', 'path', true, 'Newsletter', 'Name of the data entity.'),
      id: param('id', 'path', true, 'b818cbda', 'ID of the document.'),
      'Content-Type': param('Content-Type', 'header', true, 'application/json'),
      Accept: param('Accept', 'header', true, 'application/json'),
      'REST-Range': param('REST-Range', 'header', true, 'resources=0-10', 'Range of documents to return.'),
      _fields: param('_fields', 'query', false, 'email,firstName,document', 'Fields to return.'),
      _where: param('_where', 'query', false, 'firstName is not null', 'Condition the documents must meet.'),
    },
  },
};
const CATALOG = {
  openapi: '3.0.0',
  info: { title: 'Catalog API' },
  servers,
  paths: {
    '/api/catalog/pvt/product/{productId}': {
      get: { tags: ['Product'], summary: 'Get product by ID', parameters: [param('productId', 'path', true, '1')] },
    },
  },
};
const file = (name: string, size: number) => ({
  name,
  size,
  type: 'file',
  download_url: 'https://raw.githubusercontent.com/vtex/openapi-schemas/master/' + encodeURIComponent(name),
});
const INDEX = [
  { name: '.github', size: 0, type: 'dir' },
  file('README.md', 18910),
  file('VTEX - Catalog API.json', 1470021),
  file('VTEX - Master Data API - v2.json', 150828),
  file('VTEX - Orders API.json', 1516036),
  file('config.json', 15869),
  file('package.json', 1104),
  { name: 'docs', size: 0, type: 'dir' },
];
const VTEX = 'acme.vtexcommercestable.com.br',
  BASE = 'https://' + VTEX,
  CACHE = '/Users/daniel/.lazyvtex/openapi/';

interface Fixture {
  INDEX: typeof INDEX;
  MASTERDATA: typeof MASTERDATA;
  CATALOG: typeof CATALOG;
  seed: Record<string, string> | null;
}

const openApi = async (openApp: OpenApp, seed?: Record<string, string>, ready = '#pane .apic') => {
  const page = await openApp({
    before: [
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
    after: [
      initScript(
        (fx: Fixture) => {
          window.__httpRoutes = [
            (req, out) => {
              if (req.host === 'acme.vtexcommercestable.com.br' && req.path === '/api/big')
                return out(200, 'line of text\n'.repeat(40000), { 'content-type': 'text/plain' });
              if (req.host === 'api.github.com')
                return req.path === '/repos/vtex/openapi-schemas/contents/'
                  ? out(200, fx.INDEX)
                  : out(404, { message: 'Not Found' });
              if (req.host === 'raw.githubusercontent.com') {
                const name = req.path.replace('/vtex/openapi-schemas/master/', '');
                return name === 'VTEX - Master Data API - v2.json'
                  ? out(200, fx.MASTERDATA)
                  : name === 'VTEX - Catalog API.json'
                    ? out(200, fx.CATALOG)
                    : out(404, '404: Not Found');
              }
              return undefined;
            },
          ];
          if (fx.seed)
            window.claude.use('desktop').then((d) => {
              for (const [path, text] of Object.entries(fx.seed as Record<string, string>))
                (d as DesktopBridge).fs.writeFile(path, text);
            });
        },
        { INDEX, MASTERDATA, CATALOG, seed: seed || null },
      ),
    ],
  });
  await page.locator('#tabs .tab[aria-label="API"]').click();
  await page.waitForSelector(ready);
  return page;
};

const settle = (p: Page) => p.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 40))));
const tap = async (target: Locator) => {
  await target.click();
  await settle(target.page());
};
const put = async (target: Locator, text: string) => {
  await target.fill(text);
  await settle(target.page());
};

test('the API client: collections from OpenAPI, requests, the login only on VTEX hosts, confirmed writes, history', async ({
  openApp,
  errors,
}) => {
  const page = await openApi(openApp);
  const http = (host?: string) =>
    page.evaluate(
      (h) =>
        (window.__http || [])
          .filter((r) => !h || r.host === h)
          .map((r) => ({
            method: r.method,
            host: r.host,
            path: r.path,
            query: r.query,
            headers: r.headers,
            body: r.body,
          })),
      host || null,
    );
  const url = page.locator('input[data-fid="api-url"]'),
    method = page.locator('select[data-fid="api-method"]'),
    send = page.locator('.apiurl button.primary');
  const row = (name: string) => page.locator('.apirow[data-name="' + name + '"]');
  const reqTab = (label: string) => tap(page.locator('.apitabs button', { hasText: label }));
  const status = (code: number) =>
    until(
      page,
      (c) => {
        const n = document.querySelector('.apires .apistatus');
        return n && (n.textContent as string).startsWith(c);
      },
      String(code),
    );

  await test.step('collections', async () => {
    await page.waitForSelector('.apiop');
    expect(
      await page.locator('.apicoll .grow').allInnerTexts(),
      'one collection per API document, Master Data v2 first',
    ).toEqual(['Master Data API - v2', 'Catalog API', 'Orders API']);
    expect(
      await page.locator('.apicoll').first().getAttribute('aria-expanded'),
      'Master Data v2 is open from the start',
    ).toBe('true');
    expect(await page.locator('.apiop .grow').allInnerTexts()).toEqual([
      'Search documents',
      'Create new document',
      'Get document',
      'Delete document',
    ]);
    expect(
      await page
        .locator('.apitagname')
        .allInnerTexts()
        .then((l) => l.map((t) => t.toLowerCase())),
      'requests are grouped by their first tag',
    ).toEqual(['search', 'documents']);
    const github = (await http()).filter((r) => /github/.test(r.host));
    expect(
      github.map((r) => r.host + r.path),
      'only the list and the opened document are downloaded',
    ).toEqual([
      'api.github.com/repos/vtex/openapi-schemas/contents/',
      'raw.githubusercontent.com/vtex/openapi-schemas/master/VTEX - Master Data API - v2.json',
    ]);
    expect(
      github.every((r) => !r.headers.vtexidclientautcookie && r.headers['user-agent'] === 'lazyvtex'),
      'GitHub never gets the VTEX token',
    ).toBeTruthy();
    expect(
      await page.evaluate(
        (dir) =>
          Promise.all([
            window.__lazyvtex.desktop.fs.exists(dir + 'index.json'),
            window.__lazyvtex.desktop.fs.exists(dir + 'VTEX - Master Data API - v2.json'),
            window.__lazyvtex.desktop.fs.exists(dir + 'VTEX - Catalog API.json'),
          ]),
        CACHE,
      ),
    ).toEqual([true, true, false]);
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const wide = { side: await box('.apiside'), req: await box('.apireq'), res: await box('.apires') };
    expect(
      wide.side.x + wide.side.width <= wide.req.x && wide.req.y + wide.req.height <= wide.res.y,
      'collections on the left, the builder over the response',
    ).toBeTruthy();
  });

  await test.step('a request from the document: parameters, headers and docs', async () => {
    await tap(page.locator('.apiop', { hasText: 'Search documents' }));
    expect(await method.inputValue()).toBe('GET');
    expect(await url.inputValue()).toBe(BASE + '/api/dataentities/{dataEntityName}/search');
    expect(
      await page
        .locator('.apirow[data-name]')
        .evaluateAll((l) =>
          l.map((n) => [
            (n as HTMLElement).dataset.kind,
            (n as HTMLElement).dataset.name,
            n.querySelector<HTMLInputElement>('input.v')!.value,
            n.querySelector('input[type=checkbox]')
              ? n.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked
              : true,
            !!n.querySelector('.req'),
          ]),
        ),
      'path and query parameters come with their examples, optional ones switched off',
    ).toEqual([
      ['path', 'dataEntityName', 'Newsletter', true, true],
      ['query', '_fields', 'email,firstName,document', false, false],
      ['query', '_where', 'firstName is not null', false, false],
    ]);
    expect(await row('dataEntityName').getAttribute('title')).toBe('Name of the data entity.');
    await reqTab('Headers');
    expect(
      await page
        .locator('.apirow[data-name]')
        .evaluateAll((l) =>
          l.map((n) => [
            (n as HTMLElement).dataset.name,
            n.querySelector<HTMLInputElement>('input.v')!.value,
            n.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked,
          ]),
        ),
      'the login, API key and Host headers of the document are not rows, and an example cookie starts switched off',
    ).toEqual([
      ['Content-Type', 'application/json', true],
      ['Accept', 'application/json', true],
      ['REST-Range', 'resources=0-10', true],
      ['Cookie', 'Vtex_CHKO_Auth=example', false],
    ]);
    expect(await page.locator('.apiauto').innerText()).toMatch(/VtexIdclientAutCookie:\s*\(this environment's login\)/);
    expect(await page.locator('.apiauto input').count(), 'the login line cannot be edited').toBe(0);
    await reqTab('Docs');
    expect(await page.locator('.apidocs').innerText()).toMatch(
      /Search documents[\s\S]*Retrieves the documents of a data entity\.[\s\S]*_where[\s\S]*Condition the documents must meet\./,
    );
    const docs = page.locator('.apidocs .apimd').first();
    expect(await docs.innerText(), 'no raw Markdown is left on screen').not.toMatch(/\*\*|##|\| ---|\]\(|`/);
    expect(
      await docs.evaluate((n) => ({
        h: n.querySelector('h4.h2')!.textContent,
        th: [...n.querySelectorAll('th')].map((x) => x.textContent),
        td: [...n.querySelectorAll('td')].map((x) => x.textContent),
        bold: n.querySelector('td b')!.textContent,
        code: n.querySelector('p code')!.textContent,
        li: [...n.querySelectorAll('ul li')].map((x) => x.textContent),
        quote: n.querySelector('blockquote')!.className + '|' + n.querySelector('blockquote')!.textContent,
        links: [...n.querySelectorAll('a')].map((a) => a.textContent + ' ' + a.getAttribute('href')),
      })),
    ).toEqual({
      h: 'Permissions',
      th: ['Product', 'Resource'],
      td: ['Dynamic Storage', 'Read only documents'],
      bold: 'Read only documents',
      code: '403',
      li: ['one', 'two'],
      quote: 'danger|Never share your keys, see this).',
      links: ['License Manager resources https://help.vtex.com/resources'],
    });
    await tap(docs.locator('a'));
    expect(
      await page.evaluate(() => location.protocol),
      'a link in the documentation never navigates the app away',
    ).toBe('file:');
  });

  const token = await test.step('sending a GET with the login of the environment', async () => {
    await reqTab('Query');
    await put(row('dataEntityName').locator('input.v'), '');
    const before = (await http()).length;
    await tap(send);
    await page.waitForSelector('.apinotice');
    expect(await page.locator('.apinotice').innerText()).toMatch(/dataEntityName/);
    expect((await http()).length, 'nothing is sent while a path variable is empty').toBe(before);

    await put(row('dataEntityName').locator('input.v'), 'acme_reviews_review');
    expect(await page.locator('.apiprev code').innerText()).toMatch(
      /\/api\/dataentities\/acme_reviews_review\/search$/,
    );
    await tap(send);
    await status(200);
    expect(await page.locator('.apinotice').count()).toBe(0);
    expect(await page.locator('.apires .apistatus').getAttribute('class')).toMatch(/green/);
    expect(await page.locator('.apires .apimeta').innerText()).toMatch(/42 ms[\s\S]*\d+(\.\d+)? (B|KB)/);
    expect(await page.locator('.apiout').innerText(), 'JSON answers are shown indented').toMatch(
      /^\[\n  \{\n    "id": "doc-01",\n    "productId": "100",/,
    );
    const last = (await http(VTEX)).pop()!;
    expect([
      last.method,
      last.path,
      last.query,
      last.headers['rest-range'],
      last.headers.accept,
      last.headers.cookie,
      last.headers.host,
      last.body,
    ]).toEqual([
      'GET',
      '/api/dataentities/acme_reviews_review/search',
      {},
      'resources=0-10',
      'application/json',
      undefined,
      undefined,
      null,
    ]);
    expect(last.headers.vtexidclientautcookie, 'the VTEX host gets the login of the environment').toBeTruthy();
    const token = last.headers.vtexidclientautcookie;
    await tap(page.locator('.apires .seg button', { hasText: 'Headers' }));
    expect(await page.locator('.apiout').innerText()).toMatch(/rest-content-range\s+resources 0-10\/23/);
    await tap(page.locator('.apires .seg button', { hasText: 'Body' }));

    await put(row('_where').locator('input.v'), 'rating=5');
    await until(
      page,
      () => document.querySelector<HTMLInputElement>('.apirow[data-name="_where"] input[type=checkbox]')!.checked,
    );
    await row('_fields').locator('input[type=checkbox]').check();
    await settle(page);
    await put(row('_fields').locator('input.v'), 'id,rating');
    await tap(send);
    await until(
      page,
      (n) => (window.__http || []).filter((r) => r.host === 'acme.vtexcommercestable.com.br').length === n,
      2,
    );
    await status(200);
    expect((await http(VTEX)).pop()!.query).toEqual({ _fields: 'id,rating', _where: 'rating=5' });
    await until(
      page,
      () =>
        /"rating": 5/.test(document.querySelector('.apiout')!.textContent as string) &&
        !/"author"/.test(document.querySelector('.apiout')!.textContent as string),
    );
    await tap(page.locator('.apires button', { hasText: 'Copy body' }));
    expect(
      JSON.parse(await page.evaluate(() => window.__clip![window.__clip!.length - 1])).map(
        (d: { rating: number }) => d.rating,
      ),
    ).toEqual([5, 5, 5, 5]);
    return token;
  });

  await test.step('a POST waits for the confirmation, and Copy as cURL has no token', async () => {
    await tap(page.locator('.apiop', { hasText: 'Create new document' }));
    expect(await method.inputValue()).toBe('POST');
    await reqTab('Body');
    expect(await page.locator('textarea[data-fid="api-body"]').inputValue()).toBe(
      JSON.stringify({ productId: '100', rating: 5 }, null, 2),
    );
    await put(page.locator('textarea[data-fid="api-body"]'), '{"productId":"777","rating":4}');
    await reqTab('Query');
    await put(row('dataEntityName').locator('input.v'), 'acme_reviews_review');
    await tap(send);
    await page.waitForSelector('#over .dialog');
    const dialog = await page.locator('#over .dialog').innerText();
    expect(dialog).toMatch(/POST \/api\/dataentities\/acme_reviews_review\/documents\?/);
    expect(
      dialog.includes(BASE + '/api/dataentities/acme_reviews_review/documents') &&
        /\bacme\b/.test(dialog) &&
        /Create new document/.test(dialog),
      'the confirmation says what, where and in which account',
    ).toBeTruthy();
    expect((await http(VTEX)).filter((r) => r.method === 'POST').length, 'a POST waits for the confirmation').toBe(0);
    await tap(page.locator('#over .dialog button', { hasText: 'Cancel' }));
    await page.waitForTimeout(150);
    expect((await http(VTEX)).filter((r) => r.method === 'POST').length, 'cancelling sends nothing').toBe(0);
    await tap(send);
    await tap(page.locator('#over .dialog button', { hasText: 'Send it' }));
    await status(201);
    const posts = (await http(VTEX)).filter((r) => r.method === 'POST');
    expect(posts.length).toBe(1);
    expect([
      posts[0].path,
      JSON.parse(String(posts[0].body)),
      posts[0].headers['content-type'],
      posts[0].headers.vtexidclientautcookie,
    ]).toEqual([
      '/api/dataentities/acme_reviews_review/documents',
      { productId: '777', rating: 4 },
      'application/json',
      token,
    ]);
    expect(await page.locator('.apiout').innerText()).toMatch(/"DocumentId": "new-24"/);

    await tap(page.locator('.apires button', { hasText: 'Copy as cURL' }));
    const curl = await page.evaluate(() => window.__clip![window.__clip!.length - 1]);
    expect(
      curl.startsWith("curl -X POST '" + BASE + "/api/dataentities/acme_reviews_review/documents'"),
      curl,
    ).toBeTruthy();
    expect(
      curl.includes('-H "VtexIdclientAutCookie: $VTEX_TOKEN"') &&
        curl.includes('--data-raw \'{"productId":"777","rating":4}\''),
      curl,
    ).toBeTruthy();
    expect(
      !curl.includes(token) && !/x\.[A-Za-z0-9_-]{8,}\.y/.test(curl),
      'the cURL text never carries the token',
    ).toBeTruthy();
  });

  await test.step('a new request by hand, and another host never gets the token', async () => {
    await tap(page.locator('.apiside button', { hasText: 'New request' }));
    expect(await method.inputValue()).toBe('GET');
    expect(await url.inputValue()).toBe(BASE + '/api/');
    expect(await page.locator('.apirow[data-name]').count()).toBe(0);
    expect(await page.locator('.apires .apistatus').count()).toBe(0);
    await put(url, BASE + '/api/dataentities/acme_reviews_review/documents/{id}');
    await page.waitForSelector('.apirow[data-kind="path"][data-name="id"]');
    await tap(send);
    expect(await page.locator('.apinotice').innerText()).toMatch(/\bid\b/);
    await put(row('id').locator('input.v'), 'doc-02');
    await tap(page.locator('.apitab button', { hasText: 'Add parameter' }));
    await put(page.locator('.apirow[data-kind="query"] input.k'), '_fields');
    await put(page.locator('.apirow[data-kind="query"] input.v'), 'id');
    await reqTab('Headers');
    await tap(page.locator('.apitab button', { hasText: 'Add header' }));
    await put(page.locator('.apirow[data-kind="header"] input.k'), 'X-Test');
    await put(page.locator('.apirow[data-kind="header"] input.v'), 'one');
    await tap(send);
    await status(200);
    const last = (await http(VTEX)).pop()!;
    expect([last.method, last.path, last.query, last.headers['x-test'], !!last.headers.vtexidclientautcookie]).toEqual([
      'GET',
      '/api/dataentities/acme_reviews_review/documents/doc-02',
      { _fields: 'id' },
      'one',
      true,
    ]);
    expect(await page.locator('.apiout').innerText()).toMatch(/"id": "doc-02"/);

    await put(url, 'https://example.com/hello');
    await until(page, () => /not sent/.test(document.querySelector('.apiauto')!.textContent as string));
    await tap(send);
    await status(404);
    expect(await page.locator('.apires .apistatus').getAttribute('class')).toMatch(/amber/);
    const other = (await http('example.com')).pop();
    expect(other && !other.headers.vtexidclientautcookie, 'another host never gets the VTEX token').toBeTruthy();
  });

  await test.step('history', async () => {
    await tap(page.locator('.apiside .seg button', { hasText: 'History' }));
    await page.waitForSelector('.apihist');
    expect(
      await page
        .locator('.apihist')
        .evaluateAll((l) =>
          l.map((n) => n.querySelector('.apim')!.textContent + ' ' + n.querySelector('.st')!.textContent),
        ),
      'every request that was sent is listed, newest first',
    ).toEqual(['GET 404', 'GET 200', 'POST 201', 'GET 200', 'GET 200']);
    expect(await page.locator('.apihist').nth(2).innerText()).toMatch(
      /\/api\/dataentities\/acme_reviews_review\/documents[\s\S]*42 ms/,
    );
    await tap(page.locator('.apihist').nth(2));
    expect(await method.inputValue()).toBe('POST');
    expect(await url.inputValue()).toBe(BASE + '/api/dataentities/{dataEntityName}/documents');
    await reqTab('Query');
    expect(await row('dataEntityName').locator('input.v').inputValue()).toBe('acme_reviews_review');
    await reqTab('Body');
    expect(await page.locator('textarea[data-fid="api-body"]').inputValue()).toBe('{"productId":"777","rating":4}');
    expect(
      await page.evaluate((t) => {
        const { S } = window.__lazyvtex;
        return JSON.stringify(S.rt[S.config.selected as string].api.history).includes(t);
      }, token),
      'the history holds no token',
    ).toBe(false);
  });

  await test.step('filtering collections and loading another document', async () => {
    await tap(page.locator('.apiside .seg button', { hasText: 'Collections' }));
    const filter = page.locator('input[data-fid="api-filter"]');
    await put(filter, 'delete doc');
    await until(page, () => document.querySelectorAll('.apiop').length === 1);
    expect([
      await page.locator('.apicoll .grow').allInnerTexts(),
      await page.locator('.apiop .grow').allInnerTexts(),
    ]).toEqual([['Master Data API - v2'], ['Delete document']]);
    await put(filter, '/search get');
    await until(
      page,
      () =>
        document.querySelectorAll('.apiop').length === 1 &&
        /Search documents/.test(document.querySelector('.apiop')!.textContent as string),
    );
    await put(filter, 'catalog');
    await until(page, () => document.querySelectorAll('.apicoll').length === 1);
    expect(await page.locator('.apicoll .grow').allInnerTexts()).toEqual(['Catalog API']);
    await tap(page.locator('.apicoll', { hasText: 'Catalog API' }));
    await page.waitForSelector('.apiop >> text=Get product by ID');
    await put(filter, '');
    expect((await http('raw.githubusercontent.com')).pop()!.path).toBe(
      '/vtex/openapi-schemas/master/VTEX - Catalog API.json',
    );
    expect(
      await page.evaluate((dir) => window.__lazyvtex.desktop.fs.exists(dir + 'VTEX - Catalog API.json'), CACHE),
    ).toBe(true);
    await tap(page.locator('.apiop', { hasText: 'Get product by ID' }));
    expect(await url.inputValue()).toBe(BASE + '/api/catalog/pvt/product/{productId}');
    await tap(page.locator('.apicoll', { hasText: 'Orders API' }));
    await page.waitForSelector('.apiside .hint.red');
    expect(await page.locator('.apiside .hint.red').innerText()).toMatch(/Orders API|404/);
  });

  await test.step('a write confirmed for one account is dropped when the login changes', async () => {
    const mine = await page.evaluate(() => {
      const { curEnv, rt } = window.__lazyvtex;
      return rt(curEnv()).session.account as string;
    });
    await tap(page.locator('.apiside button', { hasText: 'New request' }));
    await method.selectOption('DELETE');
    await put(url, 'https://' + mine + '.vtexcommercestable.com.br/api/dataentities/CL/documents/[1-3]');
    await tap(send);
    await page.waitForSelector('#over .dialog');
    expect(
      (await page.locator('#over .dialog').innerText()).includes('/api/dataentities/CL/documents/[1-3]'),
      'the confirmation shows the address exactly as it will be requested',
    ).toBeTruthy();
    const sentSoFar = await page.evaluate(() => (window.__http || []).length);
    await page.evaluate(() => {
      const { curEnv, rt } = window.__lazyvtex;
      rt(curEnv()).session.account = 'someoneelse';
    });
    await tap(page.locator('#over .dialog button', { hasText: 'Send it' }));
    await until(page, () =>
      /while you were confirming\. Nothing was sent\./.test(
        document.getElementById('toast-root')!.textContent as string,
      ),
    );
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(() => (window.__http || []).length),
      'a request confirmed for one account is never sent with the login of another',
    ).toBe(sentSoFar);
    await page.evaluate((acc) => {
      const { curEnv, rt } = window.__lazyvtex;
      rt(curEnv()).session.account = acc;
    }, mine);
  });

  await test.step('a request prepared for one account is cleared when the account changes', async () => {
    await page.evaluate(() => {
      const { S, rt, schedule } = window.__lazyvtex;
      const env = S.config.envs[0];
      rt(env).session = { ...rt(env).session, account: 'storebeta' };
      schedule();
    });
    await until(
      page,
      () =>
        document.querySelector<HTMLInputElement>('input[data-fid="api-url"]')!.value ===
        'https://storebeta.vtexcommercestable.com.br/api/',
    );
    expect(
      await page.locator('.apirow[data-name]').count(),
      'a request prepared for one account does not stay ready to be sent once the environment is in another',
    ).toBe(0);
  });

  await test.step('a narrow window stacks the collections over the request', async () => {
    await page.setViewportSize({ width: 640, height: 900 });
    await until(page, () => {
      const s = document.querySelector('.apiside')!.getBoundingClientRect(),
        m = document.querySelector('.apimain')!.getBoundingClientRect();
      return s.bottom <= m.top + 1;
    });
  });

  expect(errors).toEqual([]);
});

test('the API client: a cached list needs no download, a refresh downloads again, large and failed answers', async ({
  openApp,
  errors,
}) => {
  const cached = await openApi(openApp, {
    [CACHE + 'index.json']: JSON.stringify([
      file('VTEX - Master Data API - v2.json', 150828),
      file('VTEX - Catalog API.json', 1470021),
    ]),
    [CACHE + 'VTEX - Master Data API - v2.json']: JSON.stringify(MASTERDATA),
  });
  await cached.waitForSelector('.apiop');
  expect(await cached.locator('.apicoll .grow').allInnerTexts()).toEqual(['Master Data API - v2', 'Catalog API']);
  expect(
    await cached.evaluate(() => (window.__http || []).filter((r) => /github/.test(r.host)).length),
    'a cached list and document need no download',
  ).toBe(0);
  await tap(cached.locator('button[aria-label="Download the list of APIs again"]'));
  await cached.waitForFunction(
    () =>
      document.querySelectorAll('.apicoll').length === 3 &&
      (window.__http || []).filter((r) => /github/.test(r.host)).length === 2,
    null,
    { timeout: 8000 },
  );
  expect(
    await cached.evaluate(() => (window.__http || []).filter((r) => /github/.test(r.host)).map((r) => r.host)),
    'refreshing downloads the list and the loaded documents again',
  ).toEqual(['api.github.com', 'raw.githubusercontent.com']);
  await tap(cached.locator('.apiside button', { hasText: 'New request' }));
  await put(cached.locator('input[data-fid="api-url"]'), 'https://acme.vtexcommercestable.com.br/api/big');
  await tap(cached.locator('.apiurl button.primary'));
  await cached.waitForSelector('.apires .apistatus.green');
  expect(
    await cached.evaluate(() => (document.querySelector('.apiout')!.textContent as string).length),
    'a large answer is cut in the page',
  ).toBe(400000);
  expect(await cached.locator('.apires .apierr').innerText()).toMatch(
    /Showing the first .* of .*Copy body still copies all of it/,
  );
  await tap(cached.locator('.apires button', { hasText: 'Copy body' }));
  expect(await cached.evaluate(() => window.__clip![window.__clip!.length - 1].length), 'and copied whole').toBe(
    520000,
  );
  await cached.evaluate(() => {
    window.__offline = true;
  });
  await tap(cached.locator('.apiop', { hasText: 'Get document' }));
  await tap(cached.locator('.apiurl button.primary'));
  await cached.waitForFunction(
    () => {
      const n = document.querySelector('.apires .apistatus');
      return n && /red/.test(n.className);
    },
    null,
    { timeout: 8000 },
  );
  expect(await cached.locator('.apires').innerText()).toMatch(/Could not resolve host/);
  expect(errors).toEqual([]);
});

test('the API client: New request puts the caret in the URL every time, and a request is written from scratch', async ({
  openApp,
  errors,
}) => {
  const page = await openApi(openApp);
  const url = page.locator('input[data-fid="api-url"]'),
    method = page.locator('select[data-fid="api-method"]'),
    send = page.locator('.apiurl button.primary'),
    fresh = page.locator('.apiside button', { hasText: 'New request' });
  const caret = () =>
    page.evaluate(() => {
      const n = document.querySelector<HTMLInputElement>('input[data-fid="api-url"]')!;
      return {
        focused: document.activeElement === n,
        start: n.selectionStart,
        end: n.selectionEnd,
        length: n.value.length,
      };
    });
  const posts = () =>
    page.evaluate(() =>
      (window.__http || [])
        .filter((r) => r.method === 'POST')
        .map((r) => ({ path: r.path, query: r.query, headers: r.headers, body: r.body })),
    );

  await test.step('a click on a blank request still answers: the caret goes after the base of the URL', async () => {
    expect(await url.inputValue()).toBe(BASE + '/api/');
    await tap(fresh);
    expect(await caret()).toEqual({
      focused: true,
      start: (BASE + '/api/').length,
      end: (BASE + '/api/').length,
      length: (BASE + '/api/').length,
    });
    await tap(method);
    await tap(fresh);
    expect((await caret()).focused, 'every click, not only the first').toBe(true);
  });

  await test.step('the user types the rest of the address with the keyboard right after the click', async () => {
    await page.keyboard.type('dataentities/acme_reviews_review/documents');
    await settle(page);
    expect(await url.inputValue()).toBe(BASE + '/api/dataentities/acme_reviews_review/documents');
    expect((await caret()).focused, 'typing does not lose the focus').toBe(true);
  });

  await test.step('method, query parameter, header and body, then send', async () => {
    await method.selectOption('POST');
    await tap(page.locator('.apitab button', { hasText: 'Add parameter' }));
    await put(page.locator('.apirow[data-kind="query"] input.k'), '_schema');
    await put(page.locator('.apirow[data-kind="query"] input.v'), 'v1');
    await tap(page.locator('.apitabs button', { hasText: 'Headers' }));
    await tap(page.locator('.apitab button', { hasText: 'Add header' }));
    await put(page.locator('.apirow[data-kind="header"] input.k'), 'X-Scratch');
    await put(page.locator('.apirow[data-kind="header"] input.v'), 'yes');
    await tap(page.locator('.apitabs button', { hasText: 'Body' }));
    await put(page.locator('textarea[data-fid="api-body"]'), '{"productId":"1","rating":3}');
    await tap(send);
    expect(await posts(), 'a POST waits for the confirmation').toEqual([]);
    await tap(page.locator('#over .dialog button', { hasText: 'Send it' }));
    await page.waitForSelector('.apires .apistatus');
    const got = await posts();
    expect(got.length).toBe(1);
    expect([got[0].path, got[0].query, got[0].headers['x-scratch'], JSON.parse(String(got[0].body))]).toEqual([
      '/api/dataentities/acme_reviews_review/documents',
      { _schema: 'v1' },
      'yes',
      { productId: '1', rating: 3 },
    ]);
  });

  await test.step('after an operation of a collection, New request clears it and puts the caret in the URL', async () => {
    await tap(page.locator('.apiop', { hasText: 'Create new document' }));
    expect(await method.inputValue()).toBe('POST');
    await tap(fresh);
    expect(await method.inputValue()).toBe('GET');
    expect(await url.inputValue()).toBe(BASE + '/api/');
    expect(await page.locator('.apirow[data-name]').count()).toBe(0);
    expect(await page.locator('textarea[data-fid="api-body"]').count()).toBe(0);
    expect(await page.locator('.apires .apistatus').count()).toBe(0);
    expect((await caret()).focused).toBe(true);
    await tap(page.locator('.apitabs button', { hasText: 'Body' }));
    expect(await page.locator('textarea[data-fid="api-body"]').inputValue()).toBe('');
  });

  expect(errors).toEqual([]);
});

test('the API client asks for a login and requests nothing without one', async ({ openApp, errors }) => {
  const out = await openApi(openApp, { '/Users/daniel/.vtex/session/session.json': '{}' }, '#pane .empty');
  expect(await out.locator('#pane .empty').innerText()).toMatch(/Log in to use the API client/);
  expect(await out.locator('#pane .apic').count()).toBe(0);
  expect(await out.evaluate(() => (window.__http || []).length), 'nothing is requested without a login').toBe(0);
  expect(errors).toEqual([]);
});
