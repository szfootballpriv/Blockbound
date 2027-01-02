import { expect, test, type Page } from '@playwright/test';
import { bambooShiftX, bambooShiftZ } from '../../src/world/blocks';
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
  // Lying there or picked up already, counted in one go so none is counted twice.
  const picked = await page.evaluate(() => {
    const s = window.__blockbound!.game!.server, berry = 'blockbound:sweet_berries';
    return [...s.entities.items.values()].reduce((n, e) => n + (e.stack.item === berry ? e.stack.count : 0), 0)
      + s.players.get('local')!.inventory.slots.reduce((n, i) => n + (i?.item === berry ? i.count : 0), 0) - 3;
  });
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
      if (m.hop > was) leaps++; // it counts down from 10, so a rise is a new leap (at few frames a second it is rarely caught at 0)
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

test('fox: creeps up on a chicken and pounces, carries off what it dropped, and sleeps through the day', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  // A lawn in the sky, so no hill or stray animal gets in the way; the player stands at its edge, trusted.
  const fox = await page.evaluate(() => {
    const app = window.__blockbound!, g = app.game!, sv = g.server, w = g.world;
    sv.mobs.spawning = false;
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), y = 120;
    const grass = app.registry.blockId('blockbound:grass_block');
    for (let x = px - 11; x <= px + 11; x++) for (let z = pz - 16; z <= pz + 4; z++) w.setBlock(x, y - 1, z, grass);
    g.physics.x = px + 0.5; g.physics.y = y; g.physics.z = pz + 2.5; g.physics.vy = 0;
    const p = sv.players.get('local')!;
    p.x = g.physics.x; p.y = y; p.z = g.physics.z;
    sv.setDayTime(18000);
    const m = sv.mobs.spawn('fox', px - 6.5, y, pz - 8.5, 0);
    m.trusted = ['local'];
    const c = sv.mobs.spawn('chicken', px + 6.5, y, pz - 8.5, 0);
    c.noAi = true;
    return { id: m.id, prey: c.id, px, pz, y };
  });
  type Rep = { y: number; flags: number; skin: string; held: unknown; heldId: string | null };
  const hunt = await page.evaluate(async ({ id, prey, y }) => {
    const g = window.__blockbound!.game!;
    const mobs = (g.mobs as unknown as { mobs: Map<number, Rep> }).mobs;
    let crouch = 0, pounce = 0, peak = 0;
    for (const end = performance.now() + 60_000; performance.now() < end;) {
      await new Promise((f) => requestAnimationFrame(f));
      const m = mobs.get(id);
      if (!m) continue;
      if (m.flags & 8192) crouch++;
      if (m.flags & 65536) { pounce++; peak = Math.max(peak, m.y - y); }
      if (!g.server.mobs.mobs.has(prey) && m.heldId) break;
    }
    const m = mobs.get(id)!;
    return { crouch, pounce, peak, killed: !g.server.mobs.mobs.has(prey), heldId: m?.heldId, drawn: !!m?.held };
  }, fox);
  expect(hunt.crouch).toBeGreaterThan(3);
  expect(hunt.pounce).toBeGreaterThan(3);
  expect(hunt.peak).toBeGreaterThan(1.5);
  expect(hunt.killed).toBe(true);
  expect(['blockbound:chicken', 'blockbound:feather']).toContain(hunt.heldId);
  expect(hunt.drawn).toBe(true);

  // Morning, with a roof over the whole lawn: it curls up with its eyes shut.
  await page.evaluate(({ px, pz, y }) => {
    const app = window.__blockbound!, g = app.game!;
    const planks = app.registry.blockId('blockbound:oak_planks');
    for (let x = px - 11; x <= px + 11; x++) for (let z = pz - 16; z <= pz + 4; z++) g.world.setBlock(x, y + 4, z, planks);
    g.server.setDayTime(3000);
  }, fox);
  await page.waitForFunction((id) => {
    const m = (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { flags: number; skin: string }> }).mobs.get(id);
    return !!m && (m.flags & 16384) !== 0 && m.skin === 'red:asleep';
  }, fox.id, { timeout: 90_000 });
  expect(errors).toEqual([]);
});

