import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** To Get to the Other Side as somebody plays it: run with the keys, build with wool, fall, hit a chicken by hand, the lights, two rounds, the results. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 15_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
const shown = (page: Page) => page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => `${o.what}: ${o.text}`));
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), race = m.raceOf(me), p = g.server.players.get(g.playerId), to = (x, y, z, yaw = 0, pitch = 0) => { g.server.teleport(p, x, y, z, yaw, pitch); g.yaw = yaw; g.pitch = pitch; }; ${f} })()`) as Promise<T>;
const quiet = (page: Page) => act(page, 'for (const c of B.mcc.hub.botsOf(m)) c.tick = () => undefined;');

test('To Get to the Other Side from the menu to the results', async ({ page, isMobile }) => {
  test.setTimeout(200_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  await press('[data-game=tgttos]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Solo (8)'); await pick('map', 'Seven Walls'); await pick('rounds', '3');
  await press('[data-action=play]');
  await page.waitForFunction(() => !!(window.__blockbound as any).mcc?.hub?.matches[0]);
  await page.evaluate(() => { (window.__blockbound as any).mcc.hub.matches[0].force = 'none'; });
  await phase(page, 'count');
  await quiet(page);
  // Nobody gets off before it starts.
  const z0 = await act<number>(page, 'return p.z;');
  const walk = async (ms: number) => {
    if (!isMobile) { await page.keyboard.down('KeyW'); await page.waitForTimeout(ms); await page.keyboard.up('KeyW'); return; }
    const r = (await page.locator('.dpad [data-cell=up]').first().boundingBox())!;
    const c = await page.context().newCDPSession(page), q = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] }); await page.waitForTimeout(ms); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  if (!isMobile) await walk(1000);
  expect(Math.abs((await act<number>(page, 'return p.z;')) - z0)).toBeLessThan(0.5);
  await phase(page, 'play');
  await expect(page.locator('.mcc-hud .track i')).toHaveCount(8);
  await expect.poll(() => act<string>(page, 'return p.inventory.slots.slice(0, 2).map((o) => o?.item).join();')).toBe('blockbound:red_wool,blockbound:shears');

  // Off on one's own feet: further along than those who stand still, and first.
  await walk(700);
  await expect.poll(() => act<number>(page, 'return p.z;')).toBeLessThan(z0 - 1);
  await expect(page.locator('.mcc-hud .m-run em')).toContainText('1st');
  await page.screenshot({ path: test.info().outputPath('race.png') });

  // Wool against the side of the floor, by hand: it stands, and there are as many as before.
  await act(page, 'const s = m.places.start[3], x = Math.floor(s.x), y = Math.round(s.y) - 1; let z = Math.floor(s.z); while (g.server.world.getBlock(x, y, z - 1)) z--; window.edge = [x, y, z - 1]; to(x + 0.5, y + 1, z + 0.12, Math.PI, 1.02); ');
  await page.waitForTimeout(500);
  // (Standing at the very edge, looking back down at the side of the floor is not possible: one sneaks out, as everybody does.)
  await act(page, 'const [x, y, z] = window.edge; p.onGround = true; g.server.handle(g.playerId, { t: "placeBlock", x, y, z: z + 1, face: 5 });');
  await expect.poll(() => act<number>(page, 'return g.world.getBlock(...window.edge);')).toBeGreaterThan(0);
  await expect.poll(() => act<number>(page, 'return p.inventory.slots[0].count;')).toBe(64);

  // A fall: back at the start, alive, and counted.
  await act(page, 'to(m.ox + 0.5, m.plan.kill + 4, m.oz + 20.5);');
  const off = () => act<number>(page, 'return Math.min(...m.places.start.map((s) => Math.hypot(g.physics.x - s.x, g.physics.z - s.z)));');
  await expect.poll(() => act<number>(page, 'return race.falls;')).toBe(1);
  await expect.poll(off).toBeLessThan(1);
  if (!isMobile) await expect(page.locator('.mcc-hud .kd')).toContainText('1 fall');

  // To the chickens, and one of them hit by hand.
  const tapHen = async () => {
    await act(page, 'const h = m.places.hens[2]; to(h.x, h.y - 1, h.z + 2, 0, 0.02);');
    await page.waitForTimeout(500);
    await expect(page.locator('.mcc-hud .m-task')).toHaveText('Hit a chicken!');
    for (let i = 0; i < 6 && !(await act<boolean>(page, 'return race.done !== null;')); i++) { await act(page, 'g.yaw = 0; g.pitch = 0.02;'); if (isMobile) await page.touchscreen.tap(view.width / 2, view.height / 2); else await page.mouse.click(view.width / 2, view.height / 2, { delay: 60 }); await page.waitForTimeout(350); }
  };
  await tapHen();
  expect(await act<number>(page, 'return race.place;')).toBe(1);
  expect(await act<number>(page, 'return me.score;')).toBe(120);
  await expect.poll(async () => (await shown(page)).join('\n')).toMatch(/finish: 1st place .*New best time/);
  expect((await shown(page)).filter((t) => t.startsWith('points: +120'))).toHaveLength(1);
  await expect(page.locator('.mcc-hud .m-watch')).toContainText('You are through');
  await page.screenshot({ path: test.info().outputPath('through.png') });

  // The next round is on another map; this time with the lights.
  await act(page, 'm.force = "lights"; m.timer = 2;');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.round === 2 && m.phase === 'count'; }, null, { timeout: 40_000, polling: 100 });
  expect(await act<string>(page, 'return m.map;')).not.toBe('walls');
  await quiet(page);
  await expect(page.locator('.mcc-hud .m-run .mod')).toHaveText('Red Light, Green Light');
  await phase(page, 'play');
  await expect(page.locator('.mcc-hud .lamps')).toHaveAttribute('data-is', 'green');
  await expect(page.locator('.mcc-hud .lamps')).toHaveAttribute('data-is', 'red', { timeout: 20_000 });
  await page.waitForTimeout(750);
  await page.screenshot({ path: test.info().outputPath('red.png') });
  // Whoever goes on now is back at the start.
  const falls = await act<number>(page, 'return race.falls;');
  await act(page, 'm.light.until = m.played + 200; const s = m.places.start[1]; to(s.x, s.y, s.z + 1.5);');
  await page.waitForTimeout(500);
  await walk(600);
  await expect.poll(() => act<number>(page, 'return race.falls;')).toBeGreaterThan(falls);
  await expect.poll(async () => (await shown(page)).join('\n')).toContain('light: red');

  // The third one, and the end of it all.
  await act(page, 'm.force = "none"; m.timer = 2;');
  await expect.poll(() => act<string>(page, 'if (m.phase === "over" && m.timer > 20) m.timer = 20; return `${m.round} ${m.phase} ${m.timer} ${m.map} ${B.game.state} ${B.game.server.tickCount ?? ""}`;'), { timeout: 60_000, intervals: [200] }).toMatch(/^3 play/);
  await quiet(page);
  await expect(page.locator('.mcc-hud .lamps')).toHaveCount(0);
  await tapHen();
  await act(page, 'm.timer = 2;');
  await page.waitForFunction(() => { const m = (window.__blockbound as any).mcc.hub.matches[0]; if (m?.phase === 'over' && m.timer > 20) m.timer = 20; return m?.phase === 'done'; }, null, { timeout: 40_000, polling: 100 });
  await expect(page.locator('.mcc-hud .m-results tr.me')).toContainText('2 of 3 through');
  await expect(page.locator('.mcc-hud .m-results tr.me .pts')).toHaveText('240');
  await expect(page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('result.png') });
  await press('[data-action=lobby]');
  await expect(page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  expect(errors).toEqual([]);
});
