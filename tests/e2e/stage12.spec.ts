import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { blockAt, put } from './hands';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';

/** Stage 12 in a real world, on a computer and on a phone: the caves' own biomes, the new land above them, a camp, a creature of the caves, and all of it there again after a reload. */
type Pos = [number, number, number];
const go = async (page: Page, [x, y, z]: Pos) => {
  await page.evaluate(([x, y, z]) => { const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!; p.flying = g.physics.flying = true; g.server.teleport(p, x + 0.5, y, z + 0.5); }, [x, y, z] as Pos);
  await page.waitForTimeout(500);
  await waitIdle(page);
};
const biome = (page: Page) => page.evaluate(() => (window.__blockbound!.game as unknown as { cave: number }).cave);
/** Blocks of these names in the player's own copy of the world, within some blocks of a place. */
const near = (page: Page, at: Pos, r: number, name: string) => page.evaluate(([x, y, z, r, name]) => {
  const b = window.__blockbound!, re = new RegExp(name); let n = 0;
  for (let j = y - r; j <= y + r; j++) for (let k = z - r; k <= z + r; k++) for (let i = x - r; i <= x + r; i++) if (re.test(b.registry.blockName(b.game!.world.getBlock(i, j, k)))) n++;
  return n;
}, [...at, r, name] as [number, number, number, number, string]);

test('caves with biomes of their own, the new land, a camp, and all of it after a reload', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: `${process.env.SHOTS ?? test.info().outputDir}/stage12-${test.info().project.name}-${n}.png` });
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 })));
  await createWorld(page, { name: 'Deep', seed: '2026', mode: 'creative' });
  await waitIdle(page);
  await page.evaluate(() => { const s = window.__blockbound!.game!.server; s.mobs.spawning = false; });
  // (By tools/cavelook.tool.ts and tools/campspots.tool.ts.)
  const SULFUR: Pos = [-696, -5, 3527], ICE: Pos = [1928, -7, -572];

  await go(page, SULFUR);
  await expect.poll(() => biome(page), { timeout: 20_000 }).toBe(65);
  expect(await near(page, SULFUR, 9, '^(blockbound:)?sulfur_spike')).toBeGreaterThan(20);
  expect(await near(page, SULFUR, 9, '^(blockbound:)?(sulfur|cinnabar)$')).toBeGreaterThan(200);
  if (!mobile) {
    await page.keyboard.press('F3');
    await expect(page.locator('.debug')).toContainText('Sulfur Caves', { timeout: 10_000 });
    await page.keyboard.press('F3');
  }
  await shot('sulfur');
  // A sulfur cube is at home here, and seen by the page.
  await page.evaluate(([x, y, z]) => { window.__blockbound!.game!.server.mobs.spawn('sulfur_cube', x + 2.5, y, z + 2.5, 0); }, SULFUR);
  await expect.poll(() => page.evaluate(() => [...(window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { type: string }> }).mobs.values()].some((m) => m.type === 'sulfur_cube'))).toBe(true);

  await go(page, ICE);
  await expect.poll(() => biome(page), { timeout: 20_000 }).toBe(66);
  expect(await near(page, ICE, 9, '^(blockbound:)?packed_ice$')).toBeGreaterThan(300);
  await shot('ice');

  // Up again: a cherry grove, and nothing of a cave about it.
  await go(page, [-184, 175, -184]);
  await expect.poll(() => biome(page), { timeout: 20_000 }).toBe(0);
  const grown = await page.evaluate(() => { const b = window.__blockbound!, g = b.game!, seen = new Set<string>(); for (let z = -215; z < -150; z += 1) for (let x = -215; x < -150; x += 1) for (let y = 62; y < 200; y++) { const id = g.world.getBlock(x, y, z); if (id) seen.add(b.registry.blockName(id)); } return [...seen]; });
  expect(grown.some((n) => /cherry_leaves/.test(n))).toBe(true);
  await shot('grove');

  // A camp: its fire, its tent, and a chest that is filled when it is first looked into.
  const f = new OverworldGenerator(2026, CURRENT_GENERATOR).structures!.fields('abandoned_camp')!, camps: Pos[] = [];
  for (let r = 0; r < 8 && !camps.length; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) { const q = f.find(x, z); if (q) camps.push([...q.heart] as Pos); }
  const camp = camps[0];
  expect(camp).toBeDefined();
  await go(page, [camp[0], camp[1] + 8, camp[2]]);
  expect(await near(page, camp, 14, 'campfire')).toBe(1);
  expect(await near(page, camp, 14, 'wool')).toBeGreaterThan(10);
  await shot('camp');

  // Saved and opened again.
  await go(page, SULFUR);
  const was = await near(page, SULFUR, 6, 'sulfur|cinnabar'), mark: Pos = [SULFUR[0] + 1, SULFUR[1] + 1, SULFUR[2]];
  await put(page, ...mark, 'amethyst_block');
  await expect.poll(() => blockAt(page, ...mark)).toBe('amethyst_block');
  await page.evaluate(() => (window.__blockbound!.game! as unknown as { save(): Promise<void> }).save());
  await page.reload();
  for (const sel of ['[data-action=singleplayer]', '.world-entry', '[data-action=play]']) { const l = page.locator(sel).first(); await (mobile ? l.tap() : l.click()); }
  await page.waitForFunction(() => window.__blockbound?.game?.state === 'playing', null, { timeout: 90_000 });
  await waitIdle(page);
  await expect.poll(() => biome(page), { timeout: 20_000 }).toBe(65);
  expect(Math.abs(await near(page, SULFUR, 6, 'sulfur|cinnabar') - was)).toBeLessThanOrEqual(1);
  expect(await blockAt(page, ...mark)).toBe('amethyst_block');
  expect(errors).toEqual([]);
});