test('cat: tame with raw fish, wear a collar, stand up and curl up on a bed', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'cod', 64);
  const id = await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    const m = s.mobs.spawn('cat', g.physics.x, g.physics.y, g.physics.z - 2, Math.PI);
    m.noAi = true;
    return m.id;
  });
  const cat = () => page.evaluate((id) => {
    const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id)!;
    const r = (g.mobs as unknown as { mobs: Map<number, { flags: number; skin: string; y: number }> }).mobs.get(id)!;
    return { owner: m.owner, sit: m.orderedToSit, flags: r.flags, skin: r.skin, up: r.y - g.physics.y };
  }, id);
  await look(page, 0, -38);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(id);
  await select(page, 'cod');
  let tries = 0;
  while ((await cat()).owner === null && tries < 40) { await rightClick(page); tries++; }
  expect(await cat()).toMatchObject({ owner: 'local', sit: true });
  expect(await count(page, 'cod')).toBe(64 - tries);
  await page.keyboard.press('Digit9');
  await page.waitForTimeout(100);
  await rightClick(page);
  expect((await cat()).sit).toBe(false);

  // A bed three blocks off: before long it is asleep on top of it.
  await page.evaluate((id) => {
    const app = window.__blockbound!, g = app.game!;
    const x = Math.floor(g.physics.x) - 2, y = Math.floor(g.physics.y), z = Math.floor(g.physics.z) - 2;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -2; dz <= 1; dz++) { g.world.setBlock(x + dx, y - 1, z + dz, app.registry.blockId('blockbound:grass_block')); g.world.setBlock(x + dx, y, z + dz, 0); g.world.setBlock(x + dx, y + 1, z + dz, 0); }
    g.world.setBlock(x, y, z, app.registry.blockId('blockbound:white_bed_foot_north'));
    g.world.setBlock(x, y, z - 1, app.registry.blockId('blockbound:white_bed_head_north'));
    g.server.mobs.mobs.get(id)!.noAi = false;
  }, id);
  await expect.poll(async () => { const c = await cat(); return (c.flags & 262144) !== 0 && c.skin.endsWith(':asleep') && c.up > 0.5; }, { timeout: 40_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('parrot: tame with seeds, sit, fly after its owner onto a shoulder, shaken off by a fall', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await give(page, 'wheat_seeds', 64);
  await give(page, 'wheat_seeds', 64);
  const id = await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    const m = s.mobs.spawn('parrot', g.physics.x, g.physics.y, g.physics.z - 2, Math.PI);
    m.noAi = true;
    return m.id;
  });
  const bird = () => page.evaluate((id) => {
    const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id);
    const flying = [...(g.mobs as unknown as { mobs: Map<number, { type: string; flags: number }> }).mobs.values()].some((r) => r.type === 'parrot' && (r.flags & 524288) !== 0);
    return { owner: m?.owner ?? null, sit: m?.orderedToSit ?? null, here: !!m, flying, riding: g.server.players.get('local')!.shoulders.length };
  }, id);
  await look(page, 0, -32);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(id);
  await select(page, 'wheat_seeds');
  let tries = 0;
  while ((await bird()).owner === null && tries < 100) { await rightClick(page); tries++; }
  expect(await bird()).toMatchObject({ owner: 'local', sit: false });
  expect(await count(page, 'wheat_seeds')).toBe(128 - tries);
  await page.keyboard.press('Digit9');
  await page.waitForTimeout(100);
  await rightClick(page);
  expect((await bird()).sit).toBe(true);
  await rightClick(page);
  expect((await bird()).sit).toBe(false);

  // Seven blocks off and three up, with no trees in between: it flies over and settles on us.
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, w = g.server.world, x0 = Math.floor(g.physics.x), y0 = Math.floor(g.physics.y), z0 = Math.floor(g.physics.z), grass = window.__blockbound!.registry.blockId('blockbound:grass_block')!;
    for (let x = x0 - 2; x <= x0 + 10; x++) for (let z = z0 - 4; z <= z0 + 4; z++) {
      for (let y = y0 + 14; y >= y0; y--) if (w.getBlock(x, y, z) !== 0) w.setBlock(x, y, z, 0);
      w.setBlock(x, y0 - 1, z, grass);
    }
  });
  const away = () => page.evaluate((id) => {
    const g = window.__blockbound!.game!, m = g.server.mobs.mobs.get(id);
    if (!m) return;
    m.x = g.physics.x + 7; m.y = g.physics.y + 3;
    m.shoulderWait = 200;
    m.noAi = false;
  }, id);
  await away();
  await expect.poll(async () => (await bird()).flying, { timeout: 10_000 }).toBe(true);
  // It may dawdle once it is near (it wanders and stares, as in vanilla): then it starts over.
  for (let i = 0; i < 12 && (await bird()).riding === 0; i++) {
    if (i > 0) await away();
    await page.waitForFunction(() => window.__blockbound!.game!.server.players.get('local')!.shoulders.length > 0, undefined, { timeout: 8_000 }).catch(() => undefined);
  }
  expect((await bird()).riding).toBe(1);
  expect((await bird()).here).toBe(false);

  // A jump off something high shakes it loose.
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.physics.y += 3; g.physics.onGround = false; });
  await expect.poll(async () => (await bird()).riding, { timeout: 10_000 }).toBe(0);
  expect(await page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type === 'parrot' && m.owner === 'local').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('goat and polar bear: a charge throws the player back; a struck bear rears up and hits', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  const at = await page.evaluate(() => {
    const app = window.__blockbound!, g = app.game!, sv = g.server;
    sv.mobs.spawning = false;
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), y = 120;
    const grass = app.registry.blockId('blockbound:grass_block');
    for (let x = px - 12; x <= px + 12; x++) for (let z = pz - 12; z <= pz + 12; z++) g.world.setBlock(x, y - 1, z, grass);
    g.physics.x = px + 0.5; g.physics.y = y; g.physics.z = pz + 0.5; g.physics.vy = 0;
    const p = sv.players.get('local')!;
    p.x = g.physics.x; p.y = y; p.z = g.physics.z;
    const m = sv.mobs.spawn('goat', px + 0.5, y, pz - 5.5, 0);
    m.variant = 'normal'; m.horns = 2; m.jumpWait = 1e6; m.ramWait = 40;
    return { id: m.id, x: px + 0.5, y, z: pz + 0.5 };
  });
  await give(page, 'sing_goat_horn', 1);
  await look(page, 0, -10);
  const ram = await page.evaluate(async ({ id, x, z }) => {
    const g = window.__blockbound!.game!;
    const mobs = (g.mobs as unknown as { mobs: Map<number, { flags: number; crouch: number; skin: string }> }).mobs;
    let low = 0, thrown = 0, least = 20, skin = '';
    for (const end = performance.now() + 45_000; performance.now() < end;) {
      await new Promise((f) => requestAnimationFrame(f));
      const m = mobs.get(id);
      if (m) { low = Math.max(low, m.crouch); skin = m.skin; }
      least = Math.min(least, g.server.players.get('local')!.stats.health);
      thrown = Math.max(thrown, Math.hypot(g.physics.x - x, g.physics.z - z));
      if (least < 20 && thrown > 3) break;
    }
    return { low, thrown, least, skin };
  }, at);
  expect(ram.skin).toBe('horns2');
  expect(ram.low).toBeGreaterThan(10);
  expect(ram.least).toBe(18);
  expect(ram.thrown).toBeGreaterThan(3);
  await page.screenshot({ path: 'test-results/h4-goat.png' });

  const bear = await page.evaluate(async ({ x, y, z }) => {
    const g = window.__blockbound!.game!, sv = g.server, p = sv.players.get('local')!;
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    // (The goat may have thrown them off the edge: put back by the game itself, the fall is over.)
    sv.teleport(p, x, y, z);
    for (const end = performance.now() + 5000; performance.now() < end && !(g.physics.onGround && Math.abs(g.physics.y - y) < 0.01 && Math.abs(g.physics.z - z) < 1);) await new Promise((f) => requestAnimationFrame(f));
    p.stats.health = 20;
    const b = sv.mobs.spawn('polar_bear', x, y, z - 6, Math.PI);
    sv.mobs.hurt(b, 1, { cause: 'player', player: { id: 'local', x, z } });
    const mobs = (g.mobs as unknown as { mobs: Map<number, { crouch: number }> }).mobs;
    let up = 0, least = 20;
    for (const end = performance.now() + 30_000; performance.now() < end && !(up >= 5 && least < 20);) {
      await new Promise((f) => requestAnimationFrame(f));
      up = Math.max(up, mobs.get(b.id)?.crouch ?? 0);
      least = Math.min(least, p.stats.health);
    }
    sv.mobs.remove(b);
    return { up, least };
  }, at);
  expect(bear.up).toBeGreaterThanOrEqual(5);
  expect(bear.least).toBeLessThanOrEqual(0); // as strong as a rhino: nobody without armor takes one of its blows
  expect(errors).toEqual([]);
});

