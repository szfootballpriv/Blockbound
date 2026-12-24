import { SECTION_ZERO } from '../../src/world/constants';
import { describe, expect, it } from 'vitest';
import { NetherGenerator } from '../../src/world/gen/NetherGenerator';
import * as B from '../../src/world/blocks';
import * as BIO from '../../src/world/biomes';
import { canSurvive } from '../../src/world/rules';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';

const SEED = 777, N = 14, X0 = -10, Z0 = -10;
const gen = new NetherGenerator(SEED);
const chunks = new Map<string, GeneratedChunk>();
for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) chunks.set(`${X0 + x},${Z0 + z}`, gen.generate(X0 + x, Z0 + z));
const block = (x: number, y: number, z: number): number => {
  const c = chunks.get(`${x >> 4},${z >> 4}`), s = c?.sections[(y >> 4) + SECTION_ZERO];
  return s ? s[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] : 0;
};
const x0 = X0 * 16, z0 = Z0 * 16, W = N * 16;
const count = (test: (id: number, x: number, y: number, z: number) => boolean): number => {
  let n = 0;
  for (let y = 0; y < 128; y++) for (let z = z0; z < z0 + W; z++) for (let x = x0; x < x0 + W; x++) if (test(block(x, y, z), x, y, z)) n++;
  return n;
};
const solid = (id: number) => B.IS_SOLID[id] === 1;

describe('the terrain of the Nether', () => {
  it('is the same for the same seed whatever order chunks are made in', () => {
    const other = new NetherGenerator(SEED);
    for (const [x, z] of [[X0 + 9, Z0 + 2], [X0 + 3, Z0 + 3], [X0 + 4, Z0 + 3], [X0, Z0]]) {
      const a = other.generate(x, z), b = chunks.get(`${x},${z}`)!;
      expect(a.biomes).toEqual(b.biomes);
      a.sections.forEach((s, i) => expect(s === null || s.every((v, k) => v === b.sections[i]![k])).toBe(true));
    }
    const c = new NetherGenerator(SEED + 1).generate(X0, Z0);
    expect(c.sections[4 + SECTION_ZERO]).not.toEqual(chunks.get(`${X0},${Z0}`)!.sections[4 + SECTION_ZERO]);
  });

  it('lies between bedrock below and bedrock above, with nothing over it', () => {
    for (let z = z0; z < z0 + W; z += 3) for (let x = x0; x < x0 + W; x += 3) {
      expect(block(x, 0, z)).toBe(B.BEDROCK);
      expect(block(x, 127, z)).toBe(B.BEDROCK);
      expect(block(x, 5, z)).not.toBe(B.BEDROCK);
      expect(block(x, 122, z)).not.toBe(B.BEDROCK);
    }
    for (const c of chunks.values()) expect([...c.sections.slice(0, SECTION_ZERO), ...c.sections.slice(8 + SECTION_ZERO)].every((s) => s === null)).toBe(true);
  });

  it('has a sea of lava and great caverns over it', () => {
    let sea = 0, cavern = 0;
    for (let z = z0; z < z0 + W; z += 4) for (let x = x0; x < x0 + W; x += 4) {
      if (block(x, 31, z) === B.LAVA) sea++;
      let run = 0, most = 0;
      for (let y = 32; y < 110; y++) { run = solid(block(x, y, z)) ? 0 : run + 1; most = Math.max(most, run); }
      if (most > 25) cavern++;
    }
    const all = (W / 4) ** 2;
    expect(sea / all).toBeGreaterThan(0.2);
    expect(sea / all).toBeLessThan(0.8);
    expect(cavern / all).toBeGreaterThan(0.25);
    // Below its surface there is no open air: what is not rock is lava.
    expect(count((id, _x, y) => id === B.AIR && y < 32)).toBe(0);
  });

  it('runs on across the edges of chunks', () => {
    // A border is no more likely to be a wall than any other plane.
    const change = (step: (i: number) => boolean) => { let n = 0, all = 0; for (let z = z0; z < z0 + W; z += 2) for (let x = x0 + 1; x < x0 + W; x++) if (step(x)) for (let y = 34; y < 100; y += 3) { all++; if (solid(block(x, y, z)) !== solid(block(x - 1, y, z))) n++; } return n / all; };
    const edge = change((x) => (x & 15) === 0), inside = change((x) => (x & 15) === 8 || (x & 15) === 4 || (x & 15) === 12);
    expect(edge).toBeLessThan(inside * 1.35);
  });

  it('holds hardly any rock that hangs in the air', { timeout: 20_000 }, () => {
    // Flood from the floor and the roof; what is not reached floats.
    const at = (x: number, y: number, z: number) => (y * W + (z - z0)) * W + (x - x0);
    const seen = new Uint8Array(W * W * 128), stack: number[] = [];
    const push = (x: number, y: number, z: number) => { if (x < x0 || z < z0 || x >= x0 + W || z >= z0 + W || y < 0 || y > 127) return; const i = at(x, y, z); if (!seen[i] && solid(block(x, y, z))) { seen[i] = 1; stack.push(x, y, z); } };
    for (let z = z0; z < z0 + W; z++) for (let x = x0; x < x0 + W; x++) { push(x, 0, z); push(x, 127, z); }
    // The rim of what was made may be held from outside.
    for (let y = 0; y < 128; y++) for (let i = 0; i < W; i++) { push(x0 + i, y, z0); push(x0 + i, y, z0 + W - 1); push(x0, y, z0 + i); push(x0 + W - 1, y, z0 + i); }
    while (stack.length) { const z = stack.pop()!, y = stack.pop()!, x = stack.pop()!; push(x + 1, y, z); push(x - 1, y, z); push(x, y + 1, z); push(x, y - 1, z); push(x, y, z + 1); push(x, y, z - 1); }
    const loose = count((id, x, y, z) => solid(id) && !seen[at(x, y, z)]);
    const rock = count((id) => solid(id));
    expect(loose / rock).toBeLessThan(0.001);
  });
});

