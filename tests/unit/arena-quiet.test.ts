import { expect, it } from 'vitest';
import { GameServer } from '../../src/server/GameServer';
import { ARENAS } from '../../src/pvp/arena';
import { World } from '../../src/world/World';
import { ARENA, OVERWORLD } from '../../src/world/dimensions';
import { Chunk } from '../../src/world/Chunk';
import { ArenaGenerator } from '../../src/world/gen/ArenaGenerator';

/** New land brings its animals along; the land of an arena is for the fighters alone. */
it('no animal ever stands in an arena, however much of it is made', () => {
  const land = (seed: number) => { const gen = new ArenaGenerator(seed), out = []; for (let cx = -4; cx <= 4; cx++) for (let cz = -4; cz <= 4; cz++) out.push(gen.generate(cx, cz)); return out; };
  const born = (dimension: typeof ARENA, made: ReturnType<typeof land>) => {
    const server = new GameServer(new World(dimension), { seed: 4, spawn: { x: 1000, y: 64, z: 1000 } });
    for (const g of made) {
      const c = new Chunk(g.cx, g.cz, g.sections.map((s) => s && s.slice()), g.biomes);
      server.world.addChunk(c);
      server.entities.chunkLoaded(c);
    }
    return server.mobs.count;
  };
  let elsewhere = 0;
  for (const [i, id] of ARENAS.entries()) {
    const made = land(i);
    expect(born(ARENA, made), id).toBe(0);
    elsewhere += born(OVERWORLD, made); // the very same ground anywhere else does have them
  }
  expect(elsewhere).toBeGreaterThan(5);
}, 30_000);
