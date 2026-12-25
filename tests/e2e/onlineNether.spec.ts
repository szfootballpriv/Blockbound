import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import * as B from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players among the Nether's mobs on one server: what one does with them the other sees, and nothing is given twice. */
const expect = slowExpect.configure({ timeout: 15_000 });
const NETHER = 'blockbound:the_nether';
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
const hurts: string[] = [];
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ines'), WebPlayer.open(app.web, 'Tom')]); });
test.afterEach(() => { if (test.info().status !== 'passed') console.log('HURTS', hurts); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

const dim = (p: WebPlayer) => p.page.evaluate(() => { const g = window.__blockbound!.game!; return g.travelling ? 'on the way' : g.world.dimension.id; });
/** How a mob is drawn for this player. */
const drawn = (p: WebPlayer, id: number) => p.page.evaluate((id) => {
  const m = (window.__blockbound!.game!.mobs as any).mobs.get(id);
  return m ? { x: m.x, y: m.y, z: m.z, off: m.extra?.offhand ?? null } : null;
}, id);

test('bartering, a strider and a fight, seen by both', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Below', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), dims = room.dimensions, hell = dims.get(NETHER)!.server;
  const body = (p: WebPlayer) => [...dims.players()].find((x) => x.name === p.name)!;
  room.server.mobs.spawning = hell.mobs.spawning = false;
  // A room with walls and a roof: cut open from the rock, one world in ten has a lava spring there that runs over the two.
  const floor = () => {
    const wall = (x: number, y: number, z: number) => x < 0 || x > 16 || z < 0 || z > 16 || y === 98 || y === 106;
    for (const shell of [true, false]) for (let x = -1; x <= 17; x++) for (let z = -1; z <= 17; z++) for (let y = 98; y <= 106; y++) {
      if (wall(x, y, z) === shell) hell.world.setBlock(x, y, z, shell ? B.OBSIDIAN : y === 99 ? (x > 9 && x < 16 && z < 13 ? B.LAVA : B.OBSIDIAN) : 0);
    }
  };
  // What hurts the two, and where, from here on.
  for (const q of [body(a), body(b)]) {
    const take = q.stats.takeHit.bind(q.stats);
    q.stats.takeHit = (n, cause, ...more) => {
      const r = take(n, cause, ...more), near = (r0: number) => [...hell.mobs.mobs.values()].filter((m) => Math.hypot(m.x - q.x, m.y - q.y, m.z - q.z) < r0).map((m) => m.type);
      if (r.dealt > 0) hurts.push(`${q.name}: ${cause} ${n} at ${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.z.toFixed(1)}${q.riding === null ? '' : ' riding'}, near ${near(24)}, in ${B.getBlock(hell.world.getBlock(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z))).name}, tick ${hell.tickCount}`);
      return r;
    };
  }
  for (const [p, x] of [[a, 5.5], [b, 7.5]] as const) dims.travel(body(p), { to: NETHER, x: 8, y: 100, z: 8, reach: 1, arrive: () => { floor(); return { x, y: 100, z: 14.5 }; } });
  for (const p of [a, b]) await expect.poll(() => dim(p), { timeout: 60_000 }).toBe(NETHER);
  for (const p of [a, b]) { const q = body(p); q.inventory.armor[0] = { item: 'blockbound:golden_helmet', count: 1 }; q.inventory.slots[0] = { item: 'blockbound:gold_ingot', count: 4 }; q.sent.invDirty = true; }

  // One of each kind, all drawn for both.
  const all = ['ghast', 'blaze', 'wither_skeleton', 'zombified_piglin', 'piglin', 'piglin_brute', 'hoglin', 'zoglin', 'strider', 'magma_cube', 'enderman'] as const;
  const ids = all.map((t, i) => { const m = hell.mobs.spawn(t, 1.5 + (i % 6) * 1.5, t === 'ghast' ? 102 : 100, t === 'ghast' ? 2 : 6 + Math.floor(i / 6) * 2, 0); m.noAi = true; m.persistent = true; return m.id; });
  for (const p of [a, b]) await expect.poll(async () => { const seen = new Map((await p.mobs()).map((m) => [m.id, m.type])); return ids.filter((id, i) => seen.get(id) === all[i]).length; }).toBe(all.length);
  await a.shot('nether-all');
  for (const id of ids) hell.mobs.remove(hell.mobs.mobs.get(id)!);
  for (const p of [a, b]) await expect.poll(async () => (await p.mobs()).filter((m) => ids.includes(m.id)).length).toBe(0);

  // Both offer gold to one piglin at the same moment: it takes one ingot, from one of them.
  const pig = hell.mobs.spawn('piglin', 6.5, 100, 12.5, 0);
  pig.persistent = true; pig.setEquip('mainhand', { item: 'blockbound:golden_sword', count: 1 });
  for (const p of [a, b]) await expect.poll(() => drawn(p, pig.id)).not.toBeNull();
  const offer = (p: WebPlayer) => p.page.evaluate((id) => { const g = window.__blockbound!.game!; (g.link as any).send({ t: 'interact', id }); }, pig.id);
  await Promise.all([offer(a), offer(b)]);
  await expect.poll(() => pig.offhand?.item).toBe('blockbound:gold_ingot');
  const gold = () => [a, b].reduce((n, p) => n + body(p).inventory.slots.reduce((k, s) => k + (s?.item === 'blockbound:gold_ingot' ? s.count : 0), 0), 0);
  expect(gold()).toBe(7);
  for (const p of [a, b]) await expect.poll(async () => (await drawn(p, pig.id))?.off).toBe('blockbound:gold_ingot');
  await b.shot('nether-barter');
  const before = new Set(hell.entities.items.keys());
  await expect.poll(() => pig.offhand ?? null).toBeNull();
  await expect.poll(() => [...hell.entities.items.keys()].some((id) => !before.has(id)) || [a, b].some((p) => body(p).inventory.slots.filter(Boolean).length > 1)).toBe(true);
  hell.mobs.remove(pig); hell.entities.items.clear();

  // Ines rides a strider over lava; Tom sees them go.
  const strider = hell.mobs.spawn('strider', 12.5, 100, 11.5, 0);
  strider.persistent = true; strider.noAi = true; strider.steed!.saddle = { item: 'blockbound:saddle', count: 1 };
  const ia = body(a);
  ia.inventory.slots.fill(null); ia.inventory.slots[0] = { item: 'blockbound:warped_fungus_on_a_stick', count: 1 }; ia.inventory.selected = 1; ia.sent.invDirty = true;
  hell.teleport(ia, 12.5, 100, 13.6);
  await a.page.waitForTimeout(600);
  await a.page.keyboard.press('Digit2');
  await a.page.waitForTimeout(300);
  await a.page.evaluate((id) => (window.__blockbound!.game!.link as any).send({ t: 'interact', id }), strider.id);
  await expect.poll(() => ia.riding).toBe(strider.id);
  await a.page.keyboard.press('Digit1'); await a.look(0, -5);
  strider.noAi = false;
  await expect.poll(async () => (await b.sees('Ines'))?.z ?? 99, { timeout: 20_000 }).toBeLessThan(7);
  strider.noAi = true;
  const seen = (await b.sees('Ines'))!;
  expect(seen.y).toBeGreaterThan(100);
  expect(hurts.filter((h) => h.startsWith('Ines'))).toEqual([]);
  await b.shot('nether-strider');
  hell.mobs.remove(strider); hell.teleport(ia, 5.5, 100, 14.5);

  // A ghast's fireball is drawn for both, and what it breaks is gone for both.
  const ghast = hell.mobs.spawn('ghast', 4.5, 101, -12, 0); ghast.noAi = true; ghast.persistent = true;
  hell.world.setBlock(4, 101, 6, B.NETHERRACK);
  for (const p of [a, b]) await expect.poll(() => p.block(4, 101, 6)).toBe('blockbound:netherrack');
  hell.mobs.fireball(ghast, 4.5, 101.5, 1, 0, 0, 1, true);
  for (const p of [a, b]) await expect.poll(() => p.block(4, 101, 6)).toBe('blockbound:air');
  hell.mobs.remove(ghast);

  // Tom hits a zombified piglin: the whole group is after Tom, not Ines.
  const group = [3.5, 5, 6.5].map((x) => { const m = hell.mobs.spawn('zombified_piglin', x, 100, 4.5, 0); m.persistent = true; return m; });
  hell.teleport(body(b), 5, 100, 7);
  await expect.poll(async () => (await b.mobs()).filter((m) => m.type === 'zombified_piglin').length).toBe(3);
  await b.page.waitForTimeout(500);
  await b.page.evaluate((id) => (window.__blockbound!.game!.link as any).send({ t: 'attack', id }), group[1].id);
  await expect.poll(() => group[1].health).toBeLessThan(20);
  await expect.poll(() => group.filter((m) => m.target === body(b).id).length, { timeout: 15_000 }).toBeGreaterThan(1);
  expect(group.some((m) => m.target === ia.id)).toBe(false);
  expect([...a.errors, ...b.errors]).toEqual([]);
});