test('armadillo: curls up from a runner; brushing gives a scute; a wolf wears the armor', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  const at = await page.evaluate(() => {
    const app = window.__blockbound!, g = app.game!, sv = g.server;
    sv.mobs.spawning = false;
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), y = 120;
    const grass = app.registry.blockId('blockbound:grass_block');
    for (let x = px - 8; x <= px + 8; x++) for (let z = pz - 8; z <= pz + 8; z++) g.world.setBlock(x, y - 1, z, grass);
    g.physics.x = px + 0.5; g.physics.y = y; g.physics.z = pz + 0.5; g.physics.vy = 0;
    const p = sv.players.get('local')!;
    p.x = g.physics.x; p.y = y; p.z = g.physics.z;
    const m = sv.mobs.spawn('armadillo', px + 0.5, y, pz - 1.7, Math.PI / 2);
    const w = sv.mobs.spawn('wolf', px + 2.5, y, pz - 2.5, Math.PI / 2);
    sv.mobs.tame(w, 'local'); w.noAi = true;
    // Scared for the length of the test, as by someone running about.
    const id = setInterval(() => { m.danger = 80; }, 100);
    (window as unknown as { __stop: () => void }).__stop = () => clearInterval(id);
    return { id: m.id, wolf: w.id };
  });
  await give(page, 'brush', 1);
  await give(page, 'wolf_armor', 1);
  await give(page, 'armadillo_scute', 6);
  type Rep = { crouch: number; armor: unknown[] };
  await page.waitForFunction((id) => ((window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, Rep> }).mobs.get(id)?.crouch ?? 0) >= 10, at.id, { timeout: 20_000 });
  await ensurePointerLock(page);
  await select(page, 'brush');
  await look(page, 0, -32);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(at.id);
  await rightClick(page);
  await page.waitForFunction(() => window.__blockbound!.game!.server.players.get('local')!.inventory.selectedStack()?.damage === 16, undefined, { timeout: 10_000 });
  await page.waitForFunction(() => {
    const sv = window.__blockbound!.game!.server;
    return sv.players.get('local')!.inventory.count('blockbound:armadillo_scute') + [...sv.entities.items.values()].filter((e) => e.stack.item === 'blockbound:armadillo_scute').length >= 7;
  }, undefined, { timeout: 10_000 });
  const worn = await page.evaluate(async ({ wolf }) => {
    const g = window.__blockbound!.game!, w = g.server.mobs.mobs.get(wolf)!;
    const used = g.server.mobs.interactPet(w, 'local', 'blockbound:wolf_armor', 30);
    const reps = (g.mobs as unknown as { mobs: Map<number, Rep> }).mobs;
    for (const end = performance.now() + 5000; performance.now() < end && !reps.get(wolf)?.armor[1];) await new Promise((f) => requestAnimationFrame(f));
    return { used, drawn: !!reps.get(wolf)?.armor[1] };
  }, at);
  expect(worn).toEqual({ used: 'used', drawn: true });
  await page.screenshot({ path: 'test-results/h4-armadillo.png' });
  await page.evaluate(() => (window as unknown as { __stop: () => void }).__stop());
  expect(errors).toEqual([]);
});

