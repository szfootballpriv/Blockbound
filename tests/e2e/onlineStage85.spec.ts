import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import * as B from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Stage 8.5 with two on one server, one at a computer and one on a phone: what the one writes, hangs, cooks, casts, shoots and rides, the other sees. */
const expect = slowExpect.configure({ timeout: 15_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ines'), WebPlayer.open(app.web, 'Tom', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

/** The data of a block as this player's game holds it. */
const data = (p: WebPlayer, x: number, y: number, z: number) => p.page.evaluate(([x, y, z]) => JSON.stringify((window.__blockbound!.game!.decor as any).entries.get(`${x},${y},${z}`)?.data ?? null), [x, y, z]);
const send = (p: WebPlayer, m: object) => p.page.evaluate((m) => (window.__blockbound!.game!.link as any).send(m), m);

test('a sign, a banner, a campfire, a line in the water, an arrow in flight and a ghast for two', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Camp', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), s = room.server, w = s.world, body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
  s.mobs.spawning = false; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); s.sim.time.day = 5000;
  const ia = body(a), tom = body(b), X = Math.floor(ia.x), Z = Math.floor(ia.z), Y = 130;
  for (let x = -9; x < 10; x++) for (let z = -9; z < 10; z++) w.setBlock(X + x, Y - 1, Z + z, B.STONE);
  s.teleport(ia, X + 0.5, Y, Z + 2.5); s.teleport(tom, X + 3.5, Y, Z + 5.5);
  for (const p of [a, b]) await expect.poll(async () => Math.round((await p.me()).y)).toBe(Y);
  await b.look(20, -10);
  const give = (...items: string[]) => { ia.inventory.slots.fill(null); items.forEach((i, k) => { ia.inventory.slots[k] = { item: `blockbound:${i}`, count: i === 'arrow' ? 16 : 1 }; }); ia.sent.invDirty = true; };
  const hold = async (k: number) => { await a.page.keyboard.press(`Digit${k + 1}`); await expect.poll(() => ia.inventory.selected).toBe(k); };

  // Ines sets a sign, a banner and a campfire with a potato on it.
  give('oak_sign', 'red_banner', 'campfire', 'potato', 'fishing_rod', 'bow', 'arrow', 'blue_harness');
  const put = async (k: number, x: number, z: number) => { await hold(k); await send(a, { t: 'placeBlock', x, y: Y - 1, z, face: 2, height: 1 }); };
  await put(0, X - 1, Z);
  await expect(a.page.locator('[data-screen=sign]')).toBeVisible();
  await a.page.locator('[data-screen=sign] input').first().fill('Welcome Tom'); await a.page.click('[data-testid=sign-done]');
  await expect.poll(() => data(b, X - 1, Y, Z)).toContain('Welcome Tom');
  await put(1, X + 1, Z); await expect.poll(() => b.block(X + 1, Y, Z)).toMatch(/red_banner/);
  await put(2, X, Z - 1); await expect.poll(() => b.block(X, Y, Z - 1)).toMatch(/campfire/);
  await hold(3); await send(a, { t: 'placeBlock', x: X, y: Y, z: Z - 1, face: 2, height: 0.4 });
  await expect.poll(() => data(b, X, Y, Z - 1)).toContain('potato');
  await b.shot('online85-camp');

  // She fishes: Tom sees the bobber go out and lie on the water.
  for (let x = -7; x < -2; x++) for (let z = 3; z < 8; z++) { w.setBlock(X + x, Y - 2, Z + z, B.STONE); if (x > -7 && x < -3 && z > 3 && z < 7) w.setBlock(X + x, Y - 1, Z + z, B.WATER); }
  await hold(4); await a.look(120, -20); await a.page.waitForTimeout(400);
  await send(a, { t: 'useItem', yaw: 120 * Math.PI / 180, pitch: -0.3 });
  const bobs = (p: WebPlayer) => p.page.evaluate(() => [...((window.__blockbound!.game as any).bobbers.bobs as Map<number, any>).values()].map((o) => ({ x: o.x, y: o.y, z: o.z, owner: o.owner })));
  await expect.poll(async () => (await bobs(b)).length).toBe(1);
  await expect.poll(async () => { const [o] = await bobs(b), [mine] = [...s.entities.bobbers.values()]; return Math.hypot(o.x - mine.x, o.y - mine.y, o.z - mine.z); }).toBeLessThan(0.3);
  expect((await bobs(b))[0].owner).toBe(ia.id);
  await b.look(75, -12); await b.page.waitForTimeout(500); await b.shot('online85-line');
  await send(a, { t: 'useItem', yaw: 2, pitch: -0.3 }); await expect.poll(async () => (await bobs(b)).length).toBe(0);

  // An arrow crosses Tom's screen, rather than hanging where it was shot.
  const seen = b.page.evaluate(() => new Promise<number>((done) => {
    const at: number[] = [], r = (window.__blockbound!.game as any).arrows, t0 = performance.now(), map = Object.values(r).find((v) => v instanceof Map) as Map<number, any>;
    const look = () => { for (const o of map.values()) at.push(o.z ?? o.pos?.z); if (performance.now() - t0 < 4000) requestAnimationFrame(look); else done(at.length ? Math.max(...at) - Math.min(...at) : -1); };
    look();
  }));
  // (A pace before Ines, who would stop it herself.)
  const shot = s.entities.spawnArrow(X + 0.5, Y + 1.5, Z + 1); shot.vx = 0; shot.vy = 0.12; shot.vz = -1; shot.damage = 1;
  expect(await seen).toBeGreaterThan(5);

  // A happy ghast in a harness carries them both, and each sees the other up there.
  const g = s.mobs.spawn('happy_ghast', X + 0.5, Y, Z - 5.5, 0)!; g.persistent = true;
  for (const p of [a, b]) await expect.poll(async () => (await p.mobs()).some((m) => m.id === g.id)).toBe(true);
  s.teleport(ia, X + 0.5, Y, Z - 2.4); await hold(7); await a.page.waitForTimeout(300);
  await send(a, { t: 'interact', id: g.id }); await expect.poll(() => g.steed?.body?.item).toBe('blockbound:blue_harness');
  await a.page.waitForTimeout(400); await send(a, { t: 'interact', id: g.id }); await expect.poll(() => ia.riding).toBe(g.id);
  s.teleport(tom, X + 1.5, Y, Z - 2.4); await b.page.waitForTimeout(400);
  await send(b, { t: 'interact', id: g.id }); await expect.poll(() => tom.riding).toBe(g.id);
  await expect.poll(async () => (await b.sees('Ines'))?.y ?? 0).toBeGreaterThan(Y + 3); await expect.poll(async () => (await a.sees('Tom'))?.y ?? 0).toBeGreaterThan(Y + 3);
  await a.page.keyboard.down('Space'); await expect.poll(() => g.y).toBeGreaterThan(Y + 1.5); await a.page.keyboard.up('Space');
  const up = g.y; expect(up).toBeGreaterThan(Y); await expect.poll(async () => (await b.sees('Ines'))?.y ?? 0).toBeGreaterThan(Y + 4);
  await b.shot('online85-ghast');
  expect([...a.errors, ...b.errors]).toEqual([]);
});
