import { expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { CREATURE_CAP, START_PEACE, WILD_CAP, risky } from '../../src/server/mobs/spawner';
import { BIOMES, PLAINS, SAVANNA } from '../../src/world/biomes';
import { Random } from '../../src/world/gen/random';
import type { Mob } from '../../src/server/mobs/Mob';
import { flatWorld } from './helpers';

/** Animals are far more common than in vanilla, on new land and on land known for long. */

const plains = (radius: number, biome = PLAINS) => { const w = flatWorld(radius, 64); for (const c of w.allChunks()) c.biomes.fill(biome); return w; };
const animals = (s: GameServer) => [...s.mobs.mobs.values()].filter((m) => m.def.category === 'creature').length;

it('new land comes with about four times the animals of vanilla', () => {
  const world = plains(10), server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } }), before = server.mobs.mobs.size;
  let chunks = 0, some = 0;
  for (const c of world.allChunks()) { chunks++; if (server.mobs.chunkGenerated(c) > 0) some++; }
  expect(chunks).toBe(441);
  // Vanilla: a group for one chunk in ten, 0.44 animals a chunk on plains.
  expect(some / chunks).toBeGreaterThan(0.24);
  expect((server.mobs.mobs.size - before) / chunks).toBeGreaterThan(1.35);
  expect((server.mobs.mobs.size - before) / chunks).toBeLessThan(2.4);
});

it('empty land fills up by itself, and only so far', () => {
  const world = plains(5), server = new GameServer(world, { seed: 9, spawn: { x: 0.5, y: 64, z: 0.5 } });
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => {} });
  server.addPlayer(p);
  for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
  server.setDayTime(6000);
  const most = CREATURE_CAP * 121 / 289;
  // Five minutes: animals have a try every 20 seconds.
  for (let i = 0; i < 15; i++) { server.mobs.spawner.ticks = 399; server.mobs.spawner.tick(); }
  expect(animals(server)).toBeGreaterThan(8);
  for (let i = 0; i < 100; i++) { server.mobs.spawner.ticks = 399; server.mobs.spawner.tick(); }
  expect(animals(server)).toBeGreaterThan(most * 0.9);
  expect(animals(server)).toBeLessThanOrEqual(Math.ceil(most + WILD_CAP * 121 / 289) + 12); // the last group may go over it
});

it('no lion, hippo or bison is born where people start out, and beyond that there are plenty', () => {
  const at = { x: 24.5, y: 64, z: -7.5 };
  for (const biome of [PLAINS, SAVANNA]) {
    const world = plains(8, biome), server = new GameServer(world, { seed: 77, spawn: at });
    const p = createServerPlayer({ id: 'p', x: 60.5, y: 64, z: 40.5, gameMode: 'creative', send: () => {} });
    server.addPlayer(p);
    server.setDayTime(6000);
    for (const c of world.allChunks()) server.mobs.chunkGenerated(c);
    for (let i = 0; i < 60; i++) { server.mobs.spawner.ticks = 399; server.mobs.spawner.tick(); }
    const wild = [...server.mobs.mobs.values()].filter((m) => risky(m.type)), far = (m: { x: number; z: number }) => Math.hypot(m.x - at.x, m.z - at.z);
    expect(wild.length).toBeGreaterThan(biome === SAVANNA ? 60 : 10);
    expect(Math.min(...wild.map(far))).toBeGreaterThanOrEqual(START_PEACE - 1);
    // Farm animals and the like are there from the start.
    expect([...server.mobs.mobs.values()].some((m) => !risky(m.type) && far(m) < START_PEACE)).toBe(true);
  }
});

it('tigers are born in jungles and cold woods, and come back where there are none left, however many farm animals stand about', () => {
  for (const [name, least] of [['jungle', 10], ['bamboo_jungle', 10], ['sparse_jungle', 5], ['taiga', 1]] as [string, number][]) {
    const world = plains(7, BIOMES.find((b) => b.name === `blockbound:${name}`)!.id), server = new GameServer(world, { seed: 21, spawn: { x: 900, y: 64, z: 900 } });
    const tigers = () => [...server.mobs.mobs.values()].filter((m) => m.type === 'tiger').length;
    for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
    for (const c of world.allChunks()) server.mobs.chunkGenerated(c);
    expect(tigers(), name).toBeGreaterThanOrEqual(least);
    for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
    for (let i = 0; i < 90; i++) server.mobs.spawn('cow', (i % 10) * 8 - 40, 64, Math.floor(i / 10) * 8 - 40);
    const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => {} });
    server.addPlayer(p);
    server.setDayTime(6000);
    for (let i = 0; i < 90; i++) { server.mobs.spawner.ticks = 399; server.mobs.spawner.tick(); }
    expect(tigers(), `${name}, later`).toBeGreaterThan(0);
  }
}, 30_000);

it('in a world of one\'s own there are more, up to about two a chunk on new land, and twice as many where it fills up again', () => {
  const count = (plenty: number): [number, number] => {
    const world = plains(6), server = new GameServer(world, { seed: 5, spawn: { x: 900, y: 64, z: 900 } });
    server.mobs.plenty = plenty;
    for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
    for (const c of world.allChunks()) server.mobs.chunkGenerated(c);
    const fresh = animals(server);
    for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
    server.addPlayer(createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => {} }));
    server.setDayTime(6000);
    for (let i = 0; i < 100; i++) { server.mobs.spawner.ticks = 399; server.mobs.spawner.tick(); }
    return [fresh, animals(server)];
  };
  const one = count(1), two = count(2);
  // (Plains without end, as in superflat, would have four a chunk: more than a thousand in sight, which cost most of the page's time.)
  expect(two[0] / one[0]).toBeGreaterThan(1.15);
  expect(two[0] / 169).toBeLessThan(2.7);
  expect(two[1] / one[1]).toBeGreaterThan(1.6);
}, 30_000);

it('in a crowd they find who is near them just as one by one', () => {
  const server = new GameServer(plains(4), { seed: 3, spawn: { x: 900, y: 64, z: 900 } }), r = new Random(8);
  for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m);
  for (let i = 0; i < 150; i++) server.mobs.spawn('cow', r.next() * 120 - 60, 64, r.next() * 120 - 60);
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'creative', send: () => {} });
  server.addPlayer(p);
  let asked = 0;
  const mobs = server.mobs as unknown as { tickMob(m: Mob, near: number): void }, step = mobs.tickMob.bind(server.mobs);
  mobs.tickMob = (m, near) => {
    if (m.id % 10 === 0) {
      const q = [m.x, m.y, m.z, 10, 3, 10] as const, all = [...server.mobs.mobs.values()].filter((o) => o.alive && Math.abs(o.x - q[0]) <= 10 && Math.abs(o.y - q[1]) <= 3 && Math.abs(o.z - q[2]) <= 10);
      expect([...server.mobs.mobsNear(...q)].map((o) => o.id).sort()).toEqual(all.map((o) => o.id).sort());
      asked++;
    }
    step(m, near);
  };
  for (let i = 0; i < 60; i++) server.tick();
  expect(asked).toBeGreaterThan(100);
});
