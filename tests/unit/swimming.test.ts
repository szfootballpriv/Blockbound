import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { MoveGuard } from '../../src/server/moveGuard';
import { createPhysicsState, poseHeight, tickPhysics, type MoveInput, type PhysicsState } from '../../src/player/physics';
import * as B from '../../src/world/blocks';
import type { World } from '../../src/world/World';
import { flatWorld } from './helpers';

const idle: MoveInput = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false, yaw: 0, pitch: 0, swims: true };
const go: MoveInput = { ...idle, forward: 1, sprint: true, sprintOn: true };
/** A deep pool 90 long; its surface is at the top of y = 79. */
function pool(): World {
  const w = flatWorld(4, 64);
  for (let y = 64; y < 80; y++) for (let z = -48; z <= 48; z++) for (let x = -6; x <= 6; x++) w.setBlock(x, y, z, B.WATER);
  return w;
}
const run = (s: PhysicsState, w: World, i: MoveInput, n: number) => { for (let k = 0; k < n; k++) tickPhysics(s, i, w); return s; };
const pace = (w: World, i: MoveInput, y = 70) => { const s = run(createPhysicsState(0.5, y, 40), w, i, 40), z = s.z; run(s, w, i, 20); return z - s.z; };

describe('swimming', () => {
  it('a sprint under water becomes swimming: flat, 0.6 high, and at the pace of Java', () => {
    const w = pool(), s = run(createPhysicsState(0.5, 70, 40), w, go, 3);
    expect([s.swimming, s.prone, s.crouching]).toEqual([true, true, false]);
    expect(poseHeight(s.crouching, s.prone)).toBe(0.6);
    // 0.0196 a tick, of which nine tenths stay: 3.92 blocks a second; wading it is 1.96.
    expect(pace(w, go)).toBeCloseTo(3.92, 1);
    expect(pace(w, { ...go, sprint: false, sprintOn: false })).toBeCloseTo(1.96, 1);
    // Who has no leave to swim (a bot that did not ask) goes on upright.
    expect(run(createPhysicsState(0.5, 70, 40), w, { ...go, swims: false }, 5).prone).toBe(false);
  });
  it('goes where it looks, up and down, and looking up does not carry out of the water', () => {
    const w = pool(), down = run(createPhysicsState(0.5, 76, 40), w, { ...go, pitch: -1 }, 30);
    expect(down.y).toBeLessThan(70);
    const s = run(createPhysicsState(0.5, 70, 40), w, { ...go, pitch: 0.9 }, 160);
    expect(s.y).toBeGreaterThan(78.4);
    expect(s.y).toBeLessThan(80);
    // Along the surface, looking ahead.
    const t = run(createPhysicsState(0.5, 78.6, 40), w, { ...go, pitch: 0.05 }, 100);
    expect(t.swimming).toBe(true);
    expect(t.y).toBeGreaterThan(78.5);
  });
  it('a sprint ends in shallow water, and when nothing holds it', () => {
    const w = flatWorld(4, 64);
    for (let z = -48; z <= 48; z++) for (let x = -6; x <= 6; x++) w.setBlock(x, 64, z, B.WATER);
    const s = run(createPhysicsState(0.5, 64, 40), w, go, 10);
    expect([s.sprinting, s.swimming, s.prone]).toEqual([false, false, false]);
    const deep = pool(), t = run(createPhysicsState(0.5, 70, 40), deep, go, 10);
    run(t, deep, idle, 3);
    expect([t.swimming, t.prone]).toEqual([false, false]);
  });
  it('sinks slowly when still, and the sneak key goes down', () => {
    const w = pool(), s = run(createPhysicsState(0.5, 72, 0), w, idle, 60), fell = 72 - s.y;
    expect(s.vy).toBeCloseTo(-0.025, 3);
    expect(fell).toBeLessThan(1.5);
    const t = run(createPhysicsState(0.5, 72, 0), w, { ...idle, sneak: true }, 20);
    expect(72 - t.y).toBeGreaterThan(3);
    expect(t.crouching).toBe(true);
  });
  it('jumps off the ground in water no deeper than 0.4, and gets out at a bank by swimming against it', () => {
    const w = flatWorld(4, 64), shallow = B.fluidBlock(B.FLUID_WATER, 5); // a third of a block high
    for (let z = -8; z <= 8; z++) for (let x = -4; x <= 4; x++) w.setBlock(x, 64, z, shallow);
    const s = run(createPhysicsState(0.5, 64, 0), w, idle, 2);
    let top = 0;
    for (let i = 0; i < 12; i++) { tickPhysics(s, { ...idle, jump: i === 0 }, w); top = Math.max(top, s.y); }
    expect(top - 64).toBeGreaterThan(1);
    const bay = pool(), m = createPhysicsState(0.5, 78.5, 32);
    for (let z = 20; z < 30; z++) for (let x = -6; x <= 6; x++) for (let y = 64; y < 80; y++) bay.setBlock(x, y, z, B.STONE);
    run(m, bay, { ...idle, forward: 1, jump: true }, 36);
    expect(m.y).toBeGreaterThanOrEqual(80);
    expect(m.z).toBeLessThan(30);
  });
  it('through a gap one block high it stays flat, and crawls on where there is no water', () => {
    const w = flatWorld(4, 64);
    for (let z = -20; z <= 20; z++) for (let x = -1; x <= 1; x++) for (let y = 64; y <= 67; y++) w.setBlock(x, y, z, x || y > 64 ? B.STONE : z > 0 ? B.WATER : B.AIR);
    for (let y = 64; y <= 67; y++) w.setBlock(0, y, 15, B.WATER);
    for (let y = 65; y <= 67; y++) w.setBlock(0, y, 14, B.WATER);
    const s = createPhysicsState(0.5, 65, 15.4);
    run(s, w, { ...go, pitch: -0.6 }, 30);
    run(s, w, { ...go, pitch: 0 }, 200);
    expect(s.z).toBeLessThan(0);
    expect([s.swimming, s.prone]).toEqual([false, true]);
    // (A crawl goes as fast as sneaking.)
    const z = s.z; run(s, w, { ...go, pitch: 0 }, 20);
    expect(z - s.z).toBeCloseTo(4.317 * 0.3, 0);
  });
  it('the server sees it too: lying, hungry, and the guard has nothing against it', () => {
    const w = pool(), server = new GameServer(w, { seed: 1, spawn: { x: 0.5, y: 70, z: 40 } });
    server.mobs.spawning = false;
    const guard = new MoveGuard(w, () => server.tickCount, () => 0, () => server.tickCount * 50);
    const p = createServerPlayer({ id: 'a', x: 0.5, y: 70, z: 40, gameMode: 'survival', send: (m) => guard.told(p, m as never) });
    server.addPlayer(p); server.guard = guard;
    const s = createPhysicsState(0.5, 70, 40);
    const step = (i: MoveInput) => { tickPhysics(s, i, w); server.handle('a', { t: 'move', x: s.x, y: s.y, z: s.z, yaw: 0, pitch: i.pitch ?? 0, onGround: s.onGround, flying: false, sprinting: s.sprinting, sneaking: s.crouching, ...(s.swimming ? { swimming: true } : {}) } as never); server.tick(); };
    const was = p.stats.exhaustion;
    for (let i = 0; i < 160; i++) step({ ...go, pitch: Math.sin(i / 12) });
    expect(guard.total, guard.why).toBe(0);
    expect([p.swimming, p.prone, p.sneaking]).toEqual([true, true, false]);
    expect(p.stats.exhaustion - was).toBeGreaterThan(0.2);
    for (let i = 0; i < 20; i++) step({ ...idle, jump: true });
    expect([p.swimming, p.prone]).toEqual([false, false]);
    expect(guard.total, guard.why).toBe(0);
    // Twice that is not swimming.
    for (let i = 0; i < 20 && !guard.total; i++) { s.z -= 0.5; server.handle('a', { t: 'move', x: s.x, y: s.y, z: s.z, yaw: 0, pitch: 0, onGround: false, flying: false, sprinting: true, sneaking: false, swimming: true } as never); server.tick(); }
    expect(guard.total).toBeGreaterThan(0);
  });
  it('a block that comes to stand in somebody lays nobody flat, a ceiling does', () => {
    const w = flatWorld(3, 64), server = new GameServer(w, { seed: 1, spawn: { x: 0.5, y: 64, z: 0.5 } });
    server.mobs.spawning = false;
    const p = createServerPlayer({ id: 'a', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: () => undefined });
    p.onGround = true; server.addPlayer(p);
    const s = createPhysicsState(0.5, 64, 0.5);
    const step = () => { tickPhysics(s, { ...go, forward: 0, sprint: false }, w); server.handle('a', { t: 'move', x: 0.5, y: 64, z: 0.5, yaw: 0, pitch: 0, onGround: true, flying: false, sprinting: false, sneaking: s.crouching } as never); server.tick(); };
    w.setBlock(0, 64, 0, B.COBBLESTONE);
    for (let i = 0; i < 3; i++) step();
    expect([p.prone, !!s.prone, p.sneaking]).toEqual([false, false, false]);
    w.setBlock(0, 64, 0, B.AIR); w.setBlock(0, 65, 0, B.COBBLESTONE);
    for (let i = 0; i < 3; i++) step();
    expect([p.prone, s.prone, p.sneaking]).toEqual([true, true, false]);
  });
  it('a sprint goes on along a wall met at a small angle, and ends at a larger one', () => {
    const at = (yaw: number) => { const w = flatWorld(4, 64); for (let z = -40; z < 40; z++) for (let y = 64; y < 67; y++) w.setBlock(1, y, z, B.STONE); return run(createPhysicsState(0.69, 64, 20), w, { ...go, yaw }, 8).sprinting; };
    expect(at(-0.1)).toBe(true);
    expect(at(-0.6)).toBe(false);
  });
});
