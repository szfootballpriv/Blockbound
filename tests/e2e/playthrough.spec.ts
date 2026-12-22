import { expect, test, type Page } from '@playwright/test';
import { blockAt, collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, state, waitIdle, waitPlaying } from './helpers';

/**
 * Stage 4: one survival run in a fresh world, with real mouse and keyboard
 * input, saved and reloaded three times along the way. Each reload checks that
 * everything built, carried, worn, smelted and grown so far came back.
 *
 * Repeated gathering is stood in for by giving items through the server (marked
 * "give"); punching a log, mining stone, crafting, smelting, placing, wearing,
 * eating, bone meal, repairing, dying and respawning all go through the game's
 * own input.
 */

const WORLD = 'Run4';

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

async function emptySlot(page: Page): Promise<number> {
  return page.evaluate(() => window.__blockbound!.game!.inventory.slots.findIndex((x) => x === null));
}

async function select(page: Page, item: string): Promise<void> {
  const i = await slotOf(page, item);
  expect(i, item).toBeGreaterThanOrEqual(0);
  expect(i, item).toBeLessThan(9);
  await page.keyboard.press(`Digit${i + 1}`);
  await page.waitForTimeout(100);
}

async function clickSlot(page: Page, slot: number, opts: { right?: boolean; shift?: boolean } = {}): Promise<void> {
  const el = page.locator(`[data-testid=inventory-screen] [data-slot="${slot}"]`).first();
  if (opts.shift) await page.keyboard.down('Shift');
  await el.click({ button: opts.right ? 'right' : 'left' });
  if (opts.shift) await page.keyboard.up('Shift');
  await page.waitForTimeout(60);
}

/** Pick up the stack of `item` and right-click one into each grid cell, then put the rest back. */
async function lay(page: Page, item: string, cells: number[]): Promise<void> {
  const from = await slotOf(page, item);
  await clickSlot(page, from);
  for (const c of cells) await clickSlot(page, c, { right: true });
  await clickSlot(page, from);
}

/** Take the crafting result onto the cursor and drop it into an empty slot. */
async function takeResult(page: Page): Promise<void> {
  await expect(page.locator('[data-testid=craft-result] img')).toHaveCount(1);
  await clickSlot(page, 100);
  await clickSlot(page, await emptySlot(page));
}

/** Walk to the nearest dropped `item` (turning towards it each moment) until `n` are carried. */
async function collect(page: Page, item: string, n: number): Promise<void> {
  const id = `blockbound:${item}`;
  for (let i = 0; i < 40 && (await count(page, item)) < n; i++) {
    const near = await page.evaluate((id) => {
      const g = window.__blockbound!.game!;
      const p = g.physics;
      let best: { x: number; z: number; d: number } | null = null;
      for (const e of g.server.entities.items.values()) {
        if (e.stack.item !== id) continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (!best || d < best.d) best = { x: e.x, z: e.z, d };
      }
      if (best) { window.__blockbound!.input.takeLook(); g.yaw = Math.atan2(-(best.x - p.x), -(best.z - p.z)); g.pitch = 0; }
      return best;
    }, id);
    if (near && near.d > 0.4) {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(120);
      await page.keyboard.up('KeyW');
    } else await page.waitForTimeout(120);
  }
  if ((await count(page, item)) !== n) {
    console.log('COLLECT-FAIL', JSON.stringify(await page.evaluate((id) => {
      const g = window.__blockbound!.game!;
      const sp = g.server.players.get('local')!;
      return {
        server: sp.inventory.slots.filter((s) => s?.item === id), client: g.inventory.slots.filter((s) => s?.item === id),
        items: [...g.server.entities.items.values()].filter((e) => Math.hypot(e.x - g.physics.x, e.z - g.physics.z) < 10).map((e) => [e.stack.item, e.x.toFixed(2), e.y.toFixed(2), e.z.toFixed(2)]),
        p: [g.physics.x.toFixed(2), g.physics.y.toFixed(2), g.physics.z.toFixed(2)],
        pick: sp.inventory.slots.find((s) => s?.item === 'blockbound:wooden_pickaxe'),
      };
    }, id)));
  }
  expect(await count(page, item)).toBe(n);
}

