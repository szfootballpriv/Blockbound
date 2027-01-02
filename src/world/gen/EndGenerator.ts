import * as B from '../blocks';
import * as BIO from '../biomes';
import { growPlant } from '../chorus';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';
import { arrivalCells, fountainCells, gatewayCells, isletCells, pillarCells, pillarsOf, type Cell, type Pillar } from './end/places';
import { END_TOP, EndShape } from './end/shape';
import { ProtoChunk } from './proto';
import { hashInts, Random } from './random';
import { Structures, type Land } from './structures';
import { END_CITY } from './structures/endCity';
import { Page } from './structures/page';

/**
 * The End: end stone in the void (end/shape.ts), the pillars and the
 * fountain of the middle island (end/places.ts), and on the outer islands
 * chorus, the odd gateway home, islets, and the cities.
 */
const KEPT = 256;
/** What features of a chunk write into it and its neighbours: x, y, z, id. */
type Edits = number[];

export class EndGenerator implements ChunkGenerator {
  readonly id = 'blockbound:the_end';
  readonly shape: EndShape;
  readonly pillars: readonly Pillar[];
  /** The height of the rim of the fountain. */
  readonly fountain: number;
  readonly structures: Structures;
  private readonly bares = new Map<number, Uint8Array | null>();
  private readonly features = new Map<number, Edits>();
  private readonly middle = new Map<number, Cell[]>();

  constructor(readonly seed: number, readonly version = 5, bare = false) {
    this.shape = new EndShape(seed);
    this.pillars = pillarsOf(seed);
    this.fountain = Math.max(this.surface(0, 0), 40);
    const put = (cells: Iterable<Cell>) => { for (const c of cells) { const k = keyOf(c[0] >> 4, c[2] >> 4); (this.middle.get(k) ?? this.middle.set(k, []).get(k)!).push(c); } };
    for (const p of this.pillars) put(pillarCells(p));
    put(fountainCells(this.fountain, false));
    put(arrivalCells());
    const land: Land = {
      seed, surface: (x, z) => this.surface(x, z), biome: (x, z) => this.shape.biomeAt(x, z), wet: () => false, lake: () => false,
      column: (x, z) => { const b = this.bare(x >> 4, z >> 4), col = (z & 15) << 4 | (x & 15); return (y) => !!b && y >= 0 && y < END_TOP && b[y << 8 | col] === 1; },
    };
    this.structures = new Structures(bare ? [] : [END_CITY], land, null, () => []);
  }

  private keep<T>(m: Map<number, T>, cx: number, cz: number, make: () => T): T {
    const key = keyOf(cx, cz);
    let v = m.get(key);
    if (v !== undefined) return v;
    v = make();
    if (m.size >= KEPT) { let n = KEPT >> 2; for (const k of m.keys()) { m.delete(k); if (--n <= 0) break; } }
    m.set(key, v);
    return v;
  }
  private bare(cx: number, cz: number): Uint8Array | null {
    return this.keep(this.bares, cx, cz, () => { const out = new Uint8Array(END_TOP * 256); return this.shape.rock(cx, cz, out) ? out : null; });
  }
  /** Is there any rock in a chunk? */
  rocky(cx: number, cz: number): boolean { return !!this.bare(cx, cz); }
  /** The highest rock of a column, 0 where there is none. */
  surface(x: number, z: number): number {
    const b = this.bare(x >> 4, z >> 4), col = (z & 15) << 4 | (x & 15);
    if (b) for (let y = END_TOP - 1; y > 0; y--) if (b[y << 8 | col]) return y;
    return 0;
  }
  biomeAt(x: number, z: number): number { return this.shape.biomeAt(x, z); }

  /** The gateway home that stands in a chunk by itself, if one does (vanilla end_gateway_return, one in 700). */
  gatewayIn(cx: number, cz: number): { x: number; y: number; z: number } | null {
    const r = new Random(hashInts(this.seed, cx, cz, 0x6a7e));
    if (r.nextInt(700) || this.shape.biomeAt(cx * 16 + 8, cz * 16 + 8) !== BIO.END_HIGHLANDS) return null;
    const x = cx * 16 + r.nextInt(16), z = cz * 16 + r.nextInt(16), top = this.surface(x, z);
    return top ? { x, y: top + 1 + 3 + r.nextInt(7), z } : null;
  }

