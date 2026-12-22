import { expect, test } from '@playwright/test';
import { Touch } from './touch';
import { collectErrors } from './helpers';

/** The PvP mode on a phone (Pixel 7 landscape, real touch events over CDP). */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 }));
  });
});

test('touch: set up a match, lay out the kit, fight, hold up the shield, win', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.tap('[data-action=pvp]');
  await page.waitForSelector('[data-screen=pvp-setup]');
  await page.tap('[data-preset="1"]');
  while (!(await page.textContent('[data-key=rounds] .val'))!.endsWith(' 1')) await page.tap('[data-key=rounds]');
  // Everything is on the screen and big enough for a thumb.
  const view = page.viewportSize()!;
  for (const b of await page.locator('[data-screen=pvp-setup] button').all()) {
    const r = (await b.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5);
    expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5);
  }
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await page.tap('[data-action=kit]');
  await page.tap('[data-testid=kit-editor] [data-slot="0"]');
  await page.tap('[data-testid=kit-editor] [data-slot="2"]');
  await expect(page.locator('[data-testid=kit-editor] [data-slot="2"] img')).toHaveAttribute('data-item', 'blockbound:diamond_sword');
  const kit = (await page.locator('[data-testid=kit-editor]').boundingBox())!;
  expect(kit.y + kit.height).toBeLessThanOrEqual(view.height);
  await page.tap('[data-action=done]');
  await page.tap('[data-action=fight]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'countdown', null, { timeout: 90_000 });
  await page.evaluate(() => { window.__blockbound!.session!.bot.tick = () => undefined; });
  await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase === 'fight', null, { timeout: 60_000 });
  const touch = new Touch(await page.context().newCDPSession(page));
  // The item button shows the shield and holds it up.
  const btn = page.locator('.btn-use');
  await expect(btn).toBeVisible();
  const r = (await btn.boundingBox())!;
  await touch.down(3, r.x + r.width / 2, r.y + r.height / 2);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.using?.item ?? null)).toBe('blockbound:shield');
  await page.screenshot({ path: test.info().outputPath('shield.png') });
  await touch.up(3);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.using)).toBe(null);
  // Tapping the bot hits it.
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, me = s.players.get('local')!, bot = s.players.get('pvp-bot')!;
    g.yaw = 0; g.pitch = -0.1;
    s.teleport(bot, me.x, me.y, me.z - 2, Math.PI);
    bot.x = me.x; bot.z = me.z - 2;
  });
  await page.waitForFunction(() => !!window.__blockbound!.game!.interaction.entityTarget, null, { timeout: 30_000 });
  await expect.poll(async () => {
    await touch.tap(5, view.width * 0.62, view.height * 0.35);
    await page.waitForTimeout(400);
    return page.evaluate(() => window.__blockbound!.session!.match.tally.local.hits);
  }).toBeGreaterThan(0);
  // Tapping the slot beside the hotbar swaps hands.
  await page.tap('[data-testid=offhand] .slot');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.offhand?.item)).toBe('blockbound:diamond_sword');
  await page.evaluate(() => { const s = window.__blockbound!.game!.server; s.players.get('pvp-bot')!.stats.invulnerable = 0; s.damage(s.players.get('pvp-bot')!, 1000, 'generic'); });
  await expect(page.locator('[data-testid=pvp-result]')).toHaveText('Victory!');
  await expect(page.locator('.btn-jump')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('victory.png') });
  await page.tap('[data-action=rematch]');
  await expect(page.locator('.btn-jump')).toBeVisible();
  await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase === 'fight', null, { timeout: 60_000 });
  expect(errors).toEqual([]);
});
