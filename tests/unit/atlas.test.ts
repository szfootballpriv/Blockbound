import { describe, expect, it } from 'vitest';
import { packTiles } from '../../src/engine/materials';
import { TILE_COUNT, TILE_SIZE } from '../../src/engine/tiles';

describe('texture atlas packing (devices with few array layers)', () => {
  it('puts tile t in layer t >> 1, left half when even, pixel for pixel', () => {
    const T = TILE_SIZE, n = 5;
    const tiles = new Uint8Array(n * T * T * 4);
    // Each texel encodes its tile, x and y.
    for (let t = 0; t < n; t++) for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = ((t * T + y) * T + x) * 4;
      tiles.set([t, x, y, 255], i);
    }
    const out = packTiles(tiles, n);
    expect(out.length).toBe(3 * (2 * T) * T * 4); // 5 tiles -> 3 layers of 32x16
    for (let t = 0; t < n; t++) for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const layer = t >> 1, px = (t & 1) * T + x;
      const i = ((layer * T + y) * 2 * T + px) * 4;
      expect([...out.subarray(i, i + 4)]).toEqual([t, x, y, 255]);
    }
  });

  it('fits every tile in 256 layers when packed', () => {
    expect(TILE_COUNT).toBeGreaterThan(256); // why packing exists
    expect(Math.ceil(TILE_COUNT / 2)).toBeLessThanOrEqual(256);
  });
});