  /** What grows and floats from a chunk on, all of it from bare land. */
  private decorate(cx: number, cz: number): Edits {
    const biome = this.shape.biomeAt(cx * 16 + 8, cz * 16 + 8), out: Edits = [], r = new Random(hashInts(this.seed, cx, cz, 0xe4d));
    if (biome === BIO.SMALL_END_ISLANDS) {
      if (r.nextInt(14)) return out;
      for (let n = r.nextInt(4) ? 1 : 2; n > 0; n--) for (const c of isletCells(cx * 16 + r.nextInt(16), 55 + r.nextInt(16), cz * 16 + r.nextInt(16), r)) out.push(...c);
      return out;
    }
    if (biome !== BIO.END_HIGHLANDS) return out;
    const gate = this.gatewayIn(cx, cz);
    if (gate) for (const c of gatewayCells(gate.x, gate.y, gate.z)) out.push(...c);
    const grown = new Map<string, number>();
    const g = {
      get: (x: number, y: number, z: number) => grown.get(`${x},${y},${z}`) ?? (y < END_TOP && y >= 0 && this.bare(x >> 4, z >> 4)?.[y << 8 | (z & 15) << 4 | (x & 15)] ? B.END_STONE : B.AIR),
      set: (x: number, y: number, z: number, id: number) => { grown.set(`${x},${y},${z}`, id); },
    };
    for (let n = r.nextInt(5); n > 0; n--) {
      const x = cx * 16 + r.nextInt(16), z = cz * 16 + r.nextInt(16), top = this.surface(x, z);
      if (top && g.get(x, top + 1, z) === B.AIR && !(gate && Math.abs(gate.x - x) < 12 && Math.abs(gate.z - z) < 12)) growPlant(g, x, top + 1, z, r);
    }
    for (const [k, id] of grown) { const [x, y, z] = k.split(',').map(Number); out.push(x, y, z, id); }
    return out;
  }

  generate(cx: number, cz: number): GeneratedChunk {
    const chunk = new ProtoChunk(cx, cz), bare = this.bare(cx, cz);
    chunk.biomes.fill(this.shape.biomeAt(cx * 16, cz * 16));
    const tops = new Int32Array(256);
    if (bare) for (let y = 0; y < END_TOP; y++) for (let i = 0; i < 256; i++) if (bare[y << 8 | i]) { chunk.set(i & 15, y, i >> 4, B.END_STONE); tops[i] = y; }
    if (cx * cx + cz * cz <= 100) for (const [x, y, z, id] of this.middle.get(keyOf(cx, cz)) ?? []) chunk.set(x & 15, y, z & 15, id);
    else {
      // Chorus of two plants that meet keeps to what was there first; the cities go through all of it.
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const e = this.keep(this.features, cx + dx, cz + dz, () => this.decorate(cx + dx, cz + dz));
        for (let i = 0; i < e.length; i += 4) {
          const x = e[i] - cx * 16, z = e[i + 2] - cz * 16;
          if (x >= 0 && z >= 0 && x < 16 && z < 16 && (chunk.get(x, e[i + 1], z) === B.AIR || e[i + 3] === B.BEDROCK || e[i + 3] === B.END_GATEWAY)) chunk.set(x, e[i + 1], z, e[i + 3]);
        }
      }
    }
    const page = new Page(chunk, tops, this.seed);
    this.structures.draw(page);
    page.done();
    const left = page.left;
    return { cx, cz, sections: chunk.sections, biomes: chunk.biomes, fluidTicks: new Int32Array(0), ...(left.blockEntities.length || left.mobs.length ? { left } : {}) };
  }

  findSpawnColumn(): { x: number; z: number } { return { x: 100, z: 0 }; }
}
const keyOf = (cx: number, cz: number): number => (cx + 0x1000000) * 0x2000000 + (cz + 0x1000000);
