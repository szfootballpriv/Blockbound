import * as B from '../../blocks';
import { AIR } from '../../blocks';
import { CRYSTALS } from '../../caveBlocks';
import { CHUNK_SIZE, MIN_Y } from '../../constants';
import { FractalNoise } from '../noise';
import { Random, hashFloat, hashInts } from '../random';
import type { ProtoChunk } from '../proto';

/**
 * Amethyst geodes (vanilla GeodeFeature): one for every 24 chunks, between
 * six blocks above the bottom and y 30. Three or four points near each other
 * share a hollow; round it lie amethyst, calcite and smooth basalt, and
 * nearly every one has a crack to look in by. What is where follows from the
 * seed and the place alone, so that every chunk it reaches into agrees.
 */
export const GEODE_CHANCE = 24;
const LOWEST = MIN_Y + 6, HIGHEST = 30;
const inv = (n: number): number => 1 / Math.sqrt(n);
/** How far a geode can reach from where it starts (vanilla: 16 at the most). */
const BEFORE = 8, BEYOND = 16;

interface Geode {
  x: number; y: number; z: number;
  points: readonly [x: number, y: number, z: number, off: number][];
  /** Where it is cracked, and how wide. */
  crack: readonly [number, number, number][] | null; wide: number;
  /** From the hollow outwards. */
  hollow: number; inner: number; middle: number; outer: number;
}
const enum Part { None, Hollow, Amethyst, Budding, Calcite, Basalt }
const SIDES = [['down', 0, -1, 0], ['up', 0, 1, 0], ['north', 0, 0, -1], ['south', 0, 0, 1], ['west', -1, 0, 0], ['east', 1, 0, 0]] as const;
const loose = (id: number): boolean => id !== B.BEDROCK;

export class Geodes {
  private readonly noise: FractalNoise;
  private readonly known = new Map<number, Geode | null>();
  private readonly salt: number;
  private readonly calcite = B.blockByName('blockbound:calcite')!.id;
  private readonly basalt = B.blockByName('blockbound:smooth_basalt')!.id;
  private readonly amethyst = B.blockByName('blockbound:amethyst_block')!.id;
  private readonly budding = B.blockByName('blockbound:budding_amethyst')!.id;

  /** `rock`: is there solid ground here, whatever caves and lakes there are? */
  constructor(readonly seed: number, private readonly rock: (x: number, y: number, z: number) => boolean) {
    this.salt = hashInts(seed, 0x6e0de);
    this.noise = new FractalNoise(this.salt, 1);
  }

  /** The geode that starts in a chunk, if one does. */
  from(cx: number, cz: number): Geode | null {
    const key = (cx + 0x200000) * 0x400000 + cz + 0x200000;
    let g = this.known.get(key);
    if (g === undefined) {
      if (this.known.size > 4096) this.known.clear();
      this.known.set(key, g = this.plan(cx, cz));
    }
    return g;
  }

  private plan(cx: number, cz: number): Geode | null {
    if (hashInts(this.salt, cx, cz) % GEODE_CHANCE !== 0) return null;
    const r = new Random(hashInts(this.salt, cx, cz, 1)), n = 3 + r.nextInt(2), k = n / 6;
    const x = cx * CHUNK_SIZE + r.nextInt(CHUNK_SIZE), z = cz * CHUNK_SIZE + r.nextInt(CHUNK_SIZE), y = LOWEST + r.nextInt(HIGHEST - LOWEST + 1);
    const wide = inv(2 + r.next() / 2 + (n > 3 ? k : 0)), cracked = r.next() < 0.95;
    const points: Geode['points'][number][] = [];
    let open = 0;
    for (let i = 0; i < n; i++) {
      const p = [x + 4 + r.nextInt(3), y + 4 + r.nextInt(3), z + 4 + r.nextInt(3)] as const;
      // Not in a cave, a lake or the sea: one point may stand free, no more.
      if (!this.rock(...p) && ++open > 1) return null;
      points.push([...p, 1 + r.nextInt(2)]);
    }
    const way = r.nextInt(4), l = n * 2 + 1, [a, b] = [[l, 0], [0, l], [l, l], [0, 0]][way];
    return {
      x, y, z, points, wide, crack: cracked ? [7, 5, 1].map((h) => [x + a, y + h, z + b] as const).map(([p, q, s]) => [p, q, s]) : null,
      hollow: inv(1.7), inner: inv(2.2 + k), middle: inv(3.2 + k), outer: inv(4.2 + k),
    };
  }

  /** What a geode makes of a block. */
  private part(g: Geode, x: number, y: number, z: number): Part {
    const d = this.noise.sample3(x / 16, y / 16, z / 16) * 0.05;
    let near = 0, gap = 0;
    for (const [px, py, pz, off] of g.points) near += inv((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2 + off) + d;
    if (near < g.outer) return Part.None;
    if (g.crack && near < g.hollow) {
      for (const [px, py, pz] of g.crack) gap += inv((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2 + 2) + d;
      if (gap >= g.wide) return Part.Hollow;
    }
    if (near >= g.hollow) return Part.Hollow;
    if (near >= g.inner) return hashFloat(this.salt, x, y, z, 2) < 0.083 ? Part.Budding : Part.Amethyst;
    return near >= g.middle ? Part.Calcite : Part.Basalt;
  }

  /** Every geode's share of a chunk. */
  draw(c: ProtoChunk): void {
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const g = this.from(c.cx + dx, c.cz + dz);
      if (!g) continue;
      const x0 = Math.max(ox, g.x - BEFORE), x1 = Math.min(ox + CHUNK_SIZE - 1, g.x + BEYOND), z0 = Math.max(oz, g.z - BEFORE), z1 = Math.min(oz + CHUNK_SIZE - 1, g.z + BEYOND);
      if (x0 > x1 || z0 > z1) continue;
      const y0 = Math.max(MIN_Y + 1, g.y - BEFORE), y1 = g.y + BEYOND;
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const p = this.part(g, x, y, z);
        if (p !== Part.None) c.setWorld(x, y, z, p === Part.Hollow ? AIR : p === Part.Amethyst ? this.amethyst : p === Part.Budding ? this.budding : p === Part.Calcite ? this.calcite : this.basalt, loose);
      }
      // Water and lava that the crack let in come through it.
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        if (!B.FLUID_KIND[c.getWorld(x, y, z)]) continue;
        if (SIDES.some(([, sx, sy, sz]) => sy <= 0 && this.part(g, x + sx, y + sy, z + sz) === Part.Hollow)) c.fluidTicks.push(y << 8 | (z - oz) << 4 | (x - ox));
      }
      // Buds and clusters: on about a third of the budding blocks, on the first side with room.
      for (let y = y0; y <= y1; y++) for (let z = z0 - 1; z <= z1 + 1; z++) for (let x = x0 - 1; x <= x1 + 1; x++) {
        if (hashFloat(this.salt, x, y, z, 3) >= 0.35 || this.part(g, x, y, z) !== Part.Budding) continue;
        const side = SIDES.find(([, sx, sy, sz]) => this.part(g, x + sx, y + sy, z + sz) === Part.Hollow);
        if (!side) continue;
        const [facing, sx, sy, sz] = side, of = CRYSTALS[hashInts(this.salt, x, y, z, 4) % 4];
        if (c.getWorld(x + sx, y + sy, z + sz) === AIR) c.setWorld(x + sx, y + sy, z + sz, B.stBlock({ kind: 'crystal', of, facing, wet: false }), loose);
      }
    }
  }
}
