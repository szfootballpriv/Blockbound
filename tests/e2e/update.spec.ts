import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/** What the menu has to say: the number out of the source itself, so that nobody has to change it here with every update. */
const UPDATE = /\(Update [\d.]+\)/.exec(readFileSync(new URL('../../src/version.ts', import.meta.url), 'utf8'))![0];

/** Someone opens the page in the very seconds in which the site is being updated: a file it asks for is not there. */
test('a file missing for a moment: the page says so, comes back by itself, and starts', async ({ page }) => {
  let missing = 2;
  await page.route(/\/files\/index-[^/]*\.js$/, (r) => (missing-- > 0 ? r.fulfill({ status: 404, body: 'Not found' }) : r.continue()));
  await page.goto('/');
  await expect(page.locator('#missing')).toHaveText('The game is being updated. One moment...');
  await page.waitForFunction(() => window.__blockbound, null, { timeout: 40_000 });
  await expect(page.locator('#missing')).toHaveCount(0);
  await expect(page.locator('[data-screen=main]')).toBeVisible();
  // The next time counts from the beginning again.
  expect(await page.evaluate(() => sessionStorage.getItem('blockbound.missing'))).toBeNull();
  await expect(page.locator('.version')).toHaveText(`BLOCKBOUND 0.9.0 ${UPDATE}`);
});

test('a file missing for good: said plainly, and the page does not go round for ever', async ({ page }) => {
  let asked = 0;
  await page.route(/\/files\/index-[^/]*\.js$/, (r) => { asked++; return r.fulfill({ status: 404, body: 'Not found' }); });
  await page.goto('/');
  await expect(page.locator('#missing')).toContainText('could not be loaded', { timeout: 40_000 });
  await page.waitForTimeout(4000);
  expect(asked).toBe(6);
});
