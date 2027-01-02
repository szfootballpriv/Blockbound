import { breath } from './breath';
import * as B from '../blocks';
import { DRIPSTONE_CAVES, ICE_CAVES, biomeById, type BiomeDef } from '../biomes';
import { columnOver, CURRENT } from '../bubbles';
import { CHUNK_SIZE, LAND_TOP, MIN_Y, SEA_LEVEL } from '../constants';
import type { GeneratedChunk } from './ChunkGenerator';
import { Caves, type CaveColumn } from './caves';
import { BIG_COPPER, DEEP_ORE_FEATURES, ICE_BED, blobReach, icy, placeBlob } from './features/ores';
import { ProtoChunk, hash4, hashF } from './proto';
import { Random } from './random';

/**
 * The underground as it is since Stage 8.6: bedrock at -64, deepslate that
 * turns into stone between y 8 and 0, the caves (caves.ts) and what is in
 * them, ores at the heights they have in Java Edition.
 *
 * New worlds (generator version 4) use it from the surface down. Older worlds
 * keep all they had above y 0 and only get what `under` makes, below it.
 */
const ROCK = new Uint8Array(B.BLOCK_COUNT);
for (const id of [B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE, B.DEEPSLATE, B.TUFF]) ROCK[id] = 1;
/** What stands beside a spring. */
const BESIDE = new Uint8Array(ROCK);
for (const id of [B.DIRT, B.GRAVEL]) BESIDE[id] = 1;
const VEIN = [0, B.COPPER_ORE, B.RAW_COPPER_BLOCK, B.GRANITE, B.DEEP_ORE.iron, B.RAW_IRON_BLOCK, B.TUFF];
const LAVA_TOP = -54;

export interface Land {
  /** The top of the land at a column, caves aside. */
  surface(x: number, z: number): number;
  biome(x: number, z: number): number;
  /** The biome down below, in worlds whose caves have their own (version 6). */
  below?(x: number, y: number, z: number): number;
}

export class Deep {
  readonly caves: Caves;
  private one: CaveColumn;

  constructor(readonly seed: number, private land: Land, private old: boolean, private readonly roof = LAND_TOP) {
    this.caves = new Caves(seed, (x, z) => land.surface(x, z), old);
    this.one = { x: 0, z: 0, top: 0, levels: new Float64Array(0), shafts: [], ravine: null };
  }

  /** The rock of a column up to `top`, before anything is cut into it. */
  fill(c: ProtoChunk, x: number, z: number, top: number): void {
    const wx = c.cx * CHUNK_SIZE + x, wz = c.cz * CHUNK_SIZE + z;
    for (let y = MIN_Y; y <= top; y++) {
      // Java's gradients: bedrock thins out from -64 to -59, deepslate from 0 to 8.
      if (y < MIN_Y + 5 && (y === MIN_Y || hashF(this.seed, wx, y, wz) < 1 - (y - MIN_Y) / 5)) c.set(x, y, z, B.BEDROCK);
      else c.set(x, y, z, y <= 0 || (y < 8 && hashF(this.seed ^ 0xdee9, wx, y, wz) < 1 - y / 8) ? B.DEEPSLATE : B.STONE);
    }
  }

  /**
   * What the caves make of one block: -1 where it stays, else air, water or
   * lava. `s` is the top of the land here, `sea` the height of the sea floor
   * where the sea stands on this column or within two of it (or null).
   */
  open(c: CaveColumn, y: number, s: number, sea: number | null): number {
    if (y > s || y <= MIN_Y) return -1;
    const d = this.caves.density(c, y, s - y);
    if (d >= 0) return -1;
    const what = this.caves.content(c.x, y, c.z, d);
    // Nothing but the sea's own water comes up to the sea.
    return what !== B.WATER && sea !== null && y >= sea - 2 && y <= SEA_LEVEL + 1 ? -1 : what;
  }
  /** The same for any block anywhere. */
  openAt(x: number, y: number, z: number, s: number, sea: number | null): number {
    if (y > s || y <= MIN_Y) return -1;
    if (!this.one.levels.length) this.one = this.caves.column(x, z, s);
    else if (this.one.x !== x || this.one.z !== z || this.one.top < s) this.caves.column(x, z, s, this.one);
    return this.open(this.one, y, s, sea);
  }

