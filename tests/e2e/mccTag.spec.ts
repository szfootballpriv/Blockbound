import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** Parkour Tag as somebody plays it: who hunts, a tag, being tagged, Runner Vision, the results. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
/** What was shown big in the middle or as a card so far. */
const shown = (page: Page) => page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => `${o.what}: ${o.text}`).join('\n'));
/** The match, one's own seat, and one's own body, for what happens on the page. */
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), p = g.server.players.get(g.playerId); ${f} })()`) as Promise<T>;

test('Parkour Tag from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(170_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await press('[data-game=parkour_tag]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', '3 v 3'); await pick('map', 'Rooftops'); await pick('rounds', '2');
  await press('[data-action=play]');
  await phase(page, 'count');

  // "I hunt": by key on a computer, with a finger on a phone; and back, and once more.
  const panel = page.getByTestId('mcc-hunt'), hunt = () => (isMobile ? page.tap('[data-hunt]') : page.keyboard.press('KeyH'));
  await expect(panel.locator('[data-hunt]')).toBeVisible();
  if (!isMobile) await expect(panel.locator('kbd')).toHaveText('H');
  await page.waitForTimeout(400);
  await hunt(); await expect(panel).toContainText('You are the hunter');
  await page.waitForTimeout(300);
  await hunt(); await expect(panel).not.toContainText('You are the hunter');
  await page.waitForTimeout(300);
  await hunt(); await expect(panel).toContainText('You are the hunter');
  await page.screenshot({ path: test.info().outputPath('room.png') });

  await phase(page, 'play');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots[0]?.item)).toBe('blockbound:blaze_rod');
  // Everybody stands still, and a runner right in front: one touch.
  const runners = await act<number>(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined; return m.inIt.filter((s) => s.team !== me.team && !m.isHunter(s)).length;');
  expect(runners).toBe(2);
  await act(page, `const o = m.inIt.find((s) => s.up && s.team !== me.team && !m.isHunter(s)), t = m.body(o); window.prey = o.name; const land = m.arena, sides = [[2, 0], [-2, 0], [0, 2], [0, -2]];
    for (const [dx, dz] of sides) { const a = land.under(p.x + dx, p.y, p.z + dz); if (a && Math.abs(a.h - p.y) < 0.1) { g.server.teleport(t, p.x + dx, p.y, p.z + dz, 0, 0); g.yaw = Math.atan2(-dx, -dz); g.pitch = -0.2; break; } }`);
  await page.waitForTimeout(700);
  if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else await page.mouse.click(view.width / 2, view.height / 2);
  await expect.poll(() => shown(page)).toMatch(/tagged/i);
  const prey = (await page.evaluate(() => (window as any).prey as string)).replace('[BOT] ', '');
  expect(await shown(page)).toContain(prey);
  await page.screenshot({ path: test.info().outputPath('tagged.png') });
  expect(await act<number>(page, 'return me.kills;')).toBe(1);
  // The second one: that was all of them.
  await act(page, 'm.hit(me, m.inIt.find((s) => s.up && s.team !== me.team && !m.isHunter(s)).id);');
  await expect.poll(() => shown(page)).toMatch(/tagged them all/i);
  await act(page, 'if (m.phase === "play") m.timer = 1;');

  // The second round as a runner.
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m.phase === 'over' && m.timer > 20) m.timer = 20; if (m.phase === 'count' && m.round === 2) { const me = m.seat(window.__blockbound!.game!.playerId); if (!m.hunters.get(me.team)) m.hunters.set(me.team, m.inIt.find((s: any) => s.bot && s.team === me.team)); if (m.timer > 170) m.timer = 170; } return m.round === 2 && m.phase === 'play'; }, null, { timeout: 60_000, polling: 100 });
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots[0]?.item)).toBe('blockbound:ender_eye');
  // Runner Vision shows the hunter through the walls for a while.
  if (isMobile) await act(page, 'g.server.handle(p.id, { t: "useItem" });'); else { await page.keyboard.press('Digit1'); await page.mouse.click(view.width / 2, view.height / 2, { button: 'right', delay: 80 }); }
  await expect.poll(() => act<number>(page, 'return m.vision.size;')).toBe(1);
  await page.screenshot({ path: test.info().outputPath('vision.png') });
  // And then the hunter is there.
  await act(page, 'm.hit(m.against(me)[0], me.id);');
  await expect.poll(() => act<boolean>(page, 'return me.up;')).toBe(false);
  await expect(page.locator('.mcc-hud .m-watch')).toContainText('You are out');
  await act(page, 'if (m.phase === "play") m.timer = 1;');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.phase === 'done'; }, null, { timeout: 40_000, polling: 100 });
  await expect(page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-screen=mcc-result]')).toContainText('Tags');
  await page.screenshot({ path: test.info().outputPath('result.png') });
  for (const b of await page.locator('[data-screen=mcc-result] button').all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5); }
  // No event twice.
  const all = (await shown(page)).split('\n').filter((l) => /tagged/i.test(l));
  expect(new Set(all).size).toBe(all.length);
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  expect(errors).toEqual([]);
});
