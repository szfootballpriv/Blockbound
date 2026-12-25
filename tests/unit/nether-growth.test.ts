import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { FLUID_KIND, FLUID_LAVA } from '../../src/world/blocks';
import { NETHER } from '../../src/world/dimensions';
import { Random } from '../../src/world/gen/random';
import { fertilizeNether } from '../../src/server/netherPlants';
import { WorldSim } from '../../src/server/WorldSim';
import { vineFamily } from '../../src/world/rules';
import { flatWorld } from './helpers';

const count = (w: ReturnType<typeof flatWorld>, ids: number[], r = 8, y0 = 60, y1 = 100) => {
  let n = 0;
  for (let y = y0; y < y1; y++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (ids.includes(w.getBlock(x, y, z))) n++;
  return n;
};

describe('bone meal in the Nether', () => {
  it('makes a fungus on its own nylium a huge one four times in ten', () => {
    let big = 0;
    for (let i = 0; i < 60; i++) {
      const w = flatWorld(1), f = i % 2 ? B.CRIMSON : B.WARPED;
      w.setBlock(0, 63, 0, f.nylium); w.setBlock(0, 64, 0, f.fungus);
      expect(fertilizeNether(w, 0, 64, 0, new Random(i * 977))).toBe('here');
      if (w.getBlock(0, 64, 0) !== f.stem[0]) { expect(w.getBlock(0, 64, 0)).toBe(f.fungus); continue; }
      big++;
      expect(count(w, [f.stem[0]])).toBeGreaterThanOrEqual(4);
      expect(count(w, [f.wartBlock])).toBeGreaterThan(8);
    }
    expect(big).toBeGreaterThan(12);
    expect(big).toBeLessThan(38);
    // On the wrong ground it cannot.
    const w = flatWorld(1);
    w.setBlock(0, 63, 0, B.WARPED.nylium); w.setBlock(0, 64, 0, B.CRIMSON.fungus);
    expect(fertilizeNether(w, 0, 64, 0, new Random(1))).toBeNull();
  });

  it('makes nylium sprout, spread onto netherrack, and vines longer', () => {
    const w = flatWorld(1), r = new Random(4);
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) w.setBlock(x, 63, z, B.CRIMSON.nylium);
    expect(fertilizeNether(w, 0, 63, 0, r)).toBe('wide');
    expect(count(w, [B.CRIMSON.roots, B.CRIMSON.fungus, B.WARPED.fungus])).toBeGreaterThan(1);
    w.setBlock(5, 63, 0, B.NETHERRACK); w.setBlock(12, 63, 0, B.NETHERRACK);
    expect(fertilizeNether(w, 5, 63, 0, r)).toBe('here');
    expect(w.getBlock(5, 63, 0)).toBe(B.CRIMSON.nylium);
    expect(fertilizeNether(w, 12, 63, 0, r)).toBeNull();
    const sim = new WorldSim(w, () => [], undefined, 7);
    void sim;
    w.setBlock(12, 64, 0, B.TWISTING_VINES.tip);
    expect(fertilizeNether(w, 12, 64, 0, r)).toBe('here');
    let top = 64;
    while (vineFamily(w.getBlock(12, top + 1, 0))) top++;
    expect(top).toBeGreaterThan(64);
    expect(w.getBlock(12, 64, 0)).toBe(B.TWISTING_VINES.plant);
    expect(w.getBlock(12, top, 0)).toBe(B.TWISTING_VINES.tip);
  });
});

describe('fire and lava in the Nether', () => {
  it('lava runs three times as fast and twice as far', () => {
    const reach = (nether: boolean) => {
      const w = flatWorld(2, 64, nether ? NETHER : undefined), sim = new WorldSim(w, () => [], undefined, 7);
      w.setBlock(0, 64, 0, B.LAVA);
      let ticks = 0;
      while (w.ticks.size > 0 && ticks < 2000) { sim.tick(); ticks++; }
      let far = 0;
      while (FLUID_KIND[w.getBlock(far + 1, 64, 0)] === FLUID_LAVA) far++;
      return { far, ticks };
    };
    const over = reach(false), under = reach(true);
    expect([over.far, under.far]).toEqual([3, 7]);
    expect(under.ticks).toBeLessThan(over.ticks);
  });

  it('fire on netherrack never goes out', () => {
    const w = flatWorld(2), sim = new WorldSim(w, () => [{ x: 3, y: 64, z: 3 }], undefined, 7); // (with nobody about, fire stays as it is: vanilla's rule fire_spread_radius_around_player)
    w.setBlock(0, 63, 0, B.NETHERRACK);
    w.setBlock(0, 64, 0, B.FIRE);
    w.setBlock(6, 64, 6, B.FIRE); // on grass
    for (let i = 0; i < 3000; i++) sim.tick();
    expect(B.FIRE_AGE[w.getBlock(0, 64, 0)]).toBeGreaterThanOrEqual(0);
    expect(w.getBlock(6, 64, 6)).toBe(B.AIR);
  });
});
