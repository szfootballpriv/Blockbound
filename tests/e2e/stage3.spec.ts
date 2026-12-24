import { expect, test, type Page } from '@playwright/test';
import { blockAt, collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, state, waitIdle, waitPlaying } from './helpers';

/**
 * Stage 3 survival playthroughs with real mouse and keyboard input: dropped
 * items, tools, crafting, furnaces, health, hunger, damage, death,
 * respawning and saving all of it.
 */

/** Give items through the server (stands in for gathering them; gathering itself is tested once). */
async function give(page: Page, item: string, count: number, damage = 0): Promise<void> {
  await page.evaluate(([item, count, damage]) => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.inventory.add(`blockbound:${item}`, count as number, damage as number);
    p.sent.invDirty = true;
    g.server.tick();
  }, [item, count, damage] as const);
}

async function count(page: Page, item: string): Promise<number> {
  return page.evaluate((id) => window.__blockbound!.game!.inventory.slots.reduce((n, s) => n + (s?.item === id ? s.count : 0), 0), `blockbound:${item}`);
}

async function slotOf(page: Page, item: string): Promise<number> {
  return page.evaluate((id) => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === id), `blockbound:${item}`);
}

/** Select the hotbar slot holding `item` with the number keys. */
async function select(page: Page, item: string): Promise<void> {
  const i = await slotOf(page, item);
  expect(i).toBeGreaterThanOrEqual(0);
  expect(i).toBeLessThan(9);
  await page.keyboard.press(`Digit${i + 1}`);
  await page.waitForTimeout(100);
}

/** Click a slot in the open screen (player slots 0-35, menu slots 100+). */
async function clickSlot(page: Page, slot: number, opts: { right?: boolean; shift?: boolean } = {}): Promise<void> {
  const el = page.locator(`[data-testid=inventory-screen] [data-slot="${slot}"]`).first();
  if (opts.shift) await page.keyboard.down('Shift');
  await el.click({ button: opts.right ? 'right' : 'left' });
  if (opts.shift) await page.keyboard.up('Shift');
  await page.waitForTimeout(60);
}

async function stats(page: Page) {
  return page.evaluate(() => window.__blockbound!.game!.stats);
}

/** Put a block on the ground straight ahead (where the crosshair hits at -35 degrees). */
async function blockAhead(page: Page, name: string): Promise<{ x: number; y: number; z: number }> {
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  const pos = { x: t.x + t.nx, y: t.y + t.ny, z: t.z + t.nz };
  await page.evaluate(([p, n]) => {
    const g = window.__blockbound!.game!;
    g.world.setBlock(p.x, p.y, p.z, window.__blockbound!.registry.blockId(n));
  }, [pos, `blockbound:${name}`] as const);
  await look(page, 0, -20);
  return pos;
}

