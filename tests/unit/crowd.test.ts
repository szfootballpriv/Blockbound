import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { MOBS, MOB_TYPES, hasYoung, type MobType } from '../../src/mobs/defs';
import { decodeChunk, encodeChunk } from '../../src/save/chunkCodec';
import { flatWorld } from './helpers';

/** Stage 5 G: every kind of mob in one world, for a while, through saving and reloading, and in crowds. */
const R = 4;
function setup(day: number, seed = 11) {
  const world = flatWorld(R, 64);
  // A pond for whatever swims.
  for (let x = 20; x < 34; x++) for (let z = 20; z < 34; z++) for (let y = 60; y < 64; y++) world.setBlock(x, y, z, B.WATER);
  const server = new GameServer(world, { seed, spawn: { x: 0, y: 64, z: 0 }, difficulty: 'hard' });
  server.mobs.spawning = false;
  server.setDayTime(day);
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: () => {} });
  p.onGround = true;
  server.addPlayer(p);
  const mobs = () => [...server.mobs.mobs.values()];
  const spawnAt = (type: MobType, i: number) => (MOBS[type].swimmer ? server.mobs.spawn(type, 22.5 + (i * 3) % 10, 61, 22.5 + (i * 7) % 10) : server.mobs.spawn(type, -40.5 + (i % 9) * 9, 64, -40.5 + (Math.floor(i / 9) % 9) * 9));
  return { world, server, p, mobs, spawnAt };
}
const sane = (s: ReturnType<typeof setup>, tick: number) => {
  for (const m of s.mobs()) {
    for (const v of [m.x, m.y, m.z, m.vx, m.vy, m.vz, m.yaw, m.headYaw, m.pitch, m.health]) if (!Number.isFinite(v)) throw new Error(`${m.type} has a number that is none at tick ${tick}`);
    if (MOBS[m.type].ghostly) continue; // (vexes go through walls and floors: that is what they are)
    const floor = B.COLLISION[s.world.getBlockOr(Math.floor(m.x), Math.floor(m.y + 0.01), Math.floor(m.z), 0) * 6 + 4];
    if (m.y < 59.9 || floor === 1) throw new Error(`${m.type} sank into the ground at tick ${tick} (${m.x}, ${m.y}, ${m.z})`);
  }
};

describe('every mob together', () => {
  for (const [name, day] of [['by day', 1000], ['by night', 14000]] as const) {
    it(`grown and young, they live ${name} without errors, and none sinks or flies off`, () => {
      const s = setup(day);
      MOB_TYPES.forEach((type, i) => {
        s.spawnAt(type, i);
        if (hasYoung(type)) s.spawnAt(type, i + 5).setGrowAge(-24000);
      });
      expect(new Set(s.mobs().map((m) => m.type)).size).toBe(MOB_TYPES.length);
      for (let t = 0; t < 500; t++) {
        s.p.stats.health = 20;
        s.server.tick();
        if (t % 5 === 0) sane(s, t);
      }
      expect(s.mobs().length).toBeGreaterThan(20);
    }, 20_000);
  }

  it('each comes back once, as it was, however often its chunk goes and returns', () => {
    const s = setup(6000);
    MOB_TYPES.forEach((type, i) => {
      const m = s.spawnAt(type, i);
      m.noAi = true; m.persistent = true;
      m.health = Math.max(1, m.maxHealth - 1);
      m.customName = `n${i}`;
      if (hasYoung(type)) m.setGrowAge(i % 2 ? -6000 : 3000);
    });
    const look = () => s.mobs().map((m) => [m.customName, m.type, m.x.toFixed(2), m.y.toFixed(2), m.z.toFixed(2), m.health, m.baby, m.growAge, m.variant ?? '', m.colour].join(' ')).sort();
    const before = look();
    expect(before.length).toBe(MOB_TYPES.length);
    for (let round = 0; round < 3; round++) {
      const saved: unknown[] = [];
      s.server.prepareSave();
      for (let cx = -R; cx <= R; cx++) for (let cz = -R; cz <= R; cz++) {
        saved.push(JSON.parse(JSON.stringify(encodeChunk(s.world.getChunk(cx, cz)!))));
        s.world.removeChunk(cx, cz);
      }
      expect(s.mobs().length).toBe(0);
      for (const c of saved) s.world.addChunk(decodeChunk(c as never));
      expect(look()).toEqual(before);
    }
  });
});

describe('crowds', () => {
  it('150 mobs near a player fit a server tick many times over', () => {
    const s = setup(14000);
    const mix: MobType[] = ['zombie', 'skeleton', 'spider', 'zombie_villager', 'cow', 'sheep', 'pig', 'chicken', 'wolf', 'villager'];
    for (let i = 0; i < 150; i++) s.server.mobs.spawn(mix[i % mix.length], -30.5 + (i % 15) * 4, 64, -30.5 + Math.floor(i / 15) * 6).persistent = true;
    const times: number[] = [];
    for (let t = 0; t < 300; t++) {
      s.p.stats.health = 20;
      const t0 = performance.now();
      s.server.tick();
      if (t >= 60) times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(25); // of the 50 ms a tick has; about 2 on a quiet machine
  });
});
