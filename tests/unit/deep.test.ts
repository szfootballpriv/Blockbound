import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { biomeById } from '../../src/world/biomes';
import { Chunk } from '../../src/world/Chunk';
import { FLAT, MAX_Y, MIN_Y, SEA_LEVEL, SECTION_ZERO } from '../../src/world/constants';
import { deepen } from '../../src/world/deepen';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import { CURRENT_GENERATOR, OverworldGenerator, createGenerator } from '../../src/world/gen/TerrainGenerator';
import { decodeChunk, encodeChunk } from '../../src/save/chunkCodec';
import { seedFromString } from '../../src/world/gen/random';
import { World } from '../../src/world/World';
import { canSurvive } from '../../src/world/rules';
import { hashSections, oldLand, shallowSave } from './helpers';

/** The world from y -64 to 0 and the caves of Stage 8.6 (generator version 4). */
const SEEDS = [12345, 7, 2026], N = 8;
type Land = { get(x: number, y: number, z: number): number; chunks: Map<string, GeneratedChunk>; gen: OverworldGenerator };
function land(seed: number, version = CURRENT_GENERATOR, cx0 = 0, cz0 = 0, n = N): Land {
  const gen = new OverworldGenerator(seed, version), chunks = new Map<string, GeneratedChunk>();
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) chunks.set(`${cx0 + x},${cz0 + z}`, gen.generate(cx0 + x, cz0 + z));
  return { gen, chunks, get: (x, y, z) => chunks.get(`${x >> 4},${z >> 4}`)?.sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] ?? B.AIR };
}
const lands = SEEDS.map((s) => land(s));
const every = (l: Land, y0: number, y1: number, f: (id: number, y: number) => void) => {
  for (const c of l.chunks.values()) for (let y = y0; y <= y1; y++) {
    const s = c.sections[(y >> 4) + SECTION_ZERO], o = (y & 15) << 8;
    for (let i = 0; i < 256; i++) f(s ? s[o | i] : B.AIR, y);
  }
};
const open = (id: number) => id === B.AIR || B.FLUID_KIND[id] !== 0;