  /** Cut the caves and lay the great veins. `s` and `sea` as for `open`, by column. */
  carve(c: ProtoChunk, top: (x: number, z: number) => number, sea: (x: number, z: number) => number | null, extra?: (x: number, z: number) => ((y: number) => boolean) | null): void {
    let col: CaveColumn | undefined;
    for (let z = 0; z < CHUNK_SIZE; z++, breath.take?.()) for (let x = 0; x < CHUNK_SIZE; x++) {
      const wx = c.cx * CHUNK_SIZE + x, wz = c.cz * CHUNK_SIZE + z, s = top(x, z), floor = sea(x, z), also = extra?.(x, z);
      col = this.caves.column(wx, wz, s, col);
      for (let y = MIN_Y + 1, hi = this.old ? -1 : s; y <= hi; y++) {
        const cur = c.get(x, y, z);
        if (cur === B.BEDROCK || cur === B.AIR || B.FLUID_KIND[cur]) continue;
        let what = this.open(col, y, s, floor);
        if (what < 0 && also?.(y)) what = floor === null ? y < LAVA_TOP ? B.LAVA : this.caves.content(wx, y, wz, -1) : s < SEA_LEVEL && y <= SEA_LEVEL ? B.WATER : -1;
        if (what >= 0) { c.set(x, y, z, what); continue; }
        if (y <= 50 && ROCK[cur]) {
          const near = this.caves.veined(col, y), v = near ? this.caves.vein(col, y, near, hash4(this.seed ^ 0x7e19, wx, y, wz)) : 0;
          if (v) c.set(x, y, z, v === 1 && y < 8 && cur === B.DEEPSLATE ? B.DEEP_ORE.copper : VEIN[v]);
        }
      }
    }
  }

