import * as B from '../blocks';
import { FLUID_KIND } from '../blocks';
import * as BIO from '../biomes';
import { COLUMN_AREA, SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO } from '../constants';
import { canSurvive } from '../rules';
import type { ChunkGenerator, GeneratedChunk } from './ChunkGenerator';
import { placeBlob, type BlobFeature } from './features/ores';
import { decorate, mayReplace, type Over, type Terrain } from './nether/features';
import { LAVA_SURFACE, NETHER_TOP, NetherNoise } from './nether/noise';
import { NetherStructures } from './nether/structures';
import { Sheet } from './nether/structures/draw';
import { hashInts, Random } from './random';
import { Ruins } from './ruins';

/**
 * The Nether (vanilla noise settings "nether"): rock and caverns between two
 * floors of bedrock, a sea of lava up to y 31, and five biomes that lay their
 * own ground on it. A chunk is made in three steps: the bare terrain, a pure
 * function of the seed; the ores, blobs and features that start in it or in a
 * neighbour (nether/features.ts); and a look at whether everything that grows
 * still has something to grow on.
 */

/** Bare terrain is kept in a byte per block. */
const BARE = [B.AIR, B.BEDROCK, B.NETHERRACK, B.LAVA, B.SOUL_SAND, B.SOUL_SOIL, B.BASALT, B.BLACKSTONE, B.GRAVEL, B.CRIMSON.nylium, B.WARPED.nylium, B.CRIMSON.wartBlock, B.WARPED.wartBlock];
const enum K { Air, Bedrock, Rock, Lava, Sand, Soil, Basalt, Blackstone, Gravel, Crimson, Warped, Wart, WarpedWart }
interface Bare { blocks: Uint8Array; biomes: Uint8Array }
const VOLUME = NETHER_TOP * COLUMN_AREA;
const KEPT = 192;

const only = (...ids: number[]) => { const a = new Uint8Array(B.BLOCK_COUNT); for (const id of ids) a[id] = 1; return a; };
const ROCK = only(B.NETHERRACK), DEBRIS_IN = only(B.NETHERRACK, B.BASALT, B.BLACKSTONE);
const DELTAS = (b: number) => b === BIO.BASALT_DELTAS, ELSEWHERE = (b: number) => b !== BIO.BASALT_DELTAS;
type Vein = Pick<BlobFeature, 'block' | 'size' | 'count' | 'replace'> & { lo: number; hi: number; in: (biome: number) => boolean };
/** Vanilla OreFeatures and NetherPlacements: blobs a chunk, their size and their heights. */
const VEINS: Vein[] = [
  { block: B.MAGMA_BLOCK, size: 33, count: 4, lo: 27, hi: 36, in: ELSEWHERE, replace: ROCK },
  { block: B.SOUL_SAND, size: 12, count: 12, lo: 0, hi: 31, in: (b) => b === BIO.SOUL_SAND_VALLEY, replace: ROCK },
  { block: B.GRAVEL, size: 33, count: 2, lo: 5, hi: 41, in: ELSEWHERE, replace: ROCK },
  { block: B.BLACKSTONE, size: 33, count: 2, lo: 5, hi: 31, in: ELSEWHERE, replace: ROCK },
  { block: B.NETHER_GOLD_ORE, size: 10, count: 10, lo: 10, hi: 117, in: ELSEWHERE, replace: ROCK },
  { block: B.NETHER_QUARTZ_ORE, size: 14, count: 16, lo: 10, hi: 117, in: ELSEWHERE, replace: ROCK },
  { block: B.NETHER_GOLD_ORE, size: 10, count: 20, lo: 10, hi: 117, in: DELTAS, replace: ROCK },
  { block: B.NETHER_QUARTZ_ORE, size: 14, count: 32, lo: 10, hi: 117, in: DELTAS, replace: ROCK },
];

export class NetherGenerator implements ChunkGenerator {
  readonly id = 'blockbound:the_nether';
  private readonly noise: NetherNoise;
  private readonly bares = new Map<number, Bare>();
  private readonly features = new Map<number, { early: number[]; late: number[] }>();
  private readonly terrain: Terrain = {
    block: (x, y, z) => (y < 0 || y >= NETHER_TOP ? B.AIR : BARE[this.bare(x >> 4, z >> 4).blocks[y << 8 | (z & 15) << 4 | (x & 15)]]),
    biome: (x, z) => this.bare(x >> 4, z >> 4).biomes[(z & 15) << 4 | (x & 15)],
  };

