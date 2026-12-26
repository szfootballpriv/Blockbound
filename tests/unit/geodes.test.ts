import { describe, expect, it } from 'vitest';
import * as B from '../../src/world/blocks';
import { ICE_CAVES } from '../../src/world/biomes';
import { MIN_Y, SECTION_ZERO } from '../../src/world/constants';
import type { GeneratedChunk } from '../../src/world/gen/ChunkGenerator';
import { GEODE_CHANCE } from '../../src/world/gen/features/geodes';
import { OverworldGenerator } from '../../src/world/gen/TerrainGenerator';
import { hashSections } from './helpers';

/** Amethyst geodes of worlds made since Stage 12 (generator version 6). */
const id = (n: string) => B.blockByName(`blockbound:${n}`)!.id;
const AMETHYST = id('amethyst_block'), BUDDING = id('budding_amethyst'), CALCITE = id('calcite'), BASALT = id('smooth_basalt');
const STEP = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] } as const;

const gen = new OverworldGenerator(2026, 6);
type Geode = NonNullable<ReturnType<NonNullable<typeof gen.geodes>['from']>>;
const found: { cx: number; cz: number; g: Geode }[] = [];
let looked = 0;
for (let cz = 0; cz < 60; cz++) for (let cx = 0; cx < 60; cx++, looked++) { const g = gen.geodes!.from(cx, cz); if (g) found.push({ cx, cz, g }); }

/** The land round a geode. */
function around({ cx, cz, g }: (typeof found)[number]) {
  const chunks = new Map<string, GeneratedChunk>();
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) chunks.set(`${cx + dx},${cz + dz}`, gen.generate(cx + dx, cz + dz));
  const get = (x: number, y: number, z: number) => chunks.get(`${x >> 4},${z >> 4}`)?.sections[(y >> 4) + SECTION_ZERO]?.[(y & 15) << 8 | (z & 15) << 4 | (x & 15)] ?? B.AIR;
  const all: { x: number; y: number; z: number; id: number }[] = [];
  for (let y = Math.max(MIN_Y, g.y - 8); y <= g.y + 16; y++) for (let z = g.z - 8; z <= g.z + 16; z++) for (let x = g.x - 8; x <= g.x + 16; x++) all.push({ x, y, z, id: get(x, y, z) });
  return { get, all, of: (i: number) => all.filter((b) => b.id === i) };
}
// Those in ice caves have more calcite about them, and other crystals.
const icy = (g: Geode) => { for (let i = -24; i <= 32; i += 8) for (let k = -24; k <= 32; k += 8) for (let y = -24; y <= 32; y += 4) if (gen.land!.below(g.x + i, g.y + y, g.z + k) === ICE_CAVES) return true; return false; };
const five = found.filter(({ g }) => !icy(g)).slice(0, 5).map(around);

describe('amethyst geodes', () => {
  it('there is about one for every twenty-four chunks, fewer where caves and seas are, all between y -58 and 30', () => {
    expect(found.length / looked).toBeGreaterThan(0.45 / GEODE_CHANCE);
    expect(found.length / looked).toBeLessThan(1.25 / GEODE_CHANCE);
    for (const { g } of found) { expect(g.y).toBeGreaterThanOrEqual(MIN_Y + 6); expect(g.y).toBeLessThanOrEqual(30); }
    expect(Math.min(...found.map((f) => f.g.y))).toBeLessThan(-30);
    expect(Math.max(...found.map((f) => f.g.y))).toBeGreaterThan(10);
  });

  it('a shell of smooth basalt, calcite within it, amethyst within that, and a hollow in the middle', () => {
    for (const { all, of } of five) {
      expect(of(BASALT).length).toBeGreaterThan(100);
      expect(of(CALCITE).length).toBeGreaterThan(80);
      expect(of(AMETHYST).length).toBeGreaterThan(60);
      const mid = (ids: number[]) => { const l = all.filter((b) => ids.includes(b.id)); return [l.reduce((s, b) => s + b.x, 0) / l.length, l.reduce((s, b) => s + b.y, 0) / l.length, l.reduce((s, b) => s + b.z, 0) / l.length]; };
      const [mx, my, mz] = mid([AMETHYST, BUDDING]);
      const far = (i: number) => { const l = of(i); return l.reduce((s, b) => s + Math.hypot(b.x - mx, b.y - my, b.z - mz), 0) / l.length; };
      expect(far(AMETHYST)).toBeLessThan(far(CALCITE));
      expect(far(CALCITE)).toBeLessThan(far(BASALT));
      const open = all.filter((b) => (b.id === B.AIR || B.stOf(b.id, 'crystal') || B.FLUID_KIND[b.id]) && Math.hypot(b.x - mx, b.y - my, b.z - mz) < 3).length;
      expect(open).toBeGreaterThan(60);
    }
  });

  it('about one in twelve of the amethyst buds, and what grows there stands on it, looking away', () => {
    let gem = 0, bud = 0;
    const kinds = new Map<string, number>();
    for (const { all, get, of } of five) {
      gem += of(AMETHYST).length; bud += of(BUDDING).length;
      for (const b of all) {
        const c = B.stOf(b.id, 'crystal');
        if (!c || !c.of.includes('amethyst')) continue;
        kinds.set(c.of, (kinds.get(c.of) ?? 0) + 1);
        const [dx, dy, dz] = STEP[c.facing];
        expect(get(b.x - dx, b.y - dy, b.z - dz), `${b.x} ${b.y} ${b.z}`).toBe(BUDDING);
      }
    }
    expect(bud / (bud + gem)).toBeGreaterThan(0.05);
    expect(bud / (bud + gem)).toBeLessThan(0.13);
    expect([...kinds.keys()].sort()).toEqual(['amethyst_cluster', 'large_amethyst_bud', 'medium_amethyst_bud', 'small_amethyst_bud']);
  });

  it('is the same whichever chunk is made first, with no seam where chunks meet', () => {
    const { cx, cz } = found[0], other = new OverworldGenerator(2026, 6);
    for (const [dx, dz] of [[1, 1], [0, 1], [1, 0], [0, 0]]) expect(hashSections(other.generate(cx + dx, cz + dz).sections)).toBe(hashSections(gen.generate(cx + dx, cz + dz).sections));
  });

  it('worlds from before have none', () => {
    const before = new OverworldGenerator(2026, 5);
    expect(before.geodes).toBeNull();
    const { cx, cz } = found[0], c = before.generate(cx, cz);
    for (const s of c.sections) if (s) expect(s.includes(BUDDING)).toBe(false);
  });
});
