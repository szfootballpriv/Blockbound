import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { PAINTS } from '../../src/world/colourBlocks';
import { findCraftingRecipe } from '../../src/inventory/recipes';
import { getItem } from '../../src/inventory/items';
import { creativeTabs } from '../../src/inventory/creativeTabs';
import { GameServer } from '../../src/server/GameServer';
import { flatWorld } from './helpers';

const set = (n: string) => B.blockByName(`blockbound:${n}`)!.id;
describe('concrete', () => {
  it('comes in sixteen colours, as a block and as powder, with a recipe for eight', () => {
    for (const c of PAINTS) {
      for (const n of [`${c}_concrete`, `${c}_concrete_powder`]) { expect(getItem(`blockbound:${n}`)?.block).toBe(set(n)); expect(creativeTabs(`blockbound:${n}`)).toContain('colored'); }
      const one = (n: string) => ({ item: `blockbound:${n}`, count: 1 }), r = findCraftingRecipe([one(`${c}_dye`), ...['sand', 'sand', 'sand', 'sand', 'gravel', 'gravel', 'gravel', 'gravel'].map(one)], 3)!;
      expect(r.result).toEqual({ item: `blockbound:${c}_concrete_powder`, count: 8 });
    }
    expect(B.BLOCKS[B.CONCRETE.red].hardness).toBe(1.8); expect(B.RESISTANCE[B.CONCRETE.red]).toBeCloseTo(1.8);
  });
  it('powder falls, and is hard as soon as water touches it: beside it, over it, or when it falls in', () => {
    const w = flatWorld(), s = new GameServer(w, { seed: 5, spawn: { x: 0.5, y: 64, z: 0.5 } }), run = (n: number) => { for (let i = 0; i < n; i++) s.tick(); };
    const y = 80;
    w.setBlock(3, y, 3, B.STONE); w.setBlock(3, y + 1, 3, B.CONCRETE_POWDER.blue);
    expect(w.getBlock(3, y + 1, 3)).toBe(B.CONCRETE_POWDER.blue);
    w.setBlock(4, y, 3, B.STONE); w.setBlock(4, y + 1, 3, B.WATER); run(2);
    expect(w.getBlock(3, y + 1, 3)).toBe(B.CONCRETE.blue);
    // Down into a pool, and down on dry ground.
    for (const [x, id] of [[8, B.WATER], [-20, B.AIR]]) { w.setBlock(x, 65, 8, id); w.setBlock(x, 75, 8, B.CONCRETE_POWDER.lime); }
    run(60);
    const at = (x: number) => [64, 65, 66].map((h) => w.getBlock(x, h, 8)).filter((id) => B.HARDENS.has(id) || [...B.HARDENS.values()].includes(id));
    expect(at(8)).toEqual([B.CONCRETE.lime]); expect(at(-20)).toEqual([B.CONCRETE_POWDER.lime]);
  });
});
