import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/**
 * Team fights as a player meets them: choosing the sides, everyone's health
 * along the top, watching on after falling, and how it is told in the end.
 * Who may hurt whom is measured in tests/unit/pvp-teams.test.ts.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 }));
  });
});

const waitPhase = (page: Page, p: string, timeout = 90_000) => page.waitForFunction((p) => window.__blockbound?.session?.match.state.phase === p, p, { timeout });
const val = (page: Page, key: string) => page.locator(`[data-key=${key}] .val`);
async function choose(page: Page, key: string, value: RegExp) {
  for (let i = 0; i < 12; i++) { if (value.test((await val(page, key).textContent()) ?? '')) return; await page.locator(`[data-key=${key}]`).click(); }
  throw new Error(`${key} never became ${value}`);
}
async function openSetup(page: Page) {
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.locator('[data-action=pvp]').click();
  await page.waitForSelector('[data-screen=pvp-setup]');
}
const kill = (page: Page, id: string) => page.evaluate((id) => { const s = window.__blockbound!.game!.server, p = s.players.get(id)!; p.stats.invulnerable = 0; s.damage(p, 1000, 'generic'); }, id);
/** The bots stand about: nothing here depends on who fights better. */
const still = (page: Page) => page.evaluate(() => { for (const b of window.__blockbound!.session!.bots) b.tick = () => undefined; });

test('two against three: the sides, their bars, watching on, the next round, the end', async ({ page }) => {
  const errors = collectErrors(page);
  await openSetup(page);
  await choose(page, 'teams', /^2v3/);
  await choose(page, 'rounds', /First to 1(?!\d)/);
  await openSetup(page); // (remembered)
  await expect(val(page, 'teams')).toHaveText(/^2v3/);
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await page.locator('[data-action=fight]').click();
  await waitPhase(page, 'countdown');
  await still(page);
  await expect(page.locator('[data-testid=match-you] .one')).toHaveCount(1);
  await expect(page.locator('[data-testid=match-bot] .one')).toHaveCount(2);
  await expect(page.locator('[data-testid=match-you] .one .name')).toHaveText('Teammate');
  await page.waitForTimeout(700);
  await page.screenshot({ path: test.info().outputPath('line-up.png') });
  await waitPhase(page, 'fight');
  // Theirs wear the other side's clothes, ours do not.
  expect(await page.evaluate(() => [...window.__blockbound!.game!.server.players.values()].filter((p) => p.skin === 'rival').length)).toBe(3);
  await kill(page, 'pvp-bot-2');
  await expect(page.locator('[data-testid=match-bot] .one.gone')).toHaveCount(1);
  // Out oneself: the partner fights on, and one looks on from the air.
  await kill(page, 'local');
  await expect(page.locator('[data-testid=match-call]')).toContainText('Your team fights on');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.spectating), { timeout: 20_000 }).toBe(true);
  expect(await page.evaluate(() => window.__blockbound!.session!.match.state.phase)).toBe('fight');
  await page.screenshot({ path: test.info().outputPath('watching.png') });
  await kill(page, 'pvp-bot');
  await kill(page, 'pvp-bot-3');
  await expect(page.locator('[data-testid=pvp-result]')).toHaveText('Victory!', { timeout: 30_000 });
  await expect(page.locator('.pvp-against')).toContainText(/You beat 3 \w+ Bots/);
  await page.screenshot({ path: test.info().outputPath('result.png') });
  // Again, on one's own feet and with everything in hand.
  await page.locator('[data-action=rematch]').click();
  await waitPhase(page, 'countdown');
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; return !g.spectating && g.state === 'playing' && g.inventory.slots.some(Boolean); })).toBe(true);
  expect(errors).toEqual([]);
});

test('two against two, really fought', async ({ page }) => {
  const errors = collectErrors(page);
  await openSetup(page);
  await page.locator('[data-preset="0"]').click();
  await choose(page, 'teams', /^2v2/);
  await choose(page, 'level', /Normal/);
  await choose(page, 'rounds', /First to 1(?!\d)/);
  await page.locator('[data-action=fight]').click();
  await waitPhase(page, 'fight');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: test.info().outputPath('fight.png') });
  // The player stands there: their bots have to manage without.
  await page.waitForFunction(() => { const t = window.__blockbound!.session!.match.tally; return t['pvp-mate-1'].hits > 0 && t['pvp-bot'].hits + t['pvp-bot-2'].hits > 0; }, null, { timeout: 90_000 });
  // Nobody was hit by their own side.
  expect(await page.evaluate(() => { const s = window.__blockbound!.session!; return s.bots.filter((b) => { const by = [...s.game.server.players.values()].find((p) => p.name === b.player.stats.lastAttacker); return by && s.match.allied(by.id, b.player.id); }).length; })).toBe(0);
  await expect(page.locator('[data-testid=pvp-result]')).toBeVisible({ timeout: 180_000 });
  expect(errors).toEqual([]);
});
