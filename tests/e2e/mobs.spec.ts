import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/**
 * Mobs and combat on desktop, through real mouse input: animals render and
 * walk, a sword hit hurts, knocks back and kills a pig (drops, the puff of
 * smoke), shears take a sheep's wool, and eating a spider eye poisons
 * (green hearts).
 */

/** Clear the mobs that spawned with the world, then put one in front of the player (no AI so it stays put). */
async function spawnInFront(page: Page, type: string, dz = -2.2, colour?: string): Promise<number> {
  return page.evaluate(([type, dz, colour]) => {
    const g = window.__blockbound!.game!;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
    const p = g.physics;
    const m = g.server.spawnMob(type as 'pig', p.x, p.y, p.z + (dz as number), 0);
    m.noAi = true;
    if (colour) m.colour = colour as 'white';
    return m.id;
  }, [type, dz, colour] as const);
}

async function give(page: Page, slot: number, item: string, count = 1): Promise<void> {
  await page.evaluate(([slot, item, count]) => {
    const g = window.__blockbound!.game!;
    const p = g.server.players.get('local')!;
    p.inventory.setSlot(slot as number, { item: `blockbound:${item}`, count: count as number });
    p.sent.invDirty = true;
    g.server.tick();
  }, [slot, item, count] as const);
}

const mob = (page: Page, id: number) => page.evaluate((id) => {
  const g = window.__blockbound!.game!;
  const m = g.server.mobs.mobs.get(id);
  const r = g.mobs.positionOf(id);
  return { server: m ? { health: m.health, x: m.x, z: m.z, alive: m.alive, invulnerable: m.invulnerable, flags: m.flags } : null, client: r };
}, id);

/** Step up to the mob and look at its middle. */
async function faceMob(page: Page, id: number, dist = 2.2): Promise<void> {
  await page.evaluate(([id, dist]) => {
    const g = window.__blockbound!.game!;
    const m = g.server.mobs.mobs.get(id as number)!;
    Object.assign(g.physics, { x: m.x, z: m.z + (dist as number), vx: 0, vz: 0 });
  }, [id, dist] as const);
  await page.waitForTimeout(200);
  await look(page, 0, -25);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 }));
  });
});

test('animals are spawned with the world, rendered and roam', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mobs-e2e' });
  await waitIdle(page);
  // Chunk generation placed groups of farm animals; the client tracks the ones near the player.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.mobs.mobs.size), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mobs.count)).toBeGreaterThan(0);
  // One of each in front of the player, walking about.
  await standOnFlatGround(page);
  const ids = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
    const p = g.physics;
    return (['pig', 'cow', 'sheep', 'chicken'] as const).map((t, i) => g.server.spawnMob(t, p.x - 3 + i * 2, p.y, p.z - 5, Math.PI).id);
  });
  await look(page, 0, -15);
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('animals.png') });
  const start = await Promise.all(ids.map((id) => mob(page, id)));
  // Within ten seconds at least one has wandered off (vanilla stroll chance 1/120 per tick), and the client follows it.
  await expect.poll(async () => {
    const now = await Promise.all(ids.map((id) => mob(page, id)));
    return now.some((m, i) => m.server && m.client && Math.hypot(m.client.x - start[i].client!.x, m.client.z - start[i].client!.z) > 0.5);
  }, { timeout: 20_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('a sword hit hurts and knocks back; the kill drops loot and puffs smoke', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mobs-e2e' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await give(page, 0, 'iron_sword');
  await page.keyboard.press('Digit1');
  const pig = await spawnInFront(page, 'pig');
  await ensurePointerLock(page);
  await page.waitForTimeout(1200); // full attack strength
  await faceMob(page, pig);
  // The crosshair picks the pig rather than the ground behind it (no block outline).
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(pig);
  expect(await page.evaluate(() => window.__blockbound!.game!.interaction.target)).toBeNull();
  const before = await mob(page, pig);
  await page.mouse.click(640, 360);
  // The sweep arc and damage hearts burst at once (short-lived, so look straight away).
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.particles.liveCount), { timeout: 2000, intervals: [30] }).toBeGreaterThan(0);
  // Iron sword at full strength: 6 damage (vanilla), and the pig is pushed away from the player (-Z).
  await expect.poll(async () => (await mob(page, pig)).server!.health).toBe(4);
  await expect.poll(async () => (await mob(page, pig)).client!.z).toBeLessThan(before.client!.z - 0.5);
  // Sword wear (1 per hit).
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots[0]?.damage)).toBe(1);
  // Once its hurt immunity has worn off, a second full hit kills it.
  await expect.poll(async () => (await mob(page, pig)).server!.invulnerable, { timeout: 10_000 }).toBeLessThanOrEqual(10);
  await page.waitForTimeout(700);
  await faceMob(page, pig);
  await page.mouse.click(640, 360);
  await expect.poll(async () => (await mob(page, pig)).server?.alive ?? false).toBe(false);
  // It falls over for a second, then vanishes in a puff of smoke, leaving porkchops.
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('dying.png') });
  await expect.poll(async () => (await mob(page, pig)).client, { timeout: 10_000 }).toBeNull();
  expect(await page.evaluate(() => window.__blockbound!.game!.particles.liveCount)).toBeGreaterThan(0);
  // On the ground, or already picked up when the pig died close by.
  const drops = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const ground = [...g.server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:porkchop').reduce((n, e) => n + e.stack.count, 0);
    return ground + g.inventory.slots.reduce((n, s) => n + (s?.item === 'blockbound:porkchop' ? s.count : 0), 0);
  });
  expect(drops).toBeGreaterThanOrEqual(1);
  expect(drops).toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});

