import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle, waitPlaying } from './helpers';

/**
 * Armor with real mouse and keyboard input: craft a piece at a crafting
 * table, put it on by right-clicking, wear the rest through the inventory's
 * armor slots, see the armor bar, take reduced damage, and keep it all over
 * a save and reload.
 */

async function give(page: Page, item: string, count: number): Promise<void> {
  await page.evaluate(([item, count]) => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.inventory.add(`blockbound:${item}`, count as number);
    p.sent.invDirty = true;
    g.server.tick();
  }, [item, count] as const);
}

async function slotOf(page: Page, item: string): Promise<number> {
  return page.evaluate((id) => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === id), `blockbound:${item}`);
}

async function clickSlot(page: Page, slot: number, opts: { shift?: boolean } = {}): Promise<void> {
  const el = page.locator(`[data-testid=inventory-screen] [data-slot="${slot}"]`).first();
  if (opts.shift) await page.keyboard.down('Shift');
  await el.click();
  if (opts.shift) await page.keyboard.up('Shift');
  await page.waitForTimeout(80);
}

async function armor(page: Page): Promise<(string | null)[]> {
  return page.evaluate(() => (window.__blockbound!.game!.inventory.armor ?? []).map((s) => s?.item.replace('blockbound:', '') ?? null));
}

test('armor: craft, equip by right-click and by slot, armor bar, reduced damage, save and reload', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'stage4-armor', name: 'Armor4' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);

  // Craft an iron chestplate at a crafting table placed in front.
  await look(page, 0, -35);
  const t = await page.evaluate(() => window.__blockbound!.game!.interaction.target);
  expect(t).not.toBeNull();
  await page.evaluate((t) => {
    const g = window.__blockbound!.game!;
    g.world.setBlock(t!.x + t!.nx, t!.y + t!.ny, t!.z + t!.nz, window.__blockbound!.registry.blockId('blockbound:crafting_table'));
  }, t);
  await give(page, 'iron_ingot', 8);
  await page.waitForTimeout(300);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  const ingots = await slotOf(page, 'iron_ingot');
  await clickSlot(page, ingots);
  // Chestplate: every cell but the top middle, placed one ingot at a time (right-click).
  for (const cell of [1, 3, 4, 5, 6, 7, 8, 9]) {
    await page.locator(`[data-testid=inventory-screen] [data-slot="${100 + cell}"]`).click({ button: 'right' });
    await page.waitForTimeout(40);
  }
  await expect(page.locator('[data-testid=craft-result] img')).toBeVisible();
  await clickSlot(page, 100, { shift: true });
  await expect.poll(() => slotOf(page, 'iron_chestplate')).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();

  // Wear it from the hotbar with a right-click into the air.
  const chest = await slotOf(page, 'iron_chestplate');
  expect(chest).toBeLessThan(9);
  await page.keyboard.press(`Digit${chest + 1}`);
  await ensurePointerLock(page);
  await look(page, 0, 40);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => armor(page)).toEqual([null, 'iron_chestplate', null, null]);
  // The armor bar shows 6 points: three full chestplates.
  await expect(page.locator('[data-testid=armor]')).toBeVisible();
  await expect(page.locator('[data-testid=armor]')).toHaveAttribute('data-points', '6');

  // The rest goes on through the inventory screen: pick up, click the slot; shift-click for the boots.
  await give(page, 'diamond_helmet', 1);
  await give(page, 'iron_boots', 1);
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=armor-slots]')).toBeVisible();
  await expect(page.locator('[data-testid=player-preview] canvas')).toBeVisible();
  await clickSlot(page, await slotOf(page, 'diamond_helmet'));
  await clickSlot(page, 36);
  await clickSlot(page, await slotOf(page, 'iron_boots'), { shift: true });
  await expect.poll(() => armor(page)).toEqual(['diamond_helmet', 'iron_chestplate', null, 'iron_boots']);
  // A helmet does not fit the legs slot.
  await clickSlot(page, 36);
  await clickSlot(page, 38);
  await expect.poll(() => armor(page)).toEqual([null, 'iron_chestplate', null, 'iron_boots']);
  await clickSlot(page, 36);
  await expect.poll(() => armor(page)).toEqual(['diamond_helmet', 'iron_chestplate', null, 'iron_boots']);
  await page.screenshot({ path: 'test-results/armor-inventory.png' });
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  await expect(page.locator('[data-testid=armor]')).toHaveAttribute('data-points', '11');
  await page.screenshot({ path: 'test-results/armor-hud.png' });

  // A mob hit of 6 is cut by 11 points and 2 toughness; every piece wears by 1.
  const hit = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.stats.invulnerable = 0;
    const dealt = g.server.damage(p, 6, 'mob');
    g.server.tick();
    return { dealt, wear: p.inventory.armor.map((s) => s?.damage ?? null) };
  });
  // f = 2.5, g = max(11 - 6/2.5, 2.2) = 8.6 -> 6 * (1 - 8.6/25).
  expect(hit.dealt).toBeCloseTo(6 * (1 - 8.6 / 25), 4);
  expect(hit.wear).toEqual([1, 1, null, 1]);

  // Save, quit, reload: the armor (and its wear) is still on.
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]', { timeout: 30_000 });
  await page.reload();
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry', { hasText: 'Armor4' }).click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await waitIdle(page);
  await expect.poll(() => armor(page)).toEqual(['diamond_helmet', 'iron_chestplate', null, 'iron_boots']);
  const wear = await page.evaluate(() => window.__blockbound!.game!.inventory.armor!.map((s) => s?.damage ?? null));
  expect(wear).toEqual([1, 1, null, 1]);
  await expect(page.locator('[data-testid=armor]')).toHaveAttribute('data-points', '11');
  expect(errors).toEqual([]);
});

test('creative inventory: armor slots take pieces from the item list', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { mode: 'creative', seed: 'creative-armor' });
  await waitIdle(page);
  await page.keyboard.press('KeyE');
  const slots = page.locator('[data-testid=inventory-screen] [data-testid=armor-slots]');
  await expect(slots).toBeVisible();
  expect(await slots.locator('[data-slot]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.slot))).toEqual(['36', '37', '38', '39', '40']); // four of armor and the offhand
  await page.fill('[data-testid=inventory-screen] .inv-search', 'diamond');
  await page.locator('[data-testid=inventory-screen] [data-item="blockbound:diamond_helmet"]').click();
  await clickSlot(page, 36);
  await page.locator('[data-testid=inventory-screen] [data-item="blockbound:diamond_boots"]').click();
  // Boots do not fit the head slot; the feet slot takes them.
  await clickSlot(page, 36);
  await expect.poll(() => armor(page)).toEqual(['diamond_helmet', null, null, null]);
  await clickSlot(page, 39);
  await expect.poll(() => armor(page)).toEqual(['diamond_helmet', null, null, 'diamond_boots']);
  await expect(page.locator('[data-testid=inventory-screen] [data-slot="36"] img')).toBeVisible();
  await page.screenshot({ path: 'test-results/armor-creative-inventory.png' });
  // Taking a piece off works too: it goes to the cursor, and the trash slot destroys it.
  await clickSlot(page, 36);
  await expect.poll(() => armor(page)).toEqual([null, null, null, 'diamond_boots']);
  await page.locator('[data-testid=inventory-screen] [data-trash]').click();
  // The search box has focus, so E types into it (as in vanilla): close with Done.
  await page.locator('[data-testid=inventory-screen] [data-close]').click();
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  expect(errors).toEqual([]);
});
