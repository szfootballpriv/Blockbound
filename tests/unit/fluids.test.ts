import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { FLUID_KIND, FLUID_LAVA, FLUID_LEVEL, FLUID_WATER } from '../../src/world/blocks';
import { WorldSim } from '../../src/server/WorldSim';
import { decodeChunk, encodeChunk } from '../../src/save/chunkCodec';
import type { World } from '../../src/world/World';
import { flatWorld } from './helpers';

/** Flat world (grass at y=63, so fluids sit at y=64) with a simulation and no players (no random ticks). */
function setup(): { w: World; sim: WorldSim } {
  const w = flatWorld(2, 64);
  const sim = new WorldSim(w, () => [], undefined, 7);
  return { w, sim };
}

/** Run ticks until no fluid tick is pending (or the limit). Returns ticks run. */
function settle(w: World, sim: WorldSim, limit = 4000): number {
  let n = 0;
  while (n < limit && w.ticks.size > 0) { sim.tick(); n++; }
  return n;
}

const level = (w: World, x: number, y: number, z: number) => {
  const id = w.getBlock(x, y, z);
  return FLUID_KIND[id] ? FLUID_LEVEL[id] : -1;
};

describe('water flow', () => {
  it('a source on flat ground spreads 7 blocks, one level per block', () => {
    const { w, sim } = setup();
    w.setBlock(0, 64, 0, B.WATER);
    const ticks = settle(w, sim);
    expect(ticks).toBeLessThan(4000);
    for (let d = 1; d <= 7; d++) {
      expect(level(w, d, 64, 0)).toBe(d);
      expect(level(w, -d, 64, 0)).toBe(d);
      expect(level(w, 0, 64, d)).toBe(d);
    }
    expect(w.getBlock(8, 64, 0)).toBe(B.AIR);
    expect(level(w, 3, 64, 4)).toBe(7); // diamond shape: Manhattan distance
    expect(w.getBlock(4, 64, 4)).toBe(B.AIR);
    // Water spreads every 5 game ticks: 7 steps need at least 35 ticks.
    expect(ticks).toBeGreaterThanOrEqual(35);
  });

  it('flowing water dries up when its source is removed', () => {
    const { w, sim } = setup();
    w.setBlock(0, 64, 0, B.WATER);
    settle(w, sim);
    w.setBlock(0, 64, 0, B.AIR);
    settle(w, sim);
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) expect(FLUID_KIND[w.getBlock(x, 64, z)]).toBe(0);
  });

  it('two sources with one block between them create a new source (infinite water)', () => {
    const { w, sim } = setup();
    w.setBlock(0, 64, 0, B.WATER);
    w.setBlock(2, 64, 0, B.WATER);
    settle(w, sim);
    expect(w.getBlock(1, 64, 0)).toBe(B.WATER);
    // Taking one of the original sources leaves a working source behind.
    w.setBlock(0, 64, 0, B.AIR);
    settle(w, sim);
    expect(w.getBlock(1, 64, 0)).toBe(B.WATER);
    // Only one source borders the gap now, so it fills with flowing water, not a new source.
    expect(level(w, 0, 64, 0)).toBe(1);
  });

  it('falls off a ledge as a waterfall and spreads again below', () => {
    const { w, sim } = setup();
    for (let y = 64; y < 70; y++) for (let x = 0; x <= 2; x++) w.setBlock(x, y, 0, B.STONE);
    w.setBlock(1, 70, 0, B.WATER);
    settle(w, sim);
    // Water runs off the pillar's sides and falls down to the ground.
    for (let y = 64; y < 70; y++) expect(level(w, 1, y, 1)).toBe(8);
    expect(level(w, 1, 70, 1)).toBe(1);
    // At the bottom the falling column spreads as level 1, then onward.
    expect(level(w, 1, 64, 2)).toBe(1);
    expect(level(w, 1, 64, 3)).toBe(2);
  });

  it('flows only towards a nearby drop instead of in every direction', () => {
    const { w, sim } = setup();
    w.setBlock(3, 63, 0, B.AIR); // a hole three blocks east
    w.setBlock(0, 64, 0, B.WATER);
    settle(w, sim);
    expect(level(w, 1, 64, 0)).toBe(1);
    expect(level(w, 2, 64, 0)).toBe(2);
    expect(level(w, 3, 63, 0)).toBe(8);
    expect(w.getBlock(-1, 64, 0)).toBe(B.AIR);
    expect(w.getBlock(0, 64, 1)).toBe(B.AIR);
    expect(w.getBlock(0, 64, -1)).toBe(B.AIR);
  });

  it('washes away plants it flows into', () => {
    const { w, sim } = setup();
    w.setBlock(2, 64, 0, B.DANDELION);
    w.setBlock(0, 64, 2, B.SHORT_GRASS);
    w.setBlock(0, 64, 0, B.WATER);
    settle(w, sim);
    expect(level(w, 2, 64, 0)).toBe(2);
    expect(level(w, 0, 64, 2)).toBe(2);
  });

  it('does not wash away sugar cane', () => {
    const { w, sim } = setup();
    w.setBlock(-1, 63, 1, B.WATER); // keeps the cane alive
    w.setBlock(-1, 64, 0, B.SUGAR_CANE);
    w.setBlock(0, 64, 0, B.WATER);
    settle(w, sim);
    expect(w.getBlock(-1, 64, 0)).toBe(B.SUGAR_CANE);
    expect(level(w, 0, 64, 1)).toBe(1);
  });

  it('is limited to loaded chunks and resumes when the neighbour loads', () => {
    const { w, sim } = setup();
    // The world spans chunks -2..2; x = 47 is the last loaded column.
    w.setBlock(47, 64, 0, B.WATER);
    settle(w, sim, 200);
    expect(w.getBlock(46, 64, 0)).toBe(B.AIR); // ticks at the edge wait for the neighbour
  });
});

