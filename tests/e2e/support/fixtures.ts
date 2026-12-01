import path from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'esbuild';

export { expect };

export type ConsoleErrors = 'all' | 'filtered' | 'none';

export type InitScript = (page: Page) => Promise<unknown>;

export const initScript =
  <A>(script: (arg: A) => void, arg: A): InitScript =>
  (page) =>
    page.addInitScript(script as (arg: unknown) => void, arg as unknown);

export interface AppOptions {
  viewport?: { width: number; height: number };
  native?: boolean;
  noDesktop?: boolean;
  permissions?: string[];
  setup?: (context: BrowserContext) => Promise<unknown>;
  before?: InitScript[];
  after?: InitScript[];
  ready?: string | null;
}

export type OpenApp = (options?: AppOptions) => Promise<Page>;

interface TestFixtures {
  consoleErrors: ConsoleErrors;
  appOptions: AppOptions;
  errors: string[];
  openApp: OpenApp;
  app: Page;
}

interface WorkerFixtures {
  mockBridge: string;
}

const IGNORED_CONSOLE = /fonts\.g|ERR_|Failed to load resource/;

const bundleMock = async () => {
  const result = await build({
    entryPoints: [path.join(import.meta.dirname, 'mock', 'index.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  mockBridge: [
    async ({}, use) => {
      await use(await bundleMock());
    },
    { scope: 'worker' },
  ],
  consoleErrors: ['none', { option: true }],
  appOptions: [{}, { option: true }],
  errors: async ({}, use) => {
    await use([]);
  },
  openApp: async ({ browser, viewport, consoleErrors, errors, mockBridge }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (options = {}) => {
      const context = await browser.newContext({
        viewport: options.viewport ?? viewport,
        ...(options.permissions ? { permissions: options.permissions } : {}),
      });
      contexts.push(context);
      if (options.setup) await options.setup(context);
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(String(e)));
      if (consoleErrors !== 'none')
        page.on('console', (m) => {
          if (m.type() === 'error' && (consoleErrors === 'all' || !IGNORED_CONSOLE.test(m.text())))
            errors.push(m.text());
        });
      if (options.native)
        await page.addInitScript(() => {
          window.__NATIVE = true;
        });
      if (options.noDesktop)
        await page.addInitScript(() => {
          window.__NO_DESKTOP = true;
        });
      for (const script of options.before ?? []) await script(page);
      await page.addInitScript({ content: mockBridge });
      for (const script of options.after ?? []) await script(page);
      await page.goto('');
      const ready = options.ready === undefined ? '#pane .arow' : options.ready;
      if (ready) await page.waitForSelector(ready);
      return page;
    });
    for (const context of contexts) await context.close();
  },
  app: async ({ openApp, appOptions }, use) => {
    await use(await openApp(appOptions));
  },
});
