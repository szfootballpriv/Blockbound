import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle, waitPlaying } from './helpers';

/** The Nether as a world of its own in single-player: there, back, and through closing and opening the page. */
const NETHER = 'blockbound:the_nether', OVERWORLD = 'blockbound:overworld', Y = 60;

const travel = (page: Page, to: string) => page.evaluate(([to, Y]) => {
  const g = window.__blockbound!.game!, dims = g.dimensions!, p = dims.player(g.playerId)!, s = dims.main.server.spawn;
  const nether = to !== dims.main.server.world.dimension.id, at = nether ? { x: 8.5, y: Y as number, z: 8.5 } : s;
  return dims.travel(p, {
    to: to as string, ...at, reach: 1,
    arrive: (there) => {
      const id = window.__blockbound!.registry.blockId;
      if (nether) for (let dy = -1; dy < 4; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) there.world.setBlock(8 + dx, (Y as number) + dy, 8 + dz, dy < 0 ? id('blockbound:stone') : 0);
      return at;
    },
  });
}, [to, Y] as const);
const there = (page: Page, id: string) => page.waitForFunction((id) => { const g = window.__blockbound!.game!; return g.world.dimension.id === id && !g.travelling; }, id, { timeout: 60_000 });
const seen = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!;
  return { dim: g.world.dimension.id, y: g.physics.y, server: g.server.world === g.world, chunks: g.world.chunkCount, over: g.dimensions!.main.server.world.chunkCount, health: g.stats.health, veil: !document.querySelector('.travel')!.classList.contains('hidden') };
});

test('the Nether is another world: there and back, saved with the player in it', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await createWorld(page, { name: 'Two worlds', seed: 'two' });
  await waitIdle(page);
  expect(await travel(page, NETHER)).toBe(true);
  expect(await page.evaluate(() => window.__blockbound!.game!.travelling)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('on-the-way.png') });
  await there(page, NETHER);
  await waitIdle(page);
  const a = await seen(page);
  expect(a).toMatchObject({ dim: NETHER, server: true, veil: false, health: 20 });
  expect(a.over).toBe(0); // the overworld is let go of
  expect(Math.abs(a.y - Y)).toBeLessThan(0.1);
  await page.screenshot({ path: test.info().outputPath('nether.png') });
  await page.evaluate(([Y]) => { const g = window.__blockbound!.game!; g.server.world.setBlock(10, Y, 8, window.__blockbound!.registry.blockId('blockbound:oak_planks')); }, [Y]);

  // Closed and opened again, over there.
  await page.evaluate(() => window.__blockbound!.quitToTitle());
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').first().click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  await waitIdle(page);
  expect(await seen(page)).toMatchObject({ dim: NETHER, server: true });
  expect(await page.evaluate(([Y]) => window.__blockbound!.registry.blockName(window.__blockbound!.game!.world.getBlock(10, Y, 8)), [Y])).toBe('blockbound:oak_planks');

  // And back; nothing of the Nether is there.
  expect(await travel(page, OVERWORLD)).toBe(true);
  await there(page, OVERWORLD);
  await waitIdle(page);
  const b = await seen(page);
  expect(b).toMatchObject({ dim: OVERWORLD, server: true, veil: false });
  expect(await page.evaluate(([Y]) => window.__blockbound!.registry.blockName(window.__blockbound!.game!.world.getBlock(10, Y, 8)), [Y])).not.toBe('blockbound:oak_planks');
  await page.screenshot({ path: test.info().outputPath('back.png') });

  // To and fro, five times: nothing is left behind.
  for (let i = 0; i < 5; i++) {
    await travel(page, NETHER); await there(page, NETHER);
    await travel(page, OVERWORLD); await there(page, OVERWORLD);
  }
  await waitIdle(page);
  expect((await seen(page)).chunks).toBeLessThanOrEqual(b.chunks + 60);
  expect(errors).toEqual([]);
});
