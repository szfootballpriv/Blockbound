import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/**
 * Shield training as a player meets it: the button next to Everything, its
 * own settings, the bot that only shields, and no rounds. The beat of the
 * shield and what counts are measured in tests/unit/shield-training.test.ts.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 }));
  });
});

const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
const val = (page: Page, key: string) => page.locator(`[data-key=${key}] .val`);
async function openTraining(page: Page) {
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.locator('[data-action=pvp]').click();
  await page.waitForSelector('[data-screen=pvp-setup]');
  await page.locator('[data-action=train]').click();
  await page.waitForSelector('[data-screen=pvp-train]');
}
const bot = (page: Page) => page.evaluate(() => { const p = window.__blockbound!.session!.bot.player; return { up: !!p.using, dead: p.stats.dead, health: p.stats.health, armor: p.inventory.armor.map((s) => s?.item), off: p.inventory.offhand?.item }; });
/** Look at the bot's chest and click, with what is in this slot of the hotbar. */
const hit = (page: Page, item: string) => page.evaluate((item) => {
  const a = window.__blockbound!, g = a.game!, s = g.server.players.get('local')!, b = a.session!.bot.player;
  const slot = g.inventory.slots.findIndex((x) => x?.item === item);
  a.input.hotbarSelect = slot;
  g.yaw = Math.atan2(-(b.x - s.x), -(b.z - s.z)); g.pitch = -0.2;
  setTimeout(() => a.input.press('attack'), 700);
}, item);

test('the button, its settings, always shielding, a bot that comes back, and out again', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.locator('[data-action=pvp]').click();
  // Right after Everything, in a row with it.
  const names = await page.locator('.pvp-presets .btn').allTextContents();
  expect(names[names.indexOf('Everything') + 1]).toBe('Shield Training');
  // Every button of the setup is still on the screen.
  const foot = (await page.locator('[data-action=fight]').boundingBox())!;
  expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize()!.height + 0.5);
  await shot(page, 'setup');
  await page.locator('[data-action=train]').click();
  await expect(val(page, 'mode')).toHaveText('Always Shielding');
  await expect(page.locator('[data-key=speed]')).toBeDisabled();
  await shot(page, 'always');
  await page.locator('[data-key=mode]').click();
  await expect(val(page, 'mode')).toHaveText('Shield Timing');
  for (const v of ['Medium', 'Fast', 'Slow', 'Medium']) { await page.locator('[data-key=speed]').click(); await expect(val(page, 'speed')).toHaveText(v); }
  await shot(page, 'timing');
  // Remembered, apart from the match one had set up.
  await openTraining(page);
  await expect(val(page, 'mode')).toHaveText('Shield Timing');
  await expect(val(page, 'speed')).toHaveText('Medium');
  await page.locator('[data-action=back]').click();
  await expect(val(page, 'level')).toHaveText('Normal');
  await page.locator('[data-action=train]').click();
  await page.locator('[data-key=mode]').click();
  await page.locator('[data-action=start]').click();
  // No countdown: it is on at once.
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight' && window.__blockbound.game?.state === 'playing', null, { timeout: 90_000 });
  await expect(page.locator('[data-testid=match-bot] .name')).toHaveText('Shield Bot');
  await expect(page.locator('[data-testid=match-score]')).toHaveText('0');
  await expect.poll(async () => (await bot(page)).up, { timeout: 15_000 }).toBe(true);
  expect(await bot(page)).toMatchObject({ health: 20, off: 'blockbound:shield', armor: ['helmet', 'chestplate', 'leggings', 'boots'].map((a) => `blockbound:diamond_${a}`) });
  await page.waitForTimeout(1200);
  await shot(page, 'shielding');
  // The sword glances off, the axe knocks the shield aside.
  await hit(page, 'blockbound:diamond_sword');
  await page.waitForTimeout(1500);
  expect((await bot(page)).health).toBe(20);
  await expect(page.locator('[data-testid=match-score]')).toHaveText('0');
  await hit(page, 'blockbound:diamond_axe');
  await expect(page.locator('[data-testid=match-score]')).toHaveText('1', { timeout: 15_000 });
  await expect(page.locator('[data-testid=match-call]')).toContainText('Shield disabled!');
  await shot(page, 'disabled');
  expect((await bot(page)).up).toBe(false);
  // It falls: back in a moment, no result, and the count goes on.
  await page.evaluate(() => { const a = window.__blockbound!, p = a.session!.bot.player; p.stats.invulnerable = 0; a.game!.server.damage(p, 1000, 'generic'); });
  await expect(page.locator('[data-testid=match-more]')).toContainText('Kills 1');
  await expect.poll(() => bot(page), { timeout: 15_000 }).toMatchObject({ dead: false, health: 20, up: true });
  expect(await page.evaluate(() => window.__blockbound!.session!.match.state)).toMatchObject({ phase: 'fight', round: 1 });
  await shot(page, 'back');
  // The menu speaks of training, and leads back to its settings.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-screen=pause]');
  await expect(page.locator('[data-action=restart]')).toHaveText('Restart Training');
  await shot(page, 'pause');
  await page.locator('[data-action=restart]').click();
  await expect(page.locator('[data-testid=match-score]')).toHaveText('0');
  await page.keyboard.press('Escape');
  await page.locator('[data-screen=pause] [data-action=setup]').click();
  await page.waitForSelector('[data-screen=pvp-train]', { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('shield timing: it goes up and down, and the timing is what counts', async ({ page }) => {
  const errors = collectErrors(page);
  await openTraining(page);
  await page.locator('[data-key=mode]').click();
  await page.locator('[data-action=start]').click();
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight' && window.__blockbound.game?.state === 'playing', null, { timeout: 90_000 });
  for (const want of [true, false, true, false]) await expect.poll(async () => (await bot(page)).up, { timeout: 20_000, intervals: [50] }).toBe(want);
  await shot(page, 'down');
  // A blow with the axe while it is down.
  await page.evaluate(() => { const a = window.__blockbound!, g = a.game!, s = g.server.players.get('local')!; s.inventory.selected = s.inventory.slots.findIndex((x) => x?.item === 'blockbound:diamond_axe'); const b = a.session!.bot, was = b.tick; let done = false; b.tick = function (this: typeof b) { was.call(b); if (!done && !b.player.using && b.player.cooldowns.size === 0) { done = true; g.server.handle('local', { t: 'attack', id: b.player.entityId }); } }; });
  await expect(page.locator('[data-testid=match-call]')).toContainText('Missed: the shield was down', { timeout: 20_000 });
  await shot(page, 'missed');
  expect(errors).toEqual([]);
});
