import { expect, test, type Page } from '@playwright/test';
import { collectErrors, ensurePointerLock, look, standOnFlatGround, waitIdle, waitPlaying } from './helpers';

/**
 * Hardcore on desktop: the create screen offers it (difficulty fixed at
 * Hardcore), the hearts change, a death reads "Game over!" and the only way
 * back is to spectate: no HUD or hand, flying through the ground, nothing can
 * be touched. The world list marks the world, and it reopens spectating.
 */

const game = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!;
  return { mode: g.mode, hardcore: !!g.meta.hardcore, difficulty: g.difficulty, locked: g.difficultyLocked, state: g.state, y: g.physics.y, flying: g.physics.flying };
});

test('hardcore: created at Hard, one life, then spectating through walls; saved and marked in the world list', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  await page.click('[data-action=create]');
  await page.fill('#world-name', 'One Life');
  await page.fill('#world-seed', 'hardcore-e2e');
  const mode = page.locator('[data-action=mode]');
  const diff = page.locator('[data-screen=create] [data-action=difficulty]');
  await expect(mode).toHaveText('Game Mode: Survival');
  await mode.click();
  await expect(mode).toHaveText('Game Mode: Hardcore');
  await expect(diff).toHaveText('Difficulty: Hardcore');
  await expect(diff).toBeDisabled();
  await expect(page.locator('[data-mode-hint]')).toContainText('one life only');
  await page.screenshot({ path: test.info().outputPath('create-hardcore.png') });
  await page.click('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  await waitIdle(page);
  expect(await game(page)).toMatchObject({ mode: 'survival', hardcore: true, difficulty: 'hard', locked: true });

  // Hardcore hearts are their own sprite: a thorned top whose corner pixel is
  // filled (a normal heart's top-left corner is empty).
  const corner = await page.locator('[data-testid=hearts] img').first().evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, 1, 1).data[3];
  });
  expect(corner).toBe(255);
  await page.screenshot({ path: test.info().outputPath('hardcore-hearts.png'), clip: { x: 380, y: 600, width: 520, height: 120 } });

  // Options: the difficulty cannot be touched.
  await page.keyboard.press('Escape');
  await page.click('[data-screen=pause] [data-action=options]');
  const opt = page.locator('[data-screen=options] [data-action=difficulty]');
  await expect(opt).toHaveText('Difficulty: Hardcore');
  await expect(opt).toBeDisabled();
  await page.click('[data-screen=options] [data-action=done]');
  await page.click('[data-screen=pause] [data-action=resume]');

  // Die: "Game over!", and the button spectates instead of respawning.
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    g.server.players.get('local')!.inventory.setSlot(0, { item: 'blockbound:dirt', count: 8 });
    g.server.damage(g.server.players.get('local')!, 40, 'generic');
  });
  await expect(page.locator('[data-testid=death-screen]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.death-title')).toHaveText('Game over!');
  await expect(page.locator('[data-testid=respawn]')).toHaveText('Spectate World');
  await page.waitForTimeout(600);
  await page.screenshot({ path: test.info().outputPath('game-over.png') });
  await expect(page.locator('[data-testid=respawn]')).toBeEnabled({ timeout: 3000 });
  await page.click('[data-testid=respawn]');
  await expect(page.locator('[data-testid=death-screen]')).toBeHidden();
  await waitPlaying(page);
  await expect.poll(async () => (await game(page)).mode).toBe('spectator');
  // Only the world is on screen: no hotbar, crosshair, hearts or hand.
  await expect(page.locator('[data-testid=hotbar]')).toBeHidden();
  await expect(page.locator('.crosshair')).toBeHidden();
  await expect(page.locator('[data-testid=survival-bars]')).toBeHidden();
  await expect(page.locator('.mode-label')).toHaveText('Spectator Mode');
  expect(await page.evaluate(() => window.__blockbound!.game!.hand.visible)).toBe(false);

  // Fly down through solid ground with Shift.
  await ensurePointerLock(page);
  const y0 = (await game(page)).y;
  const ground = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    return g.world.getHeight(Math.floor(g.physics.x), Math.floor(g.physics.z));
  });
  await page.keyboard.down('Shift');
  await expect.poll(async () => (await game(page)).y, { timeout: 30_000 }).toBeLessThan(ground - 3);
  await page.keyboard.up('Shift');
  expect((await game(page)).y).toBeLessThan(y0);
  await page.screenshot({ path: test.info().outputPath('spectating-underground.png') });
  // Nothing can be broken, and E opens nothing.
  await look(page, 0, -60);
  const below = await page.evaluate(() => {
    const g = window.__blockbound!.game!, p = g.physics;
    return { x: Math.floor(p.x), y: Math.floor(p.y) - 1, z: Math.floor(p.z), id: g.world.getBlock(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)) };
  });
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.mouse.up();
  expect(await page.evaluate((b) => window.__blockbound!.game!.world.getBlock(b.x, b.y, b.z), below)).toBe(below.id);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  expect((await game(page)).state).toBe('playing');
  // The scroll wheel sets flying speed (0.05 by default, 0.005 a notch) instead of the hotbar slot.
  const selected = await page.evaluate(() => window.__blockbound!.game!.inventory.selected);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(80); }
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.flySpeed)).toBeCloseTo(0.07);
  expect(await page.evaluate(() => window.__blockbound!.game!.inventory.selected)).toBe(selected);

  // Save and quit: the world list says "Hardcore Mode!", and reopening spectates again.
  await page.keyboard.press('Escape');
  await page.click('[data-screen=pause] [data-action=quit]');
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  const entry = page.locator('.world-entry', { hasText: 'One Life' });
  await expect(entry.locator('.hardcore-label')).toHaveText('Hardcore Mode!');
  await page.screenshot({ path: test.info().outputPath('world-list.png') });
  await entry.click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  expect(await game(page)).toMatchObject({ mode: 'spectator', hardcore: true, difficulty: 'hard', flying: true });
  await expect(page.locator('[data-testid=hotbar]')).toBeHidden();
  expect(errors).toEqual([]);
});
