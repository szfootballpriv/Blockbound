import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** Parkour Warrior as somebody plays it: run to a checkpoint with the keys, fall, go back by hand, a side way, the finish, the best time. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
const shown = (page: Page) => page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => `${o.what}: ${o.text}`));
/** The match, one's own run, and one's own body, for what happens on the page. */
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), run = m.runOf(me), p = g.server.players.get(g.playerId), to = (a, back = 0) => { const yaw = a.yaw ?? 0; g.server.teleport(p, a.x + Math.sin(yaw) * back, a.y, a.z + Math.cos(yaw) * back, yaw, 0); g.yaw = yaw; g.pitch = 0; }; ${f} })()`) as Promise<T>;

test('Parkour Warrior from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(170_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await press('[data-game=parkour_warrior]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Race (8)'); await pick('map', 'The Ascent'); await pick('rounds', '1');
  await press('[data-action=play]');
  await phase(page, 'count');
  // Nobody gets off before it starts.
  const z0 = await act<number>(page, 'return p.z;'), x0 = await act<number>(page, 'return p.x;');
  if (!isMobile) { await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); await page.keyboard.up('KeyW'); }
  expect(await act<number>(page, 'return run.at;')).toBe(0);
  expect(Math.hypot((await act<number>(page, 'return p.z;')) - z0, (await act<number>(page, 'return p.x;')) - x0)).toBeLessThan(8);
  await page.screenshot({ path: test.info().outputPath('start.png') });
  await phase(page, 'play');
  await expect(page.locator('.mcc-hud .m-run .st')).toHaveCount(5);
  await expect.poll(() => act<string>(page, 'return p.inventory.slots[8]?.item ?? "";')).toBe('blockbound:feather');

  // Onto a checkpoint on one's own feet, from a few steps before it: the first one that has floor there.
  await act(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined; const i = m.places.checks.findIndex((q, i) => { const u = i % 3 === 1 && m.ground.under(q.x + Math.sin(q.yaw) * 2.4, q.y, q.z + Math.cos(q.yaw) * 2.4); return u && Math.abs(u.h - q.y) < 0.1; }); window.at0 = i; run.at = i - 1; to(m.places.checks[i], 2.4);');
  const n = await page.evaluate(() => (window as any).at0 as number);
  expect(n).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await act<number>(page, 'return run.at;')).toBe(n - 1);
  const walk = async (ms: number) => {
    if (!isMobile) { await page.keyboard.down('KeyW'); await page.waitForTimeout(ms); await page.keyboard.up('KeyW'); return; }
    const r = (await page.locator('.dpad [data-cell=up]').first().boundingBox())!;
    const c = await page.context().newCDPSession(page), q = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] }); await page.waitForTimeout(ms); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await walk(700);
  await expect.poll(() => act<number>(page, 'return run.at;')).toBe(n);
  await expect.poll(() => shown(page)).toContain(`stage: Checkpoint ${(n + 2) / 3}-2`);
  await expect(page.locator('.mcc-hud .m-run i.on')).toHaveCount(n);
  expect(await act<number>(page, 'return me.score;')).toBe(5);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('checkpoint.png') });

  // A fall: back at that checkpoint, alive, and counted.
  await act(page, 'const a = m.places.checks[window.at0]; g.server.teleport(p, a.x + 25, a.y - 6, a.z + 25);');
  const off = () => act<number>(page, 'const a = m.places.checks[window.at0]; return Math.hypot(g.physics.x - a.x, g.physics.z - a.z);');
  await expect.poll(off).toBeLessThan(1);
  if (!isMobile) await expect(page.locator('.mcc-hud .kd')).toContainText('1 fall');
  expect(await act<number>(page, 'return run.falls;')).toBe(1);
  // And by hand, with the feather in the last slot.
  await walk(250);
  await expect.poll(off).toBeGreaterThan(0.3);
  if (isMobile) await page.evaluate(() => window.__blockbound!.game!.selectSlot(8)); else await page.keyboard.press('Digit9');
  await page.waitForTimeout(300);
  if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else await page.mouse.click(view.width / 2, view.height / 2, { button: 'right', delay: 60 });
  await expect.poll(off).toBeLessThan(0.1);

  // Off to the side: two medals, and back by the scroll.
  const stage = (n + 2) / 3;
  for (const i of [n + 1, n + 2]) { await act(page, `to(m.places.checks[${i}]);`); await expect.poll(() => act<number>(page, 'return run.at;')).toBe(i); }
  for (const i of [0, 1, 2].map((k) => stage * 4 + k)) { await act(page, `to(m.places.sides[${i}]);`); await page.waitForTimeout(450); }
  await expect.poll(() => act<number>(page, `return run.medals[${stage}];`)).toBe(2);
  await expect(page.locator('.mcc-hud .m-run u.k2')).toHaveCount(1);
  expect(await shown(page)).toContain(`stage: Silver medal Stage ${stage + 1}, side way`);
  await page.screenshot({ path: test.info().outputPath('medal.png') });
  if (isMobile) await page.evaluate(() => window.__blockbound!.game!.selectSlot(7)); else await page.keyboard.press('Digit8');
  await page.waitForTimeout(300);
  if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else await page.mouse.click(view.width / 2, view.height / 2, { button: 'right', delay: 60 });
  await expect.poll(() => act<boolean>(page, 'return run.side === null;')).toBe(true);

  // All the rest, the hard way, and through.
  for (let i = stage * 3 + 1; i <= 15; i++) { await act(page, `to(m.places.checks[${i}]);`); await expect.poll(() => act<number>(page, 'return run.at;')).toBe(i); }
  await act(page, 'to(m.places.ends[2]);');
  await expect.poll(() => act<number>(page, 'return run.end ?? -1;')).toBe(2);
  await act(page, 'to(m.marks("finish")[0]);');
  await expect.poll(() => act<boolean>(page, 'return run.done !== null;')).toBe(true);
  await expect.poll(async () => (await shown(page)).join('\n')).toMatch(/finish: 1st place .*New best time/);
  await expect(page.locator('.mcc-hud .m-watch')).toContainText('You are through');
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('finish.png') });
  await act(page, 'm.timer = 2;');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.phase === 'done'; }, null, { timeout: 40_000, polling: 100 });
  await expect(page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('result.png') });
  // The time is on the list of best times.
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  await page.evaluate(() => (window.__blockbound as any).mccMenus?.records('parkour_warrior', 'ascent'));
  await expect(page.getByTestId('mcc-records')).toContainText(/\d:\d\d/);
  await page.screenshot({ path: test.info().outputPath('records.png') });
  expect(errors).toEqual([]);
});
