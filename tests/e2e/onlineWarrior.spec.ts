import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { ParkourWarrior } from '../../src/mcc/games/parkourWarrior';
import type { Mark } from '../../src/mcc/maps/Canvas';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people, a computer and a phone, each with a browser of their own, on one course over the net: each with checkpoints of their own, one through before the other, one who leaves and comes back, and the times on the list. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });
const phase = (p: WebPlayer, x: string) => p.page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, x, { timeout: 60_000 });

test('Parkour Warrior for two over the net', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Course', visibility: 'public', rules: { mode: 'mcc' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), hub = room.mcc!;
  await a.page.keyboard.press('KeyE');
  await a.press('[data-game=parkour_warrior]');
  for (let i = 0; i < 8 && (await a.page.textContent('[data-key=map] b')) !== 'The Playroom'; i++) await a.press('[data-key=map]');
  for (let i = 0; i < 8 && (await a.page.textContent('[data-key=rounds] b')) !== '1'; i++) await a.press('[data-key=rounds]');
  await a.press('[data-screen=mcc-setup] [data-action=play]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('1 of 8 players');
  await b.press('.btn-inventory');
  await b.press('[data-testid=mcc-matches] [data-do=join]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('2 of 8 players');
  expect((await a.ask('mcc', { do: 'begin' })).why).toBeNull();
  await Promise.all([phase(a, 'play'), phase(b, 'play')]);
  const m = hub.matches[0] as ParkourWarrior, seat = (p: WebPlayer) => m.inIt.find((s) => s.name === p.name)!, body = (p: WebPlayer) => room.server.players.get(seat(p).id)!, run = (p: WebPlayer) => m.runOf(seat(p));
  expect(m.map).toBe('playroom');
  const to = async (p: WebPlayer, q: Mark) => { room.server.teleport(body(p), q.x, q.y, q.z, q.yaw ?? 0, 0); await expect.poll(async () => { const me = await p.me(); return Math.hypot(me.x - q.x, me.z - q.z); }).toBeLessThan(1); };
  // Everybody with a run of their own; nobody is in the other one's way.
  for (const i of [1, 2, 3]) { await to(a, m.places.checks[i]); await expect.poll(() => run(a).at).toBe(i); }
  await to(b, m.places.checks[1]);
  await expect.poll(() => run(b).at).toBe(1);
  expect(run(a).at).toBe(3);
  const told = (p: WebPlayer) => p.page.evaluate(() => ((window.__blockbound as any).mccHud.show.shown as { what: string; text: string }[]).map((o) => o.text));
  await expect.poll(async () => (await told(a)).some((t) => t.startsWith('Stage 2'))).toBe(true);
  expect((await told(b)).some((t) => t.startsWith('Stage 2'))).toBe(false);
  // Side by side: each sees the other one.
  await to(b, { ...m.places.checks[1], x: m.places.checks[1].x + 1 });
  await a.shot('warrior-a'); await b.shot('warrior-b');

  // Ada goes off and comes back: her place on the course is still hers.
  await a.page.reload();
  await a.press('[data-action=multiplayer]');
  await a.joinByCode(info.id);
  await a.playing();
  await expect.poll(() => seat(a)?.away ?? null).toBeNull();
  await expect.poll(() => run(a).at).toBe(3);
  await expect.poll(async () => { const me = await a.me(), q = m.places.checks[3]; return Math.hypot(me.x - q.x, me.z - q.z); }).toBeLessThan(3);

  // Ben through first, Ada second: both screens tell of it, once each.
  for (const [p, way] of [[b, 1], [a, 0]] as const) {
    for (let i = run(p).at + 1; i <= 15; i++) { await to(p, m.places.checks[i]); await expect.poll(() => run(p).at).toBe(i); }
    await to(p, m.places.ends[way]); await expect.poll(() => run(p).end).toBe(way);
    room.server.teleport(body(p), ...(([f]) => [f.x, f.y, f.z] as const)(m.marks('finish')));
    await expect.poll(() => run(p).done).not.toBeNull();
  }
  for (const p of [a, b]) for (const who of ['Ada', 'Ben']) {
    const mine = p.name === who;
    await expect.poll(async () => (await told(p)).filter((t) => (mine ? /^\d(st|nd) place/ : new RegExp(`${who} finished`)).test(t)).length).toBe(1);
  }
  await b.shot('warrior-through');
  (m as never as { timer: number }).timer = 2;
  for (let i = 0; i < 200 && m.phase !== 'done'; i++) { if (m.phase === 'over' && (m as never as { timer: number }).timer > 20) (m as never as { timer: number }).timer = 20; await a.page.waitForTimeout(100); }
  for (const p of [a, b]) await expect(p.page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await a.shot('warrior-result');
  // Both on the list of best times, the faster one first.
  await expect.poll(async () => (await a.ask('mccRecords', { game: 'parkour_warrior', map: 'playroom' }) as unknown as { rows: { name: string }[] }).rows.map((r) => r.name)).toEqual(['Ben', 'Ada']);
});
