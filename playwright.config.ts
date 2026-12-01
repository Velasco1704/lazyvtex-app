import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig } from '@playwright/test';

const page = process.env.LV_HTML
  ? path.resolve(process.env.LV_HTML)
  : path.join(import.meta.dirname, 'dist', 'index.html');
const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: ci ? 2 : '50%',
  retries: ci ? 1 : 0,
  forbidOnly: ci,
  timeout: 60_000,
  reporter: ci ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: pathToFileURL(page).href,
    viewport: { width: 1360, height: 860 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: { executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] },
      },
    },
  ],
});
