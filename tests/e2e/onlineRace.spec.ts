import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { Tgttos } from '../../src/mcc/games/tgttos';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people, a computer and a phone, each with a browser of their own, in one race over the net: each sees the other one on the way, a shove reaches the other page, both are through once, and both screens tell the same story. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });
const phase = (p: WebPlayer, x: string) => p.page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, x, { timeout: 60_000 });

test('To Get to the Other Side for two over the net', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Hens', visibility: 'public', rules: { mode: 'mcc' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), hub = room.mcc!;
  await a.page.keyboard.press('KeyE');
  await a.press('[data-game=tgttos]');
  for (let i = 0; i < 10 && (await a.page.textContent('[data-key=map] b')) !== 'The Siege'; i++) await a.press('[data-key=map]');
  for (let i = 0; i < 8 && (await a.page.textContent('[data-key=rounds] b')) !== '1'; i++) await a.press('[data-key=rounds]');
  await a.press('[data-screen=mcc-setup] [data-action=play]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('1 of 8 players');
  await b.press('.btn-inventory');
  await b.press('[data-testid=mcc-matches] [data-do=join]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('2 of 8 players');
  const m = hub.matches[0] as Tgttos;
  m.force = 'none';
  expect((await a.ask('mcc', { do: 'begin' })).why).toBeNull();
  await Promise.all([phase(a, 'play'), phase(b, 'play')]);
  const seat = (p: WebPlayer) => m.inIt.find((s) => s.name === p.name)!, body = (p: WebPlayer) => room.server.players.get(seat(p).id)!, race = (p: WebPlayer) => m.raceOf(seat(p));
  for (const bot of hub.botsOf(m)) bot.tick = () => undefined;
  const to = async (p: WebPlayer, x: number, y: number, z: number, yaw = 0) => { room.server.teleport(body(p), x, y, z, yaw, 0); await expect.poll(async () => { const me = await p.me(); return Math.hypot(me.x - x, me.z - z); }).toBeLessThan(1); };

  // On foot, with the keys: the line on top moves on both screens.
  await a.page.keyboard.down('KeyW'); await a.page.waitForTimeout(1500); await a.page.keyboard.up('KeyW');
  await expect(a.page.locator('.mcc-hud .m-run em')).toContainText('1st');
  await expect(b.page.locator('.mcc-hud .m-run em')).not.toContainText('1st');
  const dots = (p: WebPlayer) => p.page.$$eval('.mcc-hud .track i', (l) => Math.max(...l.map((d) => parseFloat((d as HTMLElement).style.left))));
  await expect.poll(async () => (await dots(b)) > 1).toBe(true);

  // Side by side, and a shove by hand: Ben is moved on his own page, and hurt on nobody's.
  const [s] = m.places.start;
  // (In front of the others, who still stand where they started.)
  await to(b, s.x + 4, s.y, s.z - 3); await to(a, s.x + 4, s.y, s.z - 1.3);
  // (The mouse goes to the middle first: with the pointer caught that turns the view.)
  const size = a.page.viewportSize()!; await a.page.mouse.move(size.width / 2, size.height / 2);
  await a.page.evaluate(() => { const g = (window.__blockbound as any).game; g.yaw = 0; g.pitch = 0.05; });
  await a.page.waitForTimeout(700);
  const was = await b.me();
  await a.shot('race-side'); 
  // (A first click may only catch the pointer.)
  const moved = async () => was.z - (await b.me()).z;
  for (let i = 0; i < 5 && (await moved()) < 0.5; i++) { await a.page.mouse.down(); await a.page.waitForTimeout(60); await a.page.mouse.up(); await a.page.waitForTimeout(900); }
  expect(await moved()).toBeGreaterThan(0.5);
  expect(body(b).stats.health).toBe(20);

  // Ben first, Ada after him, each by hitting a chicken: told once each, on both screens.
  const told = (p: WebPlayer) => p.page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => o.text));
  for (const p of [b, a]) {
    const h = m.places.hens[p === a ? 1 : 4] ?? m.places.hens[0];
    await to(p, h.x, h.y - 1, h.z + 1.9);
    await expect(p.page.locator('.mcc-hud .m-task')).toHaveText('Hit a chicken!');
    for (let i = 0; i < 8 && race(p).done === null; i++) { await p.page.evaluate(() => { const g = (window.__blockbound as any).game; g.yaw = 0; g.pitch = 0.02; }); const v = p.page.viewportSize()!; if (p === b) await p.page.touchscreen.tap(v.width / 2, v.height / 2); else await p.page.mouse.click(v.width / 2, v.height / 2, { delay: 60 }); await p.page.waitForTimeout(400); }
    expect(race(p).done).not.toBeNull();
    if (p === b) await a.shot('race-other-through');
  }
  expect([race(b).place, race(a).place]).toEqual([1, 2]);
  for (const p of [a, b]) for (const who of ['Ada', 'Ben']) {
    const mine = p.name === who;
    await expect.poll(async () => (await told(p)).filter((t) => (mine ? /^\d(st|nd) place/ : new RegExp(`${who} finished`)).test(t)).length).toBe(1);
  }
  await b.shot('race-through');
  (m as never as { timer: number }).timer = 2;
  for (let i = 0; i < 200 && m.phase !== 'done'; i++) { if (m.phase === 'over' && (m as never as { timer: number }).timer > 20) (m as never as { timer: number }).timer = 20; await a.page.waitForTimeout(100); }
  for (const p of [a, b]) await expect(p.page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await a.shot('race-result');
  await expect.poll(async () => (await a.ask('mccRecords', { game: 'tgttos', map: 'siege' }) as unknown as { rows: { name: string }[] }).rows.map((r) => r.name)).toEqual(['Ben', 'Ada']);
});
