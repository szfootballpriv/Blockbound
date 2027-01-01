import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** The practice modes next to shield training, as a player meets them. What counts is measured in tests/unit/drills.test.ts. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
});
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
async function open(page: Page, kind: string) {
  await page.goto('/');
  await page.locator('[data-action=pvp]').click();
  await page.waitForSelector('[data-screen=pvp-setup]');
  await page.locator(`[data-drill=${kind}]`).click();
  await page.waitForSelector('[data-screen=pvp-train]');
}
async function begin(page: Page) {
  await page.locator('[data-action=start]').click();
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight' && window.__blockbound.game?.state === 'playing', null, { timeout: 90_000 });
}
/** Look at the bot and swing with this. */
const hit = (page: Page, item: string) => page.evaluate((item) => {
  const a = window.__blockbound!, g = a.game!, s = g.server.players.get('local')!, b = a.session!.bot.player;
  a.input.hotbarSelect = g.inventory.slots.findIndex((x) => x?.item === item);
  g.yaw = Math.atan2(-(b.x - s.x), -(b.z - s.z)); g.pitch = -0.2;
  setTimeout(() => a.input.press('attack'), 700);
}, item);

test('mace scenarios: falling, steering, a smash, and up again with another one', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, 'mace');
  await expect(page.locator('[data-screen=pvp-train] h2')).toHaveText('Mace Scenarios');
  await expect(page.locator('[data-key=mode], [data-key=speed]')).toHaveCount(0);
  await shot(page, 'menu');
  await begin(page);
  await expect(page.locator('.match-hud .mid .clock')).toHaveText('Smashes');
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.y)).toBeGreaterThan(75);
  // Steers as a player does: looks at it, runs forward, and clicks when it is in reach.
  await page.evaluate(() => {
    const a = window.__blockbound!, g = a.game!;
    setInterval(() => {
      const b = a.session?.bot.player, p = g.physics;
      if (!b) return;
      const dx = b.x - p.x, dz = b.z - p.z;
      g.yaw = Math.atan2(-dx, -dz); g.pitch = Math.max(-1.55, Math.atan2(b.y + 0.9 - (p.y + 1.62), Math.max(0.05, Math.hypot(dx, dz))));
      if (g.interaction.entityTarget && p.vy < 0) a.input.press('attack');
    }, 15);
  });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await shot(page, 'falling');
  await expect.poll(async () => Number(await page.locator('[data-testid=match-score]').textContent()), { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.locator('[data-testid=match-call]')).toContainText(/Smash!|Missed/);
  await shot(page, 'smash');
  await expect.poll(async () => Number(await page.locator('[data-testid=match-score]').textContent()), { timeout: 60_000 }).toBeGreaterThanOrEqual(3);
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.stats.health)).toBe(20);
  expect(errors).toEqual([]);
});

test('stun slam: the shield is up again a second after an axe', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, 'stun');
  await begin(page);
  const up = () => page.evaluate(() => (window.__blockbound!.session!.bot.player.using?.ticks ?? -1) >= 5);
  await expect.poll(up, { timeout: 15_000 }).toBe(true);
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.server.players.get('local')!, b = window.__blockbound!.session!.bot.player; g.server.teleport(s, b.x, b.y, b.z + 2); });
  await page.waitForTimeout(500);
  await hit(page, 'blockbound:netherite_axe');
  await expect(page.locator('[data-testid=match-more]')).toContainText('Shields 1', { timeout: 15_000 });
  await expect.poll(up, { timeout: 4000, intervals: [50] }).toBe(true);
  await shot(page, 'again');
  // Axe and mace in one fall.
  await page.evaluate(() => {
    const a = window.__blockbound!, g = a.game!, sv = g.server, s = sv.players.get('local')!, b = a.session!.bot.player, use = (item: string) => { s.inventory.selected = s.inventory.slots.findIndex((x) => x?.item === item); s.attackTicker = 100; s.stats.fallDistance = 9; sv.handle('local', { t: 'attack', id: b.entityId }); };
    sv.teleport(s, b.x, b.y, b.z + 2); use('blockbound:netherite_axe'); use('blockbound:mace');
  });
  await expect(page.locator('[data-testid=match-call]')).toContainText('Stun slam!', { timeout: 10_000 });
  await expect(page.locator('[data-testid=match-score]')).toHaveText('1');
  await shot(page, 'slam');
  expect(errors).toEqual([]);
});

test('the immortal bot has your kit, and shows how hard it was hit', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, 'immortal');
  await begin(page);
  await expect(page.locator('[data-testid=match-bot] .name')).toHaveText('Immortal Bot');
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.server.players.get('local')!, b = window.__blockbound!.session!.bot.player; g.server.teleport(s, b.x, b.y, b.z + 2); });
  await page.waitForTimeout(500);
  await hit(page, 'blockbound:diamond_sword');
  await expect(page.locator('[data-testid=match-more]')).toContainText('Hits 1', { timeout: 15_000 });
  expect(Number(await page.locator('[data-testid=match-score]').textContent())).toBeGreaterThan(0);
  await page.evaluate(() => { const g = window.__blockbound!.game!, b = window.__blockbound!.session!.bot.player; b.stats.invulnerable = 0; g.server.damage(b, 1000, 'fall'); });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => { const s = window.__blockbound!.session!.bot.player.stats; return [s.dead, s.health]; })).toEqual([false, 20]);
  await shot(page, 'hit');
  // Back to the same settings.
  await page.keyboard.press('Escape');
  await page.locator('[data-screen=pause] [data-action=setup]').click();
  await expect(page.locator('[data-screen=pvp-train] h2')).toHaveText('Immortal Bot', { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('totems: chosen for a match, one saves you, and the screen shows it', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.locator('[data-action=pvp]').click();
  for (const v of ['1', '3', '5']) { await page.locator('[data-key=totems]').click(); await expect(page.locator('[data-key=totems] .val')).toHaveText(v); }
  await shot(page, 'setup');
  await page.locator('[data-action=fight]').click();
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight' && window.__blockbound.game?.state === 'playing', null, { timeout: 90_000 });
  const n = () => page.evaluate(() => { const i = window.__blockbound!.game!.inventory; return [...i.slots, i.offhand].filter((s) => s?.item === 'blockbound:totem_of_undying').length; });
  expect(await n()).toBe(5);
  await page.evaluate(() => { const g = window.__blockbound!.game!, sv = g.server, s = sv.players.get('local')!, i = s.inventory; const at = i.slots.findIndex((x) => x?.item === 'blockbound:totem_of_undying'); i.selected = at; sv.handle('local', { t: 'swapHands' }); s.stats.invulnerable = 0; sv.damage(s, 1000, 'fall'); });
  await expect(page.locator('[data-testid=totem]')).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, 'totem');
  expect(await page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.stats.dead)).toBe(false);
  await expect.poll(n).toBe(4);
  await expect(page.locator('[data-testid=totem]')).toHaveCount(0, { timeout: 10_000 });
  expect(errors).toEqual([]);
});
