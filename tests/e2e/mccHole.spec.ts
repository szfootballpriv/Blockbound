import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** Hole in the Wall as somebody plays it, with 31 bots: a wall with its hole where one stands, one whose hole one has to walk to, the floor that gets smaller, a wall that takes one along, looking on, the results and what is kept of them. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 20_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
const shown = (page: Page) => page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => `${o.what}: ${o.text}`).join('\n'));
/** The match, one's own seat, and one's own body, for what happens on the page. */
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), p = g.server.players.get(g.playerId), F = m.field; ${f} })()`) as Promise<T>;
const ALL = (1 << 19) - 1;
/** A wall from the north with a door two high, that many blocks to the east of the middle; `ticks`: how long it takes across. */
const send = (page: Page, door: number, ticks: number) => act(page, `const t = m.tick + 2; F.all = [{ id: ${700 + door + ticks}, side: 0, rows: [0, 1, 2, 3, 4].map((y) => (y < 2 ? ${ALL & ~(1 << door + 9)} : ${ALL})), way: [t, -18, t + ${ticks}, 13], look: 0 }]; m.crossing = [{ at: t + ${ticks} - 10 }]; m.host.changed();`);

test('Hole in the Wall from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(175_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await press('[data-game=hole_in_the_wall]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Squads (32)'); await pick('map', 'Coral Lagoon'); await pick('rounds', '1');
  await press('[data-action=play]');
  await phase(page, 'count');
  await expect(page.getByTestId('mcc-task')).toHaveText('Stand where the hole is when the wall gets to you');
  await page.waitForTimeout(600);
  await page.screenshot({ path: test.info().outputPath('before.png') });
  await phase(page, 'play');
  // From here on walls come as this test wants them; the bots stand where they are.
  await act(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined; m.sendAt = Infinity; F.all = []; m.best = null; m.host.changed();');
  await expect(page.locator('.mcc-hud .m-side')).toHaveCount(8);
  expect(await page.locator('.mcc-hud .m-side i u').count()).toBe(32);
  await expect(page.getByTestId('mcc-task')).toHaveText(/Speed 1 of 5/);
  for (const e of await page.locator('.mcc-hud .m-side, .mcc-hud .m-rows').all()) { const r = (await e.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(-0.5); expect(r.x + r.width).toBeLessThanOrEqual(view.width + 0.5); }

  // One whose hole is where one stands: it is drawn, heard, passes, and is worth two points.
  const stand = (x: number, z: number) => act(page, `g.server.teleport(p, F.x + ${x}, F.y, F.z + ${z}, 0, 0); g.yaw = 0; g.pitch = -0.1;`), at = () => act<[number, number, number]>(page, 'return [p.x - F.x, p.y - F.y, p.z - F.z];');
  await stand(2, 2);
  await page.waitForTimeout(700);
  const was = await act<number>(page, 'return me.score;');
  await send(page, 2, 110);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.gliding.count)).toBe(1);
  await expect.poll(() => act<number>(page, 'return m.tick - F.all[0].way[0];')).toBeGreaterThan(38);
  await page.screenshot({ path: test.info().outputPath('hole.png') });
  await expect.poll(() => act<number>(page, 'return me.score;')).toBe(was + 2);
  let [x, y, z] = await at();
  expect(Math.hypot(x - 2, z - 2)).toBeLessThan(0.1); expect(y).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.gliding.count)).toBe(0);
  expect(await act<number>(page, 'return m.passed.get(me);')).toBeGreaterThanOrEqual(1);

  // One whose hole is four blocks to the right: one walks there, with the keys or a finger.
  await stand(0, 2);
  await page.waitForTimeout(500);
  await send(page, 4, 260);
  if (isMobile) {
    const c = await page.context().newCDPSession(page), r = (await page.locator('[data-cell=right]').boundingBox())!, q = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] });
    await expect.poll(async () => (await at())[0], { intervals: [30] }).toBeGreaterThan(3.55);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.keyboard.down('KeyD');
    await expect.poll(async () => (await at())[0], { intervals: [30] }).toBeGreaterThan(3.55);
    await page.keyboard.up('KeyD');
  }
  // (However the slow picture of this test let go of it: into the hole's column.)
  await page.waitForTimeout(400);
  if (Math.abs((await at())[0] - 4) > 0.4) await stand(4, 2);
  await expect.poll(() => act<number>(page, 'return m.tick - F.all[0].way[2];'), { timeout: 30_000 }).toBeGreaterThan(-20);
  [x, y, z] = await at();
  expect(y).toBe(0); expect(Math.abs(x - 4)).toBeLessThan(0.45);
  await page.waitForTimeout(1500);

  // Faster, another sort of wall, and the edge of the floor goes after a warning.
  await act(page, 'm.played = 30 * 20;');
  await expect.poll(() => shown(page)).toMatch(/Faster!/);
  await expect.poll(() => shown(page)).toMatch(/platform is shrinking/);
  await expect(page.getByTestId('mcc-task')).toHaveText(/Speed 2 of 5/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('shrinks.png') });
  const gone = () => act<number>(page, 'return m.cells.filter((c) => c.stage === 1 && g.world.getBlock(c.x, c.y - 1, c.z) === 0).length;'), all = await act<number>(page, 'return m.cells.filter((c) => c.stage === 1).length;');
  await expect.poll(gone).toBe(all);

  // One that is not where the hole is goes with the wall, off the floor, and looks on from then on.
  await stand(-2, 3);
  await page.waitForTimeout(500);
  await send(page, 5, 120);
  await expect.poll(() => act<number>(page, 'return m.tick - F.all[0].way[0];')).toBeGreaterThan(75);
  await page.screenshot({ path: test.info().outputPath('pushed.png') });
  // Somebody of one's side calls out the hole: on a phone that stands clear of the score above it and of who is out below it.
  await act(page, `m.toSide(me.team, B.mcc.hub.botsOf(m).map((b) => m.seat(b.player.id)).find((s) => s.team === me.team), 'The hole is 7 blocks to your right!');`);
  const line = page.locator('[data-testid=chat-log] .line.team').last();
  await expect(line).toContainText('The hole is 7 blocks to your right!');
  await expect.poll(() => act<boolean>(page, 'return me.up;')).toBe(false);
  await expect(page.locator('.mcc-hud .m-watch')).toContainText('You are out');
  await expect(page.getByTestId('mcc-task')).toHaveText('You fell. Watch the others');
  await page.waitForTimeout(900);
  await page.screenshot({ path: test.info().outputPath('watching.png') });
  await expect(page.locator('.mcc-hud .m-feed div').first()).toBeVisible();
  const [chat, feed, bar] = (await Promise.all([line.boundingBox(), page.locator('.mcc-hud .m-feed').boundingBox(), page.locator('.mcc-hud .m-bar').boundingBox()])).map((o) => o!), apart = (a: typeof chat, b: typeof chat) => a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1 || a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1;
  expect(apart(chat, bar) && apart(feed, bar) && apart(chat, feed), JSON.stringify({ chat, feed, bar })).toBe(true);
  const score = await act<number>(page, 'return me.score;');
  expect(score).toBeGreaterThanOrEqual(was + 2);

  // All the others but one team fall: it has won.
  await act(page, 'const last = m.inIt.find((s) => s.up && s.team !== me.team).team; for (const o of m.inIt.filter((s) => s.up && s.team !== last)) g.server.teleport(m.body(o), F.x, m.plan.kill - 3, F.z);');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.phase === 'done'; }, null, { timeout: 40_000, polling: 100 });
  expect(await act<number>(page, 'return F.all.length;')).toBe(0);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: test.info().outputPath('podium.png') });
  await expect(page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('result.png') });
  await expect(page.locator('[data-screen=mcc-result] .mcc-table.by tr')).toHaveCount(9);
  // The sides in the order of their points, and nothing of kills in it.
  const points = (await page.locator('[data-screen=mcc-result] .mcc-table.by tr td:last-child').allTextContents()).map(Number);
  expect(points).toEqual([...points].sort((a, b) => b - a));
  await expect(page.locator('[data-screen=mcc-result]')).not.toContainText(/kill/i);
  await expect(page.locator('[data-screen=mcc-result] .mcc-own')).toHaveText(/^You: \d+ walls?, \d+ points$/);
  await expect(page.locator('[data-screen=mcc-result] tr.me .who span')).toHaveCount(4);
  for (const b of await page.locator('[data-screen=mcc-result] button').all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 0.5); }
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  expect(errors).toEqual([]);
});
