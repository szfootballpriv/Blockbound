import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import { CURRENT_GENERATOR, OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { biomeById } from '../../src/world/biomes';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players in the new land of a server: block for block the same world for both and as the seed has it, the same cave biome, and a creature of the caves both can see. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben')]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('the new land for two', async () => {
  test.setTimeout(290_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Deep down', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const both = [a, b], room = app.room(info.id), s = room.server, body = (p: WebPlayer) => [...room.dimensions.players()].find((x) => x.name === p.name)!;
  expect(s.land.version).toBe(CURRENT_GENERATOR);
  s.mobs.spawning = false;
  const care = setInterval(() => { for (const p of both) { const q = body(p); if (q) { q.stats.health = 20; q.stats.fire = 0; } } }, 100);
  // The nearest place that belongs to a biome of the caves, with room to stand in.
  const gen = new OverworldGenerator(s.land.seed, CURRENT_GENERATOR), w = s.world;
  let spot: [number, number, number] | null = null, kind = 0;
  for (let r = 0; r < 60 && !spot; r++) for (let i = -r; i <= r && !spot; i++) for (const [x, z] of [[i, -r], [i, r], [-r, i], [r, i]]) {
    const X = x * 32 + 8, Z = z * 32 + 8, k = gen.land!.below(X, -20, Z);
    if (biomeById(k).category !== 'cave' || gen.land!.below(X + 12, -20, Z) !== k || gen.land!.below(X, -20, Z + 12) !== k || gen.land!.below(X, -28, Z) !== k) continue;
    spot = [X, -24, Z]; kind = k; break;
  }
  expect(spot).not.toBeNull();
  const [x, y, z] = spot!;
  for (const p of both) s.setGameMode(body(p), 'spectator');
  for (const p of both) s.teleport(body(p), x, y, z);
  for (const p of both) await expect.poll(async () => { const m = await p.me(); return Math.hypot(m.x - x, m.z - z); }, { timeout: 60_000 }).toBeLessThan(6);
  await Promise.all(both.map((p) => p.playing()));
  for (const p of both) await expect.poll(() => p.page.evaluate(() => (window.__blockbound!.game as unknown as { cave: number }).cave), { timeout: 30_000 }).toBe(kind);

  // Every block of the chunk they are in, and of the one beside it, is the same on both screens, on the server, and in the seed.
  const names = (p: WebPlayer, cx: number, cz: number) => p.page.evaluate(([cx, cz]) => { const v = window.__blockbound!, out: string[] = []; for (let y = -64; y < 200; y++) { let h = 7; for (let k = 0; k < 256; k++) { const n = v.registry.blockName(v.game!.world.getBlock(cx * 16 + (k & 15), y, cz * 16 + (k >> 4))); for (let i = 0; i < n.length; i++) h = Math.imul(h ^ n.charCodeAt(i), 16777619) >>> 0; } out.push(h.toString(36)); } return out; }, [cx, cz] as const);
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  for (const [dx, dz] of [[0, 0], [1, 0]]) {
    await expect.poll(() => b.page.evaluate(([cx, cz]) => !!window.__blockbound!.game!.world.getChunk(cx, cz), [cx + dx, cz + dz] as const), { timeout: 30_000 }).toBe(true);
    const [one, two] = await Promise.all(both.map((p) => names(p, cx + dx, cz + dz)));
    expect(two).toEqual(one);
    // (Water that had somewhere to go has begun to flow; the rock has not.)
    const c = gen.generate(cx + dx, cz + dz); let other = 0, all = 0;
    for (let i = 0; i < c.sections.length; i++) { const sec = c.sections[i]; if (sec) for (let k = 0; k < 4096; k++) if (sec[k]) { all++; if (w.getBlock((cx + dx) * 16 + (k & 15), i * 16 - 64 + (k >> 8), (cz + dz) * 16 + (k >> 4 & 15)) !== sec[k]) other++; } }
    expect(all).toBeGreaterThan(5000);
    expect(other / all).toBeLessThan(0.02);
  }

  // Who lives down there is seen by both.
  const id = s.mobs.spawn('sulfur_cube', x + 3, y, z + 3, 0)!.id;
  for (const p of both) await expect.poll(() => p.page.evaluate((id) => (window.__blockbound!.game!.mobs as unknown as { mobs: Map<number, { type: string }> }).mobs.get(id)?.type, id)).toBe('sulfur_cube');
  clearInterval(care);
  expect([...a.errors, ...b.errors]).toEqual([]);
});
