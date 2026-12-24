import { expect, test } from '@playwright/test';
import { collectErrors } from './helpers';

/** Team fights on a phone (Pixel 7 landscape): chosen by touch, and all bars on the screen without covering a button. */

test('touch: three against three, every bar in view and clear of the buttons', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.tap('[data-action=pvp]');
  await page.waitForSelector('[data-screen=pvp-setup]');
  for (let i = 0; i < 9 && !(await page.textContent('[data-key=teams] .val'))!.startsWith('3v3'); i++) await page.tap('[data-key=teams]');
  const view = page.viewportSize()!;
  const inside = async (sel: string) => {
    for (const b of await page.locator(sel).all()) {
      if (!(await b.isVisible())) continue;
      const r = (await b.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5);
    }
  };
  await inside('[data-screen=pvp-setup] button');
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await page.tap('[data-action=fight]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'countdown', null, { timeout: 90_000 });
  await page.evaluate(() => { for (const b of window.__blockbound!.session!.bots) b.tick = () => undefined; });
  await expect(page.locator('.match-hud .one')).toHaveCount(4);
  await inside('.match-hud .side');
  await page.waitForTimeout(600);
  await page.screenshot({ path: test.info().outputPath('bars.png') });
  // Nothing of it lies over what a thumb presses.
  const over = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect(), bars = [...document.querySelectorAll('.match-hud .side')].map(box);
    return [...document.querySelectorAll<HTMLElement>('.touch-controls button, .touch-controls [data-touch]')].filter((b) => b.offsetParent && bars.some((s) => { const r = box(b); return r.width && r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top; })).map((b) => b.className || b.dataset.touch);
  });
  expect(over).toEqual([]);
  expect(errors).toEqual([]);
});
