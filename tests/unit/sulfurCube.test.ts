import { describe, expect, it } from 'vitest';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import * as B from '../../src/world/blocks';
import { getItem } from '../../src/inventory/items';
import { ARCHETYPES, ARCHETYPE_NAMES, SWALLOWABLE, archetypeOf } from '../../src/mobs/sulfurCube';
import type { MobType } from '../../src/mobs/defs';
import type { Mob } from '../../src/server/mobs/Mob';
import type { ServerMessage } from '../../src/game/protocol';
import { flatWorld } from './helpers';

function setup(water = false) {
  const world = flatWorld(4, water ? 40 : 60, undefined, water ? 63 : undefined);
  const server = new GameServer(world, { seed: 5, spawn: { x: 40, y: 64, z: 40 }, difficulty: 'normal' });
  server.setDayTime(18000);
  server.mobs.spawning = false;
  const got: ServerMessage[] = [];
  const p = createServerPlayer({ id: 'p', x: 0.5, y: 60, z: 2.5, gameMode: 'survival', send: (m) => { got.push(m); } });
  server.addPlayer(p);
  const run = (n: number, until?: () => boolean) => { for (let i = 0; i < n; i++) { server.tick(); if (until?.()) return i; } return n; };
  const hold = (item: string | null, count = 1) => { p.inventory.slots[0] = item ? { item: `blockbound:${item}`, count } : null; p.inventory.selected = 0; };
  const mob = (t: MobType = 'sulfur_cube', x = 0.5, y = 60, z = 0.5) => server.mobs.spawn(t, x, y, z);
  const use = (m: Mob, item: string | null, count = 1) => { hold(item, count); server.handle('p', { t: 'interact', id: m.id }); server.tick(); };
  const full = (block: string, x = 0.5, y = 60, z = 0.5) => { const m = mob('sulfur_cube', x, y, z); m.carried = `blockbound:${block}`; return m; };
  const heard = (n: string) => got.some((m) => m.t === 'sound' && m.name === n);
  const cubes = () => [...server.mobs.mobs.values()].filter((m) => m.type === 'sulfur_cube' && m.alive);
  const items = () => [...server.entities.items.values()].map((e) => e.stack.item.slice(11));
  const strike = (m: Mob) => { server.mobs.hurt(m, 5, { cause: 'player', player: { id: 'p', x: m.x, z: m.z + 2 } }); };
  /** How far one blow sends it, and how high. */
  const flight = (block: string) => { const m = full(block); run(5); const z = m.z, y = m.y; strike(m); let top = 0; run(100, () => { top = Math.max(top, m.y - y); return false; }); const far = z - m.z; server.mobs.remove(m); return { far, top }; };
  return { world, server, p, got, run, hold, mob, use, full, heard, cubes, items, strike, flight };
}

