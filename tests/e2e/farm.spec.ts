import { expect, test, type Page } from '@playwright/test';
import { untilGone, blockAt, collectErrors, createWorld, ensurePointerLock, look, waitIdle, waitPlaying } from './helpers';

/**
 * Stage 5's everyday survival things, by hand with the mouse: a wooden door
 * that keeps a zombie out until the world is on Hard; carrots and potatoes
 * from planting to harvest; pigs bred with carrots; a sheep dyed and shorn.
 * What came of it is still there after saving and loading.
 */

const Y = 120;
interface Spot { x: number; z: number }

/** A wooden floor in the air above the spawn, with nothing else on it; the player stands in its middle, at night. */
async function floor(page: Page): Promise<Spot> {
  const at = await page.evaluate((Y) => {
    const g = window.__blockbound!.game!, s = g.server, id = window.__blockbound!.registry.blockId('blockbound:oak_planks');
    const x = Math.floor(g.physics.x), z = Math.floor(g.physics.z);
    for (let dx = -8; dx <= 8; dx++) for (let dz = -10; dz <= 8; dz++) g.world.setBlock(x + dx, Y - 1, z + dz, id);
    s.teleport(s.players.get('local')!, x + 0.5, Y, z + 0.5);
    return { x, z };
  }, Y);
  await quiet(page);
  await waitIdle(page);
  await ensurePointerLock(page);
  return at;
}

/** No mobs but the test's own. */
const quiet = (page: Page) => page.evaluate(() => {
  const s = window.__blockbound!.game!.server;
  s.mobs.spawning = false;
  for (const m of [...s.mobs.mobs.values()]) if (!m.customName) s.mobs.remove(m);
});
const put = (page: Page, at: Spot, blocks: [string, number, number, number][]) => page.evaluate(([at, blocks, Y]) => {
  const b = window.__blockbound!;
  for (const [name, x, y, z] of blocks) b.game!.world.setBlock(at.x + x, Y + y, at.z + z, b.registry.blockId(`blockbound:${name}`));
}, [at, blocks, Y] as const);
const stand = async (page: Page, at: Spot, x: number, z: number) => {
  await page.evaluate(([x, z, Y]) => Object.assign(window.__blockbound!.game!.physics, { x, y: Y, z, vx: 0, vy: 0, vz: 0 }), [at.x + x + 0.5, at.z + z + 0.5, Y]);
  await page.waitForTimeout(300);
};
async function hold(page: Page, item: string, count = 1): Promise<void> {
  await page.evaluate(([item, count]) => {
    const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
    p.inventory.setSlot(0, { item: `blockbound:${item}`, count: count as number });
    p.sent.invDirty = true;
  }, [item, count] as const);
  await page.keyboard.press('Digit1');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots[0]?.item)).toBe(`blockbound:${item}`);
}
const rightClick = async (page: Page) => { await page.mouse.click(640, 360, { button: 'right' }); await page.waitForTimeout(250); };
const count = (page: Page, item: string) => page.evaluate((id) => window.__blockbound!.game!.inventory.slots.reduce((n, s) => n + (s?.item === id ? s.count : 0), 0), `blockbound:${item}`);
const target = (page: Page) => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id ?? null);

async function saveAndReload(page: Page): Promise<void> {
  await page.evaluate(() => window.__blockbound!.game!.save());
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await quiet(page);
  await waitIdle(page);
  await ensurePointerLock(page);
}

