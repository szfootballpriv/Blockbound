import { expect, test, type Page } from '@playwright/test';
import { createTouchWorld } from './touch';
import { blockAt, collectErrors, fillHotbar, look, standOnFlatGround, state, waitIdle, waitPlaying } from './helpers';

const vp = (page: Page) => page.viewportSize()!;

/** The centre of a D-pad button ('up', 'down', 'left', 'right', 'centre', 'upLeft', 'upRight'). */
async function pad(page: Page, cell: string): Promise<{ x: number; y: number }> {
  const b = (await page.locator(`.dpad-${cell}`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

// Software-rendered WebGL at the phone's 2.6x pixel density is far slower than a
// real phone GPU; render at 50% scale so input timing in these tests is realistic.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5 }));
  });
});

test('touch controls appear in landscape and keep the centre of the view clear', async ({ page }) => {
  const errors = collectErrors(page);
  // Record the fullscreen and landscape-lock requests the world's Create tap makes.
  await page.addInitScript(() => {
    const calls: string[] = ((window as unknown as { __fs: string[] }).__fs = []);
    const fs = Element.prototype.requestFullscreen;
    Element.prototype.requestFullscreen = function (this: Element, o?: FullscreenOptions) { calls.push('fullscreen'); return fs.call(this, o); };
    const o = screen.orientation as ScreenOrientation & { lock?: (x: string) => Promise<void> };
    if (o) o.lock = (x: string) => { calls.push(`lock:${x}`); return Promise.resolve(); };
  });
  await createTouchWorld(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fs: string[] }).__fs)).toEqual(['fullscreen', 'lock:landscape']);
  expect(await page.evaluate(() => window.__blockbound!.touchMode)).toBe(true);
  await expect(page.locator('.touch-controls')).toBeVisible();
  await expect(page.locator('#rotate-hint')).toBeHidden();
  for (const sel of ['.dpad-up', '.dpad-down', '.dpad-left', '.dpad-right', '.btn-sneak', '.btn-jump', '.btn-pause', '.btn-inventory', '[data-testid=hotbar]']) await expect(page.locator(sel)).toBeVisible();
  await expect(page.locator('.btn-descend')).toBeHidden(); // only while flying
  await expect(page.locator('.dpad-upLeft')).toHaveCSS('visibility', 'hidden'); // only while walking forward
  await expect(page.locator('.joy-base')).toHaveCount(0); // no joystick
  expect(await page.evaluate(() => !!document.pointerLockElement)).toBe(false);
  // No control may overlap the central 50% x 50% of the screen.
  const { width, height } = vp(page);
  const centre = { x0: width * 0.25, x1: width * 0.75, y0: height * 0.25, y1: height * 0.75 };
  for (const sel of ['.dpad', '.btn-jump', '.btn-pause', '.btn-inventory', '[data-testid=hotbar]']) {
    const b = (await page.locator(sel).boundingBox())!;
    const overlaps = b.x < centre.x1 && b.x + b.width > centre.x0 && b.y < centre.y1 && b.y + b.height > centre.y0;
    expect(overlaps, sel).toBe(false);
  }
  expect(errors).toEqual([]);
});

test('the D-pad walks in four directions with a slide between buttons; a drag anywhere else turns the camera', async ({ page }) => {
  const touch = await createTouchWorld(page);
  await waitIdle(page);
  const start = await standOnFlatGround(page);
  await look(page, 0, 0);
  const { width, height } = vp(page);
  // Forward: hold the up button; the diagonal buttons appear meanwhile.
  const up = await pad(page, 'up');
  await touch.down(1, up.x, up.y);
  await expect(page.locator('.dpad-upLeft')).toHaveCSS('visibility', 'visible');
  await page.waitForTimeout(450);
  await touch.up(1);
  await page.waitForTimeout(300);
  let s = await state(page);
  expect(start.z - s.z).toBeGreaterThan(0.8);
  await expect(page.locator('.dpad-upLeft')).toHaveCSS('visibility', 'hidden');
  // Movement stops when the thumb is lifted.
  const z = s.z;
  await page.waitForTimeout(300);
  expect(Math.abs((await state(page)).z - z)).toBeLessThan(0.05);
  // Slide the thumb from forward onto the forward-left diagonal and then onto left.
  await touch.down(1, up.x, up.y);
  const ul = await pad(page, 'upLeft'), left = await pad(page, 'left');
  await touch.move(1, ul.x, ul.y, 3);
  expect(await page.evaluate(() => [window.__blockbound!.input.forward, window.__blockbound!.input.strafe])).toEqual([1, 1]);
  await touch.move(1, left.x, left.y, 3);
  expect(await page.evaluate(() => [window.__blockbound!.input.forward, window.__blockbound!.input.strafe])).toEqual([0, 1]);
  await touch.up(1);
  // Back and right.
  for (const [cell, f, st] of [['down', -1, 0], ['right', 0, -1]] as const) {
    const c = await pad(page, cell);
    await touch.down(1, c.x, c.y);
    expect(await page.evaluate(() => [window.__blockbound!.input.forward, window.__blockbound!.input.strafe])).toEqual([f, st]);
    await touch.up(1);
  }
  expect(await page.evaluate(() => [window.__blockbound!.input.forward, window.__blockbound!.input.strafe])).toEqual([0, 0]);

  // Look: drag anywhere off the buttons, the left side included (split controls).
  const yaw0 = (await state(page)).yaw;
  await touch.down(2, width * 0.3, height * 0.3);
  await touch.move(2, width * 0.3 + 80, height * 0.3);
  await touch.up(2);
  await page.waitForTimeout(100);
  s = await state(page);
  expect(s.yaw).toBeLessThan(yaw0);
  // Walking and turning at once (multi-touch).
  await touch.down(1, up.x, up.y);
  await touch.down(2, width * 0.7, height * 0.4);
  await touch.move(2, width * 0.7 - 60, height * 0.4, 3);
  expect(await page.evaluate(() => window.__blockbound!.input.forward)).toBe(1);
  await page.waitForTimeout(300);
  await touch.up(2);
  await touch.up(1);
  const s2 = await state(page);
  expect(s2.yaw).toBeGreaterThan(s.yaw);
  expect(await page.evaluate(() => window.__blockbound!.input.forward)).toBe(0);
});