  /** Water and lava that have somewhere to go: they start to flow once the chunk is there. */
  flows(c: ProtoChunk, hi: (x: number, z: number) => number, beyond: (wx: number, y: number, wz: number) => number): void {
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z++, breath.take?.()) for (let x = 0; x < CHUNK_SIZE; x++) for (let y = MIN_Y + 1, top = hi(x, z); y <= top; y++) {
      if (!B.FLUID_KIND[c.get(x, y, z)]) continue;
      let falls = c.get(x, y - 1, z) === B.AIR;
      for (const [dx, dz] of SIDES) {
        if (falls) break;
        const X = x + dx, Z = z + dz;
        falls = ((X | Z) & ~15 ? beyond(ox + X, y, oz + Z) : c.get(X, y, Z)) === B.AIR;
      }
      if (falls) c.fluidTicks.push((y << 8) | (z << 4) | x);
    }
  }

  /** No vein lies over the topmost section that has anything in it. */
  private rockTop(c: ProtoChunk): number {
    let i = c.sections.length - 1;
    while (i > 0 && !c.sections[i]) i--;
    return Math.min(this.roof - 2, MIN_Y + i * 16 + 15);
  }

  ores(c: ProtoChunk): void {
    const biomes: BiomeDef[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) biomes.push(biomeById(this.land.biome((c.cx + dx) * 16 + 8, (c.cz + dz) * 16 + 8)));
    const air = (x: number, y: number, z: number) => c.getWorld(x, y, z) === B.AIR;
    const bare = (x: number, y: number, z: number) => air(x + 1, y, z) || air(x - 1, y, z) || air(x, y + 1, z) || air(x, y - 1, z) || air(x, y, z + 1) || air(x, y, z - 1);
    const x0 = c.cx * 16, z0 = c.cz * 16, top = this.old ? -1 : this.rockTop(c);
    const clip = { x: x0, z: z0, highest: Math.min(this.roof - 1, top) };
    const target = {
      feature: DEEP_ORE_FEATURES[0],
      setWorld: (x: number, y: number, z: number, id: number, ok: (prev: number) => boolean) => {
        if (y > top || y <= MIN_Y || (x - x0) & ~15 || (z - z0) & ~15) return;
        const cur = c.get(x - x0, y, z - z0), f = target.feature;
        if (!ok(cur)) return;
        // Java's discard_chance_on_air_exposure: some ores are seldom seen in the walls of caves.
        if (f.hidden && (f.hidden >= 1 || hashF(this.seed ^ 0xe905, x, y, z) < f.hidden) && bare(x, y, z)) return;
        c.set(x - x0, y, z - z0, cur === B.DEEPSLATE || cur === B.TUFF || (f === ICE_BED && y < 4) ? f.deep ?? id : id);
      },
    };
    DEEP_ORE_FEATURES.forEach((f, fi) => {
      target.feature = f;
      const metal = f.replace !== undefined && f.deep !== undefined && f.name !== 'infested', below = this.land.below, reach = blobReach(below && metal ? 20 : f.size);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!f.biomes(biomes[(dz + 1) * 3 + dx + 1])) continue;
        const scx = c.cx + dx, scz = c.cz + dz, count = f.count + (hashF(this.seed, scx, scz, fi * 977 + 77013) < f.extraChance ? 1 : 0);
        for (let i = 0; i < count; i++) {
          const h = hash4(this.seed ^ Math.imul(fi + 101, 0x3c6ef372), scx, scz, i), g = hash4(h, scx, scz, i);
          const x = scx * 16 + (h & 15), z = scz * 16 + ((h >>> 4) & 15), y = f.height((g & 0xffff) / 65536, (g >>> 16) / 65536);
          if (y <= MIN_Y || y - reach > top || x < x0 - reach || x > x0 + 15 + reach || z < z0 - reach || z > z0 + 15 + reach) continue;
          const seed = hash4(this.seed, x, y, z ^ (fi + 101)), cave = below ? below(x, y, z) : 0;
          // Ore lies in ice caves in stone of its own, and dripstone caves have the greater veins of copper (vanilla ice_cave_ore_*, ore_copper_large).
          if (cave === ICE_CAVES) {
            if (metal) { target.feature = ICE_BED; placeBlob(target, ICE_BED, x, y, z, seed ^ 0x1ce, MIN_Y + 1, clip); }
            placeBlob(target, target.feature = icy(f), x, y, z, seed, MIN_Y + 1, clip);
            target.feature = f;
          } else placeBlob(target, f.name === 'copper' && cave === DRIPSTONE_CAVES ? BIG_COPPER : f, x, y, z, seed, MIN_Y + 1, clip);
        }
      }
    });
  }

  /** Springs in the walls of caves (Java: water anywhere, lava mostly far down). */
  springs(c: ProtoChunk, top: (x: number, z: number) => number, wet: (x: number, z: number) => boolean): void {
    const tryAt = (i: number, fluid: number) => {
      const h = hash4(this.seed, c.cx, c.cz, i), g = hash4(h, c.cx, c.cz, i), x = 1 + h % 14, z = 1 + (h >>> 4) % 14, hi = this.old ? -2 : top(x, z);
      if (wet(x, z) && !this.old) return;
      const span = hi - MIN_Y - 8, u = (g & 0xffff) / 65536, y = MIN_Y + 8 + Math.floor((fluid === B.LAVA ? u * u * u : u) * span);
      if (!ROCK[c.get(x, y, z)] || !ROCK[c.get(x, y + 1, z)] || !ROCK[c.get(x, y - 1, z)]) return;
      let air = 0, rock = 0;
      for (const [dx, dz] of SIDES) { const n = c.get(x + dx, y, z + dz); if (n === B.AIR) air++; else if (BESIDE[n]) rock++; }
      if (air !== 1 || rock !== 3) return;
      c.set(x, y, z, fluid);
      c.fluidTicks.push((y << 8) | (z << 4) | x);
    };
    for (let i = 0; i < (this.old ? 14 : 40); i++) tryAt(0x5100 + i, B.WATER);
    for (let i = 0; i < (this.old ? 8 : 20); i++) tryAt(0x6100 + i, B.LAVA);
  }

  mushrooms(c: ProtoChunk, top: (x: number, z: number) => number): void {
    for (let i = 0; i < (this.old ? 5 : 12); i++) {
      const h = hash4(this.seed, c.cx, c.cz, 0x3b00 + i), x = h & 15, z = (h >>> 4) & 15, hi = this.old ? -1 : Math.min(top(x, z) - 4, 120), y = MIN_Y + 6 + (h >>> 8) % (hi - MIN_Y - 6), under = c.get(x, y - 1, z);
      if (c.get(x, y, z) === B.AIR && B.IS_OPAQUE[under] && under !== B.BEDROCK) c.set(x, y, z, (h >>> 20) & 1 ? B.RED_MUSHROOM : B.BROWN_MUSHROOM);
    }
  }

  /** Magma on the floors of flooded caves, shut in by rock on every side but the top, and the bubbles over it (Java's UnderwaterMagmaFeature). */
  magma(c: ProtoChunk): void {
    const shut = (x: number, y: number, z: number) => { const id = c.get(x, y, z); return id !== B.AIR && !B.FLUID_KIND[id]; };
    const r = new Random(hash4(this.seed, c.cx, c.cz, 0x3a64a)), hi = this.old ? -1 : SEA_LEVEL, lo = MIN_Y + 6;
    for (let i = 0; i < 40; i++) {
      const x = r.nextInt(16), z = r.nextInt(16), y0 = lo + r.nextInt(hi - lo), rolls = r.nextUint();
      if (c.get(x, y0, z) !== B.WATER || y0 > this.land.surface(c.cx * 16 + x, c.cz * 16 + z) - 2) continue;
      let y = y0;
      while (y > y0 - 5 && c.get(x, y, z) === B.WATER) y--;
      if (!shut(x, y, z)) continue;
      for (let k = 0; k < 27; k++) {
        const a = x + k % 3 - 1, b = y + Math.floor(k / 9) - 1, e = z + Math.floor(k / 3) % 3 - 1;
        if (!(rolls >>> k & 1) || a < 1 || e < 1 || a > 14 || e > 14 || b < lo || !shut(a, b, e) || !shut(a, b - 1, e) || !shut(a + 1, b, e) || !shut(a - 1, b, e) || !shut(a, b, e + 1) || !shut(a, b, e - 1)) continue;
        c.set(a, b, e, B.MAGMA_BLOCK);
      }
    }
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) for (let y = lo; y <= hi; y++) {
      const id = columnOver(c.get(x, y - 1, z));
      if (id && c.get(x, y, z) === B.WATER) for (; c.get(x, y, z) === B.WATER && !CURRENT[c.get(x, y, z)]; y++) c.set(x, y, z, id);
    }
  }

  /** What goes under a chunk of an older world: all of it below y 0. */
  under(cx: number, cz: number): GeneratedChunk {
    const c = new ProtoChunk(cx, cz), tops = new Int32Array(256), top = (x: number, z: number) => tops[z << 4 | x];
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { tops[z << 4 | x] = this.land.surface(cx * 16 + x, cz * 16 + z); this.fill(c, x, z, -1); }
    this.carve(c, top, () => null);
    this.ores(c);
    this.springs(c, top, () => false);
    this.flows(c, () => -1, (x, y, z) => this.openAt(x, y, z, this.land.surface(x, z), null));
    this.mushrooms(c, top);
    this.magma(c);
    return { cx, cz, sections: c.sections, biomes: c.biomes, fluidTicks: Int32Array.from(new Set(c.fluidTicks)) };
  }
}
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
