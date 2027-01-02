import { expect, test } from '@playwright/test';
import { collectErrors, createWorld } from './helpers';

/** The page of the creative inventory with one's own things: what one wears, holds and carries, and the bin. */
test('creative: a page to look at what one has', async ({ page, isMobile }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, renderScale: 0.5 })));
  await createWorld(page, { seed: 'own', mode: 'creative', flat: true });
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!, i = p.inventory;
    i.slots.fill(null);
    i.slots[0] = { item: 'blockbound:diamond_sword', count: 1 }; i.slots[9] = { item: 'blockbound:oak_planks', count: 64 }; i.slots[20] = { item: 'blockbound:apple', count: 5 }; i.slots[35] = { item: 'blockbound:torch', count: 12 };
    i.armor[0] = { item: 'blockbound:diamond_helmet', count: 1 }; i.armor[1] = { item: 'blockbound:iron_chestplate', count: 1 }; i.offhand = { item: 'blockbound:shield', count: 1 };
    p.sent.invDirty = true;
  });
  const press = (s: string) => (isMobile ? page.tap(s) : page.click(s));
  if (isMobile) await page.tap('[data-btn=inventory]'); else await page.keyboard.press('e');
  const panel = page.locator('.inventory-panel');
  await expect(page.locator('[data-page]')).toHaveText('Creative Inventory');
  await expect(page.getByTestId('player-preview')).toHaveCount(0);
  const list = (await panel.boundingBox())!;
  await press('[data-creative=mine]');
  await expect(page.locator('[data-page]')).toHaveText('Your Inventory');
  // All of it can be seen, each thing in its place.
  for (const [at, item] of [[0, 'diamond_sword'], [9, 'oak_planks'], [20, 'apple'], [35, 'torch'], [36, 'diamond_helmet'], [37, 'iron_chestplate'], [40, 'shield']] as const) {
    const el = page.locator(`.inv-slot[data-slot="${at}"]`);
    await expect(el, `slot ${at}`).toHaveCount(1);
    await expect(el, `slot ${at}`).toBeVisible();
    await expect(el.locator('img').first(), `slot ${at}`).toHaveAttribute('data-item', `blockbound:${item}`);
  }
  await expect(page.locator('.inv-slot[data-slot="20"] .count')).toHaveText('5');
  await expect(page.getByTestId('player-preview')).toBeVisible();
  await expect(page.locator('[data-palette]')).toBeHidden();
  // The panel stays as tall as it was, and nothing sticks out of the window.
  const own = (await panel.boundingBox())!, size = page.viewportSize()!;
  expect(Math.abs(own.height - list.height)).toBeLessThan(list.height * 0.06);
  for (const el of await page.locator('.creative-tabs button, .inventory-panel .inv-slot:visible').all()) {
    const b = (await el.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(-1); expect(b.y).toBeGreaterThanOrEqual(-1);
    expect(b.x + b.width).toBeLessThanOrEqual(size.width + 1); expect(b.y + b.height).toBeLessThanOrEqual(size.height + 1);
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: test.info().outputPath('own.png') });
  // Things can be moved about, and thrown away.
  const has = (i: number) => page.evaluate((n) => { const g = window.__blockbound!.game!, v = g.server.players.get(g.playerId)!.inventory; return (n === 40 ? v.offhand : n >= 36 ? v.armor[n - 36] : v.slots[n])?.item ?? null; }, i);
  await press('.inv-slot[data-slot="20"]');
  await press('.inv-slot[data-slot="12"]');
  await expect.poll(() => has(12)).toBe('blockbound:apple');
  expect(await has(20)).toBeNull();
  if (!isMobile) {
    await press('.inv-slot[data-slot="12"]');
    await press('[data-trash]');
    await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; return g.server.players.get(g.playerId)!.inventory.cursor; })).toBeNull();
    expect(await has(12)).toBeNull();
    // With Shift the bin takes everything (vanilla).
    await page.locator('[data-trash]').click({ modifiers: ['Shift'] });
    for (const i of [0, 9, 35, 36, 37, 40]) await expect.poll(() => has(i), { message: `slot ${i}` }).toBeNull();
  }
  // Back to the lists: the armor stands in its row again, and the page is remembered.
  await press('[data-creative=combat]');
  await expect(page.locator('[data-page]')).toHaveText('Combat');
  await expect(page.locator('[data-palette]')).toBeVisible();
  await expect(page.locator('.creative-bottom [data-slot="36"]')).toBeVisible();
  await expect(page.locator('.creative-bottom [data-trash]')).toBeVisible();
  await expect(page.locator('.inv-slot[data-slot="20"]')).toHaveCount(0);
  await press('[data-creative=mine]');
  await press('[data-close]');
  if (isMobile) await page.tap('[data-btn=inventory]'); else await page.keyboard.press('e');
  await expect(page.locator('[data-page]')).toHaveText('Your Inventory');
  await expect(page.locator('.inv-slot[data-slot="9"]')).toBeVisible();
  // Searching leads back to the lists.
  await press('[data-creative=all]');
  await page.fill('.inv-search', 'diamond sword');
  await expect(page.locator('[data-item="blockbound:diamond_sword"]').first()).toBeVisible();
  expect(errors).toEqual([]);
});
