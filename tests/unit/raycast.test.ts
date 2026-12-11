import { describe, expect, it } from 'vitest';
import { raycast } from '../../src/interaction/raycast';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../src/engine/tiles';
import * as B from '../../src/world/blocks';
import { flatWorld } from './helpers';

describe('raycast', () => {
  it('hits the top face of the ground when looking down', () => {
    const w = flatWorld();
    const h = raycast(w, 0.5, 65.62, 0.5, 0, -1, 0, 5)!;
    expect([h.x, h.y, h.z]).toEqual([0, 63, 0]);
    expect(h.face).toBe(FACE_UP);
    expect([h.nx, h.ny, h.nz]).toEqual([0, 1, 0]);
    expect(h.distance).toBeCloseTo(1.62, 6);
  });

  it('reports the correct face for each direction', () => {
    const w = flatWorld();
    w.setBlock(0, 66, 0, B.STONE);
    const cases: [number[], number[], number][] = [
      [[3.5, 66.5, 0.5], [-1, 0, 0], FACE_EAST],
      [[-2.5, 66.5, 0.5], [1, 0, 0], FACE_WEST],
      [[0.5, 66.5, 3.5], [0, 0, -1], FACE_SOUTH],
      [[0.5, 66.5, -2.5], [0, 0, 1], FACE_NORTH],
      [[0.5, 64.5, 0.5], [0, 1, 0], FACE_DOWN],
    ];
    for (const [o, d, face] of cases) {
      const h = raycast(w, o[0], o[1], o[2], d[0], d[1], d[2], 5)!;
      expect([h.x, h.y, h.z]).toEqual([0, 66, 0]);
      expect(h.face).toBe(face);
    }
  });

  it('respects the reach limit', () => {
    const w = flatWorld();
    expect(raycast(w, 0.5, 70, 0.5, 0, -1, 0, 5)).toBeNull();
    expect(raycast(w, 0.5, 68.9, 0.5, 0, -1, 0, 5)).not.toBeNull();
  });

  it('ignores water and passes beside small plant boxes', () => {
    const w = flatWorld();
    w.setBlock(0, 64, 0, B.WATER);
    expect(raycast(w, 0.5, 66, 0.5, 0, -1, 0, 5)!.y).toBe(63);
    w.setBlock(2, 64, 0, B.SHORT_GRASS);
    // Through the middle of the plant: hits it.
    expect(raycast(w, 2.5, 66, 0.5, 0, -1, 0, 5)!.block).toBe(B.SHORT_GRASS);
    // Through its corner (outside the 0.2-0.8 box): hits the ground below.
    expect(raycast(w, 2.05, 66, 0.05, 0, -1, 0, 5)!.block).toBe(B.GRASS_BLOCK);
  });

  it('works with diagonal rays across negative coordinates', () => {
    const w = flatWorld();
    w.setBlock(-3, 65, -3, B.STONE);
    const d = [-1, -0.2, -1];
    const n = Math.hypot(...d);
    const h = raycast(w, -0.5, 66, -0.5, d[0] / n, d[1] / n, d[2] / n, 6)!;
    expect([h.x, h.y, h.z]).toEqual([-3, 65, -3]);
  });
});