describe('biomes of the Nether', () => {
  it('all five are there in fair shares and none is a speck', () => {
    for (const seed of [1, 777, -5]) {
      const g = new NetherGenerator(seed), n = new Map<number, number>();
      let same = 0, all = 0;
      for (let z = -3000; z < 3000; z += 60) for (let x = -3000; x < 3000; x += 60) { const b = g.biomeAt(x, z); n.set(b, (n.get(b) ?? 0) + 1); all++; if (g.biomeAt(x + 16, z) === b) same++; }
      for (const b of [BIO.NETHER_WASTES, BIO.SOUL_SAND_VALLEY, BIO.CRIMSON_FOREST, BIO.WARPED_FOREST, BIO.BASALT_DELTAS]) expect((n.get(b) ?? 0) / all).toBeGreaterThan(0.05);
      expect(same / all).toBeGreaterThan(0.85);
    }
  });

  const near = (biome: number, seed = SEED): NetherChunks => {
    const g = new NetherGenerator(seed);
    for (let d = 0; d < 60; d++) for (const [x, z] of [[d, 0], [0, d], [-d, 0], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) {
      if ([-24, 8, 40].every((a) => [-24, 8, 40].every((b) => g.biomeAt(x * 48 + a, z * 48 + b) === biome))) {
        const n = new Map<number, number>(), cells: GeneratedChunk[] = [];
        for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) { const c = g.generate(x * 3 + i, z * 3 + k); cells.push(c); for (const s of c.sections) if (s) for (const id of s) n.set(id, (n.get(id) ?? 0) + 1); }
        return { of: (...ids) => ids.reduce((t, id) => t + (n.get(id) ?? 0), 0), cells };
      }
    }
    throw new Error('not found');
  };
  interface NetherChunks { of(...ids: number[]): number; cells: GeneratedChunk[] }

  it('each has the ground and the growth that is its own', () => {
    const wastes = near(BIO.NETHER_WASTES), valley = near(BIO.SOUL_SAND_VALLEY), crimson = near(BIO.CRIMSON_FOREST), warped = near(BIO.WARPED_FOREST), deltas = near(BIO.BASALT_DELTAS);
    expect(wastes.of(B.NETHERRACK)).toBeGreaterThan(100_000);
    expect(wastes.of(B.CRIMSON.nylium, B.WARPED.nylium, B.CRIMSON.stem[0], B.SOUL_SOIL)).toBe(0);
    expect(valley.of(B.SOUL_SAND)).toBeGreaterThan(3000);
    expect(valley.of(B.SOUL_SOIL)).toBeGreaterThan(3000);
    expect(valley.of(B.CRIMSON.nylium)).toBe(0);
    for (const [f, w, plants] of [[crimson, B.CRIMSON, [B.CRIMSON.roots, B.CRIMSON.fungus]], [warped, B.WARPED, [B.WARPED.roots, B.NETHER_SPROUTS]]] as const) {
      expect(f.of(w.nylium)).toBeGreaterThan(500);
      expect(f.of(w.stem[0])).toBeGreaterThan(50);
      expect(f.of(w.wartBlock)).toBeGreaterThan(300);
      expect(f.of(B.SHROOMLIGHT)).toBeGreaterThan(5);
      expect(f.of(...plants)).toBeGreaterThan(30);
    }
    expect(crimson.of(B.WEEPING_VINES.plant)).toBeGreaterThan(10);
    expect(warped.of(B.TWISTING_VINES.tip, B.TWISTING_VINES.still)).toBeGreaterThan(3);
    expect(deltas.of(B.BASALT)).toBeGreaterThan(20_000);
    expect(deltas.of(B.BLACKSTONE)).toBeGreaterThan(3000);
    expect(deltas.of(B.MAGMA_BLOCK)).toBeGreaterThan(50);
    for (const c of [wastes, valley, crimson, warped, deltas]) {
      expect(c.of(B.NETHER_QUARTZ_ORE)).toBeGreaterThan(200);
      expect(c.of(B.NETHER_GOLD_ORE)).toBeGreaterThan(50);
      expect(c.of(B.GRASS_BLOCK, B.STONE, B.WATER)).toBe(0);
    }
  });

  it('bones of giants lie in the valley', () => {
    let bones = 0;
    for (const seed of [SEED, 5, 9, 11, 12, 13]) bones += near(BIO.SOUL_SAND_VALLEY, seed).of(...B.BONE_BLOCK);
    expect(bones).toBeGreaterThan(100);
  });
});

