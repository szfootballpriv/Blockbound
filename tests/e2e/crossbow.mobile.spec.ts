import { expect, test } from '@playwright/test';
import { Touch } from './touch';
import { collectErrors } from './helpers';

/** A crossbow on a phone: hold to load, tap to shoot. */
test('touch: the item button loads the crossbow and shoots it, and so does the screen', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })));
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.tap('[data-action=pvp]');
  await page.locator('.pvp-presets button', { hasText: 'Crossbow' }).tap();
  const view = page.viewportSize()!;
  for (const b of await page.locator('[data-screen=pvp-setup] button').all()) {
    const r = (await b.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5);
    expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5);
  }
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await page.tap('[data-action=fight]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'countdown', null, { timeout: 90_000 });
  await page.evaluate(() => { window.__blockbound!.session!.bot.tick = () => undefined; });
  await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase === 'fight', null, { timeout: 60_000 });
  const touch = new Touch(await page.context().newCDPSession(page));
  await page.tap('[data-testid=hotbar] .slot:nth-child(9)');
  const slot = () => page.evaluate(() => { const g = window.__blockbound!.game!, i = g.inventory, s = i.slots[8]!; return { selected: i.selected, loaded: s.loaded ?? null, damage: s.damage ?? 0, arrows: i.slots.find((x) => x?.item === 'blockbound:arrow')!.count }; });
  await expect.poll(async () => (await slot()).selected).toBe(8);
  const btn = page.locator('.btn-use'), r = (await btn.boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2;
  const pic = () => btn.locator('img').getAttribute('src');
  const plain = await pic();
  const drawn = () => page.waitForFunction(() => (window.__blockbound!.game!.interaction.eating ?? -1) >= 27, null, { timeout: 20_000 });
  // The button: hold, let go, and press again.
  await touch.down(3, x, y);
  await drawn();
  await page.screenshot({ path: test.info().outputPath('loading.png') });
  await touch.up(3);
  await expect.poll(async () => (await slot()).loaded).toBe('arrow');
  await expect.poll(pic).not.toBe(plain);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('loaded.png') });
  await touch.down(3, x, y);
  await page.waitForTimeout(80);
  await touch.up(3);
  await expect.poll(slot).toEqual({ selected: 8, loaded: null, damage: 1, arrows: 63 });
  await expect.poll(pic).toBe(plain);
  // The screen itself: a long touch loads, a tap shoots.
  await touch.down(4, view.width * 0.62, view.height * 0.35);
  await drawn();
  await touch.up(4);
  await expect.poll(async () => (await slot()).loaded).toBe('arrow');
  await touch.tap(5, view.width * 0.62, view.height * 0.35);
  await expect.poll(slot).toEqual({ selected: 8, loaded: null, damage: 2, arrows: 62 });
  expect(errors).toEqual([]);
});
