import { describe, expect, it } from 'vitest';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import * as B from '../../src/world/blocks';
import { biomeById, biomeByName } from '../../src/world/biomes';
import { MIN_Y, SEA_LEVEL, SECTION_ZERO } from '../../src/world/constants';
import { hashSections, oldLand } from './helpers';

const SEED = 12345;
/** Worlds of version 2, from long before the land went below y 0: they keep all of this (the ground of newer ones: deep.test.ts). */
const OLD = 2;
const gen = new OverworldGenerator(SEED, OLD);
const cache = new Map<string, GeneratedChunk>();
function chunk(cx: number, cz: number): GeneratedChunk {
  const k = `${cx},${cz}`;
  let c = cache.get(k);
  if (!c) cache.set(k, c = gen.generate(cx, cz));
  return c;
}
function block(c: GeneratedChunk, x: number, y: number, z: number): number {
  if (y < MIN_Y || y > 255) return -1;
  return c.sections[(y >> 4) + SECTION_ZERO]?.[((y & 15) << 8) | (z << 4) | x] ?? B.AIR;
}
function countIn(c: GeneratedChunk, ids: Set<number>, filter?: (y: number) => boolean): number {
  let n = 0;
  for (let sy = 0; sy < 16; sy++) {
    const s = c.sections[sy + SECTION_ZERO];
    if (!s) continue;
    for (let i = 0; i < 4096; i++) if (ids.has(s[i]) && (!filter || filter(sy * 16 + (i >> 8)))) n++;
  }
  return n;
}

/** Chunks whose 16x16 columns are all of `biome` (found from cheap climate samples). */
const biomeChunks = new Map<string, [number, number][]>();
function chunksOf(biome: string, want = 2): [number, number][] {
  const found = biomeChunks.get(biome);
  if (found && found.length >= want) return found;
  const id = biomeByName(`blockbound:${biome}`)!.id;
  const out: [number, number][] = [];
  for (let r = 0; r < 4000 && out.length < want; r += 48) {
    for (let a = 0; a < 64 && out.length < want; a++) {
      const x = Math.round(Math.cos(a / 64 * Math.PI * 2) * r), z = Math.round(Math.sin(a / 64 * Math.PI * 2) * r);
      if (gen.climateAt(x, z).biome !== id) continue;
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      if (out.some(([px, pz]) => px === cx && pz === cz)) continue;
      const c = chunk(cx, cz);
      if (c.biomes.every((b) => b === id)) out.push([cx, cz]);
    }
  }
  biomeChunks.set(biome, out);
  return out;
}

describe('stage 2 generation: biomes', () => {
  it('generates every required biome somewhere, none dominating', () => {
    const counts = new Map<string, number>();
    let total = 0;
    for (let z = -6000; z <= 6000; z += 96) for (let x = -6000; x <= 6000; x += 96) {
      const name = biomeById(gen.climateAt(x, z).biome).name.slice('blockbound:'.length);
      counts.set(name, (counts.get(name) ?? 0) + 1);
      total++;
    }
    const required = ['plains', 'forest', 'birch_forest', 'dark_forest', 'taiga', 'snowy_plains', 'snowy_taiga', 'desert', 'savanna', 'jungle',
      'swamp', 'badlands', 'river', 'ocean', 'deep_ocean', 'beach'];
    for (const b of required) expect(counts.get(b) ?? 0, b).toBeGreaterThan(0);
    const mountains = ['windswept_hills', 'jagged_peaks', 'stony_peaks', 'snowy_slopes', 'meadow'].reduce((s, b) => s + (counts.get(b) ?? 0), 0);
    expect(mountains / total).toBeGreaterThan(0.02);
    for (const [b, n] of counts) expect(n / total, b).toBeLessThan(0.25);
    const ocean = [...counts].filter(([b]) => b.includes('ocean')).reduce((s, [, n]) => s + n, 0) / total;
    expect(ocean).toBeGreaterThan(0.2);
    expect(ocean).toBeLessThan(0.6);
  });

  it('blends terrain across biome borders without cliffs', () => {
    // Height steps between neighbouring columns, outside mountains.
    const same: number[] = [], border: number[] = [];
    for (let i = 0; i < 20000; i++) {
      const x = (Math.imul(i, 2654435761) >>> 0) % 8000 - 4000, z = (Math.imul(i, 40503) >>> 0) % 8000 - 4000;
      const a = biomeById(gen.climateAt(x, z).biome), b = biomeById(gen.climateAt(x + 1, z).biome);
      if (a.category === 'mountain' || b.category === 'mountain' || a.category === 'badlands' || b.category === 'badlands') continue;
      const d = Math.abs(gen.surfaceAt(x, z) - gen.surfaceAt(x + 1, z));
      (a.id === b.id ? same : border).push(d);
    }
    const p95 = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length * 0.95)];
    expect(border.length).toBeGreaterThan(50);
    expect(p95(same)).toBeLessThanOrEqual(2);
    expect(p95(border)).toBeLessThanOrEqual(4);
  });

  it('places the biome\'s own trees and plants', { timeout: 20_000 }, () => {
    const LOGS: Record<string, number> = {
      forest: B.blockIdByName('blockbound:oak_log'), birch_forest: B.blockIdByName('blockbound:birch_log'),
      taiga: B.blockIdByName('blockbound:spruce_log'), jungle: B.blockIdByName('blockbound:jungle_log'),
      savanna: B.blockIdByName('blockbound:acacia_log'), dark_forest: B.blockIdByName('blockbound:dark_oak_log'),
    };
    for (const [biome, log] of Object.entries(LOGS)) {
      const cs = chunksOf(biome, 3);
      expect(cs.length, biome).toBeGreaterThan(0);
      const n = cs.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([log])), 0);
      expect(n, `${biome} logs`).toBeGreaterThan(0);
    }
    const desert = chunksOf('desert', 6);
    const cactus = desert.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.CACTUS, B.DEAD_BUSH])), 0);
    expect(cactus).toBeGreaterThan(0);
    const anyLog = new Set(Object.values(LOGS));
    expect(desert.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), anyLog), 0)).toBe(0);
    const plains = chunksOf('plains', 3);
    expect(plains.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.SHORT_GRASS, B.TALL_GRASS])), 0)).toBeGreaterThan(20);
    const snowy = chunksOf('snowy_plains', 2);
    expect(snowy.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.SNOW])), 0)).toBeGreaterThan(100);
  });
});

