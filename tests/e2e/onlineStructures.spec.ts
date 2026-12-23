import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { NetherStructures } from '../../src/world/gen/nether/structures';
import { from } from '../../src/world/gen/nether/structures/draw';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players in one bastion and one fortress of a server: they see the same chest, nothing in it can be taken twice, and the spawner turns for both. */
const expect = slowExpect.configure({ timeout: 20_000 });
const NETHER = 'blockbound:the_nether';
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ines'), WebPlayer.open(app.web, 'Tom')]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('one chest and one spawner for two', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Ruins', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), dims = room.dimensions, hell = dims.get(NETHER)!.server, body = (p: WebPlayer) => [...dims.players()].find((x) => x.name === p.name)!;
  room.server.mobs.spawning = hell.mobs.spawning = false;
  const where = (hell.mobs as unknown as { structures: NetherStructures }).structures;
  const parts = Array.from({ length: 49 }, (_, i) => where.region(i % 7 - 3, Math.floor(i / 7) - 3)).sort((p, q) => Math.hypot(p.box.x0, p.box.z0) - Math.hypot(q.box.x0, q.box.z0)).flatMap((p) => p.parts);
  const go = async (x: number, y: number, z: number) => {
    for (const [p, d] of [[a, -0.4], [b, 0.4]] as const) {
      const q = body(p);
      if (q.dimension === NETHER) hell.teleport(q, x + d, y, z); else dims.travel(q, { to: NETHER, x, y, z, reach: 1, arrive: () => ({ x: x + d, y, z }) });
    }
    for (const p of [a, b]) await expect.poll(() => p.page.evaluate(() => { const g = window.__blockbound!.game!; return g.travelling ? '' : g.world.dimension.id; }), { timeout: 60_000 }).toBe(NETHER);
  };

  // The hoard: both take the same stack at the same moment.
  const hall = parts.find((p) => p.kind === 'treasure')!, box = from(hall.door, -4, 3, 20), stand = from(hall.door, -4, 3, 18);
  await go(stand[0] + 0.5, stand[1], stand[2] + 0.5);
  await expect.poll(() => hell.blockEntities.chests.has(box.join(','))).toBe(true);
  for (const m of hell.mobs.mobs.values()) m.noAi = true;
  for (const p of [a, b]) await expect.poll(() => p.block(...box)).toMatch(/chest/);
  const chest = hell.blockEntities.chestAt(...box)!, full = chest.items.map((s) => (s ? s.count : 0)), first = full.findIndex((n) => n > 0), item = chest.items[first]!.item, all = () => [a, b].reduce((n, p) => n + body(p).inventory.slots.reduce((k, s) => k + (s?.item === item ? s.count : 0), 0), 0) + chest.items.reduce((k, s) => k + (s?.item === item ? s.count : 0), 0);
  const total = all();
  for (const p of [a, b]) await p.page.evaluate(([x, y, z]) => (window.__blockbound!.game!.link as any).send({ t: 'placeBlock', x, y, z, face: 2 }), box);
  for (const p of [a, b]) await expect.poll(() => p.page.locator('[data-testid=chest] img').count()).toBe(full.filter(Boolean).length);
  await a.shot('ruins-chest');
  const take = (p: WebPlayer) => p.page.locator('[data-testid=chest] .inv-slot').nth(first).click({ modifiers: ['Shift'] });
  await Promise.all([take(a), take(b)]);
  await expect.poll(() => chest.items[first]).toBeNull();
  for (const p of [a, b]) await expect.poll(() => p.page.locator('[data-testid=chest] img').count()).toBe(full.filter(Boolean).length - 1);
  expect(all()).toBe(total);
  for (const p of [a, b]) await p.page.keyboard.press('Escape');
  for (const m of [...hell.mobs.mobs.values()]) hell.mobs.remove(m);

  // The spawner.
  const throne = parts.find((p) => p.kind === 'throne')!, seat = from(throne.door, 0, 3, 3), cage = from(throne.door, 0, 3, 5);
  await go(seat[0] + 0.5, seat[1], seat[2] + 0.5);
  await expect.poll(() => hell.blockEntities.spawners.get(cage.join(','))?.mob).toBe('blaze');
  for (const p of [a, b]) await expect.poll(() => p.page.evaluate(() => window.__blockbound!.game!.mobs.spawners)).toBeGreaterThan(0);
  await expect.poll(() => [...hell.mobs.mobs.values()].filter((m) => m.type === 'blaze').length).toBeGreaterThan(0);
  for (const p of [a, b]) await expect.poll(async () => (await p.mobs()).filter((m) => m.type === 'blaze').length).toBeGreaterThan(0);
  // Ines breaks it: it stops turning for Tom too.
  hell.world.setBlock(...cage, 0);
  for (const p of [a, b]) await expect.poll(() => p.block(...cage)).toBe('blockbound:air');
  await expect.poll(() => b.page.evaluate((c) => [...(window.__blockbound!.game!.mobs as any).caged.keys()].includes(c), cage.join(','))).toBe(false);
  expect(hell.blockEntities.spawners.has(cage.join(','))).toBe(false);
  expect([...a.errors, ...b.errors]).toEqual([]);
});
