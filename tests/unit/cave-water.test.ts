import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { ICE_CAVES, PLAINS, SULFUR_CAVES, biomeById } from '../../src/world/biomes';
import { PAD, PAD_AREA, PAD_VOLUME, meshSection, padIndex } from '../../src/engine/mesher';

/** The colour of the water in a section with a pool in it, `rock` all about. */
function water(rock: number, sectionY: number): number {
  const blocks = new Uint16Array(PAD_VOLUME), light = new Uint8Array(PAD_VOLUME).fill(0xf0), biomes = new Uint8Array(PAD_AREA).fill(PLAINS);
  for (let y = -1; y < 5; y++) for (let z = -1; z < PAD - 1; z++) for (let x = -1; x < PAD - 1; x++) blocks[padIndex(x, y, z)] = rock;
  blocks[padIndex(8, 4, 8)] = B.WATER;
  const m = meshSection({ blocks, light, biomes, sectionY, fancyLeaves: true, smoothLighting: true }).water!;
  return m.tint[0] << 16 | m.tint[1] << 8 | m.tint[2];
}
describe('water in the caves', () => {
  it('is green in sulfur caves and deep blue in ice caves, whatever lies above', () => {
    expect(water(B.SULFUR, -2)).toBe(biomeById(SULFUR_CAVES).waterColor);
    expect(water(B.PACKED_ICE, 1)).toBe(biomeById(ICE_CAVES).waterColor);
    expect(water(B.STONE, -2)).toBe(biomeById(PLAINS).waterColor);
  });
  it('but not at the surface, about an iceberg', () => { expect(water(B.PACKED_ICE, 3)).toBe(biomeById(PLAINS).waterColor); });
});
