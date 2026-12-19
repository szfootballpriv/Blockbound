import { expect, test } from '@playwright/test';
import { createTouchWorld } from './touch';
import { collectErrors, waitIdle, waitPlaying } from './helpers';

/**
 * Hardcore on a phone (Pixel 7 landscape, real touch events over CDP): a
 * death shows "Game over!", a tap on Spectate World leaves the player flying
 * as a spectator with no inventory button, and the descend button takes them
 * down through the ground.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5 }));
  });
});

test('touch: a hardcore death spectates; the descend button flies through the ground', async ({ page }) => {
  const errors = collectErrors(page);
  const touch = await createTouchWorld(page, 'hardcore', 'touch-hardcore');
  await waitIdle(page);
  expect(await page.evaluate(() => [window.__blockbound!.game!.meta.hardcore, window.__blockbound!.game!.difficulty])).toEqual([true, 'hard']);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    g.server.damage(g.server.players.get('local')!, 40, 'generic');
  });
  await expect(page.locator('.death-title')).toHaveText('Game over!');
  await expect(page.locator('[data-testid=respawn]')).toBeEnabled({ timeout: 3000 });
  await page.tap('[data-testid=respawn]');
  await waitPlaying(page);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mode)).toBe('spectator');
  await expect(page.locator('.btn-inventory')).toBeHidden();
  await expect(page.locator('.btn-descend')).toBeVisible();
  await expect(page.locator('[data-testid=hotbar]')).toBeHidden();
  const ground = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    return g.world.getHeight(Math.floor(g.physics.x), Math.floor(g.physics.z));
  });
  const box = (await page.locator('.btn-descend').boundingBox())!;
  await touch.down(7, box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.y), { timeout: 30_000 }).toBeLessThan(ground - 3);
  await touch.up(7);
  await page.screenshot({ path: test.info().outputPath('spectating.png') });
  expect(errors).toEqual([]);
});