describe('the ground down to y -64', () => {
  it('ends in bedrock that thins out over five blocks, whole at the bottom', () => {
    for (const l of lands) {
      const n = new Map<number, number>();
      every(l, MIN_Y, 0, (id, y) => { if (id === B.BEDROCK) n.set(y, (n.get(y) ?? 0) + 1); });
      const all = N * N * 256;
      expect(n.get(-64)).toBe(all);
      for (let y = -63; y <= -60; y++) { expect(n.get(y)! / all).toBeLessThan(n.get(y - 1)! / all); expect(n.get(y)! / all).toBeCloseTo((-59 - y) / 5, 1); }
      expect([...n.keys()].every((y) => y < -59)).toBe(true);
    }
  });

  it('is deepslate below y 0, stone above y 8, and a mixture between', () => {
    for (const l of lands) {
      let slateHigh = 0, stoneLow = 0;
      const slate = new Map<number, number>(), stone = new Map<number, number>();
      every(l, MIN_Y, 60, (id, y) => {
        if (id === B.DEEPSLATE) { if (y >= 8) slateHigh++; slate.set(y, (slate.get(y) ?? 0) + 1); }
        if (id === B.STONE) { if (y <= 0) stoneLow++; stone.set(y, (stone.get(y) ?? 0) + 1); }
      });
      expect([slateHigh, stoneLow]).toEqual([0, 0]);
      const share = (y: number) => slate.get(y)! / (slate.get(y)! + stone.get(y)!);
      for (let y = 1; y < 8; y++) expect(share(y)).toBeCloseTo(1 - y / 8, 1);
    }
  });

  it('has each ore where Java has it, in the stone of its height', () => {
    const ys: Record<string, number[]> = {};
    const wrong: Record<string, number> = {};
    for (const l of lands) every(l, MIN_Y, MAX_Y - 1, (id, y) => {
      const m = /^blockbound:(deepslate_)?(\w+)_ore$/.exec(B.BLOCKS[id].name);
      if (!m) return;
      (ys[m[2]] ??= []).push(y);
      // Deepslate ores sit in deepslate, or in tuff. (A blob of granite and the like reaches a little below 0, and what is in that is as in stone: so in Java.)
      if (m[1] ? y >= 8 : y < -8) wrong[`${m[0]} ${y}`] = (wrong[`${m[0]} ${y}`] ?? 0) + 1;
    });
    expect(wrong).toEqual({});
    const share = (o: string, a: number, b: number) => ys[o].filter((y) => y >= a && y <= b).length / ys[o].length;
    expect(ys.diamond.length).toBeGreaterThan(300);
    expect(Math.max(...ys.diamond)).toBeLessThan(20);
    expect(share('diamond', -64, -32)).toBeGreaterThan(share('diamond', -31, 0) * 1.5); // ever more towards the bottom
    expect(share('redstone', -64, -32)).toBeGreaterThan(0.6);
    expect(Math.max(...ys.redstone)).toBeLessThan(20);
    expect(share('lapis', -32, 32)).toBeGreaterThan(0.6);
    expect(share('gold', -64, 34)).toBeGreaterThan(0.95);
    expect(share('copper', 16, 80)).toBeGreaterThan(0.6);
    expect(Math.min(...ys.coal)).toBeGreaterThan(-5);
    expect(share('iron', -28, 60)).toBeGreaterThan(0.5);
  });

  it('is made the same whatever is made before it', () => {
    for (const l of lands) {
      const other = new OverworldGenerator(l.gen.seed, CURRENT_GENERATOR);
      for (const [x, z] of [[7, 1], [0, 6], [3, 3], [7, 7], [0, 0], [6, 2]]) {
        const a = other.generate(x, z), b = l.chunks.get(`${x},${z}`)!;
        expect(hashSections(a.sections)).toBe(hashSections(b.sections));
        expect(a.fluidTicks).toEqual(b.fluidTicks);
      }
    }
  });

  it('is pinned: a change to it needs a new version', () => {
    // (Worlds of version 5, which people play in, must go on as they began.)
    expect(SEEDS.map((s) => hashSections(new OverworldGenerator(s, 5).generate(2, 3).sections).toString(16))).toMatchSnapshot();
    // Version 6, everywhere: hills, sea, a wood, a desert, ice spikes, badlands, and each of the biomes of the caves.
    const g = new OverworldGenerator(2026, 6);
    expect([[2, 3], [6, -18], [48, -87], [-216, -213], [192, -84], [-243, -195], [68, -68], [-176, 76], [-44, 220], [120, -36], [116, -76]].map(([x, z]) => hashSections(g.generate(x, z).sections).toString(16)).join(' ')).toMatchSnapshot();
  });
});