test('bamboo and the panda: plant and grow a cane, cut it with a sword; feed a panda, which sits down to eat', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  const at = await page.evaluate(() => {
    const app = window.__blockbound!, g = app.game!, sv = g.server;
    sv.mobs.spawning = false;
    (sv.sim as unknown as { randomTicks(): void }).randomTicks = () => undefined; // nothing grows but by bone meal
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), y = 120;
    const grass = app.registry.blockId('blockbound:grass_block');
    for (let x = px - 8; x <= px + 8; x++) for (let z = pz - 8; z <= pz + 8; z++) g.world.setBlock(x, y - 1, z, grass);
    g.physics.x = px + 0.5; g.physics.y = y; g.physics.z = pz + 0.5; g.physics.vy = 0;
    const p = sv.players.get('local')!;
    p.x = g.physics.x; p.y = y; p.z = g.physics.z;
    return { px, y, pz };
  });
  await give(page, 'bamboo', 5);
  await give(page, 'bone_meal', 8);
  await give(page, 'wooden_sword', 1);
  await ensurePointerLock(page);
  const cane = () => page.evaluate(({ px, y, pz }) => {
    const g = window.__blockbound!.game!, grass = g.world.getBlock(px + 5, y, pz + 5);
    let n = 0;
    while (n < 20 && g.world.getBlock(px, y + n, pz - 2) !== grass) n++;
    return n;
  }, at);
  // Look down at the ground two blocks north.
  await look(page, 0, -39);
  await select(page, 'bamboo');
  await rightClick(page);
  await expect.poll(cane).toBe(1);
  expect(await count(page, 'bamboo')).toBe(4);
  await select(page, 'bone_meal');
  await rightClick(page);
  await expect.poll(cane).toBeGreaterThanOrEqual(2);
  await page.screenshot({ path: 'test-results/h4-bamboo.png' });
  // One tap of a sword cuts it, and all of it falls.
  await select(page, 'wooden_sword');
  // The cane stands off the middle of its block: aim at the cane itself, half way up its foot.
  const dx = bambooShiftX(at.px, at.pz - 2), dz = 2 - bambooShiftZ(at.px, at.pz - 2);
  await look(page, Math.atan2(-dx, dz) * 180 / Math.PI, -Math.atan2(1.12, Math.hypot(dx, dz)) * 180 / Math.PI);
  await page.waitForTimeout(200);
  await page.mouse.click(640, 360);
  await expect.poll(cane, { timeout: 10_000 }).toBeLessThanOrEqual(1);

  await page.evaluate(({ px, y, pz }) => {
    const g = window.__blockbound!.game!, sv = g.server;
    for (let i = 0; i < 20; i++) if (g.world.getBlock(px, y + i, pz - 2) !== g.world.getBlock(px + 5, y, pz + 5)) g.world.setBlock(px, y + i, pz - 2, g.world.getBlock(px + 5, y, pz + 5));
    const m = sv.mobs.spawn('panda', px + 0.5, y, pz - 1.9, Math.PI);
    m.genes = ['brown', 'brown']; m.variant = 'brown'; m.health = m.maxHealth; m.extraVersion++; // (one born weak has half the health, and would take the bamboo to mend)
    m.growAge = 6000; // not ready to breed, so it eats
    m.sitWait = 2000;
    // Hold it in place until it is fed.
    m.noAi = true;
    (window as unknown as { __panda: number }).__panda = m.id;
  }, at);
  const id = await page.evaluate(() => (window as unknown as { __panda: number }).__panda);
  await select(page, 'bamboo');
  await look(page, 0, -15);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(id);
  const before = await count(page, 'bamboo');
  await rightClick(page);
  await expect.poll(() => count(page, 'bamboo')).toBe(before - 1);
  type Rep = { sit: number; heldId: string | null; held: unknown };
  await page.waitForFunction((id) => {
    const g = window.__blockbound!.game!, r = (g.mobs as unknown as { mobs: Map<number, Rep> }).mobs.get(id);
    return !!r && r.sit >= 1 && r.heldId === 'blockbound:bamboo' && !!r.held;
  }, id, { timeout: 10_000 });
  await page.screenshot({ path: 'test-results/h4-panda.png' });
  // Then it munches until the bamboo is gone, or it gets up.
  await page.evaluate((id) => { window.__blockbound!.game!.server.mobs.mobs.get(id)!.noAi = false; }, id);
  await page.waitForFunction((id) => !window.__blockbound!.game!.server.mobs.mobs.get(id)!.sitting, id, { timeout: 40_000 });
  expect(errors).toEqual([]);
});

