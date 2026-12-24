import { expect, test, type Page } from '@playwright/test';
import { board, tank, where } from './pad';
import { createTouchWorld } from './touch';
import { collectErrors, look, waitIdle } from './helpers';

/** The boats on a phone (Pixel 7 landscape, real touch events): the same buttons that walk drive them, a submarine has one for up and one for down. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
});
const middle = async (page: Page, sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };

test('touch: drive, steer, dive and get out', async ({ page }) => {
  const errors = collectErrors(page);
  const touch = await createTouchWorld(page, 'survival', 'touch-boats');
  await waitIdle(page);
  const at = await tank(page);
  for (const type of ['expedition_boat', 'submarine'] as const) {
    const id = await board(page, type, at), a = await where(page, id);
    await look(page, 0, 0);
    await expect(page.getByTestId('craft-gauge')).toBeVisible();
    await expect(page.locator('.btn-leave')).toBeVisible();
    await expect(page.locator('.btn-dive')).toBeVisible({ visible: type === 'submarine' });
    // Nothing of the boat's controls lies on top of another, or off the screen.
    const boxes = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.touch-btn')].filter((e) => e.offsetParent && !e.classList.contains('hidden') && getComputedStyle(e).visibility !== 'hidden').map((e) => { const r = e.getBoundingClientRect(); return { c: e.className, x: r.left, y: r.top, r: r.right, b: r.bottom }; }));
    const vp = page.viewportSize()!;
    for (const p of boxes) { expect(p.x, p.c).toBeGreaterThanOrEqual(-1); expect(p.r, p.c).toBeLessThanOrEqual(vp.width + 1); expect(p.b, p.c).toBeLessThanOrEqual(vp.height + 1); }
    for (const p of boxes) for (const q of boxes) if (p !== q && p.c < q.c) expect(Math.min(p.r, q.r) - Math.max(p.x, q.x) > 3 && Math.min(p.b, q.b) - Math.max(p.y, q.y) > 3, `${p.c} on ${q.c}`).toBe(false);
    await page.screenshot({ path: `test-results/stage86-touch-${type}.png` });
    const [ux, uy] = await middle(page, '.dpad-up'), [rx, ry] = await middle(page, '.dpad-right');
    await touch.down(1, ux, uy); await expect.poll(async () => (await where(page, id)).z).toBeLessThan(a.z - 4); await touch.up(1);
    await touch.down(1, ux, uy); await touch.down(2, rx, ry); await page.waitForTimeout(900); await touch.up(2); await touch.up(1);
    if (type === 'submarine') {
      const y = (await where(page, id)).y, [dx, dy] = await middle(page, '.btn-dive'), [jx, jy] = await middle(page, '.btn-jump');
      await touch.down(3, dx, dy); await expect.poll(async () => (await where(page, id)).y).toBeLessThan(y - 1.5); await touch.up(3);
      await touch.down(3, jx, jy); await expect.poll(async () => (await where(page, id)).y).toBeGreaterThan(y - 0.7); await touch.up(3);
    }
    const [lx, ly] = await middle(page, '.btn-leave');
    await touch.tap(4, lx, ly);
    await expect.poll(async () => (await where(page, id)).riders).toBe(0);
    await expect(page.locator('.btn-leave')).toBeHidden();
    await page.evaluate((id) => { const s = window.__blockbound!.game!.server; s.mobs.remove(s.mobs.mobs.get(id)!); }, id);
  }
  expect(errors).toEqual([]);
});
