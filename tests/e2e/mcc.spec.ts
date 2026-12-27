import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** The minigames as somebody plays them on their own device: menu, kit, glass, rounds, results, statistics. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });

test('Battle Box from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(170_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s));
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await expect(page.locator('.mcc-card')).toHaveCount(7);
  await expect(page.locator('.mcc-card .nm')).toContainText(['1. Battle Box', '2. Parkour Tag', '3. Sky Battle', '4. Parkour Warrior', '5. To Get to the Other Side', '6. Survival Games', '7. Hole in the Wall']);
  const view = page.viewportSize()!, inside = async (sel: string) => { for (const b of await page.locator(sel).all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5); } };
  await page.screenshot({ path: test.info().outputPath('home.png') });
  await inside('.mcc-card');
  await press('[data-game=battle_box]');
  await inside('[data-screen=mcc-setup] button');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', '2 v 2'); await pick('map', 'Sakura'); await pick('rounds', '3');
  await page.screenshot({ path: test.info().outputPath('setup.png') });
  await press('[data-action=play]');
  await phase(page, 'count');
  await expect(page.getByTestId('mcc-kits')).toContainText('Sharpshooter');
  await page.screenshot({ path: test.info().outputPath('room.png') });
  // A kit: on a phone from the panel, on a computer off the wall right in front.
  if (isMobile) await page.tap('[data-testid=mcc-kits] [data-kit=healer]'); else {
    await page.evaluate(() => { const b = window.__blockbound as any, m = b.mcc.hub.matches[0], me = m.seat(b.game.playerId), w = m.stands().find((o: any) => o.team === me.team && o.kit === 'healer'), p = b.game.server.players.get(b.game.playerId); b.game.server.teleport(p, w.x, w.y - 1, w.z + (w.yaw ? -2 : 2), w.yaw ? Math.PI : 0, -0.1); });
    await page.waitForTimeout(500);
    await page.mouse.click(view.width / 2, view.height / 2); await page.waitForTimeout(300); await page.mouse.click(view.width / 2, view.height / 2, { delay: 80 });
  }
  await expect(page.locator('[data-testid=mcc-kits] .mine')).toContainText('Healer');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots.map((s) => s?.item))).toContain('blockbound:splash_healing_potion');
  await phase(page, 'play');
  // The middle becomes one's own, twice.
  for (let round = 1; round <= 2; round++) {
    if (round > 1) { await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m.phase === 'count' && m.timer > 70) m.timer = 70; return m.round === 2 && m.phase === 'play'; }, null, { timeout: 40_000 }); }
    await page.evaluate(() => { const b = window.__blockbound as any, hub = b.mcc.hub, m = hub.matches[0]; for (const c of hub.botsOf(m)) c.tick = () => undefined; const wool = m.server.players.get(b.game.playerId).inventory.slots[2].item; for (const q of m.square) m.server.world.setBlock(q[0], q[1], q[2], b.registry.blockId(wool)); });
    await expect(page.locator('.mcc-hud .m-side.mine b')).toHaveText(String(round));
    if (round === 1) await page.screenshot({ path: test.info().outputPath('won.png') });
  }
  await expect(page.getByTestId('mcc-results')).toContainText('Battle Box');
  await page.screenshot({ path: test.info().outputPath('done.png') });
  await expect(page.getByTestId('mcc-result')).toHaveText('Victory!', { timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('result.png') });
  // The rounds are on top already; here it says who got how many of the others.
  await expect(page.locator('[data-screen=mcc-result] th').last()).toHaveText('Kills');
  await inside('[data-screen=mcc-result] button');
  // Counted once, and kept on this device.
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  await page.reload();
  await press('[data-action=minigames]');
  await press('[data-action=stats]');
  await expect(page.locator('[data-screen=mcc-stats]')).toContainText('Battle Box');
  await page.screenshot({ path: test.info().outputPath('stats.png') });
  await expect(page.getByTestId('mcc-stats')).toContainText('Wins1');
  await press('[data-tab=past]');
  await expect(page.getByTestId('mcc-stats')).toContainText('Sakura');
  await expect(page.locator('[data-testid=mcc-stats] tr')).toHaveCount(1);
  expect(errors).toEqual([]);
});
