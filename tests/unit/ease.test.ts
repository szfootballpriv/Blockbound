import { expect, it } from 'vitest';
import { Ease } from '../../src/game/ease';
import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import { GameServer } from '../../src/server/GameServer';
import { PLAINS } from '../../src/world/biomes';
import { flatWorld } from './helpers';

const secs = (e: Ease, n: number, ms: number) => { for (let i = 0; i < n * 20; i++) e.took(ms); };

it('long turns ease the far mobs step by step, short ones bring them back, and it does not swing to and fro', () => {
  const e = new Ease();
  secs(e, 30, 5); expect(e.level).toBe(0);
  secs(e, 1, 30); secs(e, 5, 2); expect(e.level).toBe(0); // one bad second is nothing
  secs(e, 2, 7); expect(e.level).toBe(1);
  secs(e, 60, 4.5); expect(e.level).toBe(1); // what easing brings it to is not yet good enough to go back
  secs(e, 30, 20); expect(e.level).toBe(3);
  secs(e, 40, 1); expect(e.level).toBe(0);
  // One long halt in a second (land made, a world saved) does not count for more than a turn.
  for (let i = 0; i < 10; i++) { e.took(900); for (let k = 0; k < 19; k++) e.took(3); }
  expect(e.level).toBe(0);
});

it('good land everywhere does not fill up without end, on whatever way it is come upon', () => {
  const chunks = [...flatWorld(9, 64).allChunks()];
  for (const c of chunks) c.biomes.fill(PLAINS);
  const density = (order: Chunk[], plenty: number) => {
    const world = new World(), server = new GameServer(world, { seed: 5, spawn: { x: 9000, y: 64, z: 9000 } });
    server.mobs.plenty = plenty;
    for (const c of order) { world.addChunk(c); server.mobs.chunkGenerated(c); }
    return server.mobs.mobs.size / order.length;
  };
  const near = [...chunks].sort((a, b) => a.cx ** 2 + a.cz ** 2 - b.cx ** 2 - b.cz ** 2);
  for (const order of [near, chunks]) {
    const own = density(order, 2), online = density(order, 1);
    expect(own).toBeGreaterThan(1.7); expect(own).toBeLessThan(2.7);
    expect(online).toBeGreaterThan(1.3); expect(online).toBeLessThan(own);
  }
});
