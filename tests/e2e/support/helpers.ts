import path from 'node:path';
import type { Page } from '@playwright/test';
import type { HttpRecord } from './mock/types';

export const SHOTS = path.join(import.meta.dirname, '..', 'shots');

export const shot = (page: Page, name: string, clip?: { x: number; y: number; width: number; height: number }) =>
  page.screenshot({ path: path.join(SHOTS, name + '.png'), ...(clip ? { clip } : {}) });

export const until = <A>(page: Page, check: (arg: A) => unknown, arg?: A) =>
  page.waitForFunction(check as (arg: unknown) => unknown, arg as unknown, { timeout: 8000 });

export const requests = (page: Page): Promise<HttpRecord[]> => page.evaluate(() => window.__http || []);

export const confirmDialog = async (page: Page, label: string) => {
  await page.locator('#over .dialog button', { hasText: label }).click();
  await until(page, () => !document.querySelector('#over .dialog'));
};
