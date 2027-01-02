import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** Stage 5 J: sea life with real keyboard and mouse input. */

/** A pool high up with the player on its edge, looking over the water towards -z. */
async function pool(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!, id = (n: string) => window.__blockbound!.registry.blockId(`blockbound:${n}`);
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z), y = 140;
    for (let x = x0 - 9; x <= x0 + 9; x++) for (let z = z0 - 9; z <= z0 + 11; z++) for (let k = 1; k <= 7; k++) {
      const inside = x > x0 - 9 && x < x0 + 9 && z > z0 - 9 && z < z0 + 8 && k < 7;
      g.world.setBlock(x, y - k, z, id(inside ? 'water' : 'stone'));
    }
    s.teleport(p, x0 + 0.5, y, z0 + 8.5);
  });
  await waitIdle(page);
}
const spawn = (page: Page, type: string, dx: number, dy: number, dz: number, still: boolean, variant = '') => page.evaluate(([type, dx, dy, dz, still, variant]) => {
  const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
  const m = g.server.mobs.spawn(type as 'cod', p.x + (dx as number), p.y + (dy as number), p.z + (dz as number), 0);
  m.persistent = true; m.noAi = still as boolean;
  if (variant) { m.variant = variant as string; m.extraVersion++; }
  return m.id;
}, [type, dx, dy, dz, still, variant] as const);
const put = (page: Page, item: string) => page.evaluate((item) => {
  const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
  p.inventory.setSlot(p.inventory.selected, { item: `blockbound:${item}`, count: 1 });
  p.sent.invDirty = true;
}, item);
const held = (page: Page) => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return i.slots[i.selected] ?? null; });
const count = (page: Page, type: string) => page.evaluate((t) => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type === t && !m.removed).map((m) => m.variant), type);

test('a tropical fish goes into a bucket and out again; pufferfish swell and sting; dolphins lend grace', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'waterlife' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await pool(page);

  const fish = await spawn(page, 'tropical_fish', 0, -0.6, -1.6, true, 'betty:red:white');
  await put(page, 'water_bucket');
  await look(page, 0, -55);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(fish);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:tropical_fish_bucket');
  expect(await count(page, 'tropical_fish')).toEqual([]);
  await page.waitForTimeout(300);
  await look(page, 0, -80); // at the stone edge: a full bucket needs something solid (vanilla)
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:bucket');
  expect(await count(page, 'tropical_fish')).toEqual(['betty:red:white']);

  // Into the water with a pufferfish.
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = g.server.players.get('local')!; g.server.teleport(p, p.x, p.y - 4, p.z - 5); });
  await page.waitForTimeout(500);
  const puffer = await spawn(page, 'pufferfish', 0.5, 0.5, 0, false);
  await expect.poll(() => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)?.puff, puffer), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.effects.includes('poison')), { timeout: 15_000 }).toBe(true);
  await page.evaluate((id) => { const s = window.__blockbound!.game!.server; s.mobs.remove(s.mobs.mobs.get(id)!); s.players.get('local')!.stats.effects.clear(); }, puffer);

  // Swim along with a dolphin.
  await spawn(page, 'dolphin', 1.5, 0, -3, false);
  await look(page, 0, 0);
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.effects.includes('dolphins_grace')), { timeout: 15_000 }).toBe(true);
  await page.keyboard.up('KeyW');

  // Nausea turns the view and lets it go again.
  const skew = () => page.evaluate(() => Math.abs(window.__blockbound!.game!.renderer.camera.projectionMatrix.elements[4]));
  await page.evaluate(() => { window.__blockbound!.game!.server.players.get('local')!.stats.addEffect('nausea', 100, 0); });
  await expect.poll(skew, { timeout: 15_000 }).toBeGreaterThan(0.005);
  await expect.poll(skew, { timeout: 20_000 }).toBe(0);
  expect(errors).toEqual([]);
});