describe('caves', () => {
  it('run on across the edges of chunks as they do within them', () => {
    for (const l of lands) {
      let edge = 0, edges = 0, inner = 0, inners = 0;
      for (let y = -56; y < 40; y += 2) for (let z = 0; z < N * 16; z++) for (let x = 1; x < N * 16; x++) {
        const step = open(l.get(x, y, z)) !== open(l.get(x - 1, y, z)) ? 1 : 0;
        if (x & 15) { inner += step; inners++; } else { edge += step; edges++; }
      }
      expect(edge / edges).toBeLessThan(inner / inners * 1.35);
      expect(edge / edges).toBeGreaterThan(inner / inners * 0.6);
    }
  });

  it('open a tenth to a quarter of the deep, in pieces small and very great', () => {
    let biggest = 0, halls = 0;
    for (const [i, seed] of SEEDS.entries()) {
      const l = lands[i];
      let hole = 0, all = 0;
      every(l, -58, 0, (id) => { all++; if (open(id)) hole++; });
      expect(hole / all, `seed ${seed}`).toBeGreaterThan(0.03);
      expect(hole / all, `seed ${seed}`).toBeLessThan(0.4);
      // How far one cave goes: flood what is open from every place not yet seen.
      const W = N * 16, H = 100, seen = new Uint8Array(W * W * H), at = (x: number, y: number, z: number) => (y * W + z) * W + x;
      for (let y = 0; y < H; y += 5) for (let z = 0; z < W; z += 5) for (let x = 0; x < W; x += 5) {
        if (seen[at(x, y, z)] || !open(l.get(x, y - 58, z))) continue;
        const todo = [at(x, y, z)]; seen[todo[0]] = 1;
        let n = 0;
        while (todo.length) {
          const k = todo.pop()!, a = k % W, c = Math.floor(k / W) % W, b = Math.floor(k / W / W);
          n++;
          for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const X = a + dx, Y = b + dy, Z = c + dz;
            if (X < 0 || Z < 0 || Y < 0 || X >= W || Z >= W || Y >= H || seen[at(X, Y, Z)] || !open(l.get(X, Y - 58, Z))) continue;
            seen[at(X, Y, Z)] = 1; todo.push(at(X, Y, Z));
          }
        }
        biggest = Math.max(biggest, n);
      }
      // A hall: more than thirty blocks of nothing over a floor.
      for (let z = 2; z < W; z += 4) for (let x = 2; x < W; x += 4) {
        let run = 0;
        for (let y = -62; y < 40; y++) { run = open(l.get(x, y, z)) ? run + 1 : 0; if (run === 30) { halls++; break; } }
      }
    }
    expect(biggest).toBeGreaterThan(40_000);
    expect(halls).toBeGreaterThan(10);
  });

  it('hold lakes: water with air over it, deep down; and a sea of lava at the bottom', () => {
    let lakes = 0, lava = 0, air = 0;
    for (const l of lands) for (let z = 0; z < N * 16; z++) for (let x = 0; x < N * 16; x++) {
      for (let y = -50; y < 30; y++) if (B.FLUID_KIND[l.get(x, y, z)] === B.FLUID_WATER && l.get(x, y + 1, z) === B.AIR) lakes++;
      for (let y = -63; y < -54; y++) { const id = l.get(x, y, z); if (id === B.AIR) air++; else if (B.FLUID_KIND[id] === B.FLUID_LAVA) lava++; }
    }
    expect(lakes).toBeGreaterThan(300);
    expect(lava).toBeGreaterThan(1000);
    expect(air).toBe(0);
  });

  it('leave no water or lava hanging beside air, but for what starts to flow at once', () => {
    for (const l of lands) for (let cz = 1; cz < N - 1; cz++) for (let cx = 1; cx < N - 1; cx++) {
      const ticked = new Set(l.chunks.get(`${cx},${cz}`)!.fluidTicks ?? []);
      let bad = 0;
      for (let y = MIN_Y + 1; y < 100; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        const X = cx * 16 + x, Z = cz * 16 + z;
        if (!B.FLUID_KIND[l.get(X, y, Z)] || ticked.has((y << 8) | (z << 4) | x)) continue;
        if (l.get(X, y - 1, Z) === B.AIR || l.get(X + 1, y, Z) === B.AIR || l.get(X - 1, y, Z) === B.AIR || l.get(X, y, Z + 1) === B.AIR || l.get(X, y, Z - 1) === B.AIR) bad++;
      }
      expect(bad, `seed ${l.gen.seed} chunk ${cx},${cz}`).toBe(0);
    }
  });

  it('do not let the sea run out', () => {
    const gen = new OverworldGenerator(12345, CURRENT_GENERATOR);
    let seas = 0;
    for (let r = 0; r < 200 && seas < 6; r++) {
      const cx = (r * 37) % 260 - 130, cz = (r * 101) % 260 - 130;
      if (!/ocean/.test(biomeById(gen.climateAt(cx * 16 + 8, cz * 16 + 8).biome).name)) continue;
      const c = gen.generate(cx, cz);
      if (!c.biomes.every((b) => /ocean/.test(biomeById(b).name))) continue;
      seas++;
      const w = new Chunk(cx, cz, c.sections, c.biomes);
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        let y = SEA_LEVEL;
        if (!B.FLUID_KIND[w.get(x, y, z)]) continue;
        while (B.FLUID_KIND[w.get(x, y, z)] === B.FLUID_WATER || B.IS_SOLID[w.get(x, y, z)] === 0 && w.get(x, y, z) !== B.AIR) y--;
        expect(w.get(x, y, z)).not.toBe(B.AIR);
      }
    }
    expect(seas).toBe(6);
  });
});

