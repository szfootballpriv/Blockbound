import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, waitIdle } from './helpers';

/**
 * Hostile mobs on desktop: at night a zombie walks up and hits the player,
 * a skeleton draws and shoots arrows that fly (rendered) and hurt, zombies
 * catch fire in daylight, and the player's own bow is drawn with the right
 * mouse button (the view narrows) and shoots an arrow into a zombie.
 */

/** A flat, open 31 x 31 grass field around the player, at night, with natural spawning off. */
async function field(page: Page, time = 18000): Promise<{ x: number; y: number; z: number }> {
  const at = await page.evaluate((time) => {
    const g = window.__blockbound!.game!, w = g.world, id = window.__blockbound!.registry.blockId;
    g.server.mobs.spawning = false;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
    const p = g.physics;
    const x0 = Math.floor(p.x), z0 = Math.floor(p.z), y0 = Math.floor(p.y) + 1;
    for (let x = x0 - 15; x <= x0 + 15; x++) for (let z = z0 - 15; z <= z0 + 15; z++) {
      w.setBlock(x, y0 - 2, z, id('blockbound:dirt'));
      w.setBlock(x, y0 - 1, z, id('blockbound:grass_block'));
      for (let y = y0; y < y0 + 10; y++) w.setBlock(x, y, z, id('blockbound:air'));
    }
    Object.assign(p, { x: x0 + 0.5, y: y0, z: z0 + 0.5, vx: 0, vy: 0, vz: 0, flying: false });
    g.server.setDayTime(time);
    return { x: x0 + 0.5, y: y0, z: z0 + 0.5 };
  }, time);
  await page.waitForTimeout(500);
  return at;
}

const health = (page: Page) => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.stats.health);

async function give(page: Page, slot: number, item: string, count = 1): Promise<void> {
  await page.evaluate(([slot, item, count]) => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.inventory.setSlot(slot as number, { item: `blockbound:${item}`, count: count as number });
    p.sent.invDirty = true;
    g.server.tick();
  }, [slot, item, count] as const);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 }));
  });
});

test('at night a zombie walks up, raises its arms and hits; a skeleton shoots arrows that fly and hurt', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'hostile-e2e' });
  await waitIdle(page);
  const at = await field(page);
  const zombie = await page.evaluate((at) => window.__blockbound!.game!.server.spawnMob('zombie', at.x, at.y, at.z - 9, 0).id, at);
  await look(page, 0, -5);
  // It notices the player, closes in and strikes: 3 damage on Normal.
  await expect.poll(() => page.evaluate((id) => {
    const g = window.__blockbound!.game!;
    return g.server.mobs.mobs.get(id)!.target;
  }, zombie), { timeout: 30_000 }).toBe('local');
  await expect.poll(() => page.evaluate((id) => {
    const r = (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { flags: number }> }).mobs.get(id);
    return r ? r.flags & 4 : -1;
  }, zombie), { timeout: 20_000 }).toBe(4);
  await page.screenshot({ path: test.info().outputPath('zombie-coming.png') });
  await expect.poll(() => health(page), { timeout: 60_000 }).toBeLessThanOrEqual(17);
  expect(await page.evaluate(() => window.__blockbound!.game!.stats.health)).toBeLessThan(20);
  // Out of the way: the zombie goes, a skeleton stands 10 blocks off.
  const skeleton = await page.evaluate(([at, zombie]) => {
    const g = window.__blockbound!.game!;
    g.server.mobs.remove(g.server.mobs.mobs.get(zombie as number)!);
    const p = g.server.players.get('local')!;
    p.stats.health = 20;
    return g.server.spawnMob('skeleton', (at as { x: number }).x, (at as { y: number }).y, (at as { z: number }).z - 10, 0).id;
  }, [at, zombie] as const);
  // It draws (the bow pose flag), looses an arrow that the client renders in flight, and hits.
  await expect.poll(() => page.evaluate((id) => {
    const r = (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { flags: number }> }).mobs.get(id);
    return r ? r.flags & 32 : -1;
  }, skeleton), { timeout: 30_000 }).toBe(32);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.arrows.count), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('skeleton-shooting.png') });
  await expect.poll(async () => {
    const s = await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; return { h: p.stats.health, cause: p.stats.lastCause }; });
    return s.h < 20 && s.cause === 'arrow';
  }, { timeout: 60_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('zombies burn in the sun; a spider ignores you by day', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'hostile-e2e' });
  await waitIdle(page);
  const at = await field(page, 6000);
  const [zombie, spider] = await page.evaluate((at) => {
    const g = window.__blockbound!.game!;
    return [g.server.spawnMob('zombie', at.x - 2, at.y, at.z - 6, 0).id, g.server.spawnMob('spider', at.x + 2, at.y, at.z - 6, 0).id];
  }, at);
  await look(page, 0, -10);
  // The client sees the fire flag and draws flames around it.
  await expect.poll(() => page.evaluate((id) => {
    const r = (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { flags: number }> }).mobs.get(id);
    return r ? r.flags & 1 : -1;
  }, zombie), { timeout: 30_000 }).toBe(1);
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('burning.png') });
  expect(await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)?.target ?? null, spider)).toBeNull();
  expect(errors).toEqual([]);
});

