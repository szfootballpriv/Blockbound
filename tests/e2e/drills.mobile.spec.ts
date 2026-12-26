import { expect, test } from '@playwright/test';
import { collectErrors } from './helpers';

/** The practice modes on a phone (landscape): every button of the setup and of the training screen in view, and the count clear of the controls. */
test('touch: the practice modes fit the screen', async ({ page }) => {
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
  await page.tap('[data-action=pvp]');
  await page.waitForSelector('[data-screen=pvp-setup]');
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await inside('[data-screen=pvp-setup] button');
  for (const kind of ['stun', 'immortal', 'mace']) {
    await page.tap(`[data-drill=${kind}]`);
    await page.waitForSelector('[data-screen=pvp-train]');
    await inside('[data-screen=pvp-train] button');
    await inside('[data-screen=pvp-train] .mc-text');
    await page.screenshot({ path: test.info().outputPath(`${kind}.png`) });
    if (kind !== 'mace') await page.tap('[data-action=back]');
  }
  await page.tap('[data-action=start]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight' && window.__blockbound.game?.state === 'playing', null, { timeout: 90_000 });
  await inside('.match-hud .side');
  await inside('.match-hud .mid > div');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('training.png') });
  expect(errors).toEqual([]);
});