describe('stage 2 generation: underground', () => {
  const N = 4;
  const all: GeneratedChunk[] = [];
  for (let cz = -N; cz < N; cz++) for (let cx = -N; cx < N; cx++) all.push(chunk(cx, cz));
  const oreY = (id: number) => {
    const ys: number[] = [];
    for (const c of all) for (let sy = 0; sy < 16; sy++) {
      const s = c.sections[sy + SECTION_ZERO];
      if (s) for (let i = 0; i < 4096; i++) if (s[i] === id) ys.push(sy * 16 + (i >> 8));
    }
    return ys;
  };
  const mean = (v: number[]) => v.reduce((s, y) => s + y, 0) / v.length;

  it('places ores at their vanilla depths', () => {
    const coal = oreY(B.COAL_ORE), iron = oreY(B.IRON_ORE), copper = oreY(B.COPPER_ORE), gold = oreY(B.GOLD_ORE);
    const redstone = oreY(B.REDSTONE_ORE), lapis = oreY(B.LAPIS_ORE), diamond = oreY(B.DIAMOND_ORE);
    for (const [name, v] of Object.entries({ coal, iron, copper, gold, redstone, lapis, diamond })) expect(v.length, name).toBeGreaterThan(0);
    expect(Math.max(...diamond)).toBeLessThanOrEqual(20); // blob radius can reach a little above the 16 limit
    expect(Math.max(...redstone)).toBeLessThanOrEqual(20);
    expect(Math.max(...gold)).toBeLessThanOrEqual(36);
    expect(Math.max(...lapis)).toBeLessThanOrEqual(36);
    expect(Math.max(...iron)).toBeLessThanOrEqual(68 + 136); // includes the mountain band
    // Relative abundance and depth ordering like vanilla.
    expect(coal.length).toBeGreaterThan(iron.length);
    expect(iron.length).toBeGreaterThan(gold.length);
    expect(gold.length).toBeGreaterThan(diamond.length);
    expect(mean(coal)).toBeGreaterThan(mean(iron));
    expect(mean(iron)).toBeGreaterThan(mean(diamond));
    // Ores only replace stone-type blocks, never fill air pockets.
    for (const c of all) for (let y = 1; y < 120; y += 7) for (let z = 0; z < 16; z += 5) for (let x = 0; x < 16; x += 5) {
      const id = block(c, x, y, z);
      if (B.getBlock(id).name.endsWith('_ore')) expect(B.IS_SOLID[id]).toBe(1);
    }
  });

  it('emeralds only in mountains, extra gold in badlands', () => {
    const plains = chunksOf('plains', 3);
    expect(plains.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.EMERALD_ORE])), 0)).toBe(0);
    const peaks = [...chunksOf('jagged_peaks', 2), ...chunksOf('windswept_hills', 2)];
    expect(peaks.length).toBeGreaterThan(0);
    expect(peaks.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.EMERALD_ORE])), 0)).toBeGreaterThan(0);
    const badlands = chunksOf('badlands', 2);
    expect(badlands.length).toBeGreaterThan(0);
    const highGold = badlands.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.GOLD_ORE]), (y) => y > 36), 0);
    expect(highGold).toBeGreaterThan(0);
    const plainsHighGold = plains.reduce((s, [cx, cz]) => s + countIn(chunk(cx, cz), new Set([B.GOLD_ORE]), (y) => y > 36), 0);
    expect(plainsHighGold).toBe(0);
  });

  it('carves caves of several kinds without flooding them', () => {
    let air = 0, deepAir = 0;
    for (const c of all) for (let sy = 0; sy < 4; sy++) {
      const s = c.sections[sy + SECTION_ZERO];
      if (!s) continue;
      for (let i = 0; i < 4096; i++) if (s[i] === B.AIR) { air++; if (sy * 16 + (i >> 8) < 20) deepAir++; }
    }
    const frac = air / (all.length * 4096 * 4);
    expect(frac).toBeGreaterThan(0.02);
    expect(frac).toBeLessThan(0.15);
    expect(deepAir).toBeGreaterThan(0); // caves at different elevations
    // The floor stays intact, and so does the one they had at y 0 (now of deepslate).
    for (const c of all) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { expect(block(c, x, MIN_Y, z)).toBe(B.BEDROCK); expect(block(c, x, 0, z)).toBe(B.DEEPSLATE); }
  });

  it('never leaves still water or lava hanging next to air (unless it is a ticked spring)', () => {
    const get = (wx: number, y: number, wz: number) => block(chunk(wx >> 4, wz >> 4), wx & 15, y, wz & 15);
    let springs = 0;
    for (let cz = -3; cz < 3; cz++) for (let cx = -3; cx < 3; cx++) {
      const c = chunk(cx, cz);
      const ticked = new Set(c.fluidTicks ?? []);
      springs += ticked.size;
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) for (let y = MIN_Y + 1; y < 200; y++) {
        const id = block(c, x, y, z);
        if (!B.FLUID_KIND[id] || ticked.has((y << 8) | (z << 4) | x)) continue;
        const wx = cx * 16 + x, wz = cz * 16 + z;
        expect(get(wx, y - 1, wz), `below ${wx} ${y} ${wz}`).not.toBe(B.AIR);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(get(wx + dx, y, wz + dz), `beside ${wx} ${y} ${wz}`).not.toBe(B.AIR);
      }
    }
    expect(springs).toBeGreaterThan(0); // waterfalls and lavafalls exist
  });
});