test('fast clicking: a miss holds nothing up, every click swings, and one in half a second lands, weakly', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mobs-e2e' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await give(page, 0, 'iron_sword');
  await page.keyboard.press('Digit1');
  const cow = await spawnInFront(page, 'cow');
  await ensurePointerLock(page);
  await faceMob(page, cow);
  // Note what is sent and what it does, and keep the cow alive and where it is.
  await page.evaluate((id) => {
    const s = window.__blockbound!.game!.server, m = s.mobs.mobs.get(id)!, x = m.x, y = m.y, z = m.z;
    const log = { sent: [] as { t: string; at: number; tick: number }[], hurts: [] as { tick: number; amount: number; gap: number }[] };
    (window as unknown as { spam: typeof log }).spam = log;
    const handle = s.handle.bind(s), tick = s.tick.bind(s);
    s.handle = (who, msg) => {
      const before = m.health, last = log.sent.at(-1)?.tick ?? -100;
      handle(who, msg);
      if (msg.t === 'attack' || msg.t === 'swing') log.sent.push({ t: msg.t, at: performance.now(), tick: s.tickCount });
      if (m.health < before) log.hurts.push({ tick: s.tickCount, amount: before - m.health, gap: s.tickCount - last });
    };
    s.tick = () => { m.health = 10; m.x = x; m.y = y; m.z = z; m.vx = m.vy = m.vz = 0; tick(); };
  }, cow);
  const log = () => page.evaluate(() => (window as unknown as { spam: { sent: { t: string; at: number }[]; hurts: { tick: number; amount: number; gap: number }[] } }).spam);
  const click = async () => { await page.mouse.down(); await page.mouse.up(); };
  await look(page, 0, 80);
  await click();
  await look(page, 0, -25);
  await click();
  await expect.poll(async () => (await log()).sent.map((m) => m.t)).toEqual(['swing', 'attack']);
  const [miss, hit] = (await log()).sent;
  expect(hit.at - miss.at).toBeLessThan(480); // the pause a held button would still be in
  await page.waitForTimeout(700);
  const before = await log();
  for (let i = 0; i < 25; i++) { await click(); await page.waitForTimeout(80); }
  await expect.poll(async () => (await log()).sent.length - before.sent.length).toBe(25);
  const hurts = (await log()).hurts.slice(before.hurts.length);
  // Each is as strong as the time since the click before it allows (6 at full strength, reached in 12.5 ticks; a slow
  // machine spaces the clicks out), and within half a second of a hit a stronger one adds only what it has more.
  const allowed = (gap: number) => 6 * (0.2 + 0.8 * Math.min(1, (gap + 0.5) / 12.5) ** 2) + 1e-6;
  const blows: (typeof hurts)[] = [];
  for (const h of hurts) if (blows.length && h.tick < blows.at(-1)![0].tick + 10) blows.at(-1)!.push(h); else blows.push([h]);
  blows.shift(); // the first had time to gather strength
  expect(blows.length).toBeGreaterThanOrEqual(3);
  for (const b of blows) expect(b.reduce((n, o) => n + o.amount, 0), JSON.stringify(b)).toBeLessThanOrEqual(Math.max(...b.map((o) => allowed(o.gap))));
  const usual = blows.map((b) => b.reduce((n, o) => n + o.amount, 0)).sort((a, b) => a - b)[blows.length >> 1];
  expect(usual, 'the usual one is weak').toBeLessThan(3);
  expect(errors).toEqual([]);
});

test('shears take a sheep\'s wool; a spider eye poisons and the hearts turn green', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'mobs-e2e' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await give(page, 1, 'shears');
  await page.keyboard.press('Digit2');
  const sheep = await spawnInFront(page, 'sheep', -2.2, 'black');
  await ensurePointerLock(page);
  await faceMob(page, sheep);
  await page.screenshot({ path: test.info().outputPath('sheep.png') });
  await page.mouse.click(640, 360, { button: 'right' });
  // Sheared: 1-3 black wool pop out, the shears wear, and the client hides the fleece.
  await expect.poll(async () => (await mob(page, sheep)).server!.flags & 2).toBe(2);
  await expect.poll(() => page.evaluate((id) => (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { flags: number }> }).mobs.get(id)!.flags & 2, sheep)).toBe(2);
  const wool = await page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:black_wool').reduce((n, e) => n + e.stack.count, 0));
  expect(wool).toBeGreaterThanOrEqual(1);
  expect(wool).toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => window.__blockbound!.game!.inventory.slots[1]?.damage)).toBe(1);
  await page.screenshot({ path: test.info().outputPath('sheared.png') });

  // Eat a spider eye (hold right click): poison for 5 seconds.
  await give(page, 2, 'spider_eye', 2);
  await page.keyboard.press('Digit3');
  await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; p.stats.food = 10; });
  const heart = () => page.evaluate(() => document.querySelector<HTMLImageElement>('[data-testid=hearts] img')!.src);
  const normal = await heart();
  await look(page, 0, 60);
  await page.mouse.down({ button: 'right' });
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.effects), { timeout: 10_000 }).toContain('poison');
  await page.mouse.up({ button: 'right' });
  await expect.poll(heart).not.toBe(normal);
  // Poison hurts (down to half a heart at most) until it wears off.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.health), { timeout: 10_000 }).toBeLessThan(20);
  await page.screenshot({ path: test.info().outputPath('poisoned.png') });
  expect(errors).toEqual([]);
});
