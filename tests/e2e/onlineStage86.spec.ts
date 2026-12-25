import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import * as B from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/**
 * Stage 8.6 with two on one server, each with a browser of their own, one of
 * them a phone: the same animals in the same places with the same health and
 * the same temper, boats for two, blocks and caves below zero, and all of it
 * still there after coming back and after the server was stopped and started.
 */
const expect = slowExpect.configure({ timeout: 15_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Nia'), WebPlayer.open(app.web, 'Ole', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });
const send = (p: WebPlayer, m: object) => p.page.evaluate((m) => (window.__blockbound!.game!.link as any).send(m), m);
const plate = (p: WebPlayer, id: number) => p.page.evaluate((id) => (window.__blockbound!.game!.mobs as any).plates.shown().get(id) ?? null, id);
const seen = async (p: WebPlayer, id: number) => (await p.mobs()).find((m) => m.id === id) ?? null;

test('wildlife, boats and the deep for two, over a reconnect and a restart', async () => {
  test.setTimeout(300_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Wild coast', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  let room = app.room(info.id), s = room.server, w = s.world;
  const body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
  s.mobs.spawning = false; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); s.sim.time.day = 5000;
  const X = Math.floor(body(a).x), Z = Math.floor(body(a).z), Y = 130;
  for (let x = -14; x < 15; x++) for (let z = -14; z < 15; z++) w.setBlock(X + x, Y - 1, Z + z, B.GRASS_BLOCK);
  s.teleport(body(a), X + 0.5, Y, Z + 8.5); s.teleport(body(b), X + 3.5, Y, Z + 10.5);
  for (const p of [a, b]) await expect.poll(async () => Math.round((await p.me()).y)).toBe(Y);
  await a.look(0, 0); await b.look(8, 0);

  // The same bison, walking: both see it where it is.
  const bison = s.mobs.spawn('bison', X + 0.5, Y, Z - 4, 0); bison.persistent = true; bison.huntWait = 1e6;
  for (const p of [a, b]) await expect.poll(() => plate(p, bison.id)).toBe('85/85');
  await expect.poll(async () => { const [p, q] = [await seen(a, bison.id), await seen(b, bison.id)]; return p && q ? Math.max(Math.hypot(p.x - bison.x, p.z - bison.z), Math.hypot(q.x - bison.x, q.z - bison.z)) : 9; }).toBeLessThan(0.8);
  // Nia hits it: both see it hurt, and it is angry at her and not at Ole.
  body(a).stats.addEffect('resistance', 1e6, 4); body(b).stats.addEffect('resistance', 1e6, 4);
  s.teleport(body(a), bison.x, Y, bison.z + 2.6); await a.page.waitForTimeout(400);
  await send(a, { t: 'attack', id: bison.id });
  await expect.poll(() => bison.health).toBeLessThan(85);
  const left = `${Math.ceil(bison.health)}/85`;
  for (const p of [a, b]) await expect.poll(() => plate(p, bison.id)).toBe(left);
  await expect.poll(() => bison.target).toBe(body(a).id);
  const angry = (p: WebPlayer) => p.page.evaluate((id) => { const r = (window.__blockbound!.game!.mobs as any).mobs.get(id); return r ? r.flags : -1; }, bison.id);
  await expect.poll(async () => (await angry(a)) === (await angry(b)) && (await angry(a)) !== 0).toBe(true);
  // One word of the owner's, and it is peace for both.
  s.setDifficulty('peaceful');
  await expect.poll(() => bison.target).toBeNull();
  s.setDifficulty('normal'); s.mobs.remove(bison);
  for (const p of [a, b]) await expect.poll(async () => (await seen(p, bison.id)) === null).toBe(true);
  // A calf: both see it as one, small, by its mother; Ole hits it, and she comes for him, not for Nia.
  const cow = s.mobs.spawn('elephant', X + 0.5, Y, Z - 5, 0), calf = s.mobs.spawn('elephant', X + 3.5, Y, Z - 4, 0);
  cow.persistent = calf.persistent = true; cow.variant = 'cow'; cow.extraVersion++; calf.setGrowAge(-24000); cow.tag = calf.mother = 'dora';
  const young = (p: WebPlayer) => p.page.evaluate((id) => (window.__blockbound!.game!.mobs as any).positionOf(id)?.baby ?? null, calf.id);
  for (const p of [a, b]) { await expect.poll(() => young(p)).toBe(true); await expect.poll(() => plate(p, calf.id)).toBe('50/50'); }
  s.teleport(body(b), calf.x + 1, Y, calf.z + 2.4); await b.page.waitForTimeout(400);
  await send(b, { t: 'attack', id: calf.id });
  await expect.poll(() => cow.target).toBe(body(b).id);
  s.mobs.remove(cow); s.mobs.remove(calf);
  // It answers for itself against a hunter as well; both see the same end of it.
  const lion = s.mobs.spawn('lion', X - 6, Y, Z - 6, 0), sheep = s.mobs.spawn('sheep', X + 3, Y, Z - 8, 0);
  lion.persistent = sheep.persistent = true; lion.variant = 'male'; lion.extraVersion++; lion.huntWait = 0; lion.calm = 0; s.teleport(body(a), X + 12.5, Y, Z + 13.5); s.teleport(body(b), X + 13.5, Y, Z + 12.5);
  s.sim.time.day = 18000;
  lion.target = `mob:${sheep.id}`;
  await expect.poll(() => sheep.dead || sheep.removed, { timeout: 30_000 }).toBe(true);
  for (const p of [a, b]) await expect.poll(async () => (await seen(p, sheep.id)) === null).toBe(true);
  s.mobs.remove(lion); s.sim.time.day = 5000;

  // A boat for two: Nia at the helm, Ole behind her.
  for (let x = -14; x < 15; x++) for (let z = -14; z < 15; z++) for (let k = 1; k < 9; k++) w.setBlock(X + x, Y - k, Z + z, k === 8 || Math.abs(x) === 14 || Math.abs(z) === 14 ? B.STONE : B.WATER);
  const ship = s.mobs.spawn('expedition_boat', X + 0.5, Y - 0.6, Z + 7, 0); ship.persistent = true;
  s.teleport(body(a), X + 0.5, Y + 1, Z + 9); await a.page.waitForTimeout(500); await send(a, { t: 'interact', id: ship.id }); await expect.poll(() => body(a).riding).toBe(ship.id);
  s.teleport(body(b), X + 1.5, Y + 1, Z + 9); await b.page.waitForTimeout(500); await send(b, { t: 'interact', id: ship.id }); await expect.poll(() => body(b).riding).toBe(ship.id);
  for (const p of [a, b]) await p.look(0, -5);
  const z0 = ship.z;
  await a.page.keyboard.down('KeyW'); await expect.poll(() => ship.z).toBeLessThan(z0 - 5); await a.page.keyboard.up('KeyW');
  for (const [p, other] of [[a, 'Ole'], [b, 'Nia']] as const) {
    await expect.poll(async () => { const m = await seen(p, ship.id); return m ? Math.hypot(m.x - ship.x, m.z - ship.z) : 9; }).toBeLessThan(0.8);
    await expect.poll(async () => { const o = await p.sees(other); return o ? Math.hypot(o.x - ship.x, o.z - ship.z) : 9; }).toBeLessThan(3);
  }
  // The passenger does not steer.
  // (First the boat has to have glided to a stop.)
  await expect.poll(async () => { const z = ship.z; await b.page.waitForTimeout(400); return Math.abs(ship.z - z); }).toBeLessThan(0.02);
  const still = [ship.x, ship.z, ship.yaw];
  await b.page.evaluate(() => { window.__blockbound!.input.forward = 1; window.__blockbound!.input.strafe = 1; });
  await send(b, { t: 'ride', forward: 1, strafe: 1, sneak: false, yaw: 0, pitch: 0 }); await b.page.waitForTimeout(1200);
  await b.page.evaluate(() => { window.__blockbound!.input.forward = window.__blockbound!.input.strafe = 0; });
  expect(Math.hypot(ship.x - still[0], ship.z - still[1])).toBeLessThan(0.15); expect(Math.abs(ship.yaw - still[2])).toBeLessThan(0.05);
  await b.shot('online86-ship');

  // The deep: Ole stands in a cave under zero that Nia has dug wider, and each sees the other's blocks.
  // (Dug out of solid stone: the world is another each time, and gravel, water or lava next to the cave would come in.)
  for (let x = -6; x < 7; x++) for (let z = -6; z < 7; z++) for (let y = -60; y < -51; y++) w.setBlock(X + x, y, Z + z, B.STONE);
  for (let x = -4; x < 5; x++) for (let z = -4; z < 5; z++) for (let y = -58; y < -53; y++) w.setBlock(X + x, y, Z + z, B.AIR);
  for (let x = -4; x < 5; x++) for (let z = -4; z < 5; z++) w.setBlock(X + x, -59, Z + z, B.STONE);
  for (const p of [a, b]) { await send(p, { t: 'ride', forward: 0, strafe: 0, sneak: true, yaw: 0, pitch: 0 }); await expect.poll(() => body(p).riding).toBeNull(); }
  s.teleport(body(a), X - 1.5, -58, Z + 0.5); s.teleport(body(b), X + 1.5, -58, Z + 0.5);
  for (const p of [a, b]) await expect.poll(async () => Math.round((await p.me()).y)).toBe(-58);
  body(a).inventory.slots[0] = { item: 'blockbound:torch', count: 8 }; body(a).inventory.select(0); body(a).sent.invDirty = true;
  await a.page.waitForTimeout(500);
  await send(a, { t: 'placeBlock', x: X - 1, y: -59, z: Z - 2, face: 2, height: 1 });
  for (const p of [a, b]) await expect.poll(() => p.block(X - 1, -58, Z - 2)).toMatch(/torch/);
  for (const p of [a, b]) expect(await p.block(X, -64, Z)).toBe('blockbound:bedrock');
  await expect.poll(async () => (await b.sees('Nia'))?.y ?? 0).toBeLessThan(-57);
  await b.shot('online86-deep');

  // Ole goes and comes back: down there still.
  const bear = s.mobs.spawn('bear', X + 0.5, -58, Z - 2.2, 0); bear.persistent = true; bear.noAi = true; bear.health = 41;
  await b.page.reload(); await b.page.waitForFunction(() => window.__blockbound?.wardrobe, null, { timeout: 60_000 });
  await b.press('[data-screen=main] [data-action=multiplayer]'); await b.page.waitForSelector('[data-screen=net-lobby]');
  await b.joinByCode(info.id); await b.playing();
  await expect.poll(async () => Math.round((await b.me()).y)).toBe(-58);
  // (Wild animals mend by themselves, one every three seconds: what they see is what it has.)
  const hurt = (m: { health: number }) => { expect(m.health).toBeGreaterThanOrEqual(41); expect(m.health).toBeLessThan(60); return `${Math.ceil(m.health)}/60`; };
  await expect.poll(async () => (await plate(b, bear.id)) === hurt(bear)).toBe(true);

  // Stopped and started: animal, boat, torch and players are where they were.
  await a.ask('restartServer', { id: info.id });
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.game?.state ?? 'none'), { timeout: 40_000 }).not.toBe('playing').catch(() => {});
  for (const p of [a, b]) { await p.page.reload(); await p.page.waitForFunction(() => window.__blockbound?.wardrobe, null, { timeout: 60_000 }); await p.press('[data-screen=main] [data-action=multiplayer]'); await p.page.waitForSelector('[data-screen=net-lobby]'); await p.joinByCode(info.id); }
  await Promise.all([a.playing(), b.playing()]);
  room = app.room(info.id); s = room.server;
  for (const p of [a, b]) { await expect.poll(async () => Math.round((await p.me()).y)).toBe(-58); await expect.poll(() => p.block(X - 1, -58, Z - 2)).toMatch(/torch/); }
  await expect.poll(async () => (await a.mobs()).filter((m) => m.type === 'bear').length).toBe(1);
  const kept = [...s.mobs.mobs.values()].find((m) => m.type === 'bear')!;
  await expect.poll(async () => (await a.page.evaluate(() => [...(window.__blockbound!.game!.mobs as any).plates.shown().values()].join())) === hurt(kept)).toBe(true);
  s.teleport(body(a), X + 0.5, Y + 1, Z + 13.5); await expect.poll(async () => Math.round((await a.me()).y)).toBeGreaterThan(Y - 2);
  await expect.poll(async () => (await a.mobs()).filter((m) => m.type === 'expedition_boat').length).toBe(1);
  expect([...a.errors, ...b.errors]).toEqual([]);
});