test('tap places a block, hold breaks the targeted block', async ({ page }) => {
  const touch = await createTouchWorld(page);
  await waitIdle(page);
  await fillHotbar(page);
  await standOnFlatGround(page);
  const { width, height } = vp(page);
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  // Quick tap on the right side: place the selected grass block.
  await touch.tap(3, width * 0.75, height * 0.45);
  await page.waitForTimeout(150);
  const placed: [number, number, number] = [t.x + t.nx, t.y + t.ny, t.z + t.nz];
  expect(await blockAt(page, ...placed)).toBe('blockbound:grass_block');
  // Hold: breaks the block under the crosshair (now the placed block).
  await look(page, 0, -35);
  expect((await state(page)).target).toMatchObject({ x: placed[0], y: placed[1], z: placed[2] });
  await touch.down(3, width * 0.75, height * 0.45);
  await page.waitForTimeout(700);
  await touch.up(3);
  await page.waitForTimeout(100);
  expect(await blockAt(page, ...placed)).toBe('blockbound:air');
});

test('survival hold-to-break collects the block', async ({ page }) => {
  const touch = await createTouchWorld(page, 'survival');
  await waitIdle(page);
  await standOnFlatGround(page);
  const { width, height } = vp(page);
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  // (A hillside may be bare stone, which takes a hand 7.5 s and drops nothing.)
  await page.evaluate((t) => window.__blockbound!.game!.server.world.setBlock(t.x, t.y, t.z, window.__blockbound!.registry.blockId('blockbound:grass_block')), t);
  await expect.poll(() => blockAt(page, t.x, t.y, t.z)).toBe('blockbound:grass_block');
  // Hold until it breaks (0.3 s to become a hold, 0.9 s to dig grass by hand),
  // then let go before the block below goes too.
  await touch.down(4, width * 0.75, height * 0.45);
  await expect.poll(() => blockAt(page, t.x, t.y, t.z), { timeout: 5000, intervals: [50] }).toBe('blockbound:air');
  await touch.up(4);
  // The block drops as an item; walk onto it with the D-pad to collect it.
  // (Count only drops near this block: water elsewhere may be washing flowers away.)
  await expect.poll(() => page.evaluate((b) => [...window.__blockbound!.game!.server.entities.items.values()]
    .filter((e) => Math.hypot(e.x - b.x - 0.5, e.z - b.z - 0.5) < 2).length, t)).toBe(1);
  const up = await pad(page, 'up');
  await touch.down(1, up.x, up.y);
  await expect.poll(async () => (await state(page)).slots.some((s) => s !== null), { timeout: 5000 }).toBe(true);
  await touch.up(1);
});

