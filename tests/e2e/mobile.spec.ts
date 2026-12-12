import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { blockAt, collectErrors, look, standOnFlatGround, state, waitIdle, waitPlaying } from './helpers';

/** Multi-touch driver over the Chrome DevTools Protocol. */
class Touch {
  private points = new Map<number, { x: number; y: number }>();
  constructor(private cdp: CDPSession) {}
  private async send(type: 'touchStart' | 'touchMove' | 'touchEnd') {
    const touchPoints = [...this.points.entries()].map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 2, radiusY: 2, force: 1 }));
    await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  async down(id: number, x: number, y: number) { this.points.set(id, { x, y }); await this.send('touchStart'); }
  async move(id: number, x: number, y: number, steps = 6) {
    const p = this.points.get(id)!;
    for (let i = 1; i <= steps; i++) {
      this.points.set(id, { x: p.x + ((x - p.x) * i) / steps, y: p.y + ((y - p.y) * i) / steps });
      await this.send('touchMove');
    }
  }
  /** A quick double tap: all four events are sent without waiting in between. */
  async doubleTap(id: number, x: number, y: number) {
    const pt = [{ x, y, id, radiusX: 2, radiusY: 2, force: 1 }];
    const sends = [
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }),
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }),
      this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    ];
    await Promise.all(sends);
  }
  async up(id: number) {
    this.points.delete(id);
    // touchEnd lists the remaining touches; the ended one is inferred.
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...this.points.entries()].map(([i, p]) => ({ x: p.x, y: p.y, id: i })) });
  }
}

async function createTouchWorld(page: Page, mode: 'survival' | 'creative' = 'creative'): Promise<Touch> {
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.tap('[data-action=singleplayer]');
  await page.tap('[data-action=create]');
  await page.fill('#world-seed', 'touch-seed');
  if (mode === 'creative') await page.tap('[data-action=mode]');
  await page.tap('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
  return new Touch(await page.context().newCDPSession(page));
}

const vp = (page: Page) => page.viewportSize()!;

// Software-rendered WebGL at the phone's 2.6x pixel density is far slower than a
// real phone GPU; render at 50% scale so input timing in these tests is realistic.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5 }));
  });
});

test('touch controls appear in landscape and keep the centre of the view clear', async ({ page }) => {
  const errors = collectErrors(page);
  await createTouchWorld(page);
  expect(await page.evaluate(() => window.__blockbound!.touchMode)).toBe(true);
  await expect(page.locator('.touch-controls')).toBeVisible();
  await expect(page.locator('#rotate-hint')).toBeHidden();
  for (const sel of ['.btn-jump', '.btn-sprint', '.btn-pause', '.btn-inventory', '.hotbar']) await expect(page.locator(sel)).toBeVisible();
  await expect(page.locator('.btn-descend')).toBeHidden(); // only while flying
  expect(await page.evaluate(() => !!document.pointerLockElement)).toBe(false);
  // No control may overlap the central 50% x 50% of the screen.
  const { width, height } = vp(page);
  const centre = { x0: width * 0.25, x1: width * 0.75, y0: height * 0.25, y1: height * 0.75 };
  for (const sel of ['.btn-jump', '.btn-sprint', '.btn-pause', '.btn-inventory', '.hotbar']) {
    const b = (await page.locator(sel).boundingBox())!;
    const overlaps = b.x < centre.x1 && b.x + b.width > centre.x0 && b.y < centre.y1 && b.y + b.height > centre.y0;
    expect(overlaps, sel).toBe(false);
  }
  expect(errors).toEqual([]);
});

test('left joystick moves the player; right-side drag turns the camera', async ({ page }) => {
  const touch = await createTouchWorld(page);
  await waitIdle(page);
  const start = await standOnFlatGround(page);
  await look(page, 0, 0);
  const { width, height } = vp(page);
  // Joystick: press on the left, push up (forward).
  await touch.down(1, width * 0.18, height * 0.6);
  await touch.move(1, width * 0.18, height * 0.6 - 60);
  await page.waitForTimeout(450);
  await touch.up(1);
  await page.waitForTimeout(300);
  let s = await state(page);
  expect(start.z - s.z).toBeGreaterThan(0.8);
  await expect(page.locator('.joy-base')).toBeHidden();
  // Movement stops when the thumb is lifted.
  const z = s.z;
  await page.waitForTimeout(300);
  expect(Math.abs((await state(page)).z - z)).toBeLessThan(0.05);

  // Look: drag on the right half.
  const yaw0 = (await state(page)).yaw;
  await touch.down(2, width * 0.7, height * 0.4);
  await touch.move(2, width * 0.7 + 80, height * 0.4);
  await touch.up(2);
  await page.waitForTimeout(100);
  s = await state(page);
  expect(s.yaw).toBeLessThan(yaw0);
  // Simultaneous joystick + look (multi-touch).
  await touch.down(1, width * 0.18, height * 0.6);
  await touch.down(2, width * 0.7, height * 0.4);
  await touch.move(1, width * 0.18, height * 0.6 - 60, 3);
  await touch.move(2, width * 0.7 - 60, height * 0.4, 3);
  // Both touches are tracked independently: moving and turning at once.
  expect(await page.evaluate(() => window.__blockbound!.input.forward)).toBeGreaterThan(0.9);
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
  await standOnFlatGround(page);
  const { width, height } = vp(page);
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  // Quick tap on the right side: place the selected grass block.
  await touch.down(3, width * 0.75, height * 0.45);
  await page.waitForTimeout(60);
  await touch.up(3);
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
  await touch.down(4, width * 0.75, height * 0.45);
  await page.waitForTimeout(2200);
  await touch.up(4);
  expect(await blockAt(page, t.x, t.y, t.z)).toBe('blockbound:air');
  const slots = (await state(page)).slots;
  expect(slots.some((s) => s !== null)).toBe(true);
});

test('jump, sprint toggle, double-tap flight, hotbar, inventory and pause buttons', async ({ page }) => {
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
  // Sprint toggle.
  await page.tap('.btn-sprint');
  await expect(page.locator('.btn-sprint')).toHaveClass(/active/);
  expect(await page.evaluate(() => window.__blockbound!.input.sprint)).toBe(true);
  await page.tap('.btn-sprint');
  await expect(page.locator('.btn-sprint')).not.toHaveClass(/active/);
  // Double-tap jump to fly (creative); the descend button appears.
  // The four touch events are queued back to back: awaiting each one would let
  // software rendering (100+ ms frames) stretch the taps far beyond a real double tap.
  const jb = (await page.locator('.btn-jump').boundingBox())!;
  await touch.doubleTap(5, jb.x + jb.width / 2, jb.y + jb.height / 2);
  await expect.poll(async () => (await state(page)).flying).toBe(true);
  await expect(page.locator('.btn-descend')).toBeVisible();
  // Hotbar tap.
  await page.tap('.hotbar .slot >> nth=6');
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
  const ctx = await browser.newContext({ ...devices['Pixel 7 landscape'], baseURL: 'http://localhost:4173' });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  expect(await page.evaluate(() => window.__blockbound!.settings.renderDistance)).toBe(6);
  await page.evaluate(() => { window.__blockbound!.settings.renderScale = 0.5; });
  await page.tap('[data-action=singleplayer]');
  await page.tap('[data-action=create]');
  await page.fill('#world-seed', 'touch-seed');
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