test('gather and craft: punch a log, pick up the drop, craft planks, sticks and a crafting table, then a stone pickaxe and mine with it', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'stage3-craft' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);

  // Punch a log by hand: 3 seconds (hardness 2, no tool), and it drops as an item entity.
  const log = await blockAhead(page, 'oak_log');
  await look(page, 0, -25);
  const tgt = (await state(page)).target!;
  expect(tgt.block).toBe('blockbound:oak_log');
  await page.mouse.down();
  await page.waitForTimeout(1500);
  expect(await blockAt(page, log.x, log.y, log.z)).toBe('blockbound:oak_log');
  await page.waitForTimeout(2200);
  await page.mouse.up();
  expect(await blockAt(page, log.x, log.y, log.z)).toBe('blockbound:air');
  // Drops near the log (elsewhere, water may be washing flowers away into drops).
  const logDrops = () => page.evaluate((b) => [...window.__blockbound!.game!.server.entities.items.values()]
    .filter((e) => Math.hypot(e.x - b.x - 0.5, e.z - b.z - 0.5) < 2.5).length, log);
  // Exactly one log comes out of it. Drops scatter with a random push, so it
  // may already have rolled into pickup range.
  await expect.poll(async () => (await logDrops()) + (await count(page, 'oak_log'))).toBe(1);
  // Walk onto it: picked up (with the fly-to-player animation) into the hotbar.
  await page.keyboard.down('KeyW');
  await expect.poll(() => count(page, 'oak_log'), { timeout: 5000 }).toBe(1);
  await page.keyboard.up('KeyW');
  await expect.poll(logDrops).toBe(0);
  // Step back onto the flat spot: how far the walk went depends on how the drop bounced,
  // and the ground beyond the spot may step down out of reach of the next look.
  await page.evaluate((s) => Object.assign(window.__blockbound!.game!.physics, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0 }), spot);

  await give(page, 'oak_log', 2);
  // 2x2 crafting in the inventory: logs -> planks (shift-click crafts all).
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=crafting-2x2]')).toBeVisible();
  await clickSlot(page, await slotOf(page, 'oak_log'));
  await clickSlot(page, 101);
  await expect(page.locator('[data-testid=craft-result] img')).toHaveCount(1);
  await clickSlot(page, 100, { shift: true });
  expect(await count(page, 'oak_planks')).toBe(12);
  expect(await count(page, 'oak_log')).toBe(0);
  // Sticks: two planks stacked vertically (right-click places one each).
  const planks0 = await slotOf(page, 'oak_planks');
  await clickSlot(page, planks0);
  await clickSlot(page, 101, { right: true });
  await clickSlot(page, 103, { right: true });
  await clickSlot(page, planks0); // put the rest back
  await clickSlot(page, 100);
  let cursor = await page.evaluate(() => window.__blockbound!.game!.inventory.cursor);
  expect(cursor).toEqual({ item: 'blockbound:stick', count: 4 });
  // Into an empty slot (shift-clicked results fill the hotbar from the end, like vanilla).
  const empty = () => page.evaluate(() => window.__blockbound!.game!.inventory.slots.findIndex((x) => x === null));
  await clickSlot(page, await empty());
  // Crafting table: four planks.
  const planksSlot = await slotOf(page, 'oak_planks');
  await clickSlot(page, planksSlot);
  for (const c of [101, 102, 103, 104]) await clickSlot(page, c, { right: true });
  await clickSlot(page, planksSlot);
  await clickSlot(page, 100);
  cursor = await page.evaluate(() => window.__blockbound!.game!.inventory.cursor);
  expect(cursor).toEqual({ item: 'blockbound:crafting_table', count: 1 });
  await clickSlot(page, await empty());
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  expect(await count(page, 'oak_planks')).toBe(6);

  // Place the table and right-click it: the 3x3 crafting screen opens.
  await ensurePointerLock(page);
  await select(page, 'crafting_table');
  await look(page, 0, -35);
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(200);
  const tableAt = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const t = g.interaction.target!;
    return { x: t.x, y: t.y, z: t.z, name: window.__blockbound!.registry.blockName(t.block) };
  });
  expect(tableAt.name).toBe('blockbound:crafting_table');
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  await give(page, 'cobblestone', 3);
  const cobble = await slotOf(page, 'cobblestone');
  await clickSlot(page, cobble);
  for (const c of [101, 102, 103]) await clickSlot(page, c, { right: true });
  const sticks = await slotOf(page, 'stick');
  await clickSlot(page, sticks);
  for (const c of [105, 108]) await clickSlot(page, c, { right: true });
  await clickSlot(page, sticks);
  await expect(page.locator('[data-testid=craft-result] img')).toHaveCount(1);
  await clickSlot(page, 100, { shift: true });
  expect(await count(page, 'stone_pickaxe')).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();

  // Mine stone with it: 0.6 s instead of 7.5 s by hand, drops cobblestone, costs 1 durability.
  await ensurePointerLock(page);
  await select(page, 'stone_pickaxe');
  await page.evaluate((t) => window.__blockbound!.game!.world.setBlock(t.x, t.y, t.z, 0), tableAt);
  const stone = await blockAhead(page, 'stone');
  await look(page, 0, -25);
  expect((await state(page)).target?.block).toBe('blockbound:stone');
  await page.mouse.down();
  // Let go as soon as it breaks (about 0.6 s), or the pickaxe goes on to the block behind.
  await expect.poll(() => blockAt(page, stone.x, stone.y, stone.z), { intervals: [50], timeout: 5000 }).toBe('blockbound:air');
  await page.mouse.up();
  const pick = await page.evaluate(() => window.__blockbound!.game!.inventory.slots.find((s) => s?.item === 'blockbound:stone_pickaxe'));
  expect(pick?.damage).toBe(1);
  await expect(page.locator('[data-testid=hotbar] .slot .dura')).toHaveCount(1);
  // The cobblestone drops; standing next to it, the player may already have picked it up.
  await expect.poll(async () => (await count(page, 'cobblestone')) > 0 || await page.evaluate(() =>
    [...window.__blockbound!.game!.server.entities.items.values()].some((e) => e.stack.item === 'blockbound:cobblestone'))).toBe(true);
  await page.screenshot({ path: 'test-results/stage3-mined.png' });
  expect(errors).toEqual([]);
});

