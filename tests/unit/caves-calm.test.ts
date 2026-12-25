import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { CAVE_SHARE, MONSTER_CAP } from '../../src/server/mobs/spawner';
import { MOBS } from '../../src/mobs/defs';
import * as B from '../../src/world/blocks';
import { Chunk } from '../../src/world/Chunk';
import { MIN_Y, SECTIONS_PER_CHUNK, sectionIndex } from '../../src/world/constants';
import { computeChunkLight } from '../../src/world/light';
import { World } from '../../src/world/World';
import { field } from './fighters';

/** One dark hall under everything, five blocks high. */
function hall(R: number): World {
  const w = new World();
  for (let cz = -R; cz <= R; cz++) for (let cx = -R; cx <= R; cx++) {
    const s: (Uint16Array | null)[] = Array(SECTIONS_PER_CHUNK).fill(null);
    for (let y = 0; y < 80; y++) {
      if (y >= 20 && y < 25) continue;
      const c = s[Math.floor((y - MIN_Y) / 16)] ??= new Uint16Array(4096);
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) c[sectionIndex(x, (y - MIN_Y) & 15, z)] = B.STONE;
    }
    w.addChunk(new Chunk(cx, cz, s, undefined, computeChunkLight(s, true), true));
  }
  return w;
}

describe('caves (as players asked: fewer at once)', () => {
  it('no gangs come up in them, and they are not filled to the brim', () => {
    const R = 5, server = new GameServer(hall(R), { seed: 3, spawn: { x: 900, y: 80, z: 900 }, difficulty: 'normal' });
    const p = createServerPlayer({ id: 'a', x: 0.5, y: 20, z: 0.5, gameMode: 'creative', send: () => undefined });
    server.addPlayer(p);
    const births: [number, number, number][] = [];
    const spawn = server.mobs.spawnFinalized.bind(server.mobs);
    server.mobs.spawnFinalized = ((...a: Parameters<typeof spawn>) => {
      const m = spawn(...a);
      if (m.def.category === 'monster' && a[5] === 'natural') {
        const about = [...server.mobs.mobs.values()].filter((o) => o !== m && !o.dead && o.def.category === 'monster');
        const within = (r: number) => about.filter((o) => Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z) < r).length;
        births.push([within(16), within(32), about.length]);
      }
      return m;
    }) as typeof spawn;
    for (let i = 0; i < 600; i++) { p.x = 0.5; p.y = 20; p.z = 0.5; server.tick(); }
    expect(births.length).toBeGreaterThan(8);
    expect(Math.max(...births.map((b) => b[0]))).toBeLessThan(2);
    expect(Math.max(...births.map((b) => b[1]))).toBeLessThan(4);
    const chunks = (R * 2 + 1) ** 2;
    expect(Math.max(...births.map((b) => b[2]))).toBeLessThanOrEqual(Math.ceil(MONSTER_CAP * CAVE_SHARE * chunks / 289));
  }, 20000);

  it('a skeleton has fifteen health, shoots every three seconds or so and takes a third less', () => {
    expect([MOBS.skeleton.maxHealth, MOBS.stray.maxHealth]).toEqual([15, 15]);
    const f = field(), m = f.server.mobs.spawnFinalized('skeleton', 8.5, 64, 0.5, 0, 'command'), shots: number[] = [], seen = new Set<unknown>(), hits: number[] = [];
    f.server.setGameMode(f.b.p, 'creative');
    f.server.sim.time.day = 18000;
    for (let i = 0; i < 400; i++) {
      f.a.p.stats.health = 20;
      f.run(1);
      m.health = 15;
      for (const a of f.server.entities.arrows.values()) if (!seen.has(a.id)) { seen.add(a.id); shots.push(i); hits.push(a.damage); }
    }
    expect(shots.length).toBeGreaterThan(3);
    expect(Math.min(...shots.slice(1).map((v, i) => v - shots[i]))).toBeGreaterThanOrEqual(60);
    expect(Math.max(...hits)).toBeLessThan(2 * 0.65 + 0.9);
  });
});
