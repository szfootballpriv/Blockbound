import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { DEEP_DARK, DRIPSTONE_CAVES, ICE_CAVES, LUSH_CAVES, SULFUR_CAVES, biomeById } from '../../src/world/biomes';
import { holds } from '../../src/world/growths';
import { OverworldGenerator } from '../../src/world/gen/OverworldGenerator';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import { hashSections } from './helpers';

/** The biomes of the caves (generator version 6), each at a place where it is wide. */
const PLACES: [number, number, number, RegExp[]][] = [
  [LUSH_CAVES, 1095 >> 4, -1083 >> 4, [/^moss_block$/, /^clay$/, /^cave_vines/, /berries/, /dripleaf/, /^moss_carpet$/, /azalea/]],
  [DRIPSTONE_CAVES, -2813 >> 4, 1219 >> 4, [/^dripstone_block$/, /^pointed_dripstone.*tip/, /^pointed_dripstone.*base/]],
  [SULFUR_CAVES, -696 >> 4, 3527 >> 4, [/^sulfur$/, /^cinnabar$/, /^sulfur_spike/, /^potent_sulfur/]],
  [ICE_CAVES, 1928 >> 4, -572 >> 4, [/^packed_ice$/, /^calcite$/, /^icicle/, /^ice_crystal/, /^snow$/]],
  [DEEP_DARK, 1863 >> 4, -1211 >> 4, [/^sculk$/, /^sculk_vein/, /^sculk_sensor/]],
];
const make = (g: OverworldGenerator, cx: number, cz: number, order = 1) => {
  const m = new Map<string, GeneratedChunk>(), list = Array.from({ length: 9 }, (_, i) => [cx + i % 3 - 1, cz + Math.floor(i / 3) - 1]);
  for (const [x, z] of order > 0 ? list : list.reverse()) m.set(`${x},${z}`, g.generate(x, z));
  return { m, getBlock: (x: number, y: number, z: number) => m.get(`${x >> 4},${z >> 4}`)?.sections[(y >> 4) + 4]?.[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] ?? 0 };
};

describe('the biomes of the caves', () => {
  for (const [biome, cx, cz, want] of PLACES) it(`${biomeById(biome).name.slice(11)}: has all that belongs in it, and all of it holds, also over the edges of chunks`, () => {
    const w = make(new OverworldGenerator(2026, 6), cx, cz), seen = new Set<string>(), loose: string[] = [];
    let n = 0;
    for (let y = -63; y < 160; y++) for (let z = cz * 16 - 15; z < cz * 16 + 31; z++) for (let x = cx * 16 - 15; x < cx * 16 + 31; x++) {
      const id = w.getBlock(x, y, z);
      if (!id) continue;
      seen.add(B.BLOCKS[id].name.slice(11));
      const s = B.ST_STATE[id];
      if (!s || !/^(spike|growth|cave_vines|dripleaf|dripleaf_stem|small_dripleaf|hanging_roots|crystal|sculk_vein)$/.test(s.kind)) continue;
      n++;
      if (!holds(w, x, y, z, id)) loose.push(`${B.BLOCKS[id].name} ${x},${y},${z}`);
    }
    for (const re of want) expect([...seen].some((k) => re.test(k)), `${re}`).toBe(true);
    expect(n).toBeGreaterThan(20);
    expect(loose).toEqual([]);
  });
  it('are the same whichever chunk is made first', () => {
    for (const [, cx, cz] of PLACES) {
      const g = new OverworldGenerator(2026, 6), own = new OverworldGenerator(2026, 6);
      for (const [dx, dz] of [[1, 0], [1, 1], [-1, 0], [0, 0]]) { const last = g.generate(cx + dx, cz + dz); if (!dx && !dz) expect(hashSections(own.generate(cx, cz).sections)).toBe(hashSections(last.sections)); }
    }
  }, 30_000);
  it('older worlds have none of them', () => {
    const g = new OverworldGenerator(2026, 5);
    expect(g.land).toBeNull();
    for (const [, cx, cz] of PLACES) for (const s of g.generate(cx, cz).sections) if (s) for (const id of s) expect(B.ST_STATE[id]?.kind === 'spike' || id === B.MOSS_BLOCK || id === B.DRIPSTONE_BLOCK).toBe(false);
  });
});
