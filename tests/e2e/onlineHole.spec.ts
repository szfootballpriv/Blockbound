import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { HoleWall } from '../../src/mcc/games/holeWall';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people, a computer and a phone, each with a browser of their own, on one side in Hole in the Wall over the net: the same wall on both screens, one gets through it, the other is pushed off and looks on; and whoever is left has won for both. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });
const phase = (p: WebPlayer, x: string) => p.page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, x, { timeout: 60_000 });

test('Hole in the Wall for two over the net', async () => {
  test.setTimeout(200_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Walls', visibility: 'public', rules: { mode: 'mcc' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), hub = room.mcc!;
  await a.page.keyboard.press('KeyE');
  await a.press('[data-game=hole_in_the_wall]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 12 && (await a.page.textContent(`[data-key=${key}] b`)) !== text; i++) await a.press(`[data-key=${key}]`); await expect(a.page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('mode', 'Duos (16)'); await pick('rounds', '1'); await pick('team', 'Red'); await pick('map', 'Magma Heart');
  await a.press('[data-screen=mcc-setup] [data-action=play]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('1 of 16 players');
  expect((await b.ask('mcc', { do: 'team', team: 'red' })).why).toBeNull();
  await b.press('.btn-inventory');
  await b.press('[data-testid=mcc-matches] [data-do=join]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('2 of 16 players');
  expect((await a.ask('mcc', { do: 'begin' })).why).toBeNull();
  await Promise.all([phase(a, 'play'), phase(b, 'play')]);
  const m = hub.matches[0] as HoleWall, own = m as never as { sendAt: number; crossing: { at: number }[]; timer: number; host: { changed(): void } }, seat = (p: WebPlayer) => m.inIt.find((s) => s.name === p.name)!, body = (p: WebPlayer) => room.server.players.get(seat(p).id)!, f = m.field;
  for (const c of hub.botsOf(m)) c.tick = () => undefined;
  const quiet = setInterval(() => { own.sendAt = Infinity; }, 20);
  try {
    m.field.all = []; own.crossing = []; own.host.changed();
    expect([seat(a).team, seat(b).team]).toEqual(['red', 'red']);
    for (const p of [a, b]) { await expect(p.page.locator('.mcc-hud .m-side')).toHaveCount(new Set(m.inIt.map((s) => s.team)).size); await expect(p.page.getByTestId('mcc-task')).toHaveText(/Speed 1 of 5/); }
    const at = async (p: WebPlayer) => { const me = await p.me(); return { x: me.x - f.x, y: me.y - f.y, z: me.z - f.z }; }, count = (p: WebPlayer) => p.page.evaluate(() => window.__blockbound!.game!.gliding.count);
    // (Everybody else out of the way, along the edge.)
    for (const s of m.inIt.filter((o) => o.bot)) room.server.teleport(m.body(s)!, f.x + 8, f.y, f.z);
    room.server.teleport(body(a), f.x - 3, f.y, f.z + 2, 0, 0); room.server.teleport(body(b), f.x + 1, f.y, f.z + 2, 0, 0);
    await expect.poll(async () => Math.hypot((await at(a)).x + 3, (await at(a)).z - 2)).toBeLessThan(0.3);
    await expect.poll(async () => Math.hypot((await at(b)).x - 1, (await at(b)).z - 2)).toBeLessThan(0.3);
    await a.look(0, 0); await b.look(0, 0);
    // One wall, with one hole: where Ada is, and not where Ben is. (East, where the others are, it is open too.)
    const t = m.tick + 4, was = seat(a).score, all = (1 << 19) - 1, low = all & ~(1 << -3 + 9) & ~(1 << 8 + 9);
    m.field.all = [{ id: 7777, side: 0, rows: [low, low, all, all, all], way: [t, -18, t + 170, 13], look: 0 }]; own.crossing = [{ at: t + 168 }]; own.host.changed();
    await Promise.all([a, b].map((p) => expect.poll(() => count(p)).toBe(1)));
    await expect.poll(() => m.tick - t).toBeGreaterThan(75);
    await Promise.all([a.shot('hole-a'), b.shot('hole-b')]);
    await expect.poll(() => seat(b).up, { timeout: 30_000 }).toBe(false);
    expect(seat(a).up).toBe(true);
    const mine = await at(a); expect(Math.hypot(mine.x + 3, mine.z - 2)).toBeLessThan(0.3); expect(Math.abs(mine.y)).toBeLessThan(0.05);
    expect(room.guard.total, room.guard.why).toBe(0);
    await expect(b.page.locator('.mcc-hud .m-watch')).toContainText('You are out');
    await expect(a.page.getByTestId('mcc-feed')).toContainText('Ben fell');
    await expect.poll(() => seat(a).score).toBe(was + 4); // (the wall, and one who fell)
    await a.page.waitForTimeout(700);
    await Promise.all([a.shot('hole-left'), b.shot('hole-watching')]);
    await Promise.all([a, b].map((p) => expect.poll(() => count(p)).toBe(0)));
    // All the others fall: the two have won, together.
    for (const s of m.inIt.filter((o) => o.bot && o.up)) room.server.teleport(m.body(s)!, f.x, 20, f.z);
    await expect.poll(() => ['over', 'done'].includes(m.phase)).toBe(true);
    for (let i = 0; i < 200 && m.phase !== 'done'; i++) { if (m.phase === 'over' && own.timer > 20) own.timer = 20; await a.page.waitForTimeout(100); }
    for (const o of [a, b]) { await expect(o.page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 }); await expect(o.page.getByTestId('mcc-result')).toHaveText('Victory!'); }
    await b.shot('hole-result');
    // What is kept of it: in this game's own statistics.
    await expect.poll(async () => (await a.ask<{ games: Record<string, { played: number; wins: number; finishes: number }> }>('mccStats', {})).games.hole_in_the_wall).toMatchObject({ played: 1, wins: 1 });
  } finally { clearInterval(quiet); }
});
