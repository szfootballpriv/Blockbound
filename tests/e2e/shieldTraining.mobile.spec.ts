import { expect, test } from '@playwright/test';
import { collectErrors } from './helpers';

/** Shield training on a phone (Pixel 7 landscape): set up by touch, everything in view and clear of the buttons. */

test('touch: settings and the count fit the screen', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  const errors = collectErrors(page), view = page.viewportSize()!;
  const inside = async (sel: string) => {
    let n = 0;
    for (const b of await page.locator(sel).all()) {
      if (!(await b.isVisible())) continue;
      n++;
      const r = (await b.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5);
    }
    expect(n).toBeGreaterThan(0);
  };
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.tap('[data-action=pvp]');
  await inside('[data-screen=pvp-setup] button');
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await page.tap('[data-action=train]');
  await page.tap('[data-key=mode]');
  await page.tap('[data-key=speed]');
  await expect(page.locator('[data-key=speed] .val')).toHaveText('Medium');
  await inside('[data-screen=pvp-train] button');
  await inside('[data-screen=pvp-train] .mc-text');
  await page.screenshot({ path: test.info().outputPath('timing.png') });
  await page.tap('[data-action=start]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight' && window.__blockbound.game?.state === 'playing', null, { timeout: 90_000 });
  await inside('.match-hud .side');
  await inside('.match-hud .mid > div');
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath('training.png') });
  const over = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect(), bars = [...document.querySelectorAll('.match-hud .side, .match-hud .mid')].map(box);
    return [...document.querySelectorAll<HTMLElement>('.touch-controls button, .touch-controls [data-touch]')].filter((b) => b.offsetParent && bars.some((s) => { const r = box(b); return r.width && r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top; })).map((b) => b.className || b.textContent);
  });
  expect(over).toEqual([]);
  expect(errors).toEqual([]);
});
