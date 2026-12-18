import { expect, test, type Page } from '@playwright/test';
import { createTouchWorld } from './touch';
import { collectErrors, look, standOnFlatGround, waitIdle } from './helpers';

/**
 * Mobs on a phone (Pixel 7 landscape, real touch events over CDP): a tap on
 * a pig hits it, and a tap on a sheep with shears in hand shears it.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5 }));
  });
});

const vp = (page: Page) => page.viewportSize()!;

async function setup(page: Page, type: 'pig' | 'sheep', item: string): Promise<number> {
  return page.evaluate(([type, item]) => {
    const g = window.__blockbound!.game!;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
    const sp = g.server.players.get('local')!;
    sp.inventory.setSlot(0, { item: `blockbound:${item}`, count: 1 });
    sp.inventory.select(0);
    sp.sent.invDirty = true;
    g.server.tick();
    const p = g.physics;
    const m = g.server.spawnMob(type as 'pig', p.x, p.y, p.z - 2.2, 0);
    m.noAi = true;
    return m.id;
  }, [type, item] as const);
}

const health = (page: Page, id: number) => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)?.health ?? 0, id);

test('touch: tapping a pig hits it; tapping a sheep with shears shears it', async ({ page }) => {
  const errors = collectErrors(page);
  const touch = await createTouchWorld(page, 'survival', 'touch-mobs');
  await waitIdle(page);
  await standOnFlatGround(page);
  const pig = await setup(page, 'pig', 'stone_sword');
  await look(page, 0, -25);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(pig);
  await page.waitForTimeout(1000);
  const { width, height } = vp(page);
  await touch.tap(4, width * 0.75, height * 0.45);
  // Stone sword at full strength: 5 damage.
  await expect.poll(() => health(page, pig)).toBe(5);
  await page.screenshot({ path: test.info().outputPath('pig-hit.png') });

  const sheep = await setup(page, 'sheep', 'shears');
  await look(page, 0, -25);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.id)).toBe(sheep);
  await touch.tap(4, width * 0.75, height * 0.45);
  await expect.poll(() => page.evaluate((id) => window.__blockbound!.game!.server.mobs.mobs.get(id)!.flags & 2, sheep)).toBe(2);
  // Not hurt: the shears did their job instead of hitting.
  expect(await health(page, sheep)).toBe(8);
  await page.screenshot({ path: test.info().outputPath('sheep-sheared.png') });
  expect(errors).toEqual([]);
});
