import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import * as BIO from '../../src/world/biomes';
import { MIN_Y, SEA_LEVEL, SECTION_ZERO } from '../../src/world/constants';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { holds } from '../../src/world/growths';
import { hashSections } from './helpers';

/** Reefs, kelp, sea pickles, icebergs and glow lichen in worlds made since Stage 12 (generator version 6). */
const gen = new OverworldGenerator(2026, 6);
/** Chunks well inside a kind of sea, looked for from the middle of the world outwards. */
function seas(biome: number, want: number, ok: (cx: number, cz: number) => boolean = () => true): [number, number][] {
  const out: [number, number][] = [];
  for (let r = 1; r < 90 && out.length < want; r++) for (let a = -r; a <= r && out.length < want; a++) for (const [gx, gz] of [[a, -r], [a, r], [-r, a], [r, a]]) {
    const cx = gx * 5, cz = gz * 5;
    if (out.length < want && [-16, 8, 32].every((dx) => [-16, 8, 32].every((dz) => gen.climateAt(cx * 16 + dx, cz * 16 + dz).biome === biome)) && ok(cx, cz)) out.push([cx, cz]);
  }
  return out;
}
class Land {
  readonly chunks = new Map<string, GeneratedChunk>();
  constructor(cx: number, cz: number, readonly n = 1) { for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) this.chunks.set(`${cx + dx},${cz + dz}`, gen.generate(cx + dx, cz + dz)); }
  getBlock = (x: number, y: number, z: number): number => this.chunks.get(`${x >> 4},${z >> 4}`)?.sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] ?? B.AIR;
}
type Seen = { x: number; y: number; z: number; id: number };
/** Every block in the middle chunk. */
function inside(l: Land, cx: number, cz: number, y0 = MIN_Y, y1 = 100): Seen[] {
  const out: Seen[] = [];
  for (let y = y0; y <= y1; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) out.push({ x: cx * 16 + x, y, z: cz * 16 + z, id: l.getBlock(cx * 16 + x, y, cz * 16 + z) });
  return out;
}

describe('what grows in the seas', () => {
  it('warm oceans have reefs of all five corals, with fans, plants and sea pickles; everything on them holds', () => {
    const kinds = new Set<string>(), corals = new Set<string>(), spots = seas(BIO.WARM_OCEAN, 4, (cx, cz) => gen.seas!.from(cx, cz).length > 100);
    expect(spots.length).toBeGreaterThan(1);
    for (const [cx, cz] of spots) {
      const l = new Land(cx, cz);
      for (const { x, y, z, id } of inside(l, cx, cz, 20, SEA_LEVEL)) {
        const s = B.ST_STATE[id];
        if (!s || !/coral|pickle/.test(s.kind)) continue;
        kinds.add(s.kind === 'coral' ? s.shape : s.kind);
        if ('of' in s) corals.add(s.of as string);
        if ('dead' in s) expect(s.dead).toBe(false);
        if (s.kind === 'coral_block') continue;
        expect((s as { wet: boolean }).wet).toBe(true);
        // (A later reef may stand where an earlier one's fan clung.)
        expect(holds(l, x, y, z, id), `${B.BLOCKS[id].name} ${x} ${y} ${z}`).toBe(true);
      }
    }
    expect([...corals].sort()).toEqual(['brain', 'bubble', 'fire', 'horn', 'tube']);
    expect([...kinds].sort()).toEqual(['coral_block', 'fan', 'pickle', 'plant', 'wall_coral']);
  }, 30_000); // (Oceans are far apart in the new land.)

  it('kelp stands in the other seas, rooted and never out of the water, growing at its tip; none where it is warm or frozen', () => {
    const count = (biome: number, n: number) => {
      let tips = 0, tall = 0;
      for (const [cx, cz] of seas(biome, n)) {
        const l = new Land(cx, cz, 0);
        for (const { x, y, z, id } of inside(l, cx, cz, 10, SEA_LEVEL + 1)) {
          const k = B.stOf(id, 'kelp');
          if (!k) continue;
          tall++;
          expect(y).toBeLessThan(SEA_LEVEL);
          expect(holds(l, x, y, z, id)).toBe(true);
          expect(k.part === 'plant').toBe(!!B.stOf(l.getBlock(x, y + 1, z), 'kelp'));
          if (k.part === 'tip') { tips++; expect(l.getBlock(x, y + 1, z)).toBe(B.WATER); }
        }
      }
      return [tips, tall] as const;
    };
    for (const b of [BIO.OCEAN, BIO.COLD_OCEAN]) { const [tips, tall] = count(b, 14); expect(tips, BIO.biomeById(b).name).toBeGreaterThan(20); expect(tall / tips).toBeGreaterThan(2.5); }
    expect(count(BIO.WARM_OCEAN, 4)[1]).toBe(0);
    expect(count(BIO.FROZEN_OCEAN, 4)[1]).toBe(0);
  }, 30_000);

  it('icebergs of packed ice drift in frozen oceans, under and over the water', () => {
    const spots = seas(BIO.FROZEN_OCEAN, 3, (cx, cz) => gen.seas!.from(cx, cz).length > 300);
    expect(spots.length).toBeGreaterThan(0);
    let blue = 0;
    for (const [cx, cz] of spots) {
      const l = new Land(cx, cz), plan = gen.seas!.from(cx, cz), ys = plan.map((p) => p[1]);
      expect(Math.max(...ys)).toBeGreaterThan(SEA_LEVEL + 1);
      expect(Math.min(...ys)).toBeLessThan(SEA_LEVEL - 1);
      let there = 0, wanted = 0;
      for (const [x, y, z, id] of plan) if (y > gen.surfaceAt(x, z)) { wanted++; if (l.getBlock(x, y, z) === id) there++; if (id === B.BLUE_ICE) blue++; }
      expect(there / wanted).toBeGreaterThan(0.95);
    }
    void blue;
  });

  it('glow lichen clings to stone under the ground, everywhere', () => {
    let seen = 0;
    const l = new Land(0, 0, 2);
    for (let i = 0; i < 9; i++) for (const { x, y, z, id } of inside(l, i % 3 - 1, Math.floor(i / 3) - 1)) {
      const g = B.stOf(id, 'growth');
      if (!g) continue;
      seen++;
      expect(g.of).toBe('glow_lichen');
      expect(y).toBeLessThanOrEqual(gen.surfaceAt(x, z) - 11);
      expect(holds(l, x, y, z, id)).toBe(true);
    }
    expect(seen / 9).toBeGreaterThan(2);
    expect(seen / 9).toBeLessThan(200);
  });

  it('is the same whichever chunk is made first', () => {
    const [cx, cz] = seas(BIO.WARM_OCEAN, 1, (x, z) => gen.seas!.from(x, z).length > 100)[0], other = new OverworldGenerator(2026, 6);
    for (const [dx, dz] of [[1, 1], [0, 1], [1, 0], [0, 0]]) expect(hashSections(other.generate(cx + dx, cz + dz).sections)).toBe(hashSections(gen.generate(cx + dx, cz + dz).sections));
  });
});
