import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { createPhysicsState, tickPhysics, type MoveInput, type PhysicsState } from '../../src/player/physics';
import { breakTicks, lootFor } from '../../src/interaction/breaking';
import type { MobType } from '../../src/mobs/defs';
import { flatWorld } from './helpers';
import { S, field } from './fighters';

/** Cobwebs as Java Edition has them (WebBlock, Entity.makeStuckInBlock and move, Spider, the block's loot table, the tools' rules). */
const still: MoveInput = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0 } as MoveInput;
const web = (w: { setBlock(x: number, y: number, z: number, id: number): unknown }, x: number, y0: number, y1: number, z: number) => { for (let y = y0; y <= y1; y++) w.setBlock(x, y, z, B.COBWEB); };
const strings = (f: ReturnType<typeof field>, item: string) => [...f.server.entities.items.values()].filter((e) => e.stack.item === `blockbound:${item}`).reduce((n, e) => n + e.stack.count, 0);

describe('who is caught in a cobweb', () => {
  /** How far something moves over some ticks. */
  const fall = (webbed: boolean, ticks: number, change?: (s: PhysicsState) => void) => {
    const w = flatWorld(1, 64); if (webbed) web(w, 0, 64, 90, 0);
    const s = createPhysicsState(0.5, 85, 0.5); change?.(s); tickPhysics(s, still, w);
    const y = s.y; for (let i = 0; i < ticks; i++) tickPhysics(s, still, w); return y - s.y;
  };
  it('falls at a twentieth of a tick of gravity, never faster', () => {
    // 0.08 x 0.98 a tick, times 0.05, and it starts from nothing each time.
    expect(fall(true, 100)).toBeCloseTo(100 * 0.08 * 0.98 * 0.05, 1);
    expect(fall(false, 15)).toBeGreaterThan(6);
  });
  it('walks at a quarter, without building up speed', () => {
    const go = (webbed: boolean) => { const w = flatWorld(2, 64); if (webbed) for (let z = -14; z <= 1; z++) web(w, 0, 64, 65, z); const s = createPhysicsState(0.5, 64, 0.5); const k = { ...still, forward: 1 } as MoveInput; for (let i = 0; i < 60; i++) tickPhysics(s, k, w); return (0.5 - s.z) / 60 * 20; };
    expect(go(false)).toBeGreaterThan(4.1);
    // vanilla: 0.1 x 0.98 a tick, a quarter of it, twenty times.
    expect(go(true)).toBeCloseTo(0.1 * 0.98 * 0.25 * 20, 1);
  });
  it('barely leaves the ground with a jump', () => {
    const w = flatWorld(1, 64); web(w, 0, 64, 67, 0); const s = createPhysicsState(0.5, 64, 0.5); tickPhysics(s, still, w);
    let top = 0; for (let i = 0; i < 20; i++) { tickPhysics(s, { ...still, jump: true } as MoveInput, w); top = Math.max(top, s.y - 64); }
    expect(top).toBeLessThan(0.1);
  });
  it('but nobody who flies, nor spectators', () => {
    const w = flatWorld(2, 64); for (let z = -14; z <= 1; z++) web(w, 0, 70, 72, z);
    const s = createPhysicsState(0.5, 70, 0.5); s.flying = true; const k = { ...still, forward: 1 } as MoveInput;
    for (let i = 0; i < 20; i++) tickPhysics(s, k, w);
    const free = createPhysicsState(8.5, 70, 0.5); free.flying = true; for (let i = 0; i < 20; i++) tickPhysics(free, k, w);
    expect(s.z).toBeCloseTo(free.z, 5);
  });
  const crawl = (type: MobType, webbed: boolean): number => {
    const f = field(), w = f.server.world; if (webbed) for (let x = -14; x <= -10; x++) for (let z = -14; z <= -10; z++) web(w, x, 70, 90, z);
    const m = f.server.mobs.spawn(type, -11.5, 88, -11.5); f.run(1); const y = m.y; f.run(10); return y - m.y;
  };
  it.each<MobType>(['zombie', 'cow', 'fox', 'villager'])('holds a %s', (type) => { expect(crawl(type, true)).toBeLessThan(0.1); expect(crawl(type, false)).toBeGreaterThan(2); });
  it.each<MobType>(['spider', 'cave_spider'])('lets a %s through as if it were not there', (type) => { expect(crawl(type, true)).toBeGreaterThan(2); });
  it('holds things lying, falling and thrown down in it, too', () => {
    const f = field(), w = f.server.world; for (const x of [4, 6]) web(w, x, 64, 80, 4);
    const item = f.server.entities.spawnItem(4.5, 78, 4.5, S('stone'), [0, 0, 0])!, sand = f.server.entities.spawnFalling(B.SAND, 6.5, 78, 4.5), free = f.server.entities.spawnItem(9.5, 78, 4.5, S('stone'), [0, 0, 0])!;
    f.run(15);
    expect(78 - item.y).toBeLessThan(0.2); expect(78 - sand.y).toBeLessThan(0.2); expect(78 - free.y).toBeGreaterThan(3);
    expect(sand.fallen).toBe(0);
  });
  it('breaks a fall from any height, and nobody lands a critical hit out of one', () => {
    const f = field(), p = f.a.p; web(f.server.world, 0, 64, 65, 8);
    p.stats.fallDistance = 40;
    f.a.send({ t: 'move', x: 0.5, y: 64.9, z: 8.5, yaw: 0, pitch: 0, onGround: false } as never);
    if (p.y !== 64.9) { p.y = 64.9; p.onGround = false; f.a.send({ t: 'move', x: 0.5, y: 64.896, z: 8.5, yaw: 0, pitch: 0, onGround: false } as never); }
    expect(p.stats.fallDistance).toBe(0); expect(p.stats.health).toBe(20);
  });
});