describe('where a new world begins', () => {
  // vanilla spawn_target: continentalness from -0.11 up, ridges 0.16 from the middle or more.
  it('is well inside a land, never on an island in the sea', () => {
    for (const seed of [73, 1, 4, 6, 7, 1234, 2026, 777, 42, -5, 99, 31337]) {
      const g = new OverworldGenerator(seed, CURRENT_GENERATOR), s = g.findSpawnColumn();
      expect(biomeById(g.climateAt(s.x, s.z).biome).category, String(seed)).not.toMatch(/ocean|river|beach/);
      expect(g.surfaceAt(s.x, s.z)).toBeGreaterThanOrEqual(SEA_LEVEL);
      let dry = 0;
      for (let k = 0; k < 16; k++) for (const d of [32, 64]) if (g.surfaceAt(Math.round(s.x + Math.sin(k * Math.PI / 8) * d), Math.round(s.z + Math.cos(k * Math.PI / 8) * d)) >= SEA_LEVEL) dry++;
      expect(dry, `seed ${seed}: land round ${s.x},${s.z}, of 32 places`).toBeGreaterThan(16);
    }
  });
});

describe('worlds from before', () => {
  it.each([1, 2, 3])('of version %s: the land above y 0 is what it was, with the deep under it', (version) => {
    // (That the land itself has not moved: worldgen-stage2 and legacy-generator, with fingerprints from before.)
    const l = land(99, version, -2, 1, 3);
    for (const c of l.chunks.values()) {
      for (let i = 0; i < 256; i++) expect(c.sections[0]![i]).toBe(B.BEDROCK);
      const under = createGenerator('blockbound:overworld', 99, version).under!(c.cx, c.cz);
      expect(under.sections.slice(SECTION_ZERO).every((s) => !s || s.every((id) => id === B.AIR))).toBe(true);
      expect(hashSections(under.sections.slice(0, SECTION_ZERO))).toBe(hashSections(c.sections.slice(0, SECTION_ZERO)));
    }
    let hole = 0, bedrock = 0, lid = 0;
    every(l, MIN_Y, -1, (id, y) => { if (open(id)) { hole++; if (y > -3) lid++; } });
    every(l, 0, 5, (id) => { if (id === B.BEDROCK) bedrock++; });
    expect(hole).toBeGreaterThan(1500);
    expect(bedrock).toBe(0); // one can dig through where the world used to end
    expect(lid).toBe(0); // and nothing that stood on it falls
  });

  it('a saved chunk keeps every block, furnace, animal and tick, and gets the deep', () => {
    const version = 3, gen = createGenerator('blockbound:overworld', 99, version), g = gen.generate(4, -6);
    // As it was saved: the old floor of bedrock, nothing beneath, a house, a hole down to the floor.
    const before = new Chunk(4, -6, [...new Array(SECTION_ZERO).fill(null), ...oldLand(g.sections)], g.biomes);
    for (let y = 1; y < 90; y++) before.set(5, y, 5, B.AIR);
    for (let x = 6; x < 11; x++) for (let z = 6; z < 11; z++) before.set(x, 120, z, B.OAK_PLANKS);
    before.set(0, 0, 0, B.STONE); // someone in creative took a piece of the floor
    before.pendingTicks = [{ x: 4 * 16 + 3, y: 60, z: -6 * 16 + 2, delay: 4 }];
    before.entities = [{ type: 'mob', mob: 'cow', x: 70, y: 64, z: -90 } as never];
    before.blockEntities = [{ x: 70, y: 65, z: -90, type: 'furnace' } as never];
    before.modified = true;
    const save = JSON.parse(JSON.stringify(shallowSave(encodeChunk(before), 3)));
    const read = decodeChunk({ ...save, runs: Uint16Array.from(Object.values(save.runs)), biomes: Uint8Array.from(Object.values(save.biomes)), ticks: Int32Array.from(Object.values(save.ticks)) });
    expect(read.shallow).toBe(true);
    const after = deepen(read, gen.under!(4, -6));
    expect(after.shallow).toBe(false);
    for (let y = 0; y < MAX_Y; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const was = before.get(x, y, z), is = after.get(x, y, z);
      if (was !== is && !(was === B.BEDROCK && is === B.DEEPSLATE && y <= 4)) throw new Error(`${x} ${y} ${z}: ${B.BLOCKS[was].name} became ${B.BLOCKS[is].name}`);
    }
    for (let i = 0; i < 256; i++) expect(after.get(i & 15, MIN_Y, i >> 4)).toBe(B.BEDROCK);
    expect(after.entities).toEqual(before.entities); expect(after.blockEntities).toEqual(before.blockEntities);
    expect(after.pendingTicks).toContainEqual(before.pendingTicks[0]);
    expect(after.modified).toBe(true);
    // Saved again it is a chunk of today, and comes back the same without the generator.
    const again = decodeChunk(encodeChunk(after));
    expect(again.shallow).toBe(false);
    expect(hashSections(again.sections)).toBe(hashSections(after.sections));
    // Next to land made from nothing it fits, down to the bottom.
    expect(hashSections(after.sections.slice(0, SECTION_ZERO))).toBe(hashSections(g.sections.slice(0, SECTION_ZERO)));
  });

  it('superflat ones stay where they were; new ones lie on the bottom, as in Java', () => {
    const top = (version: number) => { const g = createGenerator('blockbound:overworld', 5, version + FLAT).generate(2, 2), c = new Chunk(2, 2, g.sections, g.biomes); let y = MAX_Y - 1; while (y > MIN_Y && c.get(4, y, 4) === B.AIR) y--; return [y, B.BLOCKS[c.get(4, y, 4)].name]; };
    expect(top(3)).toEqual([3, 'blockbound:grass_block']);
    expect(top(CURRENT_GENERATOR)).toEqual([-61, 'blockbound:grass_block']);
  });
});

describe('vines of new land', () => {
  it('hang on something, and do not fall by themselves', () => {
    const g = new OverworldGenerator(seedFromString('doors'), CURRENT_GENERATOR), w = new World();
    expect(biomeById(g.land!.near(8, 8).biome).name).toBe('blockbound:mangrove_swamp');
    for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) { const r = g.generate(x, z); w.addChunk(new Chunk(x, z, r.sections, r.biomes)); }
    let all = 0; const loose: string[] = [];
    for (let z = -32; z < 48; z++) for (let x = -32; x < 48; x++) for (let y = 60; y < 100; y++) {
      const id = w.getBlock(x, y, z);
      if (B.BLOCKS[id].survive !== 'vine') continue;
      all++;
      if (!canSurvive(w, x, y, z, id)) loose.push(`${x} ${y} ${z}`);
    }
    expect(all).toBeGreaterThan(1000);
    // (On the seam of two chunks one now and then has to be let be.)
    for (const l of loose) expect(l.split(' ').some((v, i) => i !== 1 && (((+v % 16) + 16) % 16) % 15 === 0), l).toBe(true);
    expect(loose.length / all).toBeLessThan(0.03);
  }, 60_000);
});