test('furnace: faces the player, smelts raw iron with coal through the UI with live gauges, glows while lit', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'stage3-furnace' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'furnace', 1);
  await give(page, 'raw_iron', 2);
  await give(page, 'coal', 1);
  await select(page, 'furnace');
  await look(page, 0, -35);
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(200);
  const f = await page.evaluate(() => {
    const t = window.__blockbound!.game!.interaction.target!;
    return { x: t.x, y: t.y, z: t.z, name: window.__blockbound!.registry.blockName(t.block) };
  });
  expect(f.name).toBe('blockbound:furnace'); // looking north: the front faces south, at the player
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=furnace]')).toBeVisible();
  await clickSlot(page, await slotOf(page, 'raw_iron'));
  await clickSlot(page, 100);
  await clickSlot(page, await slotOf(page, 'coal'));
  await clickSlot(page, 101);
  await page.waitForTimeout(1500);
  expect(await blockAt(page, f.x, f.y, f.z)).toBe('blockbound:lit_furnace');
  const light = await page.evaluate((p) => window.__blockbound!.game!.world.getBlockLight(p.x, p.y + 1, p.z), f);
  expect(light).toBe(12);
  const flame = await page.locator('[data-flame]').evaluate((el) => parseFloat((el as HTMLElement).style.height));
  // The arrow and the furnace's own progress, read together: how long the steps above took does not matter.
  const [arrow, cooked] = await page.evaluate((p) => {
    const fu = window.__blockbound!.game!.server.blockEntities.furnaceAt(p.x, p.y, p.z)!;
    return [parseFloat((document.querySelector('[data-arrow]') as HTMLElement).style.width), fu.cookTime / fu.cookTotal * 100];
  }, f);
  expect(flame).toBeGreaterThan(80);
  expect(arrow).toBeGreaterThan(5);
  expect(Math.abs(arrow - cooked)).toBeLessThan(8);
  expect(arrow).toBeLessThan(100);
  await page.screenshot({ path: 'test-results/stage3-furnace.png' });
  // One ingot after 10 s.
  await expect(page.locator('[data-testid=furnace-output] img')).toHaveCount(1, { timeout: 12_000 });
  await clickSlot(page, 102, { shift: true });
  expect(await count(page, 'iron_ingot')).toBe(1);
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  // It keeps smelting with the screen closed.
  await expect.poll(() => page.evaluate((p) => window.__blockbound!.game!.server.blockEntities.furnaceAt(p.x, p.y, p.z)?.items[2]?.count ?? 0, f), { timeout: 12_000 }).toBe(1);
  expect(errors).toEqual([]);
});