test('drawing a bow narrows the view and the released arrow hits a zombie', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'hostile-e2e' });
  await waitIdle(page);
  const at = await field(page, 6000);
  await give(page, 0, 'bow');
  await give(page, 1, 'arrow', 4);
  await page.keyboard.press('Digit1');
  // A target 6 blocks ahead, shaded so it does not burn, with no AI so it stands still.
  const zombie = await page.evaluate((at) => {
    const g = window.__blockbound!.game!;
    g.world.setBlock(Math.floor(at.x), at.y + 6, Math.floor(at.z) - 6, window.__blockbound!.registry.blockId('blockbound:stone'));
    const m = g.server.spawnMob('zombie', at.x, at.y, at.z - 6, 0);
    m.noAi = true;
    return m.id;
  }, at);
  await ensurePointerLock(page);
  await look(page, 0, 4);
  const fov0 = await page.evaluate(() => window.__blockbound!.game!.renderer.camera.fov);
  await page.mouse.down({ button: 'right' });
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.eating ?? 0), { timeout: 20_000 }).toBeGreaterThanOrEqual(22);
  expect(await page.evaluate(() => window.__blockbound!.game!.interaction.useKind)).toBe('bow');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__blockbound!.game!.renderer.camera.fov)).toBeLessThan(fov0 * 0.9);
  await page.screenshot({ path: test.info().outputPath('bow-drawn.png') });
  await page.mouse.up({ button: 'right' });
  await expect.poll(() => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)?.health ?? 0, zombie), { timeout: 20_000 }).toBeLessThan(20);
  // An arrow was used and the bow wore by one.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots[1]?.count)).toBe(3);
  expect(await page.evaluate(() => window.__blockbound!.game!.inventory.slots[0]?.damage)).toBe(1);
  // The view widens again.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.renderer.camera.fov)).toBeGreaterThan(fov0 * 0.97);
  expect(errors).toEqual([]);
});

test('worn armor, held items, a skeleton’s bow and effect swirls are drawn on mobs', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'hostile-e2e' });
  await waitIdle(page);
  const at = await field(page);
  const ids = await page.evaluate((at) => {
    const g = window.__blockbound!.game!;
    const z = g.server.spawnMob('zombie', at.x - 1.5, at.y, at.z - 5, Math.PI);
    for (const [slot, piece] of [['head', 'helmet'], ['chest', 'chestplate'], ['legs', 'leggings'], ['feet', 'boots']] as const) z.setEquip(slot, { item: `blockbound:iron_${piece}`, count: 1 });
    z.setEquip('mainhand', { item: 'blockbound:iron_sword', count: 1 });
    const s = g.server.spawnMob('skeleton', at.x + 1.5, at.y, at.z - 5, Math.PI);
    s.setEquip('mainhand', { item: 'blockbound:bow', count: 1 });
    const sp = g.server.spawnMob('spider', at.x, at.y, at.z - 8, Math.PI);
    sp.addEffect('speed', -1, 0);
    for (const m of [z, s, sp]) m.noAi = true;
    return { z: z.id, s: s.id };
  }, at);
  await look(page, 0, -5);
  type R = { armorKey: (string | null)[]; heldId: string | null; held: unknown; material: { uniforms: { uHideHeld: { value: number } } } };
  const replica = (id: number) => page.evaluate((id) => {
    const r = (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, R> }).mobs.get(id);
    return r ? { armor: r.armorKey, held: r.heldId, mesh: !!r.held, hideBow: r.material.uniforms.uHideHeld.value } : null;
  }, id);
  await expect.poll(() => replica(ids.z), { timeout: 10_000 }).toEqual({ armor: ['head:iron', 'chest:iron', 'legs:iron', 'feet:iron'], held: 'blockbound:iron_sword', mesh: true, hideBow: 1 });
  // The skeleton's own carved bow shows; swapping it for a sword hides the bow and draws the sword.
  expect(await replica(ids.s)).toEqual({ armor: [null, null, null, null], held: null, mesh: false, hideBow: 0 });
  await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.setEquip('mainhand', { item: 'blockbound:stone_sword', count: 1 }), ids.s);
  await expect.poll(() => replica(ids.s), { timeout: 10_000 }).toEqual({ armor: [null, null, null, null], held: 'blockbound:stone_sword', mesh: true, hideBow: 1 });
  // The spider's speed swirls rise around it.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.particles.liveCount), { timeout: 10_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('equipment.png') });
  expect(errors).toEqual([]);
});