  readonly structures: NetherStructures;
  /** Ruined portals, in worlds that have them (generator version 3). */
  readonly ruins: Ruins | null;

  constructor(readonly seed: number, readonly version = 2, bare = false) {
    this.noise = new NetherNoise(seed);
    this.structures = new NetherStructures(seed, (x, z) => this.noise.biomeAt(x, z));
    this.structures.none = bare;
    this.ruins = version < 3 || bare ? null : new Ruins(seed, {
      // Not where a fortress or a bastion may be: the one would cut through the other.
      land: (x, z) => (this.structures.near(x >> 4, z >> 4).length ? null : 'nether'), surface: () => NETHER_TOP - 1, cold: () => false,
      column: (x, z) => (y) => { const id = this.terrain.block(x, y, z); return id !== B.AIR && !FLUID_KIND[id]; },
    });
  }

  biomeAt(x: number, z: number): number { return this.noise.biomeAt(x, z); }
  /** A block before ores and features. */
  bareBlock(x: number, y: number, z: number): number { return this.terrain.block(x, y, z); }

  private keep<T>(m: Map<number, T>, cx: number, cz: number, make: () => T): T {
    const key = (cx + 0x100000) * 0x200000 + (cz + 0x100000);
    let v = m.get(key);
    if (v) return v;
    v = make();
    if (m.size >= KEPT) { let n = KEPT >> 2; for (const k of m.keys()) { m.delete(k); if (--n <= 0) break; } }
    m.set(key, v);
    return v;
  }

  private last: { cx: number; cz: number; bare: Bare } | null = null;
  private bare(cx: number, cz: number): Bare {
    const l = this.last;
    if (l && l.cx === cx && l.cz === cz) return l.bare;
    const bare = this.keep(this.bares, cx, cz, () => this.makeBare(cx, cz));
    this.last = { cx, cz, bare };
    return bare;
  }

