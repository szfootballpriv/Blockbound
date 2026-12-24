import { describe, expect, it } from 'vitest';
import { LegacyOverworldGenerator, createGenerator, OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { oldLand } from './helpers';
import { BLOCKS } from '../../src/world/blocks';
import { BIOMES, WINDSWEPT_HILLS } from '../../src/world/biomes';

/**
 * Stage 1 worlds (generator version 1, no `generator` field in WorldMeta) must
 * keep generating exactly the same terrain, so unexplored areas of old saves
 * still line up with explored ones. Fingerprints were recorded from the
 * Stage 1 generator before any Stage 2 changes; they hash block and biome
 * names, so runtime id changes do not matter.
 */
const EXPECTED: Record<number, [number, number, number][]> = {
  12345: [[0, 0, 2828010217], [3, -2, 576065079], [-5, 7, 693637856], [40, 40, 1274469433]],
  [-7]: [[0, 0, 3681534652], [3, -2, 3372732732], [-5, 7, 3173259340], [40, 40, 3756052414]],
  99: [[0, 0, 1201549338], [3, -2, 1462054310], [-5, 7, 1609837985], [40, 40, 4169157090]],
};

function fingerprint(sections: (Uint16Array | null)[], biomes: Uint8Array): number {
  let h = 2166136261;
  const mix = (s: string) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } };
  sections.forEach((s, sy) => { if (!s) { mix('n' + sy); return; } for (let i = 0; i < s.length; i++) mix(BLOCKS[s[i]].name); });
  // Stage 1 called this biome "blockbound:mountains".
  for (const b of biomes) mix(b === WINDSWEPT_HILLS ? 'blockbound:mountains' : BIOMES[b].name);
  return h >>> 0;
}

describe('generator versions', () => {
  it('version 1 reproduces Stage 1 terrain exactly', () => {
    for (const [seed, list] of Object.entries(EXPECTED)) {
      const g = new LegacyOverworldGenerator(Number(seed));
      for (const [cx, cz, h] of list) {
        const r = g.generate(cx, cz);
        expect(fingerprint(oldLand(r.sections), r.biomes), `seed ${seed} chunk ${cx},${cz}`).toBe(h);
      }
    }
  });

  it('createGenerator selects the generator by version', () => {
    expect(createGenerator('blockbound:overworld', 1, 1)).toBeInstanceOf(LegacyOverworldGenerator);
    expect(createGenerator('blockbound:overworld', 1, 2)).toBeInstanceOf(OverworldGenerator);
    expect(createGenerator('blockbound:overworld', 1)).toBeInstanceOf(OverworldGenerator);
    expect(() => createGenerator('blockbound:nowhere', 1)).toThrow();
  });
});