test('jump, double-tap sprint, sneak toggle, double-tap flight, button size, hotbar, inventory and pause', async ({ page }) => {
  const touch = await createTouchWorld(page);
  await waitIdle(page);
  await standOnFlatGround(page);
  const y0 = (await state(page)).y;
  // Jump button.
  await page.tap('.btn-jump');
  let maxY = y0;
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(40); maxY = Math.max(maxY, (await state(page)).y); }
  expect(maxY).toBeGreaterThan(y0 + 0.3);
  await page.waitForTimeout(800);
  // Sprint: double-tap forward and keep holding it; letting go stops sprinting.
  const up = await pad(page, 'up');
  await touch.tapAndHold(1, up.x, up.y);
  expect(await page.evaluate(() => window.__blockbound!.input.sprint)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.sprinting)).toBe(true);
  await expect(page.locator('.dpad')).toHaveClass(/sprinting/);
  await touch.up(1);
  expect(await page.evaluate(() => window.__blockbound!.input.sprint)).toBe(false);
  // A single press of forward walks without sprinting.
  await page.waitForTimeout(500);
  await touch.down(1, up.x, up.y);
  expect(await page.evaluate(() => window.__blockbound!.input.sprint)).toBe(false);
  await touch.up(1);
  // Sneak: the middle of the D-pad toggles it.
  const mid = await pad(page, 'centre');
  await touch.tap(1, mid.x, mid.y);
  expect(await page.evaluate(() => window.__blockbound!.input.sneak)).toBe(true);
  await expect(page.locator('.btn-sneak')).toHaveClass(/active/);
  await touch.tap(1, mid.x, mid.y);
  expect(await page.evaluate(() => window.__blockbound!.input.sneak)).toBe(false);
  // Button size: the setting scales the D-pad.
  const w0 = (await page.locator('.dpad-up').boundingBox())!.width;
  await page.evaluate(() => { const a = window.__blockbound!; a.settings.touchButtonSize = 1.5; a.touch.applySize(); });
  expect((await page.locator('.dpad-up').boundingBox())!.width).toBeCloseTo(w0 * 1.5, 0);
  await page.evaluate(() => { const a = window.__blockbound!; a.settings.touchButtonSize = 1; a.touch.applySize(); });
  // Double-tap jump to fly (creative); the descend button appears.
  // The four touch events are queued back to back: awaiting each one would let
  // software rendering (100+ ms frames) stretch the taps far beyond a real double tap.
  const jb = (await page.locator('.btn-jump').boundingBox())!;
  await touch.doubleTap(5, jb.x + jb.width / 2, jb.y + jb.height / 2);
  await expect.poll(async () => (await state(page)).flying).toBe(true);
  await expect(page.locator('.btn-descend')).toBeVisible();
  await expect(page.locator('.btn-sneak')).toBeHidden();
  // Holding the middle of the D-pad flies down.
  const yFly = (await state(page)).y;
  await touch.down(1, mid.x, mid.y);
  expect(await page.evaluate(() => window.__blockbound!.input.descend)).toBe(true);
  await page.waitForTimeout(300);
  await touch.up(1);
  expect((await state(page)).y).toBeLessThan(yFly);
  expect(await page.evaluate(() => window.__blockbound!.input.descend)).toBe(false);
  // Hotbar tap.
  await page.tap('[data-testid=hotbar] .slot >> nth=6');
  expect((await state(page)).selected).toBe(6);
  // Inventory button and Done.
  await page.tap('.btn-inventory');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeVisible();
  await page.tap('[data-palette] [data-item="blockbound:bricks"]');
  await page.tap('[data-hotbar] [data-slot="8"]');
  expect((await state(page)).slots[8]).toMatchObject({ item: 'blockbound:bricks' });
  await page.tap('[data-close]');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  // Pause button and resume.
  await page.tap('.btn-pause');
  await expect(page.locator('[data-screen=pause]')).toBeVisible();
  expect((await state(page)).state).toBe('paused');
  await page.tap('[data-action=resume]');
  expect((await state(page)).state).toBe('playing');
});

test('portrait orientation asks to rotate the device', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await expect(page.locator('#rotate-hint')).toBeVisible();
  await page.setViewportSize({ width: 915, height: 412 });
  await expect(page.locator('#rotate-hint')).toBeHidden();
});

test('first run on a phone uses the lighter mobile view distance and streams only that far', async ({ browser }) => {
  // A fresh context without the render-scale init script above: no saved settings.
  const { devices } = await import('@playwright/test');
  const ctx = await browser.newContext({ ...devices['Pixel 7 landscape'], baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  expect(await page.evaluate(() => window.__blockbound!.settings.renderDistance)).toBe(6);
  await page.evaluate(() => { window.__blockbound!.settings.renderScale = 0.5; });
  await page.tap('[data-action=singleplayer]');
  await page.tap('[data-action=create]');
  await page.fill('#world-seed', 'touch-seed');
  // Survival -> Hardcore -> Creative.
  await page.tap('[data-action=mode]');
  await page.tap('[data-action=mode]');
  await page.tap('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  await waitIdle(page);
  const s = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    return { radius: g.chunkRenderer.radius, chunks: g.world.chunkCount };
  });
  expect(s.radius).toBe(6);
  expect(s.chunks).toBeLessThanOrEqual(Math.ceil(Math.PI * 10 * 10)); // radius 6 + 1 load + 2 unload margin
  await ctx.close();
});
