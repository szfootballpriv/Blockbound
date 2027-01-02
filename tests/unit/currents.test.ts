import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { FLUID_KIND, FLUID_LAVA, FLUID_LEVEL, FLUID_WATER, blockByName } from '../../src/world/blocks';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { MoveGuard } from '../../src/server/moveGuard';
import { WorldSim } from '../../src/server/WorldSim';
import { findPath } from '../../src/server/mobs/pathfinding';
import { flowAt } from '../../src/world/fluids';
import { createPhysicsState, tickPhysics, type MoveInput } from '../../src/player/physics';
import type { World } from '../../src/world/World';
import { flatWorld } from './helpers';

const id = (n: string) => blockByName(`blockbound:${n}`)!.id;
const idle: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0 };
/** Let something flow until it has come to rest. */
const settle = (w: World, pour: () => void) => { const sim = new WorldSim(w, () => [], undefined, 7); pour(); for (let n = 0; n < 2000 && w.ticks.size > 0; n++) sim.tick(); };
const level = (w: World, x: number, y: number, z: number) => { const b = w.getBlock(x, y, z); return FLUID_KIND[b] ? FLUID_LEVEL[b] : -1; };
/** A channel one wide along x, from a source at its western end, which runs 7 blocks. */
function stream(kind = B.WATER): World {
  const w = flatWorld(2, 64);
  for (let x = -1; x <= 9; x++) for (const z of [-1, 1]) for (const y of [64, 65]) w.setBlock(x, y, z, B.STONE);
  for (const y of [64, 65]) { w.setBlock(-1, y, 0, B.STONE); w.setBlock(9, y, 0, B.STONE); }
  settle(w, () => w.setBlock(0, 64, 0, kind));
  return w;
}
function serve(w: World) {
  const server = new GameServer(w, { seed: 5, difficulty: 'normal' });
  server.mobs.spawning = false;
  const p = createServerPlayer({ id: 'a', x: 0.5, y: 80, z: 12.5, gameMode: 'spectator', send: () => {} });
  server.addPlayer(p);
  return { server, p };
}

describe('what holds water back', () => {
  const dammed = (name: string) => {
    const w = flatWorld(2, 64);
    for (let x = -1; x <= 6; x++) for (const z of [-1, 1]) for (const y of [64, 65]) w.setBlock(x, y, z, B.STONE);
    for (const y of [64, 65]) w.setBlock(-1, y, 0, B.STONE);
    w.setBlock(2, 64, 0, id(name)); w.setBlock(2, 65, 0, B.STONE);
    settle(w, () => w.setBlock(0, 64, 0, B.WATER));
    return { stays: w.getBlock(2, 64, 0) === id(name), behind: level(w, 3, 64, 0) };
  };
  it('signs on the ground, on a wall and hanging, banners, plates, rails and open gates do, and stay', () => {
    for (const n of ['oak_sign', 'oak_wall_sign_north', 'cherry_hanging_sign', 'white_banner', 'stone_pressure_plate', 'rail', 'powered_rail', 'oak_fence_gate_west_open', 'ladder']) expect(dammed(n), n).toEqual({ stays: true, behind: -1 });
  });
  it('grass, torches, buttons, dust, carpets and repeaters do not, and go', () => {
    for (const n of ['short_grass', 'torch', 'oak_button', 'redstone_wire', 'white_carpet', 'repeater', 'flower_pot', 'cobweb']) expect(dammed(n), n).toEqual({ stays: false, behind: 3 });
  });
  it('whatever water takes along lies there to be picked up, a flower pot too', () => {
    const w = flatWorld(2, 64), { server } = serve(w);
    for (const [x, n] of [[3, 'white_carpet'], [6, 'flower_pot'], [-3, 'repeater']] as const) w.setBlock(x, 64, 0, id(n));
    w.setBlock(0, 64, 0, B.WATER);
    for (let i = 0; i < 120; i++) server.tick();
    const got = [...server.entities.all()].map((e) => (e as unknown as { stack?: { item: string } }).stack?.item);
    for (const n of ['white_carpet', 'flower_pot', 'repeater']) expect(got, n).toContain(`blockbound:${n}`);
  });
  it('a wall sign over a hole keeps a farm dry under a lake', () => {
    const w = flatWorld(2, 64);
    for (let y = 60; y < 64; y++) w.setBlock(0, y, 0, B.AIR);
    w.setBlock(0, 63, 0, id('oak_wall_sign_west'));
    settle(w, () => { for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) w.setBlock(x, 64, z, B.WATER); });
    expect(w.getBlock(0, 62, 0)).toBe(B.AIR);
    expect(w.getBlock(0, 63, 0)).toBe(id('oak_wall_sign_west'));
  });
});