test('a wooden door: placed, opened, saved, shut; it holds a zombie on Normal and breaks on Hard', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'doors' });
  await waitIdle(page);
  const at = await floor(page);
  await page.evaluate(() => window.__blockbound!.game!.server.setDayTime(15000));
  // A hut with its doorway ahead and a window slit beside it: the zombie at the door keeps seeing the player.
  const wall: [string, number, number, number][] = [];
  for (let x = -2; x <= 4; x++) for (let z = -2; z <= 4; z++) for (let y = 0; y < 3; y++) {
    if (y < 2 && x > -2 && x < 4 && z > -2 && z < 4) continue;
    if ((x === 0 && z === -2 && y < 2) || ((x === 1 || x === 2) && z === -2 && y === 1)) continue;
    wall.push(['cobblestone', x, y, z]);
  }
  await put(page, at, wall);

  const door = () => blockAt(page, at.x, Y, at.z - 2);
  await hold(page, 'oak_door');
  await look(page, 0, -38);
  await rightClick(page);
  expect(await door()).toMatch(/oak_door/);
  expect(await blockAt(page, at.x, Y + 1, at.z - 2)).toMatch(/oak_door_upper/);
  expect(await count(page, 'oak_door')).toBe(0);
  await look(page, 0, -10);
  await rightClick(page);
  expect(await door()).toMatch(/_open$/);
  await saveAndReload(page);
  expect(await door()).toMatch(/_open$/);

  // Open, it stands along one side of its block: turn to it and shut it.
  await stand(page, at, 0, 0);
  for (const yaw of [14, -14]) {
    if (!/_open$/.test(await door())) break;
    await look(page, yaw, -10);
    if (await page.evaluate(([x, z]) => { const t = window.__blockbound!.game!.interaction.target; return t?.x === x && t?.z === z; }, [at.x, at.z - 2])) await rightClick(page);
  }
  expect(await door()).not.toMatch(/_open$/);

  // A zombie that knows how to break doors, standing where the slit shows it the player.
  await stand(page, at, 2.3, -0.9);
  await look(page, 65, -12);
  const id = await page.evaluate(([x, z, Y]) => {
    const s = window.__blockbound!.game!.server;
    s.setDayTime(15000);
    const m = s.mobs.spawn('zombie', x + 2.5, Y, z - 3.5);
    m.baby = false; m.canBreakDoors = true; m.persistent = true; m.customName = 'Knocker';
    return m.id;
  }, [at.x, at.z, Y]);
  const zombie = () => page.evaluate((id) => { const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!; return { z: m.z, hunting: !!m.target }; }, id);
  await expect.poll(async () => (await zombie()).hunting, { timeout: 20_000 }).toBe(true);
  await expect.poll(async () => (await zombie()).z, { timeout: 20_000 }).toBeGreaterThan(at.z - 3.2);
  expect(await page.evaluate(() => window.__blockbound!.game!.server.difficulty)).toBe('normal');
  await page.waitForTimeout(16_000); // longer than a door lasts on Hard
  expect((await zombie()).hunting).toBe(true); // it has wanted in all along
  expect(await door()).toMatch(/oak_door/);
  expect((await zombie()).z).toBeLessThan(at.z - 1);

  await page.evaluate(() => window.__blockbound!.game!.send({ t: 'setDifficulty', difficulty: 'hard' }));
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.difficulty)).toBe('hard');
  await page.waitForTimeout(7000);
  await page.screenshot({ path: 'test-results/g-door-cracking.png' });
  await expect.poll(door, { timeout: 60_000 }).toBe('blockbound:air');
  expect(await blockAt(page, at.x, Y + 1, at.z - 2)).toBe('blockbound:air');
  expect(await page.evaluate(() => [...window.__blockbound!.game!.server.entities.items.values()].filter((e) => /door/.test(e.stack.item)).length)).toBe(0);
  await expect.poll(async () => (await zombie()).z, { timeout: 30_000 }).toBeGreaterThan(at.z - 0.5); // and in it comes
  expect(errors).toEqual([]);
});

