import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** Stage 5 K: a full hive robbed with real mouse input, and the bees at work. */

/** A stone floor high up, a flower and a full hive two blocks in front of the player. */
async function apiary(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!, id = (n: string) => window.__blockbound!.registry.blockId(`blockbound:${n}`);
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.setDayTime(1000);
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z);
    for (let x = x0 - 8; x <= x0 + 8; x++) for (let z = z0 - 10; z <= z0 + 4; z++) g.world.setBlock(x, 139, z, id('grass_block'));
    g.world.setBlock(x0, 141, z0 - 3, id('beehive_south_5'));
    g.world.setBlock(x0 + 3, 140, z0 - 2, id('poppy'));
    s.teleport(p, x0 + 0.5, 140, z0 + 0.5);
  });
  await waitIdle(page);
}
const put = (page: Page, item: string, count = 1) => page.evaluate(([item, count]) => {
  const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
  p.inventory.setSlot(p.inventory.selected, { item: `blockbound:${item}`, count: count as number });
  p.sent.invDirty = true;
}, [item, count] as const);
const held = (page: Page) => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return i.slots[i.selected] ?? null; });
/** Is the hive there, with all its honey gone, as the client sees it? */
const emptied = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!;
  return g.world.getBlock(Math.floor(g.physics.x), 141, Math.floor(g.physics.z) - 3) === window.__blockbound!.registry.blockId('blockbound:beehive');
});
const setHive = (page: Page, name: string) => page.evaluate((name) => {
  const g = window.__blockbound!.game!;
  g.world.setBlock(Math.floor(g.physics.x), 141, Math.floor(g.physics.z) - 3, window.__blockbound!.registry.blockId(`blockbound:${name}`));
}, name);

test('honey is bottled and combs are cut from a full hive; its bees sting, and pollinate when left alone', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'honeybees' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await apiary(page);

  // With an empty hand, nothing; with a bottle, honey.
  await look(page, 0, 0);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.target?.y ?? null)).toBe(141);
  await put(page, 'glass_bottle');
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:glass_bottle');
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:honey_bottle');
  await expect.poll(() => emptied(page)).toBe(true);

  // Drink it.
  await page.waitForTimeout(400);
  await page.mouse.move(640, 360);
  await page.mouse.down({ button: 'right' });
  await expect.poll(async () => (await held(page))?.item, { timeout: 15_000 }).toBe('blockbound:glass_bottle');
  await page.mouse.up({ button: 'right' });

  // Shears cut three honeycombs, and the bees inside come out stinging.
  await setHive(page, 'beehive_south_5');
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, x = Math.floor(g.physics.x), z = Math.floor(g.physics.z) - 3;
    for (let i = 0; i < 2; i++) { const b = s.mobs.spawn('bee', x + 0.5, 142, z + 0.5); b.bee!.hive = { x, y: 141, z }; s.mobs.enterHive(b); }
  });
  await put(page, 'shears');
  await expect.poll(async () => (await held(page))?.item).toBe('blockbound:shears');
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => emptied(page)).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const g = window.__blockbound!.game!, comb = (l: Iterable<{ item: string; count: number } | null>) => [...l].reduce((n, s) => n + (s?.item === 'blockbound:honeycomb' ? s.count : 0), 0);
    return comb([...g.server.entities.items.values()].map((e) => e.stack)) + comb(g.server.players.get('local')!.inventory.slots);
  })).toBe(3);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.effects.includes('poison')), { timeout: 20_000 }).toBe(true);
  // The client draws one without its sting.
  await expect.poll(() => page.evaluate(() => [...(window.__blockbound!.game! as unknown as { mobs: { mobs: Map<number, { type: string; extra: { stage?: number } | null }> } }).mobs.mobs.values()].some((m) => m.type === 'bee' && ((m.extra?.stage ?? 0) & 2) === 2)), { timeout: 10_000 }).toBe(true);

  // A calm bee finds the poppy and gets covered in pollen. (The hive goes: it would slip inside within a second of that, between two looks.)
  await setHive(page, 'air');
  const id = await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    p.stats.effects.clear(); p.stats.health = 20;
    const b = s.mobs.spawn('bee', p.x + 2, 141, p.z - 1);
    b.bee!.flowerWait = 0; // (looks round at once; otherwise one in eight roams off this small floor first)
    return b.id;
  });
  await expect.poll(() => page.evaluate((id) => ((window.__blockbound!.game! as unknown as { mobs: { mobs: Map<number, { extra: { stage?: number } | null }> } }).mobs.mobs.get(id)?.extra?.stage ?? 0) & 1, id), { timeout: 70_000, intervals: [1000] }).toBe(1);
  expect(errors).toEqual([]);
});
