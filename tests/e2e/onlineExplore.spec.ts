import { expect as slowExpect, test } from '@playwright/test';
import * as B from '../../src/world/blocks';
import type { ServerInfo } from '../../src/net/wire';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';
import type { Placed } from '../../src/world/gen/structures';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players find the structures of a server's world: the same village, one dungeon chest that gives nothing twice, a trial made for two, a vault that opens once for each, and one map that both can read. */
const expect = slowExpect.configure({ timeout: 20_000 });
type Pos = [number, number, number];
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ines'), WebPlayer.open(app.web, 'Tom')]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('structures for two', async () => {
  test.setTimeout(290_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Explorers', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const both = [a, b], room = app.room(info.id), s = room.server, w = s.world, body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
  const land = new OverworldGenerator(s.land.seed, CURRENT_GENERATOR);
  s.mobs.spawning = false;
  // (Nobody is to die of a fall or a fight here.)
  const care = setInterval(() => { for (const p of both) { const q = body(p); if (q) { q.stats.health = 20; q.stats.fire = 0; } } }, 100);
  const nearest = (name: string): Placed => {
    const f = land.structures!.fields(name)!;
    for (let r = 0; r < 40; r++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x += Math.abs(z) === r ? 1 : Math.max(1, 2 * r)) { const p = f.find(x, z); if (p) return p; }
    throw new Error(`no ${name}`);
  };
  const go = async (x: number, y: number, z: number) => {
    for (const p of both) s.teleport(body(p), x, y, z);
    for (const p of both) await expect.poll(async () => { const m = await p.me(); return Math.hypot(m.x - x, m.z - z); }, { timeout: 60_000 }).toBeLessThan(6);
    await Promise.all(both.map((p) => p.playing()));
  };
  const has = (box: Placed['box'], ok: (n: number) => boolean): Pos[] => { const out: Pos[] = []; for (let y = box.y0; y <= box.y1; y++) for (let z = box.z0; z <= box.z1; z++) for (let x = box.x0; x <= box.x1; x++) if (ok(w.getBlock(x, y, z))) out.push([x, y, z]); return out; };
  /** A free place to stand near this one, on its own level. */
  const stand = ([x, y, z]: Pos, r = 3): Pos => {
    for (let d = 1; d <= r; d++) for (const [dx, dz] of [[d, 0], [-d, 0], [0, d], [0, -d]]) for (const dy of [0, 1, -1]) if (!w.getBlock(x + dx, y + dy, z + dz) && !w.getBlock(x + dx, y + dy + 1, z + dz) && w.getBlock(x + dx, y + dy - 1, z + dz)) return [x + dx + 0.5, y + dy, z + dz + 0.5];
    throw new Error('no place to stand');
  };

  // The dungeon: one chest, taken from by both at the same moment.
  const hole = nearest('dungeon');
  await go(hole.heart[0] + 1.5, hole.heart[1], hole.heart[2] + 0.5);
  // (The land may still be on its way.)
  const find = () => [...s.blockEntities.chests.values()].find((c) => c.x >= hole.box.x0 && c.x <= hole.box.x1 && c.z >= hole.box.z0 && c.z <= hole.box.z1 && c.y >= hole.box.y0 && c.y <= hole.box.y1);
  await expect.poll(() => !!find()).toBe(true);
  const box = find()!, at: Pos = [box.x, box.y, box.z];
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.game!.mobs.spawners)).toBeGreaterThan(0);
  for (const c of s.blockEntities.spawners.values()) c.delay = 30000;
  for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
  await go(...stand(at, 2));
  for (const p of both) await p.page.evaluate(([x, y, z]) => (window.__blockbound!.game!.link as any).send({ t: 'placeBlock', x, y, z, face: 1 }), at);
  await expect.poll(() => a.page.locator('[data-testid=chest] img').count()).toBeGreaterThan(0);
  const chest = s.blockEntities.chestAt(...at)!, first = chest.items.findIndex(Boolean), item = chest.items[first]!.item, n = chest.items.filter(Boolean).length;
  for (const p of both) await expect.poll(() => p.page.locator('[data-testid=chest] img').count()).toBe(n);
  const all = () => both.reduce((t, p) => t + body(p).inventory.slots.reduce((k, i) => k + (i?.item === item ? i.count : 0), 0), 0) + chest.items.reduce((k, i) => k + (i?.item === item ? i.count : 0), 0), total = all();
  await Promise.all(both.map((p) => p.page.locator('[data-testid=chest] .inv-slot').nth(first).click({ modifiers: ['Shift'] })));
  await expect.poll(() => chest.items[first]).toBeNull();
  for (const p of both) await expect.poll(() => p.page.locator('[data-testid=chest] img').count()).toBe(n - 1);
  expect(all()).toBe(total);
  for (const p of both) await p.page.keyboard.press('Escape');

  // A trial for two: both are counted, more come than for one, and each vault opens once for each.
  const deep = nearest('trial_chambers');
  await go(deep.heart[0] + 0.5, deep.heart[1] + 1, deep.heart[2] + 0.5);
  const spawners = () => [...s.blockEntities.kept.values()].filter((k) => k.data.kind === 'trial');
  await expect.poll(() => spawners().length, { timeout: 60_000 }).toBeGreaterThan(0); // (The land about it is made while they fall.)
  const trials = spawners().sort((p, q) => Math.hypot(p.x - deep.heart[0], p.z - deep.heart[2]) - Math.hypot(q.x - deep.heart[0], q.z - deep.heart[2])), k = trials[0], here: Pos = [k.x, k.y, k.z];
  await go(...stand(here, 4));
  const d = k.data as Extract<typeof k.data, { kind: 'trial' }>;
  await expect.poll(() => d.players.length).toBe(2);
  let most = 0;
  await expect.poll(() => {
    most = Math.max(most, d.spawned);
    for (const m of [...s.mobs.mobs.values()]) if (!m.dead && m.type !== 'villager') { const q = body(a); s.mobs.hurt(m, 1000, { cause: 'player', player: { id: q.id, x: q.x, z: q.z } }); }
    return d.until;
  }, { timeout: 90_000, intervals: [250] }).toBeGreaterThan(30_000);
  expect(most).toBeGreaterThan(2);
  const vault = [...s.blockEntities.kept.values()].filter((v) => v.data.kind === 'vault' && !B.BLOCKS[w.getBlock(v.x, v.y, v.z)].name.endsWith('_ominous')).sort((p, q) => Math.hypot(p.x - k.x, p.z - k.z) - Math.hypot(q.x - k.x, q.z - k.z))[0], lock: Pos = [vault.x, vault.y, vault.z];
  // (Right in front of it, with nothing between: one that is not seen sleeps on.)
  const shut = B.ST_STATE[w.getBlock(...lock)] as { facing: string }, [fx, fz] = B.FACING_STEP[shut.facing as 'east'], floor = [0, -1, -2].find((dy) => w.getBlock(lock[0] + fx, lock[1] + dy - 1, lock[2] + fz)) ?? 0;
  await go(lock[0] + fx + 0.5, lock[1] + floor, lock[2] + fz + 0.5);
  for (const p of both) { const q = body(p); q.inventory.slots.fill(null); q.inventory.slots[0] = { item: 'blockbound:trial_key', count: 2 }; q.sent.invDirty = true; }
  const keys = (p: WebPlayer) => body(p).inventory.slots.reduce((t, i) => t + (i?.item === 'blockbound:trial_key' ? i.count : 0), 0);
  await a.page.waitForTimeout(1500);
  for (const p of both) {
    await p.page.evaluate(() => window.__blockbound!.game!.selectSlot(0));
    await expect.poll(async () => { await p.page.evaluate(([x, y, z]) => (window.__blockbound!.game!.link as any).send({ t: 'placeBlock', x, y, z, face: 2 }), lock); return keys(p); }, { intervals: [1000] }).toBe(1).catch((e) => {
      const q = body(p), v = s.blockEntities.keptAt(...lock)!, kept = v.data as Extract<typeof v.data, { kind: 'vault' }>;
      const about = [...s.mobs.mobs.values()].filter((m) => Math.hypot(m.x - q.x, m.y - q.y, m.z - q.z) < 12).map((m) => m.type);
      throw new Error(`${p.name} at ${[q.x, q.y, q.z].map((n) => n.toFixed(1))}, vault ${lock} ${B.BLOCKS[w.getBlock(...lock)].name}, opened by ${kept.given.length}, hand ${JSON.stringify(q.inventory.slots[q.inventory.selected])}, mobs ${about}, seed ${s.land.seed}\n${e.message}`);
    });
    await p.page.waitForTimeout(6000);
  }
  for (const p of both) await p.page.evaluate(([x, y, z]) => (window.__blockbound!.game!.link as any).send({ t: 'placeBlock', x, y, z, face: 2 }), lock);
  await a.page.waitForTimeout(1000);
  expect(both.map(keys)).toEqual([1, 1]);

  // The village: the same people for both.
  const town = nearest('village');
  await go(town.heart[0] + 0.5, town.heart[1] + 2, town.heart[2] + 0.5);
  const people = async (p: WebPlayer) => (await p.mobs()).filter((m) => m.type === 'villager').map((m) => m.id);
  for (const p of both) await expect.poll(async () => (await people(p)).length).toBeGreaterThanOrEqual(3);
  const [one, two] = [await people(a), await people(b)];
  expect(one.filter((id) => two.includes(id)).length).toBeGreaterThanOrEqual(3);
  await a.shot('explore-village-online');

  // A map drawn by one is the map of the other.
  const q = body(a), map = s.maps.start('blockbound:overworld', q.x, q.z)!;
  for (const p of both) { const o = body(p); o.inventory.slots.fill(null); o.inventory.slots[0] = structuredClone(map); o.sent.invDirty = true; }
  const seen = (p: WebPlayer) => p.page.evaluate(() => { const g = window.__blockbound!.game!, m = g.inventory.slots[0]?.map, i = m && g.maps.info(m.id); return i ? { id: m.id, px: i.px.reduce((t, c) => t + (c ? 1 : 0), 0) } : null; });
  await expect.poll(async () => (await seen(a))?.px ?? 0, { timeout: 40_000 }).toBeGreaterThan(1000);
  await expect.poll(async () => (await seen(b))?.px ?? 0, { timeout: 40_000 }).toBeGreaterThan(1000);
  expect((await seen(a))!.id).toBe((await seen(b))!.id);
  clearInterval(care);
  expect([...a.errors, ...b.errors]).toEqual([]);
});
