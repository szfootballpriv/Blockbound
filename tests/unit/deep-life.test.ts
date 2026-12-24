import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { MOBS } from '../../src/mobs/defs';
import * as B from '../../src/world/blocks';
import { MIN_Y } from '../../src/world/constants';
import { generatedWorld } from './helpers';

/** What lives in the caves below zero: a real world, a player standing deep in it, and what comes up by itself. */
function below(seed: number, difficulty: 'peaceful' | 'normal') {
  const world = generatedWorld(seed, 5);
  // The lowest dry floor of a wide cave near the middle.
  let at: [number, number, number] | null = null;
  for (let y = -50; y < -8 && !at; y++) for (let x = -24; x < 24 && !at; x += 3) for (let z = -24; z < 24 && !at; z += 3) {
    let ok = world.getBlock(x, y - 1, z) !== B.AIR && !B.FLUID_KIND[world.getBlock(x, y - 1, z)];
    for (let k = 0; k < 6 && ok; k++) ok = world.getBlock(x, y + k, z) === B.AIR;
    if (ok) at = [x, y, z];
  }
  const server = new GameServer(world, { seed, spawn: { x: 400, y: 80, z: 400 } });
  server.setDifficulty(difficulty);
  const p = createServerPlayer({ id: 'p', x: at![0] + 0.5, y: at![1], z: at![2] + 0.5, gameMode: 'creative', send: () => {} });
  server.addPlayer(p);
  server.sim.time.day = 6000;
  return { world, server, at: at! };
}

describe('life in the deep', () => {
  it('monsters and bats come up in the dark below zero by day, on a floor, never in light', () => {
    let deep = 0, bats = 0;
    for (const seed of [12345, 7]) {
      const { world, server } = below(seed, 'normal'), seen = new Set<number>();
      for (let i = 0; i < 500; i++) {
        server.tick();
        for (const m of server.mobs.mobs.values()) {
          if (seen.has(m.id)) continue;
          seen.add(m.id);
          expect(m.y, m.type).toBeGreaterThan(MIN_Y);
          if (m.y >= 0) continue;
          const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z);
          if (MOBS[m.type].category === 'monster') { deep++; if (m.type !== 'slime') expect(world.getBlockLight(x, y, z), m.type).toBe(0); }
          if (m.type === 'bat') bats++;
        }
      }
    }
    expect(deep).toBeGreaterThan(10);
    expect(bats).toBeGreaterThan(0);
  }, 60_000);

  it('on Peaceful no monster does', () => {
    const { server } = below(12345, 'peaceful');
    for (let i = 0; i < 600; i++) { server.tick(); for (const m of server.mobs.mobs.values()) expect(MOBS[m.type].category === 'monster', m.type).toBeFalsy(); }
  }, 60_000);
});
