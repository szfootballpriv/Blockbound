import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { GameServer, createServerPlayer } from '../../src/server/GameServer';
import { bambooRandomTick, fertilizeBamboo, growBamboo } from '../../src/server/plants';
import { canSurvive } from '../../src/world/rules';
import { Random } from '../../src/world/gen/random';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import { Climate } from '../../src/world/gen/climate';
import * as BIO from '../../src/world/biomes';
import { breakTicks } from '../../src/interaction/breaking';
import { raycast } from '../../src/interaction/raycast';
import { collectCollisions } from '../../src/player/physics';
import { craftingResult, fuelTicks } from '../../src/inventory/recipes';
import { Chunk } from '../../src/world/Chunk';
import { flatWorld } from './helpers';

const column = (w: { getBlock(x: number, y: number, z: number): number }, x: number, z: number) => {
  const out: B.BambooState[] = [];
  for (let y = 64; B.BAMBOO_STATE[w.getBlock(x, y, z)]; y++) out.push(B.BAMBOO_STATE[w.getBlock(x, y, z)]!);
  return out;
};

describe('bamboo', () => {
  it('grows from a shoot to 12-16 blocks, thick, with its leaves at the top', () => {
    const heights = new Set<number>();
    for (let seed = 1; seed <= 25; seed++) {
      const w = flatWorld(1, 64), r = new Random(seed);
      w.setBlock(4, 64, 4, B.BAMBOO_SAPLING);
      for (let i = 0; i < 600; i++) for (let y = 64; y < 82; y++) { const id = w.getBlock(4, y, 4); if (id === B.BAMBOO_SAPLING || B.BAMBOO_STATE[id]) bambooRandomTick(w, 4, y, 4, 15, r); }
      const c = column(w, 4, 4), n = c.length;
      heights.add(n);
      expect(n).toBeGreaterThanOrEqual(12); expect(n).toBeLessThanOrEqual(16);
      expect(c[n - 1]).toEqual({ thick: true, leaves: 'large', done: true });
      expect(c.slice(-3).map((s) => s.leaves)).toEqual(['small', 'large', 'large']);
      expect(c.slice(0, -3).every((s) => s.leaves === 'none')).toBe(true);
      expect(c.slice(0, 2).every((s) => !s.thick)).toBe(true);
    }
    expect(heights.size).toBeGreaterThan(2);
  });

  it('needs light, room and the right ground; the whole cane falls when it is cut', () => {
    const w = flatWorld(1, 64), r = new Random(3);
    w.setBlock(4, 64, 4, B.bamboo(true));
    for (let i = 0; i < 200; i++) bambooRandomTick(w, 4, 64, 4, 8, r);
    expect(column(w, 4, 4)).toHaveLength(1);
    w.setBlock(4, 65, 4, B.STONE);
    expect(growBamboo(w, 4, 64, 4, 1, r)).toBe(false);
    expect(fertilizeBamboo(w, 4, 64, 4, r)).toBe(false);
    for (const [ground, ok] of [[B.GRASS_BLOCK, true], [B.SAND, true], [B.GRAVEL, true], [B.PODZOL, true], [B.STONE, false]] as const) {
      w.setBlock(8, 63, 8, ground);
      expect(canSurvive(w, 8, 64, 8, B.BAMBOO_SAPLING), B.getBlock(ground).name).toBe(ok);
    }
  });

  it('is planted, stacked, grown with bone meal and cut down, one item for each block', () => {
    const world = flatWorld(2, 64);
    const server = new GameServer(world, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } });
    server.mobs.spawning = false;
    const p = createServerPlayer({ id: 'p', x: 0.5, y: 64, z: 0.5, gameMode: 'survival', send: () => {} });
    p.onGround = true;
    server.addPlayer(p);
    p.inventory.setSlot(p.inventory.selected, { item: 'blockbound:bamboo', count: 8 });
    expect(server.placeBlock(p, 2, 63, 0, 2)).toBe(true);
    expect(world.getBlock(2, 64, 0)).toBe(B.BAMBOO_SAPLING);
    expect(server.placeBlock(p, 2, 64, 0, 2)).toBe(true);
    expect(column(world, 2, 0)).toHaveLength(2);
    p.inventory.setSlot(p.inventory.selected, { item: 'blockbound:bone_meal', count: 8 });
    const before = column(world, 2, 0).length;
    expect(server.placeBlock(p, 2, 64, 0, 0)).toBe(true);
    const n = column(world, 2, 0).length;
    expect(n - before).toBeGreaterThanOrEqual(1); expect(n - before).toBeLessThanOrEqual(2);
    world.setBlock(2, 64, 0, B.AIR);
    for (let i = 0; i < 40; i++) server.tick();
    expect(column(world, 2, 0)).toHaveLength(0);
    for (let y = 64; y < 70; y++) expect(world.getBlock(2, y, 0)).toBe(B.AIR);
    const dropped = [...server.entities.items.values()].filter((e) => e.stack.item === 'blockbound:bamboo').reduce((k, e) => k + e.stack.count, 0) + p.inventory.count('blockbound:bamboo');
    expect(dropped).toBe(n);
  });

  it('makes sticks, burns, and falls to a sword at once', () => {
    const b = { item: 'blockbound:bamboo', count: 1 };
    expect(craftingResult([b, null, b, null], 2)).toEqual({ item: 'blockbound:stick', count: 1 });
    expect(fuelTicks('blockbound:bamboo')).toBe(50);
    expect(breakTicks(B.bamboo(true), 'survival', true, false, 'blockbound:wooden_sword')).toBe(0);
    const axe = breakTicks(B.bamboo(true), 'survival', true, false, 'blockbound:iron_axe');
    expect(axe).toBeGreaterThan(0);
    expect(axe).toBeLessThan(breakTicks(B.bamboo(true), 'survival', true, false));
  });

  it('stands off the middle of its cell for looks, collision and aim alike', () => {
    const w = flatWorld(1, 64);
    const shifts = new Set<number>();
    for (let x = 0; x < 16; x++) {
      w.setBlock(x, 64, 5, B.bamboo(true));
      const cx = x + 0.5 + B.bambooShiftX(x, 5), cz = 5.5 + B.bambooShiftZ(x, 5);
      shifts.add(B.bambooShiftX(x, 5));
      const [box] = collectCollisions(w, { minX: x, minY: 64, minZ: 5, maxX: x + 1, maxY: 65, maxZ: 6 });
      expect((box.minX + box.maxX) / 2).toBeCloseTo(cx, 5);
      expect((box.minZ + box.maxZ) / 2).toBeCloseTo(cz, 5);
      expect(box.maxX - box.minX).toBeCloseTo(3 / 16, 5);
      expect(box.minX).toBeGreaterThanOrEqual(x); expect(box.maxX).toBeLessThanOrEqual(x + 1);
      expect(raycast(w, cx, 64.5, cz - 3, 0, 0, 1, 5)?.block).toBe(B.bamboo(true));
      w.setBlock(x, 64, 5, B.AIR);
    }
    expect(shifts.size).toBeGreaterThan(5);
  });

  it('fills bamboo jungles', () => {
    let found: [number, number] | null = null, seed = 0;
    for (seed = 1; seed < 40 && !found; seed++) {
      const c = new Climate(seed);
      for (let x = -6000; x <= 6000 && !found; x += 96) for (let z = -6000; z <= 6000; z += 96) if (c.sample(x, z).biome === BIO.BAMBOO_JUNGLE && c.sample(x + 24, z + 24).biome === BIO.BAMBOO_JUNGLE) { found = [x, z]; break; }
    }
    expect(found).not.toBeNull();
    const g = new OverworldGenerator(seed - 1);
    let canes = 0, podzol = 0, bad = 0;
    for (let k = 0; k < 4; k++) {
      const cx = (found![0] >> 4) + (k & 1), cz = (found![1] >> 4) + (k >> 1), made = g.generate(cx, cz);
      const ch = new Chunk(cx, cz, made.sections, made.biomes);
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 60; y < 200; y++) {
        const id = ch.get(x, y, z);
        if (id === B.PODZOL) podzol++;
        if (!B.BAMBOO_STATE[id]) continue;
        const under = ch.get(x, y - 1, z);
        if (!B.BAMBOO_STATE[under]) { canes++; if (under !== B.GRASS_BLOCK && under !== B.PODZOL && under !== B.DIRT) bad++; }
      }
    }
    expect(canes).toBeGreaterThan(40);
    expect(podzol).toBeGreaterThan(0);
    expect(bad).toBe(0);
  });
});
