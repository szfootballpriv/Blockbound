import { afterEach, describe, expect, it } from 'vitest';
import { GameServer } from '../../src/server/GameServer';
import { World } from '../../src/world/World';
import { OVERWORLD } from '../../src/world/dimensions';
import { breath } from '../../src/world/gen/breath';
import { createGenerator, CURRENT_GENERATOR } from '../../src/world/gen/TerrainGenerator';
import { chunkKey } from '../../src/world/constants';
import { RoomChunks } from '../../server/roomChunks';
import { PAUSE_MAX, Strain } from '../../server/strain';
import { ChunkWorkers } from '../../server/workers';
import { field } from './fighters';
import { flatWorld } from './helpers';
import { createServerPlayer } from '../../src/server/GameServer';

/** What gives way when the machine cannot keep up (a tenth of a processor online), and what does not. */
describe('a strained server', () => {
  const second = (s: Strain, late: number) => { for (let i = 0; i < 20; i++) s.step(late); };

  it('notices when its clock runs late, and recovers slowly', () => {
    const s = new Strain();
    for (let i = 0; i < 30; i++) second(s, 1);
    expect([s.level, s.pause]).toEqual([0, 0]);
    second(s, 0); s.step(5000); for (let i = 0; i < 19; i++) s.step(0); // one long halt is an accident
    expect(s.level).toBe(0);
    for (let i = 0; i < 20; i++) second(s, 60);
    expect([s.level, s.pause]).toEqual([4, PAUSE_MAX]);
    for (let i = 0; i < 11; i++) second(s, 1);
    expect(s.level).toBe(4);
    for (let i = 0; i < 60; i++) second(s, 1);
    expect([s.level, s.pause]).toEqual([0, 0]);
  });

  it('gives mobs far from everybody fewer turns, the nearest all of theirs, and time passes for all', () => {
    const world = flatWorld(7, 64), server = new GameServer(world, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 } });
    server.mobs.spawning = false;
    server.addPlayer(createServerPlayer({ id: 'a', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => undefined }));
    const at = [6, 26, 50, 90].map((x) => { const m = server.mobs.spawn('wolf', x + 0.5, 64, 0.5)!; m.persistent = true; m.growAge = 1000; return m; });
    const turns = (strain: number) => {
      server.mobs.strain = strain;
      for (let i = 0; i < 20; i++) server.tick();
      const from = at.map((m) => m.age);
      for (let i = 0; i < 48; i++) { at.forEach((m, k) => { m.x = [6.5, 26.5, 50.5, 90.5][k]; m.z = 0.5; }); server.tick(); }
      return at.map((m, i) => m.age - from[i]);
    };
    expect(turns(0)).toEqual([48, 48, 48, 48]);
    const hard = turns(4);
    expect(hard[0]).toBe(48);
    expect(hard[1]).toBeLessThanOrEqual(17); expect(hard[2]).toBeLessThanOrEqual(7); expect(hard[3]).toBeLessThanOrEqual(3);
    expect(hard.slice(1).every((n) => n > 0)).toBe(true);
    // They grow up all the same.
    expect(Math.max(...at.map((m) => m.growAge))).toBeLessThan(1000 - 130);
  });

  it('never slows a fight', () => {
    const chase = (strain: number) => {
      const f = field(), z = f.server.mobs.spawn('zombie', 0.5, 64, -20.5)!;
      z.persistent = true; f.server.mobs.strain = strain; f.server.sim.time.day = 18000;
      z.target = 'b' as never;
      const from = z.age; f.run(40);
      expect(z.age - from).toBe(40);
      return z.z + 20.5;
    };
    const usual = chase(0);
    expect(usual).toBeGreaterThan(3);
    expect(chase(4)).toBeGreaterThan(usual * 0.95);
  });
});

describe('new land', () => {
  afterEach(() => { breath.take = null; });
  it('is the same with rests in the making as without', () => {
    const a = createGenerator(OVERWORLD.id, 7, CURRENT_GENERATOR).generate(3, -5);
    let rests = 0;
    breath.take = () => { rests++; };
    const b = createGenerator(OVERWORLD.id, 7, CURRENT_GENERATOR).generate(3, -5);
    expect(rests).toBeGreaterThan(60);
    expect(b.sections).toEqual(a.sections); expect(b.biomes).toEqual(a.biomes); expect(b.left).toEqual(a.left);
  });

  it('is stored when it is left, though nobody touched it, and read the next time', async () => {
    const world = new World(OVERWORLD), store = new Map<number, Uint8Array>(), workers = new ChunkWorkers(0, 'none'), saved = new Set<number>(), terrain = { dimension: OVERWORLD.id, seed: 7, generator: CURRENT_GENERATOR };
    let made = 0;
    const run = workers.chunk.bind(workers);
    workers.chunk = (t) => { if (t.op === 'generate') made++; return run(t); };
    const chunks = new RoomChunks(world, workers, terrain, saved, async (cx, cz) => store.get(chunkKey(cx, cz)) ?? null);
    const go = async () => { for (let i = 1; i <= 60; i++) { chunks.tick(i); await new Promise((r) => setImmediate(r)); } };
    const save = async () => { const c = chunks.collect(), blobs = await workers.pack({ op: 'pack', chunks: c.chunks, whole: true }); c.chunks.forEach((e, i) => store.set(chunkKey(e.cx, e.cz), blobs[i])); c.stored(); return c.chunks.length; };
    const visit = async (x: number) => { chunks.add('a', x, 0, 1, { chunk: () => undefined, ready: () => true }); await go(); const n = world.chunkCount; chunks.remove('a'); await go(); return n; };
    // Where nothing is kept (a fight), nothing is.
    const n = await visit(0);
    expect(n).toBeGreaterThan(4); expect(made).toBe(n); expect(await save()).toBe(0);
    chunks.remembers = true;
    await visit(0); expect(made).toBe(2 * n);
    const blocks = (cx: number, cz: number) => world.getChunk(cx, cz)!.sections.map((s) => s && [...s]);
    expect(await save()).toBe(n);
    chunks.add('a', 0, 0, 1, { chunk: () => undefined, ready: () => true }); await go();
    expect(made).toBe(2 * n);
    const fresh = createGenerator(OVERWORLD.id, 7, CURRENT_GENERATOR).generate(0, 0);
    expect(blocks(0, 0)).toEqual(fresh.sections.map((s) => s && [...s]));
  }, 30_000);
});