test('attack cooldown: a swing at the air dips the sword and empties the crosshair indicator, which refill over 12.5 ticks', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'cooldown' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'diamond_sword', 1);
  await select(page, 'diamond_sword');
  await look(page, 0, 80); // the sky: nothing in reach
  await page.waitForTimeout(1000);
  const indicator = page.locator('[data-testid=attack-indicator]');
  await expect(indicator).toBeHidden();
  const handHeight = () => page.evaluate(() => (window.__blockbound!.game!.hand as unknown as { hands: { main: { height: number } } }).hands.main.height);
  expect(await handHeight()).toBe(1);
  // The dip is over in half a second, so it is noted tick by tick rather than caught by asking.
  await page.evaluate(() => {
    const h = window.__blockbound!.game!.hand as unknown as { tick(...a: unknown[]): void; hands: { main: { height: number } } }, tick = h.tick.bind(h);
    const w = window as unknown as { dip: number[] };
    w.dip = [];
    h.tick = (...a) => { tick(...a); w.dip.push(h.hands.main.height); };
  });
  await page.mouse.click(640, 360);
  await expect(indicator).toBeVisible();
  // Java's proportions: 16 x 4 GUI pixels, 9 below the centre. (It is painted with the world, see below; this says only where.)
  expect(await indicator.evaluate((el) => {
    const px = parseFloat(getComputedStyle(document.querySelector('[data-testid=hotbar] .slot')!).width) / 20, r = el.getBoundingClientRect();
    return [r.width / px, r.height / px, (r.left - innerWidth / 2) / px, (r.top - innerHeight / 2) / px, el.parentElement!.parentElement!.tagName];
  })).toEqual([16, 4, -8, 9, 'BODY']);
  await expect.poll(() => page.evaluate(() => Math.min(...(window as unknown as { dip: number[] }).dip)), { timeout: 2000 }).toBeLessThan(0.2);
  // Recharged after 12.5 ticks (0.625 s): the bar goes away and the sword rises back.
  await expect(indicator).toBeHidden({ timeout: 3000 });
  await expect.poll(handHeight, { timeout: 3000 }).toBe(1);
  // What is on the screen: a crosshair, and a half full bar held still under it, both turning the sky behind them round (vanilla's inverting blend).
  // (The resolution, which gives way on a slow machine, is held: a pixel of it may be more than one of the screen.)
  await page.evaluate(() => {
    const app = window.__blockbound!;
    app.settings.dynamicResolution = false;
    app.renderer.setPaceScale(1);
    Object.defineProperty((app as unknown as { hud: object }).hud, 'attackBar', { get: () => 8 });
  });
  await page.waitForTimeout(500);
  const shot = await page.screenshot({ path: test.info().outputPath('sight.png') });
  const seen = await page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(img.width, img.height), ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const px = parseFloat(getComputedStyle(document.querySelector('[data-testid=hotbar] .slot')!).width) / 20;
    /** The pixel in the middle of a GUI pixel, counted from the middle of the screen. */
    const at = (x: number, y: number) => [...ctx.getImageData(Math.floor(img.width / 2 + (x + 0.5) * px), Math.floor(img.height / 2 + (y + 0.5) * px), 1, 1).data].slice(0, 3);
    const sky = at(-20, 0), off = (p: number[]) => Math.max(...p.map((v, i) => Math.abs(v - sky[i])));
    const row = (y: number) => Array.from({ length: 24 }, (_, i) => off(at(i - 12, y)) > 25);
    return { sky, cross: at(-1, -1), above: row(6), bar: [9, 10, 11, 12].map(row), below: row(15) };
  }, shot.toString('base64'));
  for (let i = 0; i < 3; i++) expect(Math.abs(seen.cross[i] + seen.sky[i] - 255), `crosshair ${seen.cross} on ${seen.sky}`).toBeLessThan(16);
  expect(seen.above.some(Boolean)).toBe(false);
  expect(seen.below.some(Boolean)).toBe(false);
  // Within its 16 pixels, across nearly all of them, and nowhere beside.
  const across = Array.from({ length: 24 }, (_, i) => seen.bar.some((r) => r[i]));
  expect(across.slice(0, 4).some(Boolean) || across.slice(20).some(Boolean)).toBe(false);
  expect(across.slice(4, 20).filter(Boolean).length).toBeGreaterThan(12);
  expect(errors).toEqual([]);
});