/** Turn the camera onto a point (vanilla look direction: -sin(yaw), sin(pitch), -cos(yaw)). */
async function aim(page: Page, x: number, y: number, z: number): Promise<void> {
  await page.evaluate(([x, y, z]) => {
    const g = window.__blockbound!.game!;
    const p = g.physics;
    const dx = x - p.x, dy = y - (p.y + g.eyeAt()), dz = z - p.z;
    window.__blockbound!.input.takeLook();
    g.yaw = Math.atan2(-dx, -dz);
    g.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }, [x, y, z]);
  await page.waitForTimeout(120);
}

async function closeScreen(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  await ensurePointerLock(page);
}

async function inv(page: Page) {
  return page.evaluate(() => {
    const g = window.__blockbound!.game!;
    return { slots: g.inventory.slots, armor: g.inventory.armor ?? [], stats: g.stats };
  });
}

async function saveQuitReload(page: Page): Promise<void> {
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]', { timeout: 30_000 });
  await page.reload();
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry', { hasText: WORLD }).click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await waitIdle(page);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    g.server.mobs.spawning = false;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
  });
  await ensurePointerLock(page);
}

/**
 * Every item the player holds or wears, plus every dropped item within 48
 * blocks of `at` (farther away, water may be washing flowers into drops).
 */
async function census(page: Page, at: { x: number; z: number }): Promise<Record<string, number>> {
  return page.evaluate((at) => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    const out: Record<string, number> = {};
    const add = (s: { item: string; count: number } | null | undefined) => { if (s) out[s.item] = (out[s.item] ?? 0) + s.count; };
    p.inventory.slots.forEach(add);
    p.inventory.armor.forEach(add);
    add(p.inventory.cursor);
    for (const e of g.server.entities.items.values()) if (Math.hypot(e.x - at.x, e.z - at.z) < 48) add(e.stack);
    return out;
  }, at);
}

