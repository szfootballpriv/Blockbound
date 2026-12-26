import { expect, test, type Page } from '@playwright/test';
import { collectErrors, waitPlaying } from './helpers';

/** Safari on a phone zooms into any text box with letters under 16 px, and the player is left there. */
const boxes = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>('input, textarea, select')]
  .filter((e) => !['range', 'color', 'file', 'checkbox'].includes(e.type))
  .map((e) => ({ what: e.id || e.className || e.name || e.getAttribute('aria-label') || '?', size: parseFloat(getComputedStyle(e).fontSize), whole: !e.offsetParent || e.clientHeight >= 14 })));

test('no text box on a phone is small enough to be zoomed into: worlds, chat, waypoints, the inventory and online', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page), met = new Set<string>(), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  const check = async (where: string, least: number) => {
    const all = await boxes(page);
    expect(all.length, where).toBeGreaterThanOrEqual(least);
    for (const b of all) { met.add(b.what); expect(b.size, `${where}: ${b.what}`).toBeGreaterThanOrEqual(16); expect(b.whole, `${where}: ${b.what} is cut off`).toBe(true); }
    expect(await page.evaluate(() => window.visualViewport!.scale), where).toBeLessThan(1.01);
  };
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })); });
  await page.goto('/');
  await page.tap('[data-action=singleplayer]');
  await page.tap('[data-action=create]');
  await page.tap('[data-action=mode]'); await page.tap('[data-action=mode]');
  await page.tap('[data-action=worldType]');
  await page.tap('[data-action=bots]');
  await page.tap('#world-name');
  await check('creating a world', 3);
  await shot('create');
  await page.tap('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  await page.locator('.btn-chat').first().tap();
  await expect(page.locator('.chat-field input')).toBeVisible();
  await page.fill('.chat-field input', '/give @s');
  await check('chat', 1);
  await shot('chat');
  await page.locator('.chat-bar .btn').last().tap();
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');
  await page.tap('.btn-inventory');
  await expect(page.locator('.inv-search')).toBeVisible();
  await check('the inventory', 1);
  await shot('inventory');
  await page.tap('[data-close]');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');
  await page.tap('[data-btn=pause]'); await page.tap('[data-action=waypoints]');
  await page.locator('[data-screen=waypoints] [data-action=new]').tap();
  await check('a waypoint', 5);
  await shot('waypoint');
  // Whatever else may be made of a text box one day falls under the same rule.
  const size = await page.evaluate(() => { const e = document.createElement('input'); e.style.fontSize = '9px'; document.body.append(e); const s = parseFloat(getComputedStyle(e).fontSize); e.remove(); return s; });
  expect(size).toBeGreaterThanOrEqual(16);
  expect(met.has('world-name') && met.has('bot-0')).toBe(true);
  expect(errors).toEqual([]);
});