test('sounds: audio starts on the first click; footsteps, mining hits, breaking, the pickup pop and placing use the block\'s sound type', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'sounds' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  const played = () => page.evaluate(() => ({ ...window.__blockbound!.sound.played }));
  const count = (p: Record<string, number>, what: RegExp) => Object.entries(p).filter(([k]) => what.test(k)).reduce((n, [, v]) => n + v, 0);
  expect(await page.evaluate(() => window.__blockbound!.sound.started)).toBe(true);
  // Button clicks played on the way in.
  expect((await played())['ui.button.click']).toBeGreaterThan(0);

  // Footsteps: one per 1/0.6 blocks walked (vanilla moveDist).
  const before = await played();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  const end = await state(page);
  const walked = Math.hypot(end.x - spot.x, end.z - spot.z);
  expect(walked).toBeGreaterThan(3);
  const steps = count(await played(), /^block\..*\.step$/) - count(before, /^block\..*\.step$/);
  expect(steps).toBeGreaterThanOrEqual(Math.floor(walked * 0.6) - 1);
  expect(steps).toBeLessThanOrEqual(Math.ceil(walked * 0.6) + 1);
  // Back to where the ground is known to be flat: on a busy machine the walk can reach the slope beyond it.
  await page.evaluate((p) => Object.assign(window.__blockbound!.game!.physics, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0 }), spot);
  await page.waitForTimeout(300);

  // Punch a log: the wood hit sound every 4 ticks, then the wood break sound.
  const log = await blockAhead(page, 'oak_log');
  await look(page, 0, -25);
  expect((await state(page)).target!.block).toBe('blockbound:oak_log');
  const mining = await played();
  await page.mouse.down();
  await expect.poll(() => blockAt(page, log.x, log.y, log.z), { timeout: 8000 }).toBe('blockbound:air');
  await page.mouse.up();
  const mined = await played();
  // 60 ticks of mining by hand: a hit on ticks 0, 4, 8, ... (15, give or take one at either end).
  expect((mined['block.wood.hit'] ?? 0) - (mining['block.wood.hit'] ?? 0)).toBeGreaterThanOrEqual(13);
  expect((mined['block.wood.break'] ?? 0) - (mining['block.wood.break'] ?? 0)).toBe(1);

  // Walk onto the drop: the pickup pop.
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await played())['entity.item.pickup'] ?? 0, { timeout: 5000 }).toBeGreaterThan(0);
  await page.keyboard.up('KeyW');

  // Step back and place it on the ground ahead: the wood place sound.
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyS');
  await select(page, 'oak_log');
  await look(page, 0, -35);
  await page.waitForTimeout(200);
  const placing = (await played())['block.wood.place'] ?? 0;
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await played())['block.wood.place'] ?? 0).toBe(placing + 1);
  expect(errors).toEqual([]);
});

