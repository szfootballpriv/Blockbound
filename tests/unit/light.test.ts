import { describe, expect, it } from 'vitest';
import { World } from '../../src/world/World';
import { Chunk } from '../../src/world/Chunk';
import * as B from '../../src/world/blocks';
import { LIGHT_EMISSION, LIGHT_OPACITY } from '../../src/world/blocks';
import { WORLD_HEIGHT } from '../../src/world/constants';
import { Random } from '../../src/world/gen/random';
import { flatWorld, generatedWorld } from './helpers';

/**
 * Brute-force reference: light every cell of the loaded region at once with a
 * global BFS (same rules as the engine, unloaded chunks are dark walls).
 */
function referenceLight(w: World, x0: number, z0: number, x1: number, z1: number): { sky: Uint8Array; blk: Uint8Array } {
  const W = x1 - x0, D = z1 - z0, H = WORLD_HEIGHT;
  const idx = (x: number, y: number, z: number) => ((y * D) + (z - z0)) * W + (x - x0);
  const sky = new Uint8Array(W * D * H), blk = new Uint8Array(W * D * H), op = new Uint8Array(W * D * H);
  const q: number[] = [];
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    let open = true;
    for (let y = H - 1; y >= 0; y--) {
      const id = w.getBlock(x, y, z);
      const i = idx(x, y, z);
      op[i] = LIGHT_OPACITY[id];
      if (op[i] > 0) open = false;
      if (open) { sky[i] = 15; }
      if (LIGHT_EMISSION[id] > 0) blk[i] = LIGHT_EMISSION[id];
    }
  }
  const run = (lv: Uint8Array, isSky: boolean) => {
    q.length = 0;
    for (let i = 0; i < lv.length; i++) if (lv[i] > 1) q.push(i);
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      const l = lv[i];
      const x = i % W, z = Math.floor(i / W) % D, y = Math.floor(i / (W * D));
      const nb: [number, number, number, boolean][] = [[x + 1, y, z, false], [x - 1, y, z, false], [x, y, z + 1, false], [x, y, z - 1, false], [x, y + 1, z, false], [x, y - 1, z, true]];
      for (const [nx, ny, nz, down] of nb) {
        if (nx < 0 || nx >= W || nz < 0 || nz >= D || ny < 0 || ny >= H) continue;
        const j = (ny * D + nz) * W + nx;
        const o = op[j];
        if (o >= 15) continue;
        const nl = isSky && down && l === 15 && o === 0 ? 15 : l - Math.max(1, o);
        if (nl > lv[j]) { lv[j] = nl; q.push(j); }
      }
    }
  };
  run(sky, true);
  run(blk, false);
  return { sky, blk };
}

function compare(w: World, x0: number, z0: number, x1: number, z1: number): number {
  const ref = referenceLight(w, x0, z0, x1, z1);
  const W = x1 - x0, D = z1 - z0;
  let bad = 0;
  for (let y = 0; y < WORLD_HEIGHT; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const i = (y * D + (z - z0)) * W + (x - x0);
    if (w.getSkyLight(x, y, z) !== ref.sky[i] || w.getBlockLight(x, y, z) !== ref.blk[i]) {
      if (bad < 5) console.error('light mismatch', x, y, z, 'sky', w.getSkyLight(x, y, z), ref.sky[i], 'block', w.getBlockLight(x, y, z), ref.blk[i], B.getBlock(w.getBlock(x, y, z)).name);
      bad++;
    }
  }
  return bad;
}