describe('stage 2 generation: water and borders', () => {
  it('oceans are open water at sea level over a sloped floor; rivers carry water', () => {
    const ocean = chunksOf('deep_ocean', 1)[0];
    expect(ocean).toBeDefined();
    const c = chunk(ocean[0], ocean[1]);
    let floorMin = 255, floorMax = 0;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      // Water fills up to and including SEA_LEVEL (frozen oceans: ice on top).
      expect(B.isWater(block(c, x, SEA_LEVEL, z)) || block(c, x, SEA_LEVEL, z) === B.ICE).toBe(true);
      expect(block(c, x, SEA_LEVEL + 1, z)).toBe(B.AIR);
      let y = SEA_LEVEL;
      while (y > 0 && (B.isWater(block(c, x, y, z)) || !B.IS_SOLID[block(c, x, y, z)])) y--;
      floorMin = Math.min(floorMin, y); floorMax = Math.max(floorMax, y);
    }
    expect(floorMax).toBeLessThan(SEA_LEVEL - 15); // deep
    const river = chunksOf('river', 1)[0];
    expect(river).toBeDefined();
    const rc = chunk(river[0], river[1]);
    let water = 0;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) if (B.isWater(block(rc, x, SEA_LEVEL, z))) water++;
    expect(water).toBeGreaterThan(128);
  });

  it('has no seams at chunk borders: height steps match those inside chunks', () => {
    const top = (wx: number, wz: number) => {
      const c = chunk(wx >> 4, wz >> 4);
      let y = 255;
      while (y > 0 && !B.IS_SOLID[block(c, wx & 15, y, wz & 15)] && !B.FLUID_KIND[block(c, wx & 15, y, wz & 15)]) y--;
      return y;
    };
    let borderSum = 0, borderN = 0, innerSum = 0, innerN = 0;
    for (let z = -64; z < 64; z++) for (let x = -64; x < 63; x++) {
      const d = Math.abs(top(x, z) - top(x + 1, z));
      if (((x + 1) & 15) === 0) { borderSum += d; borderN++; } else { innerSum += d; innerN++; }
    }
    expect(borderSum / borderN).toBeLessThan((innerSum / innerN) * 1.5 + 0.25);
  });

  it('is deterministic: fixed fingerprints for the current generator', () => {
    const g2 = new OverworldGenerator(SEED, OLD);
    for (const [cx, cz] of [[0, 0], [-7, 3], [12, -9]]) {
      expect(hashSections(g2.generate(cx, cz).sections)).toBe(hashSections(chunk(cx, cz).sections));
    }
    // Pinned so accidental generator changes are noticed: an intentional
    // change of the terrain must bump CURRENT_GENERATOR and keep old worlds on
    // their version. Plants that only stand on it, column by column, leave no
    // seam and may simply be added (Stage 5: seagrass), and so may infested
    // stone, which nobody can tell from the stone it replaces.
    expect(hashSections(oldLand(chunk(0, 0).sections)).toString(16)).toMatchSnapshot();
    expect(hashSections(oldLand(chunk(-7, 3).sections)).toString(16)).toMatchSnapshot();
    // With its silverfish taken out, the mountain chunk is the one there was before them.
    const plain = chunk(-7, 3).sections.map((s) => (s ? s.map((id) => (id === B.INFESTED_STONE ? B.STONE : id)) : s));
    expect(hashSections(oldLand(plain)).toString(16)).toBe('f02359a6');
  });
});