test('health and hunger: fall damage, the hurt effects, eating an apple, and sprinting stops when starving', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'survive' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  await expect(page.locator('[data-testid=hearts] img')).toHaveCount(10);
  await expect(page.locator('[data-testid=food] img')).toHaveCount(10);
  // Fall 12 blocks.
  await page.evaluate((s) => Object.assign(window.__blockbound!.game!.physics, { y: s.y + 12, vy: 0 }), spot);
  await expect.poll(async () => (await stats(page)).health, { timeout: 5000 }).toBeLessThan(13);
  const hp = (await stats(page)).health;
  expect(hp).toBeGreaterThanOrEqual(10);
  await page.screenshot({ path: 'test-results/stage3-hurt.png' });
  // Hearts show the loss (some half/empty icons).
  const srcs = await page.locator('[data-testid=hearts] img').evaluateAll((els) => new Set(els.map((e) => (e as HTMLImageElement).src)).size);
  expect(srcs).toBeGreaterThan(1);

  // Eat an apple: hold right click for 1.6 s.
  await page.evaluate(() => {
    const p = window.__blockbound!.game!.server.players.get('local')!;
    // Exhaustion left over from regenerating after the fall would eat into the food.
    p.stats.food = 12; p.stats.saturation = 0; p.stats.exhaustion = 0;
  });
  await give(page, 'apple', 3);
  await select(page, 'apple');
  await look(page, 0, 30); // at the sky: nothing to place against
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__blockbound!.game!.interaction.eating)).not.toBeNull();
  await page.waitForTimeout(1300);
  await page.mouse.up({ button: 'right' });
  expect((await stats(page)).food).toBe(16);
  expect(await count(page, 'apple')).toBe(2);

  // Starving: no sprinting at 6 food or less.
  await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; p.stats.food = 6; });
  await page.waitForTimeout(200);
  await page.keyboard.down('ControlLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  expect((await state(page)).onGround).toBe(true);
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.sprinting)).toBe(false);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ControlLeft');
  expect(errors).toEqual([]);
});