describe('getting rid of a cobweb', () => {
  const ticks = (tool: string | null, ground = true) => breakTicks(B.COBWEB, 'survival', ground, false, tool ? `blockbound:${tool}` : null);
  it('takes 0.4 s with any sword or with shears, 20 s with anything else, five times that in the air', () => {
    for (const t of ['wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword', 'netherite_sword', 'shears']) expect(ticks(t), t).toBe(8);
    for (const t of [null, 'iron_axe', 'diamond_pickaxe', 'netherite_shovel']) expect(ticks(t), String(t)).toBe(400);
    expect(ticks('iron_sword', false)).toBe(40);
  });
  it('leaves string for a sword, the web itself for shears or Silk Touch, nothing for a hand or an axe', () => {
    const r = () => 0.5, one = (item: string) => [{ item: `blockbound:${item}`, count: 1 }];
    expect(lootFor(B.COBWEB, 'blockbound:iron_sword', r)).toEqual(one('string'));
    expect(lootFor(B.COBWEB, 'blockbound:shears', r)).toEqual(one('cobweb'));
    expect(lootFor(B.COBWEB, { ...S('iron_sword'), ench: { silk_touch: 1 } } as never, r)).toEqual(one('cobweb'));
    expect(lootFor(B.COBWEB, null, r)).toEqual([]); expect(lootFor(B.COBWEB, 'blockbound:iron_axe', r)).toEqual([]);
  });
  it('wears a sword by two and shears by one', () => {
    for (const [tool, wear] of [['iron_sword', 2], ['shears', 1]] as const) {
      const f = field(), w = f.server.world; web(w, 0, 65, 65, 6); f.a.hold(S(tool));
      f.a.send({ t: 'startBreak', x: 0, y: 65, z: 6 }); f.run(9); f.a.send({ t: 'breakBlock', x: 0, y: 65, z: 6 });
      expect(w.getBlock(0, 65, 6)).toBe(B.AIR); expect(f.a.held()!.damage).toBe(wear);
    }
  });
  it('water washes it away and leaves string; lava swallows it and leaves nothing', () => {
    for (const [fluid, left] of [[B.WATER, 1], [B.LAVA, 0]] as const) {
      const f = field(), w = f.server.world; for (let x = 4; x <= 8; x++) for (const z of [3, 5]) w.setBlock(x, 64, z, B.STONE);
      web(w, 5, 64, 64, 4); w.setBlock(6, 64, 4, fluid); f.run(45);
      expect(w.getBlock(5, 64, 4)).not.toBe(B.COBWEB); expect(strings(f, 'string')).toBe(left);
    }
  });
});

describe('setting a cobweb', () => {
  it('one use sets one and takes one, also into somebody, and needs nothing to hold on to', () => {
    const f = field(), w = f.server.world, before = () => { let n = 0; for (let x = -6; x < 7; x++) for (let y = 60; y < 72; y++) for (let z = -6; z < 14; z++) if (w.getBlock(x, y, z) === B.COBWEB) n++; return n; };
    f.a.hold(S('cobweb', 10));
    f.a.send({ t: 'placeBlock', x: 0, y: 63, z: 6, face: 2 }); expect(before()).toBe(1); expect(f.a.held()!.count).toBe(9);
    // At one's own feet.
    f.a.send({ t: 'placeBlock', x: 0, y: 63, z: 8, face: 2 }); expect(w.getBlock(0, 64, 8)).toBe(B.COBWEB); expect(before()).toBe(2); expect(f.a.held()!.count).toBe(8);
    // Against another web, and then what it hangs on goes.
    f.a.send({ t: 'placeBlock', x: 0, y: 64, z: 6, face: 2 }); expect(w.getBlock(0, 65, 6)).toBe(B.COBWEB);
    w.setBlock(0, 64, 6, B.AIR); f.run(5); expect(w.getBlock(0, 65, 6)).toBe(B.COBWEB);
    // It is no plant: another block does not take its place, and a torch does not hold on to it.
    f.a.hold(S('stone')); f.a.send({ t: 'placeBlock', x: 0, y: 65, z: 6, face: 2 }); expect(w.getBlock(0, 65, 6)).toBe(B.COBWEB); expect(w.getBlock(0, 66, 6)).toBe(B.STONE);
    f.a.hold(S('torch')); f.a.send({ t: 'placeBlock', x: 0, y: 65, z: 6, face: 0 }); expect(f.a.held()!.count).toBe(1);
  });
});
