import { describe, expect, it } from 'vitest';
import { CURRENT_GENERATOR, OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { seedFromString } from '../../src/world/gen/random';
import { SimplexNoise } from '../../src/world/gen/noise';
import * as B from '../../src/world/blocks';
import { MIN_Y, SEA_LEVEL, SECTION_ZERO, sectionIndex } from '../../src/world/constants';
import { hashSections } from './helpers';

describe('seeds', () => {
  it('parses numeric seeds as numbers and text with Java hashCode', () => {
    expect(seedFromString('12345')).toBe(12345);
    expect(seedFromString('-7')).toBe(-7);
    expect(seedFromString('hello')).toBe(99162322); // "hello".hashCode() in Java
    expect(seedFromString('  hello ')).toBe(99162322);
    expect(seedFromString('9999999999')).toBe(seedFromString('9999999999'));
  });
  it('produces a random seed for blank input', () => {
    const a = seedFromString(''), b = seedFromString('');
    expect(Number.isInteger(a)).toBe(true);
    expect(a).not.toBe(b);
  });
  it('noise is deterministic per seed', () => {
    const n1 = new SimplexNoise(42), n2 = new SimplexNoise(42), n3 = new SimplexNoise(43);
    expect(n1.noise2(12.3, -4.5)).toBe(n2.noise2(12.3, -4.5));
    expect(n1.noise3(1.1, 2.2, 3.3)).toBe(n2.noise3(1.1, 2.2, 3.3));
    expect(n1.noise2(12.3, -4.5)).not.toBe(n3.noise2(12.3, -4.5));
  });
});

describe('terrain generation', () => {
  it('generates identical chunks for the same seed', () => {
    const a = new OverworldGenerator(1234, CURRENT_GENERATOR), b = new OverworldGenerator(1234, CURRENT_GENERATOR);
    for (const [cx, cz] of [[0, 0], [5, -3], [-20, 17], [100, 100]]) {
      expect(hashSections(a.generate(cx, cz).sections)).toBe(hashSections(b.generate(cx, cz).sections));
      expect(Array.from(a.generate(cx, cz).biomes)).toEqual(Array.from(b.generate(cx, cz).biomes));
    }
  });

  it('is independent of generation order', () => {
    const a = new OverworldGenerator(777, CURRENT_GENERATOR);
    const first = hashSections(a.generate(3, 3).sections);
    for (let i = -2; i <= 2; i++) a.generate(3 + i, 3 - i);
    const b = new OverworldGenerator(777, CURRENT_GENERATOR);
    b.generate(4, 3); b.generate(3, 4);
    expect(hashSections(b.generate(3, 3).sections)).toBe(first);
    expect(hashSections(a.generate(3, 3).sections)).toBe(first);
  });

  it('generates different worlds for different seeds', () => {
    const a = new OverworldGenerator(1, CURRENT_GENERATOR), b = new OverworldGenerator(2, CURRENT_GENERATOR);
    let diff = 0;
    for (let i = 0; i < 8; i++) if (hashSections(a.generate(i, 0).sections) !== hashSections(b.generate(i, 0).sections)) diff++;
    expect(diff).toBeGreaterThan(6);
  });

  it('has bedrock at its lowest block everywhere, y=-64', () => {
    const g = new OverworldGenerator(99, CURRENT_GENERATOR);
    const c = g.generate(2, -1);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { expect(c.sections[0]![sectionIndex(x, 0, z)]).toBe(B.BEDROCK); expect(MIN_Y).toBe(-64); }
  });

  it('contains all required Stage 1 terrain blocks across a region', () => {
    const g = new OverworldGenerator(seedFromString('blockbound'), CURRENT_GENERATOR);
    const found = new Set<number>();
    const heights: number[] = [];
    for (let cz = -12; cz <= 12; cz += 2) for (let cx = -12; cx <= 12; cx += 2) {
      const c = g.generate(cx, cz);
      for (const s of c.sections) if (s) for (const id of s) found.add(id);
      heights.push(g.surfaceAt(cx * 16 + 8, cz * 16 + 8));
    }
    for (const id of [B.GRASS_BLOCK, B.DIRT, B.STONE, B.BEDROCK, B.SAND, B.WATER, B.OAK_LOG, B.OAK_LEAVES, B.SHORT_GRASS]) {
      expect(found.has(id), B.getBlock(id).name).toBe(true);
    }
    // Terrain variation: oceans below sea level and hills well above it.
    expect(Math.min(...heights)).toBeLessThan(SEA_LEVEL);
    expect(Math.max(...heights)).toBeGreaterThan(SEA_LEVEL + 20);
  }, 20_000); // 169 chunks: some 3 s alone, longer beside other suites

  it('builds mountains with high peaks somewhere', () => {
    const g = new OverworldGenerator(seedFromString('blockbound'), CURRENT_GENERATOR);
    let max = 0;
    for (let z = -3000; z <= 3000; z += 40) for (let x = -3000; x <= 3000; x += 40) max = Math.max(max, g.surfaceAt(x, z));
    expect(max).toBeGreaterThan(130);
  });

  it('fills oceans with water up to sea level', () => {
    const g = new OverworldGenerator(5, CURRENT_GENERATOR);
    let checked = 0;
    for (let x = -2000; x < 2000 && checked < 3; x += 64) {
      const s = { height: g.surfaceAt(x, 0) };
      if (s.height >= SEA_LEVEL - 3) continue;
      const cx = Math.floor(x / 16), lx = ((x % 16) + 16) % 16;
      const c = g.generate(cx, 0);
      const at = (y: number) => c.sections[(y >> 4) + SECTION_ZERO]?.[sectionIndex(lx, y & 15, 0)] ?? B.AIR;
      expect([B.WATER, B.ICE]).toContain(at(SEA_LEVEL));
      expect(at(SEA_LEVEL + 1)).toBe(B.AIR);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('grows trees whose parts are consistent across chunk borders', { timeout: 20_000 }, () => {
    // Every log stands on dirt or another log, or is a big oak's limb joined to
    // another log (looked up in the next chunk where it lies there).
    const g = new OverworldGenerator(seedFromString('forest test'), CURRENT_GENERATOR);
    const made = new Map<string, ReturnType<typeof g.generate>>();
    const at = (x: number, y: number, z: number): number => {
      const key = `${x >> 4},${z >> 4}`;
      if (!made.has(key)) made.set(key, g.generate(x >> 4, z >> 4));
      return made.get(key)!.sections[(y >> 4) + SECTION_ZERO]?.[sectionIndex(x & 15, y & 15, z & 15)] ?? B.AIR;
    };
    const LOGS: number[] = [B.OAK_LOG, B.BIRCH_LOG, B.SPRUCE_LOG, B.JUNGLE_LOG];
    let logs = 0;
    const loose: number[][] = [];
    for (let z = -64; z < 80; z++) for (let x = -64; x < 80; x++) for (let y = 1; y < 255; y++) {
      if (!LOGS.includes(at(x, y, z))) continue;
      logs++;
      const below = at(x, y - 1, z);
      if (below === B.DIRT || LOGS.includes(below)) continue;
      let joined = false;
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy || dz) && LOGS.includes(at(x + dx, y + dy, z + dz))) joined = true;
      if (!joined) loose.push([x, y, z, below]);
    }
    expect(loose).toEqual([]);
    expect(logs).toBeGreaterThan(20);
  });

  it('finds a dry spawn column', () => {
    const g = new OverworldGenerator(seedFromString('blockbound'), CURRENT_GENERATOR);
    const s = g.findSpawnColumn();
    expect(g.surfaceAt(s.x, s.z)).toBeGreaterThan(SEA_LEVEL);
  });

  it('generates a chunk quickly', async () => {
    // As the game runs it: bundled. (Vitest looks up every imported constant anew each time it is read, which the inner loops here do millions of times.)
    const { build } = await import('vite');
    const out = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: false, target: 'es2022', lib: { entry: 'src/world/gen/TerrainGenerator.ts', formats: ['cjs'], fileName: 'gen' } } });
    const code = [out].flat().flatMap((o) => ('output' in o ? o.output : [])).map((o) => (o.type === 'chunk' ? o.code : '')).join('');
    const m = { exports: {} as { OverworldGenerator: typeof OverworldGenerator } };
    new Function('module', 'exports', code)(m, m.exports);
    const g = new m.exports.OverworldGenerator(3, CURRENT_GENERATOR), took: number[] = [];
    for (let i = 0; i < 40; i++) { const t = performance.now(); g.generate(i, 7); took.push(performance.now() - t); }
    expect(hashSections(g.generate(3, 7).sections)).toBe(hashSections(new OverworldGenerator(3, CURRENT_GENERATOR).generate(3, 7).sections));
    expect(took.sort((a, b) => a - b)[20]).toBeLessThan(25);
  });
});