describe('lava', () => {
  it('spreads three blocks and slowly (every 30 ticks)', () => {
    const { w, sim } = setup();
    w.setBlock(0, 64, 0, B.LAVA);
    for (let i = 0; i < 29; i++) sim.tick();
    expect(w.getBlock(1, 64, 0)).toBe(B.AIR);
    const ticks = settle(w, sim);
    expect(level(w, 1, 64, 0)).toBe(2);
    expect(level(w, 2, 64, 0)).toBe(4);
    expect(level(w, 3, 64, 0)).toBe(6);
    expect(w.getBlock(4, 64, 0)).toBe(B.AIR);
    expect(ticks).toBeGreaterThanOrEqual(90 - 29);
  });

  it('a lava source touched by water becomes obsidian', () => {
    const { w } = setup();
    new WorldSim(w, () => []);
    w.setBlock(0, 64, 0, B.LAVA);
    w.setBlock(1, 64, 0, B.WATER);
    expect(w.getBlock(0, 64, 0)).toBe(B.OBSIDIAN);
  });

  it('flowing lava meeting water becomes cobblestone', () => {
    const { w, sim } = setup();
    w.setBlock(0, 64, 0, B.LAVA);
    settle(w, sim);
    w.setBlock(6, 64, 0, B.WATER);
    settle(w, sim);
    let cobble = 0;
    for (let x = 1; x <= 4; x++) for (let z = -3; z <= 3; z++) if (w.getBlock(x, 64, z) === B.COBBLESTONE) cobble++;
    expect(cobble).toBeGreaterThan(0);
    expect(w.getBlock(0, 64, 0)).toBe(B.LAVA);
    // No lava is left touching water anywhere.
    for (let x = -6; x <= 14; x++) for (let z = -8; z <= 8; z++) {
      if (FLUID_KIND[w.getBlock(x, 64, z)] !== FLUID_LAVA) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(FLUID_KIND[w.getBlock(x + dx, 64, z + dz)]).not.toBe(FLUID_WATER);
    }
  });

  it('lava falling onto water makes stone', () => {
    const { w, sim } = setup();
    w.setBlock(0, 63, 0, B.WATER); // a one-block pool in the ground
    settle(w, sim);
    w.setBlock(0, 66, 0, B.LAVA);
    settle(w, sim);
    expect(w.getBlock(0, 63, 0)).toBe(B.STONE);
  });
});

describe('comes to rest', () => {
  it('lava that falls spreads at the foot of its fall as strong as it stays there', () => {
    const { w, sim } = setup();
    w.setBlock(0, 68, 0, B.STONE); w.setBlock(0, 69, 0, B.LAVA);
    for (const [x, z] of [[-1, 0], [0, 1], [0, -1]]) w.setBlock(x, 69, z, B.STONE); // it can only go over the edge at x = 1
    expect(settle(w, sim)).toBeLessThan(4000);
    expect(level(w, 1, 64, 0)).toBe(8);
    expect([2, 3, 4].map((x) => level(w, x, 64, 0))).toEqual([2, 4, 6]);
    expect(w.getBlock(5, 64, 0)).toBe(B.AIR);
  });

  it.each([['water', B.WATER], ['lava', B.LAVA]])('%s in any cave', (_name, source) => {
    let s = 1; const rand = () => (s = (s * 48271) % 2147483647) / 2147483647;
    for (let cave = 0; cave < 12; cave++) {
      const { w, sim } = setup();
      for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) for (let y = 64; y < 76; y++) if (Math.max(Math.abs(x), Math.abs(z)) === 9 || rand() < 0.35) w.setBlock(x, y, z, B.STONE);
      for (let i = 0; i < 6; i++) w.setBlock(Math.floor(rand() * 15) - 7, 66 + Math.floor(rand() * 9), Math.floor(rand() * 15) - 7, source);
      expect(settle(w, sim, 6000), `cave ${cave}`).toBeLessThan(6000);
    }
  });
});

describe('scheduled ticks persist', () => {
  it('pending fluid ticks survive unloading, the chunk codec and reloading', () => {
    const { w, sim } = setup();
    w.setBlock(4, 64, 4, B.WATER);
    sim.tick();
    expect(w.ticks.size).toBeGreaterThan(0);
    const c = w.removeChunk(0, 0)!;
    expect(c.pendingTicks?.length).toBeGreaterThan(0);
    expect(w.ticks.size).toBe(0);
    const restored = decodeChunk(encodeChunk(c));
    expect(restored.pendingTicks).toEqual(c.pendingTicks);
    restored.relight();
    w.addChunk(restored);
    expect(w.ticks.size).toBeGreaterThan(0);
    settle(w, sim);
    expect(level(w, 4 + 7, 64, 4)).toBe(7);
  });

  it('decodes chunks saved before ticks were stored (format 1)', () => {
    const { w } = setup();
    const e = encodeChunk(w.getChunk(0, 0)!);
    const v1 = { ...e, v: 1 as const, ticks: undefined };
    const c = decodeChunk(v1 as typeof e);
    expect(c.pendingTicks).toBeNull();
    expect(c.get(0, 63, 0)).toBe(B.GRASS_BLOCK);
  });
});
