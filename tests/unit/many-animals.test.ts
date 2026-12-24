import { expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { CREATURE_CAP, START_PEACE, risky } from '../../src/server/mobs/spawner';
import { PLAINS, SAVANNA } from '../../src/world/biomes';
import { flatWorld } from './helpers';

/** Animals are far more common than in vanilla, on new land and on land known for long. */

const plains = (radius: number, biome = PLAINS) => { const w = flatWorld(radius, 64); for (const c of w.allChunks()) c.biomes.fill(biome); return w; };
const animals = (s: GameServer) => [...s.mobs.mobs.values()].filter((m) => m.def.category === 'creature').length;

it('new land comes with about three times the animals of vanilla', () => {
  const world = plains(10), server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } }), before = server.mobs.mobs.size;
  let chunks = 0, some = 0;
  for (const c of world.allChunks()) { chunks++; if (server.mobs.chunkGenerated(c) > 0) some++; }
  expect(chunks).toBe(441);
  // Vanilla: a group for one chunk in ten, 0.44 animals a chunk on plains.
  expect(some / chunks).toBeGreaterThan(0.19);
  expect((server.mobs.mobs.size - before) / chunks).toBeGreaterThan(1.05);
  expect((server.mobs.mobs.size - before) / chunks).toBeLessThan(1.8);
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
  expect(animals(server)).toBeLessThanOrEqual(Math.ceil(most) + 12); // the last group may go over it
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
