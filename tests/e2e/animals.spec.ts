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