describe('sulfur cubes', () => {
  it('know every kind of block the game lets them swallow', () => {
    expect(new Set(SWALLOWABLE).size).toBe(SWALLOWABLE.length);
    expect(SWALLOWABLE.length).toBe(346);
    expect(['oak_planks', 'stone', 'white_wool', 'tnt', 'magma_block', 'blue_ice', 'honeycomb_block', 'soul_sand', 'iron_block', 'dirt', 'packed_ice', 'mycelium', 'melon'].map((b) => archetypeOf(`blockbound:${b}`)))
      .toEqual(['bouncy', 'slow_bouncy', 'light', 'explosive', 'hot', 'cold', 'sticky', 'high_resistance', 'slow_flat', 'regular', 'fast_sliding', 'slow_sliding', 'fast_flat']);
    expect(archetypeOf('blockbound:oak_sapling')).toBeNull();
    for (const n of ARCHETYPE_NAMES) expect(ARCHETYPES[n].bounce).toBeGreaterThanOrEqual(0);
    // Most of them are in the game by now.
    expect(SWALLOWABLE.filter((b) => getItem(b)).length).toBeGreaterThan(200);
  });
  it('hop about, hurt nobody, stay on Peaceful, and do not keep anyone from sleeping', () => {
    const s = setup(), m = s.mob();
    s.p.x = 6; let moved = 0;
    s.run(300, () => { moved = Math.max(moved, Math.hypot(m.x - 0.5, m.z - 0.5)); return false; });
    expect(moved).toBeGreaterThan(1.5);
    m.x = s.p.x; m.z = s.p.z; m.y = 60;
    s.run(60);
    expect(s.p.stats.health).toBe(20);
    s.server.setDifficulty('peaceful'); s.run(5);
    expect(m.alive).toBe(true);
    expect([m.maxHealth, m.width]).toEqual([8, 0.98]);
  });
  it('come to a slimeball; small ones grow on it', () => {
    const s = setup(), m = s.mob('sulfur_cube', 0.5, 60, -5.5);
    s.hold('slime_ball', 5);
    s.run(400, () => Math.hypot(m.x - s.p.x, m.z - s.p.z) < 2.3);
    expect(Math.hypot(m.x - s.p.x, m.z - s.p.z)).toBeLessThan(2.6);
    const b = s.mob(); b.setGrowAge(-24000); b.noAi = true;
    expect([b.maxHealth, b.health, b.baby]).toEqual([4, 4, true]);
    s.use(b, 'oak_planks');
    expect(b.carried).toBeNull(); // too small for a block
    s.use(b, 'slime_ball', 3);
    expect(b.growAge).toBeGreaterThan(-24000 + 1100);
    expect(s.p.inventory.slots[0]!.count).toBe(2);
    b.setGrowAge(-2); b.noAi = false; s.run(5);
    expect([b.baby, b.maxHealth, b.health]).toEqual([false, 8, 8]);
  });
  it('swallow a block from a hand or off the ground, stand still with it, and give it back to shears', () => {
    const s = setup(), m = s.mob();
    s.use(m, 'oak_planks', 3);
    expect([m.carried, s.p.inventory.slots[0]!.count]).toEqual(['blockbound:oak_planks', 2]);
    expect(s.heard('entity.sulfur_cube.absorb')).toBe(true);
    s.use(m, 'stone', 2); // one at a time
    expect([m.carried, s.p.inventory.slots[0]!.count]).toEqual(['blockbound:oak_planks', 2]);
    s.p.x = 20; s.run(20); const at = [m.x, m.z]; s.run(200);
    expect([m.x, m.z]).toEqual(at);
    s.p.x = 0.5; s.use(m, 'shears');
    expect(m.carried).toBeNull();
    expect(s.items()).toEqual(['oak_planks']);
    expect(s.p.inventory.slots[0]!.damage).toBe(1);
    // It takes it up again by itself once it lies there a while.
    s.p.x = 20;
    s.run(400, () => { const e = [...s.server.entities.items.values()][0]; if (e) { m.x = e.x; m.z = e.z; } return m.carried !== null; });
    expect(m.carried).toBe('blockbound:oak_planks');
    expect(s.items()).toEqual([]);
  });
  it('full, feel no blow, arrow or fall, but fly from it as their block lets them', () => {
    const s = setup(), m = s.full('oak_planks');
    s.run(3); s.strike(m); s.run(1);
    expect(m.health).toBe(8);
    expect(s.heard('entity.sulfur_cube.bouncy.hit')).toBe(true);
    s.server.mobs.remove(m);
    s.server.mobs.hurt(s.full('stone', 6), 3, { cause: 'fall' });
    const far = Object.fromEntries(['oak_planks', 'stone', 'iron_block', 'melon', 'white_wool', 'honeycomb_block', 'soul_sand', 'packed_ice'].map((b) => [b, s.flight(b)]));
    // Melons go furthest, honeycomb sticks, wood jumps highest of the solid ones, soul sand hardly budges.
    expect(far.melon.far).toBeGreaterThan(far.iron_block.far * 2);
    expect(far.oak_planks.far).toBeGreaterThan(far.stone.far);
    expect(far.oak_planks.top).toBeGreaterThan(far.melon.top);
    expect(far.soul_sand.far).toBeLessThan(2);
    expect(far.packed_ice.far).toBeGreaterThan(far.soul_sand.far * 2);
    expect(far.honeycomb_block.far).toBeLessThan(far.oak_planks.far * 0.6);
  });
  it('bounce off the ground and off walls', () => {
    const s = setup(), m = s.full('oak_planks', 0.5, 66);
    s.p.x = 20;
    let low = false, back = 0;
    s.run(200, () => { if (m.y < 60.05) low = true; if (low) back = Math.max(back, m.y - 60); return false; });
    expect(back).toBeGreaterThan(3.2); // nine tenths of its speed: some four fifths of its height
    expect(back).toBeLessThan(6);
    expect(m.health).toBe(8);
    for (let y = 60; y < 64; y++) for (let x = -3; x < 4; x++) s.world.setBlock(x, y, -5, B.STONE);
    const w = s.full('melon', 0.5, 60, 0.5);
    s.p.x = 8; s.strike(w); s.run(60);
    expect(w.z).toBeGreaterThan(0.5);
    expect(s.heard('entity.sulfur_cube.bounce')).toBe(true);
  });
  it('are pushed about by whoever walks into them', () => {
    const s = setup(), m = s.full('melon'), h = s.full('soul_sand', 10.5);
    for (let i = 0; i < 12; i++) { s.p.x = m.x; s.p.z = m.z + 0.7; s.server.tick(); }
    s.p.x = 30; s.run(40);
    expect(m.z).toBeLessThan(-1.5);
    for (let i = 0; i < 12; i++) { s.p.x = h.x; s.p.z = h.z + 0.7; s.server.tick(); }
    expect(h.z).toBeGreaterThan(m.z);
    expect(s.heard('entity.sulfur_cube.fast_flat.push')).toBe(true);
  });
  it('float or sink', () => {
    const s = setup(true), wood = s.full('oak_planks', 0.5, 50), stone = s.full('stone', 5.5, 50);
    s.p.y = 70; s.p.flying = true;
    s.run(420);
    expect(wood.y).toBeGreaterThan(61.5);
    expect(stone.y).toBeLessThan(41);
  });
  it('burn whoever touches them, and freeze water', () => {
    const s = setup(), hot = s.full('magma_block'), pig = s.mob('pig', 1.2);
    s.p.z = 1.1;
    s.run(12);
    expect(s.p.stats.health).toBeLessThan(20);
    expect(pig.health).toBeLessThan(pig.maxHealth);
    expect(hot.health).toBe(8);
    for (let x = 8; x < 15; x++) for (let z = -3; z < 4; z++) s.world.setBlock(x, 59, z, B.WATER);
    s.world.setBlock(11, 59, 0, B.STONE);
    s.full('blue_ice', 11.5); s.run(6);
    expect(s.world.getBlock(12, 59, 0)).toBe(B.FROSTED_ICE[0]);
    expect(s.world.getBlock(11, 59, 2)).toBe(B.FROSTED_ICE[0]);
  });
  it('full of TNT go off six seconds after they are lit', () => {
    const s = setup(), m = s.full('tnt');
    s.strike(m); s.run(150);
    expect(m.alive).toBe(true);
    m.vx = m.vz = 0; s.p.x = m.x; s.p.y = m.y; s.p.z = m.z + 1.5;
    s.use(m, 'flint_and_steel');
    expect(m.cubeFuse).toBeGreaterThan(110);
    expect(s.p.inventory.slots[0]!.damage).toBe(1);
    s.p.x = 40;
    const at = [Math.floor(m.x), Math.floor(m.z)];
    const n = s.run(200, () => !s.cubes().length);
    expect(n).toBeGreaterThan(110); expect(n).toBeLessThan(125);
    expect(s.world.getBlock(at[0], 59, at[1])).toBe(B.AIR);
  });
  it('fall into two small ones when killed empty; lava ends a full one, and a blast ends them whole', () => {
    const s = setup(), m = s.mob();
    s.p.x = 20;
    s.server.mobs.hurt(m, 50, { cause: 'player', player: { id: 'p', x: 0, z: 5 } });
    s.run(30);
    expect(s.cubes().map((c) => c.baby)).toEqual([true, true]);
    for (const c of s.cubes()) s.server.mobs.hurt(c, 50, { cause: 'player', player: { id: 'p', x: 0, z: 5 } });
    s.run(30);
    expect(s.cubes()).toEqual([]);
    s.server.mobs.hurt(s.full('stone'), 50, { cause: 'lava' });
    s.run(30);
    expect([s.cubes().length, s.items()]).toEqual([0, ['stone']]);
    s.server.mobs.hurt(s.mob(), 50, { cause: 'explosion' });
    s.run(30);
    expect(s.cubes()).toEqual([]);
  });
  it('fit in a bucket, block, name and all, and in a save', () => {
    const s = setup(), m = s.full('white_wool');
    m.customName = 'Goldie';
    s.use(m, 'bucket', 2);
    expect(s.cubes()).toEqual([]);
    expect(s.p.inventory.slots[0]).toMatchObject({ item: 'blockbound:bucket', count: 1 });
    const i = s.p.inventory.slots.findIndex((t) => t?.item === 'blockbound:sulfur_cube_bucket');
    s.p.inventory.selected = i;
    s.server.handle('p', { t: 'useItem', yaw: 0, pitch: -0.9 }); s.run(2);
    const [out] = s.cubes();
    expect([out.carried, out.customName, out.persistent]).toEqual(['blockbound:white_wool', 'Goldie', true]);
    expect(s.p.inventory.slots[i]).toMatchObject({ item: 'blockbound:bucket' });
    expect(s.world.getBlock(Math.floor(out.x), 60, Math.floor(out.z))).toBe(B.AIR); // no water with it
    expect(s.server.mobs.load(JSON.parse(JSON.stringify(out.save())))!.carried).toBe('blockbound:white_wool');
  });
});
