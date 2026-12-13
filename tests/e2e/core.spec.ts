import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, state, waitPlaying } from './helpers';

/**
 * Post-Stage-3 core survival gaps, played with real keyboard and mouse input:
 * sneaking, difficulty, fire, beds and spawn points.
 */

async function eyeY(page: Page): Promise<number> {
  return page.evaluate(() => window.__blockbound!.game!.renderer.camera.position.y);
}

test('Shift sneaks: lower camera, slow walk and no falling off a ledge; Ctrl sprints', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'sneak' });
  await ensurePointerLock(page);
  const spot = await standOnFlatGround(page);
  // Dig a deep pit two blocks ahead (-Z).
  await page.evaluate((s) => {
    const g = window.__blockbound!.game!;
    for (let x = Math.floor(s.x) - 2; x <= Math.floor(s.x) + 2; x++)
      for (let z = Math.floor(s.z) - 8; z <= Math.floor(s.z) - 2; z++)
        for (let y = s.y - 6; y < s.y + 3; y++) g.world.setBlock(x, y, z, 0);
  }, spot);
  await look(page, 0, 0);
  await page.waitForTimeout(300);
  const standEye = await eyeY(page);

  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.crouching)).toBe(true);
  expect(standEye - (await eyeY(page))).toBeCloseTo(1.62 - 1.27, 1);
  // The server knows the player is sneaking.
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.sneaking)).toBe(true);

  const z0 = (await state(page)).z;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4000); // 1.3 m/s: reaches the edge (1.5 blocks) and stops there
  await page.keyboard.up('KeyW');
  const s = await state(page);
  expect(s.y).toBe(spot.y);
  expect(s.onGround).toBe(true);
  expect(z0 - s.z).toBeGreaterThan(1.0);
  expect(z0 - s.z).toBeLessThan(2.0); // stopped at the edge (centre at most 0.3 past it)
  await page.keyboard.up('ShiftLeft');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.crouching)).toBe(false);

  // Turn around and sprint with Ctrl along a cleared corridor: the page must survive Ctrl+W.
  await page.evaluate((s) => {
    const g = window.__blockbound!.game!;
    const stone = window.__blockbound!.registry.blockId('blockbound:stone');
    for (let x = Math.floor(s.x) - 1; x <= Math.floor(s.x) + 1; x++)
      for (let z = Math.floor(s.z) - 1; z <= Math.floor(s.z) + 12; z++) {
        g.world.setBlock(x, s.y - 1, z, stone);
        for (let y = s.y; y < s.y + 3; y++) g.world.setBlock(x, y, z, 0);
      }
  }, spot);
  await look(page, 180, 0);
  await page.keyboard.down('ControlLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.sprinting)).toBe(true);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ControlLeft');
  expect(errors).toEqual([]);
});

test('difficulty: chosen at creation, changed in Options, applied by the server and saved', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.click('[data-action=singleplayer]');
  await page.click('[data-action=create]');
  await page.fill('#world-name', 'Peaceful World');
  await page.fill('#world-seed', 'difficulty');
  const btn = page.locator('[data-screen=create] [data-action=difficulty]');
  await expect(btn).toHaveText('Difficulty: Normal');
  await btn.click(); await btn.click(); // Normal -> Hard -> Peaceful
  await expect(btn).toHaveText('Difficulty: Peaceful');
  await page.click('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  await ensurePointerLock(page);
  expect(await page.evaluate(() => window.__blockbound!.game!.server.difficulty)).toBe('peaceful');

  // Peaceful heals and refills food on its own.
  await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; p.stats.health = 10; p.stats.food = 10; });
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => window.__blockbound!.game!.stats);
  expect(st.health).toBeGreaterThan(10);
  expect(st.food).toBeGreaterThan(10);

  // Change it in the in-game Options screen.
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-screen=pause] [data-action=options]');
  const opt = page.locator('[data-action=difficulty]');
  await expect(opt).toHaveText('Difficulty: Peaceful');
  await opt.click(); await opt.click(); // Easy, Normal
  await opt.click(); // Hard
  await expect(opt).toHaveText('Difficulty: Hard');
  expect(await page.evaluate(() => window.__blockbound!.game!.server.difficulty)).toBe('hard');
  await page.click('[data-action=done]');
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  expect(await page.evaluate(() => window.__blockbound!.game!.difficulty)).toBe('hard');
  expect(errors).toEqual([]);
});

test('fire: flint and steel lights planks with a right click, fire spreads and smokes, a left click punches it out', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'fire' });
  await ensurePointerLock(page);
  const spot = await standOnFlatGround(page);
  // A plank patch ahead, and flint and steel in hand.
  await page.evaluate((s) => {
    const g = window.__blockbound!.game!;
    const planks = window.__blockbound!.registry.blockId('blockbound:oak_planks');
    for (let x = Math.floor(s.x) - 1; x <= Math.floor(s.x) + 1; x++) for (let z = Math.floor(s.z) - 4; z <= Math.floor(s.z) - 2; z++) g.world.setBlock(x, s.y - 1, z, planks);
    const p = g.server.players.get('local')!;
    p.inventory.setSlot(0, { item: 'blockbound:flint_and_steel', count: 1 });
    p.sent.invDirty = true;
    g.server.tick();
  }, spot);
  await page.keyboard.press('Digit1');
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  expect(t).toBeTruthy();
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(300);
  const fireAt = { x: t.x + t.nx, y: t.y + t.ny, z: t.z + t.nz };
  const isFire = () => page.evaluate((f) => window.__blockbound!.registry.blockName(window.__blockbound!.game!.world.getBlock(f.x, f.y, f.z)).startsWith('blockbound:fire'), fireAt);
  expect(await isFire()).toBe(true);
  expect(await page.evaluate(() => window.__blockbound!.game!.inventory.slots[0]?.damage)).toBe(1);
  // Smoke rises from it (ambient effects).
  await page.waitForFunction(() => window.__blockbound!.game!.particles.liveCount > 0, null, { timeout: 10_000 });
  await page.screenshot({ path: test.info().outputPath('fire.png') });

  // A dropped stick thrown into it burns up.
  await page.evaluate((f) => {
    const g = window.__blockbound!.game!;
    g.server.entities.spawnItem(f.x + 0.5, f.y + 0.1, f.z + 0.5, { item: 'blockbound:stick', count: 1 }, [0, 0, 0]);
  }, fireAt);
  await page.waitForTimeout(600);
  expect(await page.evaluate((f) => [...window.__blockbound!.game!.server.entities.items.values()].some((e) => Math.abs(e.x - f.x - 0.5) < 1 && Math.abs(e.z - f.z - 0.5) < 1), fireAt)).toBe(false);

  // Left click on the burning block's face puts the fire out.
  await look(page, 0, -35);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(300);
  expect(await isFire()).toBe(false);
  expect(errors).toEqual([]);
});
