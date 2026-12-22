import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** Stage 5 L: slimes, silverfish, bogged and witches met with real mouse input. */

/** A stone floor high up, dark enough for monsters to be left alone. */
async function arena(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!, id = (n: string) => window.__blockbound!.registry.blockId(`blockbound:${n}`);
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.setDayTime(18000);
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z);
    for (let x = x0 - 8; x <= x0 + 8; x++) for (let z = z0 - 12; z <= z0 + 4; z++) g.world.setBlock(x, 139, z, id('oak_planks'));
    s.teleport(p, x0 + 0.5, 140, z0 + 0.5);
  });
  await waitIdle(page);
}
const put = (page: Page, item: string, count = 1) => page.evaluate(([item, count]) => {
  const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
  p.inventory.setSlot(p.inventory.selected, { item: `blockbound:${item}`, count: count as number });
  p.sent.invDirty = true;
}, [item, count] as const);
const held = (page: Page) => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return i.slots[i.selected]?.item ?? null; });
const mobs = (page: Page) => page.evaluate(() => [...(window.__blockbound!.game! as unknown as { mobs: { mobs: Map<number, { type: string; dying: boolean; flags: number; extra: { variant?: string; equip?: { mainhand?: string } } | null; armor: unknown[] }> } }).mobs.mobs.values()]
  .filter((m) => !m.dying).map((m) => ({ type: m.type, flags: m.flags, variant: m.extra?.variant, hand: m.extra?.equip?.mainhand, jelly: !!m.armor[1] })));

test('a bogged is shorn, a slime splits, stone lets out a silverfish, and a witch throws and drinks potions', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'swampnight' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await arena(page);
  await look(page, 0, 0);

  // Shears on a bogged: two mushrooms, and it goes bald.
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = g.server.players.get('local')!; const m = g.server.mobs.spawn('bogged', p.x, 140, p.z - 2); m.noAi = true; });
  await put(page, 'shears');
  await expect.poll(() => held(page)).toBe('blockbound:shears');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.type ?? null)).toBe('bogged');
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => ((await mobs(page)).find((m) => m.type === 'bogged')?.flags ?? 0) & 2).toBe(2);

  // A splash of harming kills a slime, which falls apart. Potions fly 20 degrees above the aim, so aim low.
  await look(page, 0, -28);
  await page.evaluate(() => {
    const s = window.__blockbound!.game!.server, p = s.players.get('local')!;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    const m = s.mobs.spawn('slime', p.x, 140, p.z - 3); s.mobs.setSlimeSize(m, 2); m.noAi = true;
  });
  await expect.poll(async () => (await mobs(page)).filter((m) => m.type === 'slime' && m.variant === '2' && m.jelly).length).toBe(1);
  await put(page, 'splash_harming_potion');
  await expect.poll(() => held(page)).toBe('blockbound:splash_harming_potion');
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await mobs(page)).filter((m) => m.type === 'slime' && m.variant === '1').length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => held(page)).not.toBe('blockbound:splash_harming_potion'); // used up (it may hold a mushroom picked up since)

  // Mining infested stone lets a silverfish out.
  await look(page, 0, 0);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    p.stats.health = 20;
    g.world.setBlock(Math.floor(p.x), 141, Math.floor(p.z) - 2, window.__blockbound!.registry.blockId('blockbound:infested_stone'));
  });
  await put(page, 'iron_pickaxe');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.target?.y ?? null)).toBe(141);
  await page.mouse.down();
  await expect.poll(async () => (await mobs(page)).filter((m) => m.type === 'silverfish').length, { timeout: 15_000 }).toBe(1);
  await page.mouse.up();

  // A witch poisons from afar; the client sees her drink to get well.
  await page.evaluate(() => {
    const s = window.__blockbound!.game!.server, p = s.players.get('local')!;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    p.stats.health = 20;
    s.mobs.spawn('witch', p.x, 140, p.z - 6).health = 6;
  });
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; g.server.players.get('local')!.stats.health = 20; return g.stats.effects.length > 0; }), { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => {
    await page.evaluate(() => { for (const m of window.__blockbound!.game!.server.mobs.mobs.values()) if (m.type === 'witch') m.health = 6; window.__blockbound!.game!.server.players.get('local')!.stats.health = 20; });
    return (await mobs(page)).find((m) => m.type === 'witch')?.hand ?? '';
  }, { timeout: 30_000, intervals: [150] }).toContain('_potion');
  expect(errors).toEqual([]);
});