describe('currents', () => {
  it('run from high to low, over an edge, and not at all in a lake', () => {
    const w = stream();
    expect(flowAt(w, 3, 64, 0)).toEqual([1, 0, 0]);
    expect(flowAt(w, 0, 64, 0)).toEqual([1, 0, 0]);
    const lake = flatWorld(2, 64, undefined, 67);
    expect(flowAt(lake, 3, 66, 0)).toEqual([0, 0, 0]);
    expect(flowAt(w, 3, 70, 0)).toEqual([0, 0, 0]);
  });
  it('carry animals and monsters to the end of a channel, and leave fish, and whoever stands dry', () => {
    for (const type of ['zombie', 'cow', 'chicken', 'skeleton'] as const) {
      const w = stream(), { server } = serve(w), m = server.mobs.spawn(type, 1.5, 64, 0.5);
      m.noAi = true;
      for (let i = 0; i < 160; i++) server.tick();

      expect(m.x, type).toBeGreaterThan(6.5);
    }
    const w = stream(), { server } = serve(w), dry = server.mobs.spawn('cow', 4.5, 66, 1.5), fish = server.mobs.spawn('axolotl', 3.5, 64, 0.5);
    dry.noAi = fish.noAi = true;
    for (let i = 0; i < 60; i++) server.tick();
    expect(dry.x).toBe(4.5);
    expect(fish.x).toBe(3.5);
  });
  it('carry a zombie that wants to go elsewhere faster than it can walk against them', () => {
    const w = stream(), { server } = serve(w), m = server.mobs.spawn('zombie', 1.5, 64, 0.5);
    for (let i = 0; i < 400; i++) server.tick();
    expect(m.x).toBeGreaterThan(4);
  });
  it('carry players as well, but not those who fly; and walking against it is hard but can be done', () => {
    const w = stream();
    const go = (over: Partial<MoveInput>, x: number, flying = false) => { const b = createPhysicsState(x, 64, 0.5); b.flying = flying; for (let i = 0; i < 60; i++) { if (flying) b.flying = true; tickPhysics(b, { ...idle, ...over }, w); } return b; };
    expect(go({}, 1.5).x).toBeGreaterThan(3.5);
    expect(go({}, 1.5, true).x).toBe(1.5);
    // (Yaw a quarter turn to the left looks west.)
    expect(go({ forward: 1, yaw: Math.PI / 2 }, 6).x).toBeLessThan(6);
    const calm = flatWorld(2, 64, undefined, 67), b = createPhysicsState(0.5, 64, 0.5);
    for (let i = 0; i < 40; i++) tickPhysics(b, idle, calm);
    expect([b.x, b.z]).toEqual([0.5, 0.5]);
  });
  it('lava carries too, far more slowly', () => {
    const w = stream(B.LAVA), b = createPhysicsState(1.5, 64, 0.5);
    for (let i = 0; i < 60; i++) tickPhysics(b, idle, w);
    expect(b.inLava).toBe(true);
    expect(b.x).toBeGreaterThan(1.55); expect(b.x).toBeLessThan(2.3);
    expect(FLUID_KIND[w.getBlock(1, 64, 0)]).toBe(FLUID_LAVA);
  });
  it('falling along a wall pulls down', () => {
    const w = flatWorld(2, 64);
    for (let y = 64; y < 74; y++) w.setBlock(1, y, 0, B.STONE);
    settle(w, () => w.setBlock(0, 73, 0, B.WATER));
    const [, y] = flowAt(w, 0, 68, 0);
    expect(FLUID_KIND[w.getBlock(0, 68, 0)]).toBe(FLUID_WATER);
    expect(y).toBeLessThan(-0.9);
  });
  it('the movement guard takes what a current does for what it is, and nothing more', () => {
    for (const walk of [0, 1]) {
      const w = stream(), { server } = serve(w), guard = new MoveGuard(w, () => server.tickCount, () => 0, () => server.tickCount * 50);
      const p = createServerPlayer({ id: 'b', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: (m) => guard.told(p, m as never) });
      server.addPlayer(p);
      server.guard = guard;
      const b = createPhysicsState(0.5, 64, 0.5);
      for (let i = 0; i < 100; i++) {
        tickPhysics(b, { ...idle, forward: walk, yaw: -Math.PI / 2, jump: walk === 1 && i % 9 < 3 }, w);
        server.handle('b', { t: 'move', x: b.x, y: b.y, z: b.z, yaw: 0, pitch: 0, onGround: b.onGround, flying: false, sprinting: false, sneaking: false } as never);
        server.tick();
      }
      expect(guard.total, guard.why).toBe(0);
      expect(b.x).toBeGreaterThan(5);
      // Twice as fast as that is not the water.
      for (let i = 0; i < 20 && !guard.total; i++) { b.x -= 0.3; server.handle('b', { t: 'move', x: b.x, y: b.y, z: b.z, yaw: 0, pitch: 0, onGround: b.onGround, flying: false, sprinting: false, sneaking: false } as never); server.tick(); }
      expect(guard.total).toBeGreaterThan(0);
    }
  });
});

describe('trapdoors under the feet of mobs', () => {
  const mob = { x: -4.5, y: 64, z: 0.5, width: 0.6, height: 1.95 };
  /** A trench three wide and five deep right across the way, with or without trapdoors over it. */
  const trench = (lid: string | null) => {
    const w = flatWorld(2, 64);
    for (let x = 0; x < 3; x++) for (let z = -20; z <= 20; z++) for (let y = 58; y < 64; y++) w.setBlock(x, y, z, y === 63 && lid ? id(lid) : B.AIR);
    return w;
  };
  it('open ones over a hole are firm ground to them, as in Java, and they fall in', () => {
    expect(findPath(trench(null), mob, 6, 64, 0)?.reached).not.toBe(true);
    for (const lid of ['oak_trapdoor_top_west_open', 'oak_trapdoor_top_west', 'oak_trapdoor_bottom_west_open']) expect(findPath(trench(lid), mob, 6, 64, 0)?.reached, lid).toBe(true);
    const w = trench('oak_trapdoor_top_west_open'), { server, p } = serve(w), m = server.mobs.spawn('zombie', -3.5, 64, 0.5);
    p.gameMode = 'survival'; server.teleport(p, 7.5, 64, 0.5);
    let low = 64;
    for (let i = 0; i < 300 && low > 60; i++) { p.stats.health = 20; server.tick(); low = Math.min(low, m.y); }
    expect(low).toBeLessThan(60);
  });
  it('one that lies on the floor is walked over', () => {
    const w = flatWorld(2, 64);
    for (let z = -20; z <= 20; z++) w.setBlock(1, 64, z, id('oak_trapdoor'));
    expect(findPath(w, mob, 6, 64, 0)?.reached).toBe(true);
  });
});