describe('what grows and lies in the Nether', () => {
  it('glowstone hangs, and everything that needs a hold has one', () => {
    expect(count((id) => id === B.GLOWSTONE)).toBeGreaterThan(200);
    const world = { getBlock: block };
    const inner = (x: number, z: number) => x > x0 && z > z0 && x < x0 + W - 1 && z < z0 + W - 1;
    expect(count((id, x, y, z) => id !== 0 && B.BLOCKS[id].survive !== 'none' && inner(x, z) && !canSurvive(world, x, y, z, id))).toBe(0);
  });

  it('ancient debris is rare, deep in the rock and never in sight', () => {
    const n = count((id) => id === B.ANCIENT_DEBRIS) / (N * N);
    expect(n).toBeGreaterThan(0.6);
    expect(n).toBeLessThan(2.6);
    let open = 0;
    count((id, x, y, z) => { if (id === B.ANCIENT_DEBRIS) for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (block(x + dx, y + dy, z + dz) === B.AIR && x > x0 && x < x0 + W - 1 && z > z0 && z < z0 + W - 1) open++; return false; });
    expect(open).toBeLessThanOrEqual(2); // a delta or a tunnel dug by a later feature may still bare one
  });

  it('lava falls hang from walls and ceilings, and run on once somebody is near', () => {
    expect(count((id) => id === B.fluidBlock(B.FLUID_LAVA, 8))).toBeGreaterThan(100);
    expect([...chunks.values()].some((c) => (c.fluidTicks?.length ?? 0) > 0)).toBe(true);
  });

  it('makes a chunk in good time', () => {
    const g = new NetherGenerator(4242), t = performance.now();
    for (let i = 0; i < 25; i++) g.generate(i % 5, Math.floor(i / 5));
    expect((performance.now() - t) / 25).toBeLessThan(60);
  });
});
