import { expect, test, type Page } from '@playwright/test';
import { blockAt, collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, state, waitIdle } from './helpers';

/**
 * Stage 5 H: the new land animals and what they need (sweet berry bushes,
 * rabbit and fish food), played with real mouse and keyboard input.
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

async function select(page: Page, item: string): Promise<void> {
  const i = await page.evaluate((id) => window.__blockbound!.game!.inventory.slots.findIndex((s) => s?.item === id), `blockbound:${item}`);
  expect(i).toBeGreaterThanOrEqual(0);
  expect(i).toBeLessThan(9);
  await page.keyboard.press(`Digit${i + 1}`);
  await page.waitForTimeout(100);
}

const count = (page: Page, item: string) => page.evaluate((id) => window.__blockbound!.game!.inventory.slots.reduce((n, s) => n + (s?.item === id ? s.count : 0), 0), `blockbound:${item}`);
const rightClick = async (page: Page) => { await page.mouse.click(640, 360, { button: 'right' }); await page.waitForTimeout(250); };

test('sweet berries: plant, grow with bone meal, pick, and get slowed and pricked walking through bushes', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'berries' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'sweet_berries', 4);
  await give(page, 'bone_meal', 8);

  // Plant on the grass two blocks ahead.
  await select(page, 'sweet_berries');
  await look(page, 0, -35);
  const ground = (await state(page)).target!;
  expect(ground.block).toMatch(/grass_block|dirt/);
  await rightClick(page);
  const at = { x: ground.x, y: ground.y + 1, z: ground.z };
  expect(await blockAt(page, at.x, at.y, at.z)).toBe('blockbound:sweet_berry_bush_0');
  expect(await count(page, 'sweet_berries')).toBe(3);

  // Bone meal grows it a stage per use.
  await select(page, 'bone_meal');
  await look(page, 0, -28);
  expect((await state(page)).target?.block).toBe('blockbound:sweet_berry_bush_0');
  for (const stage of [1, 2, 3]) {
    await rightClick(page);
    expect(await blockAt(page, at.x, at.y, at.z)).toBe(`blockbound:sweet_berry_bush_${stage}`);
  }
  expect(await count(page, 'bone_meal')).toBe(5);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/h1-berry-bush.png' });

  // Pick: berries pop out, the bush goes back to stage 1. Walk over the drops to collect them.
  await rightClick(page);
  expect(await blockAt(page, at.x, at.y, at.z)).toBe('blockbound:sweet_berry_bush_1');
  const popped = await page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()]
    .filter((e) => e.stack.item === 'blockbound:sweet_berries').reduce((n, e) => n + e.stack.count, 0));
  const picked = (await count(page, 'sweet_berries')) - 3 + popped;
  expect(picked).toBeGreaterThanOrEqual(2);
  expect(picked).toBeLessThanOrEqual(3);

  // A row of ripe bushes straight ahead: walking into them crawls and hurts.
  await page.evaluate(([s, id]) => {
    const g = window.__blockbound!.game!;
    for (let k = 1; k <= 5; k++) g.world.setBlock(Math.floor(s.x), s.y, Math.floor(s.z) - k, id);
    for (const e of [...g.server.entities.items.values()]) g.server.entities.remove(e);
  }, [spot, await page.evaluate(() => window.__blockbound!.registry.blockId('blockbound:sweet_berry_bush_3'))] as const);
  await page.evaluate((s) => Object.assign(window.__blockbound!.game!.physics, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0 }), spot);
  await look(page, 0, -10);
  await page.waitForTimeout(300);
  const z0 = (await state(page)).z;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'test-results/h1-berry-walk.png' });
  await page.keyboard.up('KeyW');
  const walked = z0 - (await state(page)).z;
  // Free walking covers about 8.6 blocks in 2 s. In a bush (vanilla makeStuckInBlock 0.8 x 0.75 x 0.8)
  // velocity is reset every tick and the move scaled by 0.8: about 0.106 blocks a tick, 2.1 a second.
  expect(walked).toBeGreaterThan(2.5);
  expect(walked).toBeLessThan(5.5);
  expect(await page.evaluate(() => window.__blockbound!.game!.stats.health)).toBeLessThan(20);
  expect(errors).toEqual([]);
});

test('wolf: tame with bones, collar, sit and stand, dye, heal and follow', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'bone', 64);
  await give(page, 'blue_dye', 2);
  await give(page, 'beef', 3);
  // A wolf held still two blocks ahead.
  const id = await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    const m = s.mobs.spawn('wolf', g.physics.x, g.physics.y, g.physics.z - 2, Math.PI);
    m.noAi = true;
    return m.id;
  });
  const wolf = () => page.evaluate((id) => {
    const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!;
    return { owner: m.owner, sit: m.orderedToSit, collar: m.collar, health: m.health, x: m.x, z: m.z };
  }, id);
  await look(page, 0, -32);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(id);

  // Bones until it takes to us: one bone a try.
  await select(page, 'bone');
  let tries = 0;
  while ((await wolf()).owner === null && tries < 40) { await rightClick(page); tries++; }
  expect((await wolf())).toMatchObject({ owner: 'local', sit: true, collar: 'red', health: 40 });
  expect(await count(page, 'bone')).toBe(64 - tries);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/h2-wolf-tamed.png' });

  // Dye the collar; meat heals it.
  await select(page, 'blue_dye');
  await rightClick(page);
  expect((await wolf()).collar).toBe('blue');
  expect(await count(page, 'blue_dye')).toBe(1);
  await page.evaluate((id) => { window.__blockbound!.game!.server.mobs.mobs.get(id)!.health = 20; }, id);
  await select(page, 'beef');
  await rightClick(page);
  expect((await wolf()).health).toBe(26);
  expect(await count(page, 'beef')).toBe(2);

  // An empty hand tells it to stand, and it comes along.
  await page.keyboard.press('Digit9');
  await page.waitForTimeout(100);
  await rightClick(page);
  expect((await wolf()).sit).toBe(false);
  await page.evaluate((id) => {
    const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id)!;
    m.x += 14; // left far behind, on the surface: it teleports to us
    m.y = g.world.getHeight(Math.floor(m.x), Math.floor(m.z));
    m.noAi = false;
  }, id);
  await expect.poll(async () => { const w = await wolf(); const p = await state(page); return Math.hypot(w.x - p.x, w.z - p.z); }, { timeout: 20_000 }).toBeLessThan(4);

  // Saved with the world.
  const saved = await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.save(), id);
  expect(saved).toMatchObject({ mob: 'wolf', owner: 'local', collar: 'blue' });
  expect(errors).toEqual([]);
});

test('rabbit: hops along the ground, bolts from the player, and is drawn mid-leap', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  const id = await page.evaluate((s) => {
    const g = window.__blockbound!.game!, sv = g.server;
    const m = sv.mobs.spawn('rabbit', s.x, s.y, s.z - 3, 0);
    return m.id;
  }, spot);
  // Watch the client's own copy for five seconds: it leaves the ground, leaps, and ends up farther off.
  const seen = await page.evaluate(async (id) => {
    const g = window.__blockbound!.game!;
    const r = () => (g.mobs as unknown as { mobs: Map<number, { x: number; y: number; z: number; hop: number }> }).mobs.get(id)!;
    let leaps = 0, air = 0, far = 0, was = 0;
    for (const end = performance.now() + 5000; performance.now() < end;) {
      await new Promise((f) => requestAnimationFrame(f));
      const m = r();
      if (!m) continue;
      if (m.hop > 0 && was === 0) leaps++;
      was = m.hop;
      if (m.y % 1 > 0.05) air++;
      far = Math.max(far, Math.hypot(m.x - g.physics.x, m.z - g.physics.z));
    }
    return { leaps, air, far };
  }, id);
  expect(seen.leaps).toBeGreaterThan(2);
  expect(seen.air).toBeGreaterThan(5);
  expect(seen.far).toBeGreaterThan(6);
  expect(errors).toEqual([]);
});