  /** Rock, lava and bedrock, and the ground of each biome (vanilla SurfaceRuleData.nether). */
  private makeBare(cx: number, cz: number): Bare {
    const blocks = new Uint8Array(VOLUME), biomes = new Uint8Array(COLUMN_AREA), n = this.noise;
    n.rock(cx, cz, blocks);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = cx * 16 + x, wz = cz * 16 + z, col = z << 4 | x, biome = biomes[col] = n.biomeAt(wx, wz);
      const h = hashInts(this.seed, wx, wz, 0xbed);
      const floor = 1 + h % 5, roof = 127 - (h >>> 8) % 5;
      const deep = Math.floor(3 + n.depth.sample2(wx / 36, wz / 36) * 2.75 + ((h >>> 16) & 255) / 1024);
      const sandy = n.state.noise2(wx / 16, wz / 16) >= 0, patchy = n.patch.sample2(wx / 32, wz / 32) >= -0.012;
      const soulful = n.soul.sample2(wx / 110, wz / 110) >= -0.012, stony = n.gravel.sample2(wx / 110, wz / 110) >= -0.012;
      const bare = n.bare.sample2(wx / 8, wz / 8) >= 0.38, warty = n.wart.sample2(wx / 9, wz / 9) >= 0.42;

      let depth = 0; // blocks of ground since the last air above; lava does not count
      let hang = -1; // how far down this mass is known to go, looked at no further than it matters
      for (let y = NETHER_TOP - 1; y >= 0; y--) {
        const i = y << 8 | col;
        if (y >= roof || y < floor) { blocks[i] = K.Bedrock; depth++; continue; }
        if (!blocks[i]) {
          if (y < LAVA_SURFACE) blocks[i] = K.Lava; else { depth = 0; }
          hang = -1;
          continue;
        }
        depth++;
        let k: number = K.Rock;
        if (y < NETHER_TOP - 5) {
          const under = depth <= Math.max(1, deep), top = depth === 1;
          if (biome === BIO.BASALT_DELTAS || biome === BIO.SOUL_SAND_VALLEY) {
            if (hang < 0) hang = y;
            while (hang > 0 && y - hang < 8 && blocks[(hang - 1) << 8 | col]) hang--;
            const over = y - hang < Math.max(1, deep);
            if (biome === BIO.BASALT_DELTAS) {
              if (over) k = K.Basalt;
              else if (under) k = patchy && y >= 30 && y <= 35 ? K.Gravel : sandy ? K.Basalt : K.Blackstone;
            } else if (over) k = sandy ? K.Sand : K.Soil;
            else if (under) k = patchy && y >= 30 && y <= 35 ? K.Gravel : sandy ? K.Sand : K.Soil;
          } else if (top && y >= 31 && biome !== BIO.NETHER_WASTES) {
            if (!bare) k = biome === BIO.CRIMSON_FOREST ? warty ? K.Wart : K.Crimson : warty ? K.WarpedWart : K.Warped;
          } else if (biome === BIO.NETHER_WASTES && under && y >= 30 && y <= 35) {
            if (soulful) k = K.Sand; else if (top && stony) k = K.Gravel;
          }
        }
        blocks[i] = k;
      }
    }
    return { blocks, biomes };
  }

  /** Ore veins, and in the deltas the lumps of basalt and blackstone the rock is full of. */
  private placeOres(out: Uint16Array, cx: number, cz: number, scx: number, scz: number): void {
    const biomes = this.bare(scx, scz).biomes, dx = (scx - cx) * 16, dz = (scz - cz) * 16;
    const target = { setWorld: (x: number, y: number, z: number, id: number, replace: (p: number) => boolean) => {
      if (x < 0 || z < 0 || x > 15 || z > 15 || y < 1 || y > 126) return;
      const i = y << 8 | z << 4 | x;
      if (replace(out[i])) out[i] = id;
    } };
    const r = new Random(hashInts(this.seed, scx, scz, 0x07e));
    for (const [block, count] of [[B.BASALT, 75], [B.BLACKSTONE, 25]]) for (let i = 0; i < count; i++) {
      const x = r.nextInt(16), z = r.nextInt(16), y0 = r.nextInt(128), rx = 3 + r.nextInt(5), ry = 3 + r.nextInt(5), rz = 3 + r.nextInt(5);
      if (biomes[z << 4 | x] !== BIO.BASALT_DELTAS) continue;
      const far = Math.max(rx, ry, rz), mx = x + dx, mz = z + dz;
      if (mx + rx < 0 || mx - rx > 15 || mz + rz < 0 || mz - rz > 15) continue;
      let y = y0;
      while (y > 1 && this.bare(scx, scz).blocks[y << 8 | z << 4 | x] !== K.Rock) y--;
      for (let a = Math.max(0, mx - rx); a <= Math.min(15, mx + rx); a++) for (let c = Math.max(0, mz - rz); c <= Math.min(15, mz + rz); c++) {
        const left = Math.min(ry, far - Math.abs(a - mx) - Math.abs(c - mz));
        for (let b = Math.max(1, y - left); b <= Math.min(126, y + left); b++) { const j = b << 8 | c << 4 | a; if (out[j] === B.NETHERRACK) out[j] = block; }
      }
    }
    VEINS.forEach((v, k) => {
      for (let i = 0; i < v.count; i++) {
        const h = hashInts(this.seed, scx, scz, k, i), x = h & 15, z = (h >>> 4) & 15, y = v.lo + ((h >>> 8) & 0xffff) % (v.hi - v.lo + 1);
        if (v.in(biomes[z << 4 | x])) placeBlob(target, v as unknown as BlobFeature, x + dx, y, z + dz, hashInts(h, k));
      }
    });
    // Ancient debris (vanilla ScatteredOreFeature, twice): a few blocks and only where no air touches them.
    const d = new Random(hashInts(this.seed, scx, scz, 0xdeb));
    for (const [size, height] of [[3, () => 8 + Math.floor((d.next() + d.next()) * 8.5)], [2, () => 8 + d.nextInt(112)]] as const) {
      const x = d.nextInt(16), z = d.nextInt(16), y = height();
      for (let i = d.nextInt(size + 1), j = 0; j < i; j++) {
        const off = () => Math.round((d.next() - d.next()) * Math.min(j, 7));
        const px = x + off(), py = y + off(), pz = z + off();
        if (this.buried(scx * 16 + px, py, scz * 16 + pz)) target.setWorld(px + dx, py, pz + dz, B.ANCIENT_DEBRIS, (p) => DEBRIS_IN[p] === 1);
      }
    }
  }
  private buried(x: number, y: number, z: number): boolean {
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const id = this.terrain.block(x + dx, y + dy, z + dz);
      if (id === B.AIR || FLUID_KIND[id]) return false;
    }
    return true;
  }

  generate(cx: number, cz: number): GeneratedChunk {
    const bare = this.bare(cx, cz), out = new Uint16Array(VOLUME);
    for (let i = 0; i < VOLUME; i++) out[i] = BARE[bare.blocks[i]];
    const lists: { early: number[]; late: number[] }[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) lists.push(this.keep(this.features, cx + dx, cz + dz, () => decorate(this.terrain, this.seed, cx + dx, cz + dz)));
    const grown: number[] = [], lava: number[] = [];
    const take = (edits: number[]) => {
      for (let i = 0; i < edits.length; i += 5) {
        const x = edits[i] - cx * 16, z = edits[i + 2] - cz * 16;
        if (x < 0 || z < 0 || x > 15 || z > 15) continue;
        const at = edits[i + 1] << 8 | z << 4 | x, id = edits[i + 3];
        if (!mayReplace(edits[i + 4] as Over, out[at])) continue;
        out[at] = id;
        if (FLUID_KIND[id]) lava.push(at);
        else if (B.BLOCKS[id].survive !== 'none') grown.push(at);
      }
    };
    for (const l of lists) take(l.early);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.placeOres(out, cx, cz, cx + dx, cz + dz);
    for (const l of lists) take(l.late);
    // Fortresses and bastions stand in all of it; what they were built through may have lost its hold.
    const sheet = new Sheet(out, cx, cz);
    const ruined = this.ruins?.draw({
      cx, cz, get: (x, y, z) => sheet.get(x, y, z), chest: (c) => { sheet.left.blockEntities.push(c); },
      set: (x, y, z, id) => { sheet.set(x, y, z, id); if (id === B.LAVA) lava.push(y << 8 | (z & 15) << 4 | (x & 15)); },
    });
    if (this.structures.draw(sheet) || ruined) for (let at = 256; at < VOLUME; at++) if (out[at] && B.BLOCKS[out[at]].survive !== 'none') grown.push(at);

    // Where one feature took the ground from under another, what stood on it goes. Up from the bottom, then down for what hangs.
    const world = { getBlock: (x: number, y: number, z: number) => (x < 0 || z < 0 || x > 15 || z > 15 || y < 0 || y >= NETHER_TOP ? B.AIR : out[y << 8 | z << 4 | x]) };
    grown.sort((a, b) => a - b);
    const check = (at: number) => { const id = out[at]; if (B.BLOCKS[id].survive !== 'none' && !canSurvive(world, at & 15, at >> 8, (at >> 4) & 15, id)) out[at] = B.AIR; };
    for (const at of grown) check(at);
    for (let i = grown.length - 1; i >= 0; i--) check(grown[i]);

    // Nylium under something that shuts out the light is netherrack before long: so from the start.
    for (let at = 256 * 30; at < VOLUME - 256; at++) if ((out[at] === B.CRIMSON.nylium || out[at] === B.WARPED.nylium) && B.IS_OPAQUE[out[at + 256]]) out[at] = B.NETHERRACK;

    const sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
    for (let s = 0; s < NETHER_TOP >> 4; s++) sections[s + SECTION_ZERO] = out.slice(s * SECTION_VOLUME, (s + 1) * SECTION_VOLUME);
    // Lava that can still run on does so once somebody is near.
    const open = (at: number, d: number) => out[at + d] === B.AIR;
    const ticks = lava.filter((at) => FLUID_KIND[out[at]] && (open(at, -256) || (at & 15) === 0 || (at & 15) === 15 || (at & 240) === 0 || (at & 240) === 240 || open(at, 1) || open(at, -1) || open(at, 16) || open(at, -16)));
    return { cx, cz, sections, biomes: bare.biomes.slice(), fluidTicks: Int32Array.from(ticks), ...(sheet.left.blockEntities.length || sheet.left.mobs.length ? { left: sheet.left } : {}) };
  }

  /** Open ground near the middle of the world, for whoever arrives without a portal. */
  findSpawnColumn(): { x: number; z: number } {
    for (let d = 0; d < 256; d += 8) for (let a = 0; a < 8; a++) {
      const x = Math.round(Math.cos(a * Math.PI / 4) * d), z = Math.round(Math.sin(a * Math.PI / 4) * d);
      for (let y = 100; y > LAVA_SURFACE; y--) if (this.bareBlock(x, y - 1, z) !== B.AIR && this.bareBlock(x, y - 1, z) !== B.LAVA && this.bareBlock(x, y, z) === B.AIR && this.bareBlock(x, y + 1, z) === B.AIR) return { x, z };
    }
    return { x: 0, z: 0 };
  }
}