test('an axolotl eats from the bucket, rides in one and plays dead; turtle eggs hatch on the beach', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'turtlebeach' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await pool(page);
  const edge = await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; return [p.x, p.y, p.z] as const; });

  const lotl = await spawn(page, 'axolotl', 0, -0.6, -1.6, true, 'cyan');
  await put(page, 'tropical_fish_bucket');
  await look(page, 0, -55);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null)).toBe(lotl);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:water_bucket');
  expect(await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.inLove > 0, lotl)).toBe(true);
  await page.waitForTimeout(400);
  await page.mouse.click(640, 360, { button: 'right' }); // and into the bucket with it
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:axolotl_bucket');
  expect(await count(page, 'axolotl')).toEqual([]);
  await page.waitForTimeout(300);
  await look(page, 0, -80);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:bucket');
  expect(await count(page, 'axolotl')).toEqual(['cyan']);
  // Playing dead reaches the client.
  const seen = await page.evaluate(async () => {
    const g = window.__blockbound!.game!, m = [...g.server.mobs.mobs.values()].find((o) => o.type === 'axolotl')!;
    m.noAi = true; m.setPlayDead(1000);
    await new Promise((r) => setTimeout(r, 800));
    return (g as unknown as { mobs: { mobs: Map<number, { extra: { stage?: number } | null }> } }).mobs.mobs.get(m.id)?.extra?.stage;
  });
  expect(seen).toBe(1);

  // Eggs put down by hand, one on another, and hatched.
  // (What was poured out runs over the edge and carries the player along: it is mopped up, and they stand where they stood.)
  await page.evaluate(([x, y, z]) => {
    for (const m of [...window.__blockbound!.game!.server.mobs.mobs.values()]) window.__blockbound!.game!.server.mobs.remove(m); // (the axolotl lies where the eggs are to go)
    const g = window.__blockbound!.game!, p = g.server.players.get('local')!, id = (n: string) => window.__blockbound!.registry.blockId(`blockbound:${n}`);
    for (let dy = 0; dy < 3; dy++) for (let dx = -12; dx <= 12; dx++) for (let dz = -20; dz <= 8; dz++) if (g.world.getBlock(Math.floor(x) + dx, y + dy, Math.floor(z) + dz)) g.world.setBlock(Math.floor(x) + dx, y + dy, Math.floor(z) + dz, 0);
    g.server.teleport(p, x, y, z);
    for (let x = -3; x <= 3; x++) for (let z = 1; z <= 3; z++) { g.world.setBlock(Math.floor(p.x) + x, 138, Math.floor(p.z) + z - 1, id('stone')); g.world.setBlock(Math.floor(p.x) + x, 139, Math.floor(p.z) + z - 1, id('sand')); }
    p.inventory.setSlot(p.inventory.selected, { item: 'blockbound:turtle_egg', count: 3 }); p.sent.invDirty = true;
  }, edge);
  await expect.poll(() => page.evaluate(([x, , z]) => { const q = window.__blockbound!.game!.physics; return Math.hypot(q.x - x, q.z - z) < 0.05 && q.onGround; }, edge)).toBe(true);
  await page.waitForTimeout(300); // (being put there sets the eyes back too)
  await look(page, 180, -45);
  await page.waitForTimeout(400);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.count).toBe(2);
  await page.waitForTimeout(400);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.count).toBe(1);
  const young = await page.evaluate(async () => {
    const g = window.__blockbound!.game!, p = g.server.players.get('local')!, x0 = Math.floor(p.x), z0 = Math.floor(p.z), egg = window.__blockbound!.registry.blockId('blockbound:turtle_egg');
    const sim = (g.server as unknown as { sim: { randomTick(x: number, y: number, z: number, id: number): void } }).sim;
    g.server.setDayTime(21800);
    for (let x = x0 - 2; x <= x0 + 2; x++) for (let z = z0; z <= z0 + 4; z++) for (let i = 0; i < 3; i++) if (g.world.getBlock(x, 140, z) >= egg && g.world.getBlock(x, 140, z) < egg + 12) sim.randomTick(x, 140, z, g.world.getBlock(x, 140, z));
    return [...g.server.mobs.mobs.values()].filter((m) => m.type === 'turtle' && m.baby).length;
  });
  expect(young).toBe(2);
  expect(errors).toEqual([]);
});