test('carrots and potatoes are farmed, carrots breed pigs, and a dyed sheep gives its colour of wool', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'farm' });
  await waitIdle(page);
  const at = await floor(page);
  await page.evaluate(() => window.__blockbound!.game!.server.setDayTime(3000));
  await put(page, at, [['oak_planks', 1, -2, -2], ['water', 1, -1, -2], ['farmland', 0, -1, -2]]);

  for (const [item, crop] of [['carrot', 'carrots'], ['potato', 'potatoes']]) {
    await stand(page, at, 0, 0);
    await hold(page, item);
    await look(page, 0, -38);
    await rightClick(page);
    expect(await blockAt(page, at.x, Y, at.z - 2)).toContain(crop);
    expect(await count(page, item)).toBe(0);
    await hold(page, 'bone_meal', 16);
    const ripe = () => page.evaluate(([x, y, z]) => { const b = window.__blockbound!; return b.registry.blockName(b.game!.world.getBlock(x, y, z)); }, [at.x, Y, at.z - 2]);
    for (let i = 0; i < 8 && !/7$/.test(await ripe()); i++) await rightClick(page);
    expect(await ripe()).toMatch(/7$/);
    if (item === 'carrot') await page.screenshot({ path: 'test-results/g-carrots.png' });
    await page.mouse.down();
    // Let go at once: held on, the player would dig up the soil next.
    await untilGone(page, at.x, Y, at.z - 2);
    await page.mouse.up();
    // (Dry or wet: the water beside it soaks it at some random tick.)
    expect(await blockAt(page, at.x, Y - 1, at.z - 2)).toMatch(/^blockbound:farmland(_7)?$/);
    // The harvest hops out up to a block or so in any direction: walk to it.
    await stand(page, at, 0, -1);
    await expect.poll(async () => {
      await page.evaluate(([id, x, z]) => {
        const g = window.__blockbound!.game!;
        for (const e of g.server.entities.items.values()) if (e.stack.item === id && Math.hypot(e.x - (x as number) - 0.5, e.z - (z as number) - 0.5) < 2.5) Object.assign(g.physics, { x: e.x, z: e.z });
      }, [`blockbound:${item}`, at.x, at.z - 2] as const);
      return count(page, item);
    }, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
    const left = await page.evaluate(([x, z]) => [...window.__blockbound!.game!.server.entities.items.values()].filter((e) => Math.hypot(e.x - x, e.z - z) < 12).length, [at.x, at.z]);
    expect(left).toBeLessThanOrEqual(2); // all but what rolled out of reach
  }

  // Two pigs, a carrot each.
  await stand(page, at, 0, 3);
  await hold(page, 'carrot', 8);
  const pigs: number[] = [];
  for (const dx of [0, 1]) {
    const id = await page.evaluate(([x, z, Y, dx]) => {
      const m = window.__blockbound!.game!.server.mobs.spawn('pig', x + dx * 2 + 0.5, Y, z + 1.3, Math.PI);
      m.setGrowAge(0); m.noAi = true; m.customName = `Pig ${dx}`; m.persistent = true;
      return m.id;
    }, [at.x, at.z, Y, dx]);
    pigs.push(id);
    await stand(page, at, dx * 2, 3);
    await look(page, 0, -25);
    await expect.poll(() => target(page)).toBe(id);
    await rightClick(page);
    expect(await page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.inLove, id)).toBeGreaterThan(0);
  }
  expect(await count(page, 'carrot')).toBeLessThanOrEqual(6 + 8); // one each, whatever the harvest left elsewhere
  await hold(page, 'stick');
  await page.evaluate((ids) => { for (const id of ids) window.__blockbound!.game!.server.mobs.mobs.get(id)!.noAi = false; }, pigs);
  const piglets = () => page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type === 'pig' && m.baby).length);
  await expect.poll(piglets, { timeout: 30_000 }).toBe(1);
  await page.screenshot({ path: 'test-results/g-piglet.png' });
  // (Bees may have come out of a nest somewhere near.)
  await page.evaluate(() => { for (const m of window.__blockbound!.game!.server.mobs.mobs.values()) if (m.type === 'pig') { m.noAi = true; m.customName ||= 'Piglet'; m.persistent = true; } });

  // A white sheep, dyed red and shorn.
  await stand(page, at, -4, 3);
  const sheep = await page.evaluate(([x, z, Y]) => {
    const m = window.__blockbound!.game!.server.mobs.spawn('sheep', x - 3.5, Y, z + 1.3, Math.PI);
    m.setGrowAge(0); m.colour = 'white'; m.noAi = true; m.customName = 'Dolly'; m.persistent = true;
    return m.id;
  }, [at.x, at.z, Y]);
  await look(page, 0, -25);
  await expect.poll(() => target(page)).toBe(sheep);
  await hold(page, 'red_dye', 2);
  await rightClick(page);
  const fleece = (id: number) => page.evaluate((id) => { const m = window.__blockbound!.game!.server.mobs.mobs.get(id)!; return { colour: m.colour, sheared: m.sheared }; }, id);
  expect(await fleece(sheep)).toEqual({ colour: 'red', sheared: false });
  expect(await count(page, 'red_dye')).toBe(1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/g-red-sheep.png' });
  await hold(page, 'shears');
  await rightClick(page);
  expect(await fleece(sheep)).toEqual({ colour: 'red', sheared: true });
  await page.evaluate(() => { const g = window.__blockbound!.game!; for (const e of g.server.entities.items.values()) if (/wool/.test(e.stack.item)) Object.assign(g.physics, { x: e.x, z: e.z + 0.6 }); });
  await expect.poll(() => count(page, 'red_wool'), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);

  // All of it is there after a reload, once.
  const wool = await count(page, 'red_wool');
  await saveAndReload(page);
  const after = await page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type !== 'bee').map((m) => `${m.customName} ${m.type} ${m.baby ? 'baby' : 'grown'} ${m.type === 'sheep' ? `${m.colour} ${m.sheared}` : ''}`.trim()).sort());
  expect(after).toEqual(['Dolly sheep grown red true', 'Pig 0 pig grown', 'Pig 1 pig grown', 'Piglet pig baby']);
  expect(await page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.customName?.startsWith('Pig ')).every((m) => m.growAge > 0))).toBe(true); // still resting
  expect(await count(page, 'red_wool')).toBe(wool);
  expect(errors).toEqual([]);
});