test('frogs and bats: lay frogspawn on water, scoop up a tadpole and pour it out, feed a frog; a bat hangs from the roof', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'wolfpack' });
  await waitIdle(page);
  const at = await page.evaluate(() => {
    const app = window.__blockbound!, g = app.game!, sv = g.server, id = (n: string) => app.registry.blockId(`blockbound:${n}`);
    sv.mobs.spawning = false;
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), y = 120;
    for (let x = px - 8; x <= px + 8; x++) for (let z = pz - 8; z <= pz + 8; z++) {
      g.world.setBlock(x, y - 3, z, id('dirt'));
      g.world.setBlock(x, y - 2, z, id('dirt'));
      g.world.setBlock(x, y - 1, z, Math.abs(x - px) <= 2 && z <= pz - 2 && z >= pz - 5 ? id('water') : id('grass_block'));
    }
    g.physics.x = px + 0.5; g.physics.y = y; g.physics.z = pz + 0.5; g.physics.vy = 0;
    const p = sv.players.get('local')!;
    p.x = g.physics.x; p.y = y; p.z = g.physics.z;
    return { px, y, pz, spawn: id('frogspawn') };
  });
  await give(page, 'frogspawn', 2);
  await give(page, 'water_bucket', 1);
  await give(page, 'slime_ball', 3);
  await ensurePointerLock(page);
  await look(page, 0, -34);
  await select(page, 'frogspawn');
  await rightClick(page);
  const laid = () => page.evaluate(({ px, y, pz, spawn }) => {
    const w = window.__blockbound!.game!.world;
    let n = 0;
    for (let x = px - 2; x <= px + 2; x++) for (let z = pz - 5; z <= pz - 2; z++) if (w.getBlock(x, y, z) === spawn) n++;
    return n;
  }, at);
  await expect.poll(laid).toBe(1);
  expect(await count(page, 'frogspawn')).toBe(1);
  await page.screenshot({ path: 'test-results/h5-frogspawn.png' });

  /** One mob of a type straight ahead, held still. */
  const put = (type: string, dy: number, dz: number, asleep = false) => page.evaluate(({ px, y, pz, spawn, type, dy, dz, asleep }) => {
    const g = window.__blockbound!.game!, sv = g.server;
    for (const m of [...sv.mobs.mobs.values()]) sv.mobs.remove(m);
    for (let x = px - 2; x <= px + 2; x++) for (let z = pz - 5; z <= pz - 2; z++) if (g.world.getBlock(x, y, z) === spawn) g.world.setBlock(x, y, z, 0);
    const m = sv.mobs.spawn(type as never, px + 0.5, y + dy, pz + dz, Math.PI);
    if (type === 'tadpole') m.tadAge = 6000;
    m.sleeping = asleep;
    m.noAi = true;
    m.travel = () => 0;
    return m.id;
  }, { ...at, type, dy, dz, asleep });
  const aimed = () => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id);
  const tadpoles = () => page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type === 'tadpole').map((m) => m.tadAge));

  const tad = await put('tadpole', 0, -1);
  await look(page, 0, -44);
  await expect.poll(aimed).toBe(tad);
  await select(page, 'water_bucket');
  await rightClick(page);
  await expect.poll(() => count(page, 'tadpole_bucket')).toBe(1);
  expect(await count(page, 'water_bucket')).toBe(0);
  await expect.poll(async () => (await tadpoles()).length).toBe(0);
  // Pour it out on the ground: water and one tadpole, no younger than it was.
  await rightClick(page);
  await expect.poll(async () => (await tadpoles()).length).toBe(1);
  expect((await tadpoles())[0]).toBeGreaterThanOrEqual(6000);
  await expect.poll(() => count(page, 'bucket')).toBe(1);
  expect(await count(page, 'tadpole_bucket')).toBe(0);

  const frog = await put('frog', 0.4, -1);
  await look(page, 0, -34);
  await expect.poll(aimed).toBe(frog);
  await select(page, 'slime_ball');
  await rightClick(page);
  await expect.poll(() => count(page, 'slime_ball')).toBe(2);
  expect(await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.inLove, frog)).toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/h5-frog.png' });

  const bat = await put('bat', 1.6, -1.6, true);
  await look(page, 0, 8);
  await expect.poll(() => page.evaluate((id) => {
    const r = window.__blockbound!.game!.mobs.mobs.get(id);
    return r ? [r.type, (r.flags & 16384) !== 0] : null;
  }, bat)).toEqual(['bat', true]);
  await page.screenshot({ path: 'test-results/h5-bat.png' });
  expect(errors).toEqual([]);
});