test('a fresh-world survival run: gather, craft, smelt, build, wear, farm, eat, repair, die and respawn, saved and reloaded three times', async ({ page }) => {
  test.setTimeout(480_000);
  const errors = collectErrors(page);
  await createWorld(page, { name: WORLD, seed: 'stage4-run' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  const X = Math.floor(spot.x), H = spot.y, Z = Math.floor(spot.z);
  const id = (n: string) => page.evaluate((n) => window.__blockbound!.registry.blockId(n), `blockbound:${n}`);
  const setBlock = async (x: number, y: number, z: number, n: string) => {
    const b = await id(n);
    await page.evaluate(([x, y, z, b]) => window.__blockbound!.game!.world.setBlock(x, y, z, b), [x, y, z, b]);
  };
  const recentre = () => page.evaluate((s) => Object.assign(window.__blockbound!.game!.physics, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0 }), spot);
  expect((await inv(page)).slots.every((s) => s === null)).toBe(true);

  // --- Day one -----------------------------------------------------------
  // A log (standing in for a tree trunk) punched out by hand and picked up.
  await setBlock(X, H, Z - 1, 'oak_log');
  await aim(page, X + 0.5, H + 0.5, Z);
  expect((await state(page)).target?.block).toBe('blockbound:oak_log');
  await page.mouse.down();
  await expect.poll(() => blockAt(page, X, H, Z - 1), { timeout: 6000, intervals: [50] }).toBe('blockbound:air');
  await page.mouse.up();
  await page.keyboard.down('KeyW');
  await expect.poll(() => count(page, 'oak_log'), { timeout: 6000 }).toBe(1);
  await page.keyboard.up('KeyW');
  await recentre();

  // give: four more logs. Planks in the inventory grid, then a crafting table.
  await give(page, 'oak_log', 4);
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=crafting-2x2]')).toBeVisible();
  await clickSlot(page, await slotOf(page, 'oak_log'));
  await clickSlot(page, 101);
  await clickSlot(page, 100, { shift: true });
  expect(await count(page, 'oak_planks')).toBe(20);
  await lay(page, 'oak_planks', [101, 102, 103, 104]);
  await takeResult(page);
  await closeScreen(page);
  expect(await count(page, 'crafting_table')).toBe(1);

  // Logs placed upright on the ground and then on their side against it (log axis).
  await give(page, 'oak_log', 2);
  await select(page, 'oak_log');
  await aim(page, X + 0.5, H, Z - 2.5);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => blockAt(page, X, H, Z - 3)).toBe('blockbound:oak_log');
  await aim(page, X + 0.5, H + 0.5, Z - 2);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => blockAt(page, X, H, Z - 2)).toBe('blockbound:oak_log_z');

  // The crafting table in front, then sticks and a wooden pickaxe at it.
  await select(page, 'crafting_table');
  await aim(page, X + 0.5, H, Z - 0.5);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => blockAt(page, X, H, Z - 1)).toBe('blockbound:crafting_table');
  await aim(page, X + 0.5, H + 0.5, Z);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  await lay(page, 'oak_planks', [102, 105]);
  await takeResult(page);
  expect(await count(page, 'stick')).toBe(4);
  await lay(page, 'oak_planks', [101, 102, 103]);
  await lay(page, 'stick', [105, 108]);
  await takeResult(page);
  await closeScreen(page);
  expect(await count(page, 'wooden_pickaxe')).toBe(1);

  // Stone (an outcrop in the lane beside the table) mined with the pickaxe:
  // cobblestone, one use of wear. The drop scatters, so walk over to it.
  for (let dz = -3; dz <= 1; dz++) {
    await setBlock(X + 1, H - 1, Z + dz, 'grass_block');
    for (let dy = 0; dy < 3; dy++) await setBlock(X + 1, H + dy, Z + dz, 'air');
  }
  await setBlock(X + 1, H, Z - 2, 'stone');
  await select(page, 'wooden_pickaxe');
  await aim(page, X + 1.5, H + 0.5, Z - 1);
  expect((await state(page)).target?.block).toBe('blockbound:stone');
  await page.mouse.down();
  await expect.poll(() => blockAt(page, X + 1, H, Z - 2), { timeout: 4000, intervals: [50] }).toBe('blockbound:air'); // let go at once: a held button starts on the next block
  await page.mouse.up();
  // Step into the middle of the lane (clear of the table's corner) and walk up to the drop.
  await page.evaluate(([x, y, z]) => Object.assign(window.__blockbound!.game!.physics, { x, y, z, vx: 0, vy: 0, vz: 0 }), [X + 1.5, H, Z + 0.5]);
  await collect(page, 'cobblestone', 1);
  await recentre();
  const pickaxeDamage = () => page.evaluate(() => {
    const s = window.__blockbound!.game!.inventory.slots.find((s) => s?.item === 'blockbound:wooden_pickaxe');
    return s ? s.damage ?? 0 : -1; // no damage field: undamaged
  });
  expect(await pickaxeDamage()).toBe(1);

  // give: seven more cobblestone, raw iron and coal. A furnace at the table.
  await give(page, 'cobblestone', 7);
  await give(page, 'raw_iron', 4);
  await give(page, 'coal', 1);
  await aim(page, X + 0.5, H + 0.5, Z);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  await lay(page, 'cobblestone', [101, 102, 103, 104, 106, 107, 108, 109]);
  await takeResult(page);
  await closeScreen(page);

  // The furnace on top of the sideways log, smelting the iron.
  await select(page, 'furnace');
  await aim(page, X + 0.5, H + 1, Z - 1.5);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => blockAt(page, X, H + 1, Z - 2)).toBe('blockbound:furnace');
  await aim(page, X + 0.5, H + 1.5, Z - 1);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=furnace]')).toBeVisible();
  await clickSlot(page, await slotOf(page, 'raw_iron'));
  await clickSlot(page, 100);
  await clickSlot(page, await slotOf(page, 'coal'));
  await clickSlot(page, 101);
  await expect.poll(() => blockAt(page, X, H + 1, Z - 2)).toBe('blockbound:lit_furnace');
  await closeScreen(page);
  const furnace = () => page.evaluate(([x, y, z]) => {
    const f = window.__blockbound!.game!.server.blockEntities.furnaceAt(x, y, z);
    return f ? { input: f.items[0]?.count ?? 0, output: f.items[2]?.count ?? 0 } : null;
  }, [X, H + 1, Z - 2]);

  // --- Save and reload #1 --------------------------------------------------
  const before1 = await inv(page);
  await saveQuitReload(page);
  expect(await blockAt(page, X, H, Z - 3)).toBe('blockbound:oak_log');
  expect(await blockAt(page, X, H, Z - 2)).toBe('blockbound:oak_log_z');
  expect(await blockAt(page, X, H, Z - 1)).toBe('blockbound:crafting_table');
  expect(await blockAt(page, X, H + 1, Z - 2)).toMatch(/blockbound:(lit_)?furnace/);
  const after1 = await inv(page);
  expect(after1.slots).toEqual(before1.slots);
  expect(await pickaxeDamage()).toBe(1);
  // The furnace kept its iron: none lost or doubled.
  const f1 = (await furnace())!;
  expect(f1.input + f1.output).toBe(4);

  // --- Day two -------------------------------------------------------------
  // Four ingots out of the furnace, iron boots at the table, worn by right-clicking.
  await expect.poll(async () => (await furnace())!.output, { timeout: 60_000 }).toBe(4);
  await aim(page, X + 0.5, H + 1.5, Z - 1);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=furnace]')).toBeVisible();
  await clickSlot(page, 102, { shift: true });
  await closeScreen(page);
  expect(await count(page, 'iron_ingot')).toBe(4);
  await aim(page, X + 0.5, H + 0.5, Z);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
  await lay(page, 'iron_ingot', [104, 106, 107, 109]);
  await takeResult(page);
  await closeScreen(page);
  await select(page, 'iron_boots');
  await look(page, 0, 40);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await inv(page)).armor[3]?.item).toBe('blockbound:iron_boots');
  await expect(page.locator('[data-testid=armor]')).toHaveAttribute('data-points', '2');

  // give: a bone. Bone meal in the inventory grid, then on a freshly planted crop.
  await give(page, 'bone', 1);
  await page.keyboard.press('KeyE');
  await clickSlot(page, await slotOf(page, 'bone'));
  await clickSlot(page, 101);
  await clickSlot(page, 100, { shift: true });
  await closeScreen(page);
  expect(await count(page, 'bone_meal')).toBe(3);
  for (let dy = 0; dy < 3; dy++) await setBlock(X + 1, H + dy, Z, 'air');
  await setBlock(X + 1, H - 1, Z - 1, 'farmland');
  await setBlock(X + 1, H, Z - 1, 'wheat_0');
  await setBlock(X + 1, H + 1, Z - 1, 'air');
  await select(page, 'bone_meal');
  await aim(page, X + 1.7, H + 0.06, Z - 0.3); // clear of the crafting table's corner
  expect((await state(page)).target?.block).toBe('blockbound:wheat_0');
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => blockAt(page, X + 1, H, Z - 1)).not.toBe('blockbound:wheat_0');
  const wheat = await blockAt(page, X + 1, H, Z - 1);
  expect(Number(wheat.split('_')[1])).toBeGreaterThanOrEqual(2);
  expect(await count(page, 'bone_meal')).toBe(2);

  // Hungry: eat bread by holding right click.
  await page.evaluate(() => {
    const p = window.__blockbound!.game!.server.players.get('local')!;
    p.stats.food = 12; p.stats.saturation = 0; p.stats.exhaustion = 0;
  });
  await give(page, 'bread', 1);
  await select(page, 'bread');
  await look(page, 0, 40);
  await page.mouse.down({ button: 'right' });
  await expect.poll(async () => (await inv(page)).stats.food, { timeout: 4000 }).toBe(17);
  await page.mouse.up({ button: 'right' });

  // A mob hit: the boots take 2 points off and wear by one.
  const dealt = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.stats.invulnerable = 0;
    const d = g.server.damage(p, 5, 'mob');
    g.server.tick();
    return d;
  });
  // f = 2 (no toughness), g = max(2 - 5/2, 2 * 0.2) = 0.4.
  expect(dealt).toBeCloseTo(5 * (1 - 0.4 / 25), 4);
  await expect.poll(async () => (await inv(page)).armor[3]?.damage).toBe(1);

  // --- Save and reload #2 --------------------------------------------------
  const before2 = await inv(page);
  const stage = async () => Number(/^blockbound:wheat_(\d)$/.exec(await blockAt(page, X + 1, H, Z - 1))?.[1] ?? -1);
  const sown = await stage();
  await saveQuitReload(page);
  const after2 = await inv(page);
  expect(after2.slots).toEqual(before2.slots);
  expect(after2.armor[3]).toMatchObject({ item: 'blockbound:iron_boots', damage: 1 });
  expect(after2.stats.food).toBe(before2.stats.food);
  expect(after2.stats.health).toBeCloseTo(before2.stats.health, 0);
  // Still there and no smaller; it may have grown a stage in the seconds around the reload.
  expect([sown, sown + 1]).toContain(await stage());
  expect(sown).toBeGreaterThanOrEqual(Number(wheat.split('_')[1]));
  await expect(page.locator('[data-testid=armor]')).toHaveAttribute('data-points', '2');

  // --- Day three -----------------------------------------------------------
  // give: a badly worn second pickaxe. Two pickaxes in the grid repair into one.
  await give(page, 'wooden_pickaxe', 1, 50);
  await page.keyboard.press('KeyE');
  const picks = await page.evaluate(() => window.__blockbound!.game!.inventory.slots.flatMap((s, i) => (s?.item === 'blockbound:wooden_pickaxe' ? [i] : [])));
  expect(picks).toHaveLength(2);
  await clickSlot(page, picks[0]);
  await clickSlot(page, 101);
  await clickSlot(page, picks[1]);
  await clickSlot(page, 102);
  await takeResult(page);
  await closeScreen(page);
  expect(await count(page, 'wooden_pickaxe')).toBe(1);
  expect(await pickaxeDamage()).toBe(0); // 58 + 9 left, +5%: back to full

  // Death: everything is dropped; the death screen respawns the player.
  const carried = await census(page, spot);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.stats.invulnerable = 0;
    g.server.damage(p, 100, 'generic');
    g.server.tick();
  });
  await expect(page.locator('[data-testid=death-screen]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-testid=respawn]')).toBeEnabled({ timeout: 3000 });
  await page.click('[data-testid=respawn]');
  await expect(page.locator('[data-testid=death-screen]')).toBeHidden();
  await waitPlaying(page);
  const respawned = await inv(page);
  expect(respawned.armor.every((s) => !s)).toBe(true);
  expect([respawned.stats.health, respawned.stats.food]).toEqual([20, 20]);
  // Every item is either on the ground or (respawning close by) picked up again.
  expect(await census(page, spot)).toEqual(carried);

  // --- Save and reload #3 --------------------------------------------------
  await page.waitForTimeout(500);
  const atSave = await census(page, spot);
  await saveQuitReload(page);
  expect(await census(page, spot)).toEqual(atSave);
  expect((await inv(page)).stats.health).toBe(20);
  expect(await blockAt(page, X, H, Z - 1)).toBe('blockbound:crafting_table');
  // Lit or not, depending on whether the coal (80 s) has burnt out by now.
  expect(await blockAt(page, X, H + 1, Z - 2)).toMatch(/^blockbound:(lit_)?furnace$/);
  expect(errors).toEqual([]);
});
