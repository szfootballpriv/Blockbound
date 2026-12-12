import { expect, test, type Page } from '@playwright/test';
import { Touch, createTouchWorld } from './touch';
import { collectErrors, look, standOnFlatGround, state, waitIdle, waitPlaying } from './helpers';

/**
 * Stage 3 survival on a phone (Pixel 7 landscape, real touch events over
 * CDP): crafting at a crafting table with taps and long presses, eating by
 * holding, throwing a stack with a long press on the hotbar, and the death
 * screen.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5 }));
  });
});

const vp = (page: Page) => page.viewportSize()!;

async function give(page: Page, item: string, count: number): Promise<void> {
  await page.evaluate(([item, count]) => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.inventory.add(`blockbound:${item}`, count as number);
    p.sent.invDirty = true;
    g.server.tick();
  }, [item, count] as const);
}

async function count(page: Page, item: string): Promise<number> {
  return page.evaluate((id) => window.__blockbound!.game!.inventory.slots.reduce((n, s) => n + (s?.item === id ? s.count : 0), 0), `blockbound:${item}`);
}

async function center(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

const slot = (n: number) => `[data-testid=inventory-screen] [data-slot="${n}"]`;

/** A long press (500 ms) on an element: right click in menus, throw on the hotbar. */
async function longPress(page: Page, touch: Touch, selector: string): Promise<void> {
  const c = await center(page, selector);
  await touch.down(9, c.x, c.y);
  await page.waitForTimeout(550);
  await touch.up(9);
  await page.waitForTimeout(80);
}

async function tap(page: Page, selector: string): Promise<void> {
  await page.tap(selector);
  await page.waitForTimeout(80);
}

test('touch: tap a crafting table, craft a pickaxe with taps and long presses', async ({ page }) => {
  const errors = collectErrors(page);
  const touch = await createTouchWorld(page, 'survival', 'touch-craft');
  await waitIdle(page);
  await standOnFlatGround(page);
  await give(page, 'oak_planks', 5);
  await give(page, 'stick', 2);
  // A crafting table on the ground ahead.
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  const pos = { x: t.x + t.nx, y: t.y + t.ny, z: t.z + t.nz };
  await page.evaluate((p) => window.__blockbound!.game!.world.setBlock(p.x, p.y, p.z, window.__blockbound!.registry.blockId('blockbound:crafting_table')), pos);
  await look(page, 0, -30);
  expect((await state(page)).target?.block).toBe('blockbound:crafting_table');
  // A short tap on the world uses the targeted block: the 3x3 grid opens.
  const { width, height } = vp(page);
  await touch.down(4, width * 0.75, height * 0.45);
  await page.waitForTimeout(60);
  await touch.up(4);
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  const planks = await page.evaluate(() => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === 'blockbound:oak_planks'));
  const sticks = await page.evaluate(() => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === 'blockbound:stick'));
  // Pick up the planks, long-press to lay one in each top-row cell, put the rest back.
  await tap(page, slot(planks));
  for (const s of [101, 102, 103]) await longPress(page, touch, slot(s));
  await tap(page, slot(planks));
  await tap(page, slot(sticks));
  for (const s of [105, 108]) await longPress(page, touch, slot(s));
  await expect(page.locator('[data-testid=craft-result] img')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/stage3-mobile-crafting.png' });
  await tap(page, slot(100));
  await tap(page, slot(8));
  expect(await count(page, 'wooden_pickaxe')).toBe(1);
  expect(await count(page, 'oak_planks')).toBe(2);
  expect(await count(page, 'stick')).toBe(0);
  await page.tap('[data-testid=inventory-screen] [data-close]');
  await waitPlaying(page);
  expect(errors).toEqual([]);
});

test('touch: holding with food eats it; a long press on the hotbar throws the stack', async ({ page }) => {
  const errors = collectErrors(page);
  const touch = await createTouchWorld(page, 'survival', 'touch-eat');
  await waitIdle(page);
  await standOnFlatGround(page);
  await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; p.stats.food = 10; p.stats.saturation = 0; });
  await give(page, 'apple', 2);
  await give(page, 'cobblestone', 20);
  await page.tap('.hotbar .slot >> nth=0');
  await look(page, 0, 30); // the sky: nothing targeted
  const { width, height } = vp(page);
  await touch.down(4, width * 0.75, height * 0.45);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__blockbound!.game!.interaction.eating)).not.toBeNull();
  // Crumbs fly while eating.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.particles.liveCount), { timeout: 1200, intervals: [50] }).toBeGreaterThan(0);
  // Keep holding until the 32-tick meal completes, then let go.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.food), { timeout: 5000 }).toBe(14);
  await touch.up(4);
  expect(await count(page, 'apple')).toBe(1);

  // Long press on the cobblestone's hotbar slot throws all 20.
  const cobble = await page.evaluate(() => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === 'blockbound:cobblestone'));
  await longPress(page, touch, `.hotbar .slot >> nth=${cobble}`);
  expect((await state(page)).selected).toBe(cobble);
  expect(await count(page, 'cobblestone')).toBe(0);
  await expect.poll(() => page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:cobblestone').reduce((n, e) => n + e.stack.count, 0))).toBe(20);
  expect(await page.evaluate(() => window.__blockbound!.game!.items.count)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('touch: the death screen respawns with a tap', async ({ page }) => {
  const errors = collectErrors(page);
  await createTouchWorld(page, 'survival', 'touch-death');
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await page.evaluate((s) => Object.assign(window.__blockbound!.game!.physics, { y: s.y + 40, vy: 0 }), spot);
  await expect(page.locator('[data-testid=death-screen]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.touch-controls')).toBeHidden();
  await expect(page.locator('[data-testid=respawn]')).toBeEnabled({ timeout: 3000 });
  await page.screenshot({ path: 'test-results/stage3-mobile-death.png' });
  await page.tap('[data-testid=respawn]');
  await expect(page.locator('[data-testid=death-screen]')).toBeHidden();
  await waitPlaying(page);
  const st = await page.evaluate(() => window.__blockbound!.game!.stats);
  expect([st.health, st.food, st.dead]).toEqual([20, 20, false]);
  await expect(page.locator('.touch-controls')).toBeVisible();
  expect(errors).toEqual([]);
});