describe('light engine', () => {
  it('lights open sky at 15 and buried blocks at 0', () => {
    const w = flatWorld(1);
    expect(w.getSkyLight(3, 64, 3)).toBe(15);
    expect(w.getSkyLight(3, 200, 3)).toBe(15);
    expect(w.getSkyLight(3, 30, 3)).toBe(0);
  });

  it('spreads sky light under an overhang that crosses a chunk border', () => {
    const w = flatWorld(1);
    // Roof over x 10..21 (crossing the x=16 chunk border) for the whole loaded z range,
    // so light can only walk in from x=9 and x=22.
    for (let x = 10; x <= 21; x++) for (let z = -16; z < 32; z++) w.setBlock(x, 67, z, B.STONE);
    expect(w.getSkyLight(15, 64, 1)).toBe(15 - 6);
    expect(w.getSkyLight(17, 64, 1)).toBe(15 - 5);
    expect(compare(w, -16, -16, 32, 32)).toBe(0);
  });

  it('matches a global relight on generated terrain (cross-chunk stitching)', () => {
    const w = generatedWorld(2024, 2);
    expect(compare(w, -32, -32, 48, 48)).toBe(0);
  });

  it('is order independent: chunks added in any order give the same light', () => {
    const a = generatedWorld(77, 1);
    const b = new World();
    const chunks = [...a.allChunks()].map((c) => new Chunk(c.cx, c.cz, c.sections.map((s) => s && s.slice()), c.biomes.slice()));
    for (const c of chunks.reverse()) b.addChunk(c);
    let diff = 0;
    for (let y = 0; y < 256; y += 1) for (let z = -16; z < 32; z += 3) for (let x = -16; x < 32; x += 3) {
      if (a.light.getPacked(x, y, z) !== b.light.getPacked(x, y, z)) diff++;
    }
    expect(diff).toBe(0);
  });

  it('stays exact through hundreds of random edits (removal + re-propagation)', () => {
    const w = generatedWorld(31337, 1);
    const rng = new Random(5);
    const choices = [B.AIR, B.AIR, B.STONE, B.STONE, B.OAK_LEAVES, B.WATER, B.LAVA, B.GLASS];
    for (let i = 0; i < 400; i++) {
      const x = -16 + rng.nextInt(48), z = -16 + rng.nextInt(48);
      // Edit near the surface and in caves, where light changes the most.
      const top = w.getHeight(x, z);
      const y = Math.max(1, Math.min(254, top - 6 + rng.nextInt(10)));
      w.setBlock(x, y, z, choices[rng.nextInt(choices.length)]);
    }
    expect(compare(w, -16, -16, 32, 32)).toBe(0);
  });

  it('comes to the same when many blocks change at once, some of them more than once, and whoever asks on the way gets the right answer', () => {
    const w = generatedWorld(4242, 1), rng = new Random(11), lamp = (lit: boolean) => B.rsBlock({ kind: 'lamp', lit });
    const choices = [B.AIR, B.AIR, B.STONE, B.OAK_LEAVES, B.WATER, B.LAVA, B.GLASS, lamp(true), lamp(true), lamp(false), B.rsBlock({ kind: 'torch', attach: null, lit: true })];
    for (let round = 0; round < 12; round++) {
      const spots = Array.from({ length: 12 }, () => { const x = -16 + rng.nextInt(48), z = -16 + rng.nextInt(48); return [x, Math.max(1, Math.min(254, w.getHeight(x, z) - 6 + rng.nextInt(10))), z] as const; });
      w.light.hold();
      for (let i = 0; i < 40; i++) {
        const [x, y, z] = spots[rng.nextInt(spots.length)];
        w.setBlock(x, y, z, choices[rng.nextInt(choices.length)]);
        if (i === 25 && round % 3 === 0) expect(compare(w, -16, -16, 32, 32)).toBe(0);
      }
      w.light.release();
      if (round % 3 === 2) expect(compare(w, -16, -16, 32, 32)).toBe(0);
    }
  });

  it('a wall of lamps that goes on and off leaves no light behind, and is told once', () => {
    const w = flatWorld(1), at: [number, number, number][] = [];
    for (let x = -8; x < 24; x += 3) for (let y = 66; y < 80; y += 3) at.push([x, y, 7]);
    const all = (lit: boolean) => { w.light.hold(); for (const a of at) w.setBlock(...a, B.rsBlock({ kind: 'lamp', lit })); w.light.release(); };
    all(false);
    const before = w.getBlockLight(7, 70, 8);
    let told = 0;
    w.onLightChanged(() => told++);
    all(true);
    expect([before, w.getBlockLight(7, 70, 8), told]).toEqual([0, w.getBlockLight(7, 70, 6), 1]);
    expect(compare(w, -16, -16, 32, 32)).toBe(0);
    all(false);
    expect(told).toBe(2);
    expect(compare(w, -16, -16, 32, 32)).toBe(0);
  });

  it('lights a sealed cave only by lava and darkens it again when the lava is removed', () => {
    const w = flatWorld(1);
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) for (let y = 30; y < 33; y++) w.setBlock(x, y, z, B.AIR);
    expect(w.getSkyLight(2, 31, 2)).toBe(0);
    expect(w.getBlockLight(2, 31, 2)).toBe(0);
    w.setBlock(0, 30, 0, B.LAVA);
    expect(w.getBlockLight(1, 30, 0)).toBe(14);
    expect(w.getBlockLight(4, 32, 4)).toBe(15 - (4 + 2 + 4));
    w.setBlock(0, 30, 0, B.AIR);
    expect(w.getBlockLight(4, 32, 4)).toBe(0);
    expect(compare(w, -16, -16, 32, 32)).toBe(0);
  });

  it('reports changed sections so the renderer can remesh them', () => {
    const w = flatWorld(1);
    const seen: number[] = [];
    w.onLightChanged((keys) => seen.push(keys.size));
    w.setBlock(5, 80, 5, B.STONE); // shadow down to the ground
    expect(seen.length).toBe(1);
    expect(seen[0]).toBeGreaterThan(0);
  });
});
