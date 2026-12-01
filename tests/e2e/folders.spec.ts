import { expect, test } from './support/fixtures';
import { shot } from './support/helpers';

test('the folder picker browses disks and links, and switches the environment folder', async ({
  app: page,
  errors,
}) => {
  const listing = () => page.locator('#over .browser button').allTextContents();
  await page.locator('#head .pick', { hasText: 'Folder' }).click();
  await page.waitForSelector('#over .chipbtn >> text=SSD T7');
  await expect.poll(() => page.locator('#over .chipbtn').allTextContents()).toEqual(['Home', 'Macintosh HD', 'SSD T7']);
  await page.locator('#over .up, #over button[aria-label="Up one folder"]').first().click();
  await page.waitForSelector('#over .browser >> text=ssd-projects');
  await expect.poll(listing).toEqual(['acme', 'ssd-projects']);
  await page.locator('#over .browser button', { hasText: 'ssd-projects' }).click();
  await page.waitForSelector('#over >> text=/Found 2 apps/');
  await expect.poll(listing).toEqual(['northwind']);
  await page.locator('#over .chipbtn', { hasText: 'SSD T7' }).click();
  await page.waitForSelector('#over .browser >> text=photos');
  await expect.poll(listing).toEqual(['photos', 'vtex']);
  await shot(page, '16-folders');
  await page.locator('#over .browser button', { hasText: 'vtex' }).click();
  await page.waitForSelector('#over >> text=/Found 2 apps/');
  await page.locator('#over button', { hasText: 'Use this folder' }).click();
  await page.waitForSelector('#pane >> text=northwind.store-theme');
  expect(await page.locator('#pane .sechead h2').first().textContent()).toBe('2 apps in /Volumes/SSD T7/vtex');
  await page.locator('#head .pick', { hasText: 'Folder' }).click();
  const input = page.locator('#over input[aria-label="Folder path"]');
  await input.fill('/Volumes/Nope');
  await input.press('Enter');
  await page.waitForSelector('#over .browser >> text=/does not exist/');
  expect(errors).toEqual([]);
});