test('death and respawn: a long fall kills, the inventory scatters, the death screen respawns at spawn with full stats', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'stage3-death' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'diamond', 5);
  await give(page, 'iron_pickaxe', 1, 40);
  await page.evaluate((s) => Object.assign(window.__blockbound!.game!.physics, { y: s.y + 40, vy: 0 }), spot);
  await expect(page.locator('[data-testid=death-screen]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-testid=death-message]')).toHaveText('Player fell from a high place');
  expect((await state(page)).state).toBe('dead');
  expect(await page.evaluate(() => !!document.pointerLockElement)).toBe(false);
  // Everything was dropped where the player died.
  const dropped = await page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()].map((e) => ({ item: e.stack.item, count: e.stack.count, damage: e.stack.damage })));
  expect(dropped).toEqual(expect.arrayContaining([{ item: 'blockbound:diamond', count: 5, damage: undefined }, { item: 'blockbound:iron_pickaxe', count: 1, damage: 40 }]));
  expect(await count(page, 'diamond')).toBe(0);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/stage3-death.png' });
  // Buttons unlock after a second.
  await expect(page.locator('[data-testid=respawn]')).toBeEnabled({ timeout: 3000 });
  await page.click('[data-testid=respawn]');
  await expect(page.locator('[data-testid=death-screen]')).toBeHidden();
  await waitPlaying(page);
  const s = await stats(page);
  expect([s.health, s.food, s.dead]).toEqual([20, 20, false]);
  const pos = await state(page);
  const spawn = await page.evaluate(() => window.__blockbound!.game!.server.spawn);
  expect(Math.hypot(pos.x - spawn.x, pos.z - spawn.z)).toBeLessThan(12);
  // The world keeps going: the drops are still lying where the player died.
  expect(await page.evaluate(() => window.__blockbound!.game!.server.entities.count)).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('Q drops items; dropped items, furnace contents, inventory and survival stats survive save and reload', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { name: 'Persist3', seed: 'stage3-save' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'cobblestone', 10);
  await give(page, 'golden_sword', 1, 7);
  await select(page, 'cobblestone');
  await look(page, 0, 0);
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('Control+KeyQ');
  await page.waitForTimeout(400);
  expect(await count(page, 'cobblestone')).toBe(0);
  // Only cobblestone: elsewhere, flowing water may be washing flowers away into item drops.
  const cobbleOnGround = () => page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()]
    .filter((e) => e.stack.item === 'blockbound:cobblestone').reduce((n, e) => n + e.stack.count, 0));
  await expect.poll(cobbleOnGround).toBe(10);
  // Thrown items fly forward (north, -Z) and land a couple of blocks away.
  await page.waitForTimeout(1500);
  const before = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const s = g.server;
    const p = s.players.get('local')!;
    // A furnace partly through a job, and hurt, hungry stats.
    const fx = Math.floor(p.x) + 3, fz = Math.floor(p.z) + 3, fy = g.world.getHeight(fx, fz);
    g.world.setBlock(fx, fy, fz, window.__blockbound!.registry.blockId('blockbound:furnace'));
    const f = s.blockEntities.furnaceAt(fx, fy, fz, true)!;
    f.items = [{ item: 'blockbound:sand', count: 7 }, { item: 'blockbound:coal', count: 2 }, { item: 'blockbound:glass', count: 3 }];
    f.cookTime = 120; f.litTime = 900; f.litDuration = 1600;
    p.stats.health = 13.5; p.stats.food = 15; p.stats.saturation = 1.5; p.stats.air = 300;
    s.tick();
    const items = [...s.entities.items.values()].filter((e) => e.stack.item === 'blockbound:cobblestone').map((e) => ({ item: e.stack.item, count: e.stack.count, x: e.x, z: e.z }));
    items.sort((a, b) => a.count - b.count || a.z - b.z || a.x - b.x);
    return { furnace: { x: fx, y: fy, z: fz }, items, stats: g.stats, inv: g.inventory.slots, cook: f.cookTime };
  });
  expect(before.items.reduce((n, i) => n + i.count, 0)).toBe(10);
  // Save and quit through the pause menu, then load the world again.
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]', { timeout: 30_000 });
  await page.reload();
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry', { hasText: 'Persist3' }).click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await waitIdle(page);
  const after = await page.evaluate((fp) => {
    const g = window.__blockbound!.game!;
    const s = g.server;
    const f = s.blockEntities.furnaceAt(fp.x, fp.y, fp.z);
    const items = [...s.entities.items.values()].filter((e) => e.stack.item === 'blockbound:cobblestone').map((e) => ({ item: e.stack.item, count: e.stack.count, x: e.x, z: e.z }));
    items.sort((a, b) => a.count - b.count || a.z - b.z || a.x - b.x);
    return { items, stats: g.stats, inv: g.inventory.slots, furnace: f ? f.items : null, cook: f?.cookTime, lit: f?.litTime };
  }, before.furnace);
  // Same stacks in the same places. A drop still sliding when the snapshot was taken can move a
  // few hundredths of a block more before the save, so positions only need to match closely.
  expect(after.items.map((i) => [i.item, i.count])).toEqual(before.items.map((i) => [i.item, i.count]));
  after.items.forEach((i, n) => {
    expect(Math.abs(i.x - before.items[n].x)).toBeLessThan(0.2);
    expect(Math.abs(i.z - before.items[n].z)).toBeLessThan(0.2);
  });
  expect(after.stats.health).toBe(13.5);
  expect(after.stats.food).toBe(15);
  expect(after.inv).toEqual(before.inv);
  expect(after.inv.find((s) => s?.item === 'blockbound:golden_sword')?.damage).toBe(7);
  // The furnace kept its job and kept smelting while the world reloaded: no sand or glass lost.
  const sand = after.furnace?.[0]?.count ?? 0, glass = after.furnace?.[2]?.count ?? 0;
  expect(after.furnace?.[2]?.item).toBe('blockbound:glass');
  expect(sand).toBeLessThanOrEqual(7);
  expect(sand + glass).toBe(10);
  expect(after.lit).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
