import { expect, test, type Page } from '@playwright/test';
import { blockAt, collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, state, waitPlaying } from './helpers';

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

  // A fire on planks may burn out by itself within two seconds: a fresh one for each check below.
  const relight = () => page.evaluate((f) => {
    window.__blockbound!.game!.world.setBlock(f.x, f.y - 1, f.z, window.__blockbound!.registry.blockId('blockbound:oak_planks')); // (it may have burnt away, and the fire would not be under the stick)
    window.__blockbound!.game!.world.setBlock(f.x, f.y, f.z, window.__blockbound!.registry.blockId('blockbound:fire'));
  }, fireAt);

  // A dropped stick thrown into it burns up. (Only the stick counts: a flower drops when the plank under it burns away.)
  await relight();
  await page.evaluate((f) => {
    const g = window.__blockbound!.game!;
    g.server.entities.spawnItem(f.x + 0.5, f.y + 0.1, f.z + 0.5, { item: 'blockbound:stick', count: 1 }, [0, 0, 0]);
  }, fireAt);
  await page.waitForTimeout(600);
  // The plank under the fire can burn away just then (5 times in 400), and the stick falls out of it: into a fresh fire with it.
  const stick = () => page.evaluate((f) => { const e = [...window.__blockbound!.game!.server.entities.items.values()].find((q) => q.stack.item === 'blockbound:stick'); if (e && e.y < f.y) e.y = f.y + 0.1; return !!e; }, fireAt);
  if (await stick()) { await relight(); await stick(); await page.waitForTimeout(600); }
  expect(await stick()).toBe(false);

  // Left click on the burning block's face puts the fire out.
  await look(page, 0, -35);
  // (The tick set for the fire before it can put the fresh one out at once.)
  await expect.poll(async () => { await relight(); return isFire(); }).toBe(true);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(300);
  expect(await isFire()).toBe(false);
  expect(errors).toEqual([]);
});

test('torches light the night; a bed sets the spawn point, sleeps through the night and is saved', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'beds' });
  await ensurePointerLock(page);
  const spot = await standOnFlatGround(page);
  await page.evaluate((s) => {
    const g = window.__blockbound!.game!;
    // Clear plants (tall grass would hide the bed once we stand up beside it).
    for (let x = Math.floor(s.x) - 3; x <= Math.floor(s.x) + 3; x++)
      for (let z = Math.floor(s.z) - 5; z <= Math.floor(s.z) + 1; z++)
        for (let y = s.y; y < s.y + 3; y++) if (!window.__blockbound!.registry.blockName(g.world.getBlock(x, y, z)).match(/stone|dirt|grass_block|sand/)) g.world.setBlock(x, y, z, 0);
    const p = g.server.players.get('local')!;
    p.inventory.setSlot(0, { item: 'blockbound:torch', count: 4 });
    p.inventory.setSlot(1, { item: 'blockbound:white_bed', count: 1 });
    p.sent.invDirty = true;
    g.server.setDayTime(13000); // dusk
    g.server.tick();
  }, spot);
  const toast = page.locator('.toast');

  // A torch on the ground ahead and to the left: light 14 where it stands.
  await page.keyboard.press('Digit1');
  await look(page, 35, -60);
  let t = (await state(page)).target!;
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(300);
  const torchAt = { x: t.x + t.nx, y: t.y + t.ny, z: t.z + t.nz };
  expect(await blockAt(page, torchAt.x, torchAt.y, torchAt.z)).toMatch(/^blockbound:(wall_)?torch/);
  expect(await page.evaluate((c) => window.__blockbound!.game!.world.getBlockLight(c.x, c.y, c.z), torchAt)).toBe(14);

  // The bed: foot two blocks ahead, head beyond it (the player looks north).
  await page.keyboard.press('Digit2');
  await look(page, 0, -40);
  t = (await state(page)).target!;
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(300);
  const foot = { x: t.x + t.nx, y: t.y + t.ny, z: t.z + t.nz };
  expect(await blockAt(page, foot.x, foot.y, foot.z)).toBe('blockbound:white_bed_foot_north');
  expect(await blockAt(page, foot.x, foot.y, foot.z - 1)).toBe('blockbound:white_bed_head_north');
  await page.screenshot({ path: test.info().outputPath('bed-placed.png') });

  // Too early: the bed only becomes the respawn point.
  await page.evaluate(() => window.__blockbound!.game!.server.setDayTime(6000));
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(toast).toHaveText('You can sleep only at night');
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.spawnPoint)).toEqual({ x: foot.x, y: foot.y, z: foot.z - 1, dimension: 'blockbound:overworld' });

  // At night: lie down, then get up with the Leave Bed button.
  await page.evaluate(() => window.__blockbound!.game!.server.setDayTime(18000));
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.getByTestId('sleep-screen')).toBeVisible();
  expect(await page.evaluate(() => window.__blockbound!.game!.state)).toBe('sleeping');
  await page.getByTestId('leave-bed').click();
  await expect(page.getByTestId('sleep-screen')).toBeHidden();
  expect(await page.evaluate(() => window.__blockbound!.game!.state)).toBe('playing');

  // Sleep for real: the screen darkens and morning comes after 100 ticks.
  await ensurePointerLock(page);
  // Aim at the middle of the bed's foot from wherever we stood up.
  const s = await state(page);
  const dx = foot.x + 0.5 - s.x, dy = foot.y + 0.5 - (s.y + 1.62), dz = foot.z + 0.5 - s.z;
  await look(page, (Math.atan2(-dx, -dz) * 180) / Math.PI, (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI);
  const aimed = (await state(page)).target!;
  expect(await blockAt(page, aimed.x, aimed.y, aimed.z)).toMatch(/^blockbound:white_bed_/);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.getByTestId('sleep-screen')).toBeVisible();
  await page.waitForTimeout(3500);
  expect(await page.evaluate(() => window.__blockbound!.game!.sleepOverlay())).toBeGreaterThan(0.5);
  await page.screenshot({ path: test.info().outputPath('asleep.png') });
  await page.waitForFunction(() => window.__blockbound!.game!.state === 'playing', null, { timeout: 15_000 });
  const day = await page.evaluate(() => window.__blockbound!.game!.dayTime % 24000);
  expect(day).toBeLessThan(1000);
  // Standing beside the bed, not inside it.
  const after = await state(page);
  expect(Math.hypot(after.x - (foot.x + 0.5), after.z - (foot.z - 0.5))).toBeLessThan(2.5);

  // The respawn point survives a save and reload.
  await page.keyboard.press('Escape');
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.spawnPoint)).toEqual({ x: foot.x, y: foot.y, z: foot.z - 1, dimension: 'blockbound:overworld' });
  expect(errors).toEqual([]);
});
