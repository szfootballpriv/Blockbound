import * as B from '../../blocks';
import * as BIO from '../../biomes';
import { CHUNK_SIZE, LAND_TOP, MIN_Y, SEA_LEVEL } from '../../constants';
import { placeDripleaf, placeSpike } from '../../growths';
import { hashF, type ProtoChunk } from '../proto';
import { Random, hashInts, mix32 } from '../random';
import { growAzalea, mossPlant } from './lush';

/**
 * What makes a cave a biome of its own, in worlds of version 6: the moss,
 * clay pools, vines and roots of lush caves; the columns and spikes of
 * dripstone caves; the spikes, pools and springs of sulfur caves; the
 * icicles, crystals, snow and crevasses of ice caves; the sculk of the deep
 * dark. Numbers are Java's (its own data files), the shapes follow its
 * algorithms.
 *
 * Every piece belongs to the chunk its middle is in. A chunk draws, column by
 * column, what of its own and its neighbours' pieces falls into it: each
 * column decides by itself (its own rock, its own dice), and what has to know
 * more (the walls about a pool, the roots of a great column) asks `probe`,
 * which says the same whoever asks. So nothing depends on the order chunks
 * are made in.
 */
const { AIR, WATER, LAVA } = B;
const setOf = (...ids: number[]): Uint8Array => { const s = new Uint8Array(B.BLOCK_COUNT); for (const i of ids) s[i] = 1; return s; };
const ROCK = [B.STONE, B.GRANITE, B.DIORITE, B.ANDESITE, B.TUFF, B.DEEPSLATE], EARTH = [B.DIRT, B.GRASS_BLOCK, B.PODZOL, B.COARSE_DIRT, B.MYCELIUM, B.ROOTED_DIRT, B.MOSS_BLOCK, B.MUD, B.MUDDY_ROOTS];
const BASE = setOf(...ROCK), MOSSY = setOf(...ROCK, ...EARTH), LUSH = setOf(...ROCK, ...EARTH, B.CLAY, B.GRAVEL, B.SAND), DRIP = setOf(...ROCK, B.DRIPSTONE_BLOCK), ICY = setOf(B.PACKED_ICE), CHILL = setOf(...ROCK, B.CALCITE, B.PACKED_ICE);
const BRIM = setOf(B.SULFUR, B.CINNABAR), ROOTED = setOf(...ROCK, ...EARTH, B.CLAY, B.GRAVEL, B.SAND, B.RED_SAND, B.SNOW_BLOCK, B.POWDER_SNOW, B.TERRACOTTA_BLOCK, B.SULFUR, B.CINNABAR);
const DARK = setOf(...ROCK, B.CALCITE, B.SMOOTH_BASALT, B.DRIPSTONE_BLOCK, B.CLAY, B.GRAVEL, B.SAND, ...EARTH);
const NONE = setOf(), WAYS = ['north', 'east', 'south', 'west'] as const, SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const, BACK = ['south', 'west', 'north', 'east'] as const;
const SENSOR = B.stBlock({ kind: 'sensor', power: 0 }), SHRIEKER = B.stBlock({ kind: 'shrieker', shrieking: false, summons: true }), CATALYST = B.stBlock({ kind: 'catalyst', bloom: false });
const vine = (part: 'plant' | 'tip', berries: boolean): number => B.stBlock({ kind: 'cave_vines', part, berries });
const isStem = (id: number): boolean => id === AIR || id === WATER;

export interface Under {
  /** The caves as they are cut, before anything is put in them: -1 rock, else air, water or lava. */
  probe(x: number, y: number, z: number): number;
  /** The biome of a block down below. */
  biome(x: number, y: number, z: number): number;
  /** Which biomes the caves under a chunk have, a bit for each of KINDS. */
  top(x: number, z: number): number;
  layers(x: number, z: number): Uint8Array | null;
  /** May an azalea stand on the ground here? */
  soil(x: number, z: number): boolean;
}
const KINDS = new Map([[BIO.LUSH_CAVES, 1], [BIO.DRIPSTONE_CAVES, 2], [BIO.SULFUR_CAVES, 4], [BIO.ICE_CAVES, 8], [BIO.DEEP_DARK, 16]]);
type Spike = 'pointed_dripstone' | 'sulfur_spike' | 'icicle';
interface Column { x: number; y: number; z: number; up: boolean; radius: number; blunt: number; scale: number; of: number; oy: number; wx: number; wz: number; salt: number }
type Put = readonly [x: number, y: number, z: number, id: number];
/** One feature of a biome: how many a chunk (from, to), how far it reaches, and what it does from a spot in the air. */
interface Feature { kind: number; from: number; to: number; reach: number; draw(c: ProtoChunk, r: Random, x: number, y: number, z: number): void }
const KEPT = 160;
const kept = <T>(m: Map<string, T>, key: string, make: () => T): T => {
  let v = m.get(key);
  if (v === undefined) { if (m.size >= KEPT) for (const k of m.keys()) { m.delete(k); if (m.size < KEPT / 2) break; } m.set(key, v = make()); }
  return v;
};

export class Hollows {
  private readonly salt: number;
  private readonly masks = new Map<string, number>();
  private readonly columns = new Map<string, Column[]>();
  private readonly rents = new Map<string, Put[]>();
  private readonly trees = new Map<string, Put[]>();
  constructor(seed: number, private readonly u: Under) { this.salt = hashInts(seed, 0x4011); }

  private kinds(cx: number, cz: number): number {
    return kept(this.masks, `${cx},${cz}`, () => {
      let m = 0;
      for (let i = 0; i < 16; i++) { const l = this.u.layers(cx * 16 + (i & 3) * 4 + 2, cz * 16 + (i >> 2) * 4 + 2); if (l) for (const b of l) if (b) m |= KINDS.get(b) ?? 0; }
      return m;
    });
  }
  /** Every spot of a feature whose piece may fall into this chunk. */
  private each(c: ProtoChunk, id: number, f: Feature): void {
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE, near = f.reach ? 1 : 0, biome = [...KINDS].find(([, k]) => k === f.kind)![0];
    for (let dz = -near; dz <= near; dz++) for (let dx = -near; dx <= near; dx++) {
      const cx = c.cx + dx, cz = c.cz + dz;
      if (!(this.kinds(cx, cz) & f.kind)) continue;
      const r = new Random(hashInts(this.salt, id, cx, cz)), n = f.from + r.nextInt(f.to - f.from + 1);
      for (let i = 0; i < n; i++) {
        const h = r.nextUint(), x = cx * 16 + (h & 15), z = cz * 16 + ((h >>> 4) & 15), y = MIN_Y + (h >>> 8) % (LAND_TOP - MIN_Y + 1), own = r.nextUint();
        if (x + f.reach < ox || x - f.reach > ox + 15 || z + f.reach < oz || z - f.reach > oz + 15 || y > this.u.top(x, z) || this.u.biome(x, y, z) !== biome) continue;
        f.draw(c, new Random(own), x, y, z);
      }
    }
  }

  /** From a spot in the air up or down to rock (vanilla environment_scan): the last cell of air, or null. */
  private scan(x: number, y: number, z: number, d: 1 | -1, far: number, wet = false): number | null {
    for (let i = 0; i <= far; i++, y += d) {
      const a = this.u.probe(x, y, z);
      if (a < 0) return i ? y - d : null;
      if (a !== AIR && !(wet && a === WATER)) return null;
    }
    return null;
  }

  // ------------------------------------------------------------- patches

  /**
   * Ground of another kind over the floor or the ceiling of a cave (vanilla
   * VegetationPatchFeature): each column goes from the height of the middle
   * to its own rock, at most `range` away.
   */
  private patch(c: ProtoChunk, r: Random, x: number, y0: number, z: number, o: { over?: boolean; least: number; more: number; depth: number; extra: number; edge: number; range: number; of: number; takes: Uint8Array; veg: number; pool?: boolean; grow(x: number, y: number, z: number, r: Random): void }): void {
    const y = this.scan(x, y0, z, o.over ? 1 : -1, 12);
    if (y === null) return;
    const rx = o.least + r.nextInt(o.more) + 1, rz = o.least + r.nextInt(o.more) + 1, salt = r.nextUint(), d = o.over ? 1 : -1, ox = c.cx * 16, oz = c.cz * 16, spots: [number, number, number, number][] = [];
    for (let dz = Math.max(-rz, oz - z); dz <= rz && z + dz < oz + 16; dz++) for (let dx = Math.max(-rx, ox - x); dx <= rx && x + dx < ox + 16; dx++) {
      const ex = Math.abs(dx) === rx, ez = Math.abs(dz) === rz, v = hashInts(salt, dx, dz);
      if ((ex && ez) || ((ex || ez) && (v & 1023) / 1024 > o.edge)) continue;
      const a = x + dx - ox, b = z + dz - oz;
      let h = y;
      for (let i = 0; i < o.range && c.get(a, h, b) === AIR; i++) h += d;
      for (let i = 0; i < o.range && c.get(a, h, b) !== AIR; i++) h -= d;
      if (c.get(a, h, b) !== AIR || !B.IS_OPAQUE[c.get(a, h + d, b)]) continue;
      const deep = o.depth + ((v >>> 10 & 1023) / 1024 < o.extra ? 1 : 0);
      let k = 0;
      for (; k < deep; k++) { const at = c.get(a, h + d * (k + 1), b); if (at !== o.of) { if (!o.takes[at]) break; c.set(a, h + d * (k + 1), b, o.of); } }
      if (k) spots.push([a, h, b, v]);
    }
    if (o.pool) {
      // Water where the ground shuts it in on all sides (vanilla WaterloggedVegetationPatchFeature).
      const shut = (a: number, b: number, h: number) => B.IS_OPAQUE[(a | b) & ~15 ? (this.u.probe(ox + a, h, oz + b) < 0 ? B.STONE : AIR) : c.get(a, h, b)] === 1;
      const pool = spots.filter(([a, h, b]) => shut(a, b, h - 2) && SIDES.every(([i, j]) => shut(a + i, b + j, h - 1)));
      for (const [a, h, b] of pool) c.set(a, h - 1, b, WATER);
      for (const [a, h, b, v] of pool) if (hashF(v, a, b, 7) < o.veg) o.grow(a, h - 1, b, new Random(mix32(v ^ 0x77)));
      return;
    }
    for (const [a, h, b, v] of spots) if (hashF(v, a, b, 7) < o.veg) o.grow(a, h, b, new Random(mix32(v ^ 0x77)));
  }

  private vines(c: ProtoChunk, x: number, y: number, z: number, high: number, r: Random): void {
    let n = 0;
    while (n < high && c.get(x, y - n, z) === AIR) n++;
    for (let i = 0; i < n; i++) c.set(x, y - i, z, vine(i === n - 1 ? 'tip' : 'plant', r.nextInt(5) === 0));
  }
  private leaf(c: ProtoChunk, x: number, y: number, z: number, r: Random): void {
    const w = { getBlock: (a: number, b: number, d: number) => c.get(a, b, d) }, set = (a: number, b: number, d: number, id: number) => c.set(a, b, d, id), k = r.nextInt(5), facing = WAYS[r.nextInt(4)];
    if (k) { placeDripleaf(w, set, x, y, z, r.nextInt(3) < 2 ? 1 + r.nextInt(5) : 1, facing); return; }
    if (!isStem(c.get(x, y, z)) || c.get(x, y + 1, z) !== AIR) return;
    c.set(x, y, z, B.stBlock({ kind: 'small_dripleaf', facing, upper: false, wet: c.get(x, y, z) === WATER }));
    c.set(x, y + 1, z, B.stBlock({ kind: 'small_dripleaf', facing, upper: true, wet: false }));
  }

  // -------------------------------------------------------------- spikes

  private spike(c: ProtoChunk, x: number, y: number, z: number, of: Spike, way: 'up' | 'down', high: number, merge: boolean): void {
    placeSpike({ getBlock: (a, b, d) => c.get(a, b, d) }, (a, b, d, id) => { if (isStem(c.get(a, b, d))) c.set(a, b, d, id); }, x, y, z, of, way, high, merge);
  }

  /** A field of spikes over and under one another (vanilla DripstoneClusterFeature). */
  private cluster(c: ProtoChunk, r: Random, x: number, y: number, z: number, o: { of: Spike; base: number; takes: Uint8Array; on: Uint8Array; low: number; more: number; layer: number; thick: number; range: number; radius?: number; wet?: boolean; ceiling?: boolean }): void {
    if (!isStem(this.u.probe(x, y, z))) return;
    const height = o.low + r.nextInt(o.more), damp = o.wet ? Math.min(0.9, Math.max(0.1, 0.1 + gauss(r) * 0.3)) : 0, density = 0.3 + r.next() * 0.4, rx = o.radius ?? 2 + r.nextInt(7), rz = o.radius ?? 2 + r.nextInt(7), salt = r.nextUint(), ox = c.cx * 16, oz = c.cz * 16;
    for (let dz = Math.max(-rz, oz - z); dz <= rz && z + dz < oz + 16; dz++) for (let dx = Math.max(-rx, ox - x); dx <= rx && x + dx < ox + 16; dx++) {
      const a = x + dx - ox, b = z + dz - oz, open = (id: number) => id === AIR || (id === WATER && !o.ceiling);
      if (!open(c.get(a, y, b))) continue;
      const own = new Random(hashInts(salt, dx, dz)), chance = 0.1 + 0.9 * Math.min(1, Math.max(0, Math.min(rx - Math.abs(dx), rz - Math.abs(dz)) / 3));
      let hi: number | null = y, lo: number | null = y;
      while (hi - y < o.range && open(c.get(a, hi, b))) hi++;
      while (y - lo < o.range && open(c.get(a, lo, b))) lo--;
      if (open(c.get(a, hi, b))) hi = null;
      if (open(c.get(a, lo, b))) lo = null;
      if (hi === null && lo === null) continue;
      // A puddle under the drops.
      if (own.next() < damp && lo !== null && BASE[c.get(a, lo, b)] && c.get(a, lo + 1, b) === AIR && [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].every(([i, j, k]) => { const p = a + i, q = b + k; return (p | q) & ~15 ? this.u.probe(ox + p, lo! + j, oz + q) < 0 : BASE[c.get(p, lo! + j, q)] || c.get(p, lo! + j, q) === WATER; })) c.set(a, lo--, b, WATER);
      const long = (most: number): number => {
        if (own.next() > density) return 0;
        const mean = Math.max(0, 1 - (Math.abs(dx) + Math.abs(dz)) / 8) * height / 2;
        return Math.floor(Math.min(most, Math.max(0, mean + gauss(own) * 3)));
      };
      const crust = (at: number, d: number) => { const n = o.layer + own.nextInt(o.thick); for (let i = 0; i < n && o.takes[c.get(a, at + i * d, b)]; i++) c.set(a, at + i * d, b, o.base); };
      const above = own.next() < chance, below = own.next() < chance;
      let down = 0, up = 0;
      if (hi !== null && above && c.get(a, hi, b) !== LAVA) { crust(hi, 1); down = long(lo === null ? height : Math.min(height, hi - lo)); }
      if (!o.ceiling && lo !== null && below && c.get(a, lo, b) !== LAVA) { crust(lo, -1); up = hi === null ? long(height) : Math.max(0, down + own.nextInt(3) - 1); }
      if (hi !== null && lo !== null && hi - down <= lo + up) {
        const least = Math.max(hi - down, lo + 1), most = Math.min(lo + up, hi - 1), cut = least + own.nextInt(Math.max(1, most + 2 - least));
        down = hi - cut; up = cut - 1 - lo;
      }
      const merge = own.next() < 0.5 && down > 0 && up > 0 && hi !== null && lo !== null && down + up === hi - lo - 1;
      if (hi !== null && down > 0 && o.on[c.get(a, hi, b)]) this.spike(c, a, hi - 1, b, o.of, 'down', down, merge);
      if (lo !== null && up > 0 && o.on[c.get(a, lo, b)]) this.spike(c, a, lo + 1, b, o.of, 'up', up, merge);
    }
  }

  /** Single spikes, some of them two long, on a little rock of their own (vanilla PointedDripstoneFeature). */
  private single(c: ProtoChunk, r: Random, x: number, y: number, z: number, of: Spike, base: number, takes: Uint8Array): void {
    const ox = c.cx * 16, oz = c.cz * 16;
    for (let n = 1 + r.nextInt(5); n > 0; n--) {
      const a = x + round(gauss(r) * 3, 10) - ox, b = z + round(gauss(r) * 3, 10) - oz, up = r.nextInt(2) === 0, d = up ? -1 : 1, own = new Random(r.nextUint());
      let h = y + round(gauss(r) * 0.6, 2), i = 0;
      if ((a | b) & ~15) continue;
      while (i < 12 && isStem(c.get(a, h, b))) { h += d; i++; }
      if (!i || !takes[c.get(a, h, b)] && c.get(a, h, b) !== base) continue;
      const put = (p: number, q: number) => { if (!((p | q) & ~15) && takes[c.get(p, h, q)]) c.set(p, h, q, base); };
      put(a, b);
      for (const [i2, j2] of SIDES) if (own.next() < 0.7) { put(a + i2, b + j2); if (own.next() < 0.5) { const [p, q] = SIDES[own.nextInt(4)]; put(a + i2 + p, b + j2 + q); if (own.next() < 0.5) { const [s, t] = SIDES[own.nextInt(4)]; put(a + i2 + p + s, b + j2 + q + t); } } }
      this.spike(c, a, h - d, b, of, up ? 'up' : 'down', own.next() < 0.2 && isStem(c.get(a, h - 2 * d, b)) ? 2 : 1, false);
    }
  }

  // ------------------------------------------------- the great columns

  /** Great columns from floor and ceiling that begin in a chunk (vanilla LargeDripstoneFeature). */
  private great(cx: number, cz: number): Column[] {
    return kept(this.columns, `${cx},${cz}`, () => {
      const out: Column[] = [], mask = this.kinds(cx, cz), u = this.u;
      for (const [kind, biome, from, to, of] of [[2, BIO.DRIPSTONE_CAVES, 10, 48, B.DRIPSTONE_BLOCK], [8, BIO.ICE_CAVES, 48, 64, B.PACKED_ICE]] as const) {
        if (!(mask & kind)) continue;
        const r = new Random(hashInts(this.salt, 50 + kind, cx, cz));
        for (let n = from + r.nextInt(to - from + 1); n > 0; n--) {
          const h = r.nextUint(), x = cx * 16 + (h & 15), z = cz * 16 + ((h >>> 4) & 15), y = MIN_Y + (h >>> 8) % (LAND_TOP - MIN_Y + 1), own = new Random(r.nextUint());
          if (y > u.top(x, z) || u.biome(x, y, z) !== biome || !isStem(u.probe(x, y, z))) continue;
          const hi = this.scan(x, y, z, 1, 30, true), lo = this.scan(x, y, z, -1, 30, true);
          if (hi === null || lo === null || hi - lo + 1 < 4) continue;
          const most = Math.min(16, Math.max(3, Math.floor((hi - lo + 1) * 0.33))), radius = 3 + own.nextInt(most - 2);
          const down = { up: false, y: hi, blunt: 0.3 + own.next() * 0.6, scale: 0.4 + own.next() * 1.6 }, up = { up: true, y: lo, blunt: 0.4 + own.next() * 0.6, scale: 0.4 + own.next() * 1.6 };
          const windy = radius >= 4 && down.blunt >= 0.6 && up.blunt >= 0.6, speed = windy ? own.next() * 0.3 : 0, turn = own.next() * Math.PI;
          for (const s of [down, up]) {
            const col: Column = { x, z, ...s, radius, of, oy: y, wx: Math.cos(turn) * speed, wz: Math.sin(turn) * speed, salt: own.nextUint() };
            if (this.rooted(col)) out.push(col);
          }
        }
      }
      return out;
    });
  }
  /** Move a column back until its foot is in the rock, or make it thinner (vanilla moveBackUntilBaseIsInsideStoneAndShrinkRadiusIfNecessary). */
  private rooted(s: Column): boolean {
    for (; s.radius > 1; s.radius >>= 1) {
      const far = Math.min(10, tall(0, s));
      for (let i = 0; i < far; i++) {
        const y = s.y + (s.up ? -i : i), x = s.x + Math.floor(s.wx * (s.oy - y)), z = s.z + Math.floor(s.wz * (s.oy - y));
        if (this.u.probe(x, y, z) === LAVA) return false;
        let all = this.u.probe(x, y, z) < 0;
        for (let a = 0, step = 6 / s.radius; all && a < Math.PI * 2; a += step) all = this.u.probe(x + Math.floor(Math.cos(a) * s.radius), y, z + Math.floor(Math.sin(a) * s.radius)) < 0;
        if (all) { s.y = y; return true; }
      }
    }
    return false;
  }
  private stand(c: ProtoChunk, s: Column): void {
    const ox = c.cx * 16, oz = c.cz * 16, bend = Math.ceil(Math.max(Math.abs(s.wx), Math.abs(s.wz)) * 40) + 1, takes = s.of === B.PACKED_ICE ? CHILL : DRIP;
    if (s.x + s.radius + bend < ox || s.x - s.radius - bend > ox + 15 || s.z + s.radius + bend < oz || s.z - s.radius - bend > oz + 15) return;
    for (let j = -s.radius; j <= s.radius; j++) for (let i = -s.radius; i <= s.radius; i++) {
      const f = Math.sqrt(i * i + j * j), v = hashInts(s.salt, i, j);
      if (f > s.radius) continue;
      let k = tall(f, s);
      if (k > 0 && (v & 1023) / 1024 < 0.2) k = Math.floor(k * (0.8 + (v >>> 10 & 1023) / 5120));
      for (let n = 0, y = s.y, seen = false; n < k; n++, y += s.up ? 1 : -1) {
        const a = s.x + i + Math.floor(s.wx * (s.oy - y)) - ox, b = s.z + j + Math.floor(s.wz * (s.oy - y)) - oz;
        if ((a | b) & ~15) continue;
        const at = c.get(a, y, b);
        if (at === AIR || at === WATER || at === LAVA) { seen = true; c.set(a, y, b, s.of); } else if (at !== s.of) { if (seen) break; if (takes[at]) c.set(a, y, b, s.of); }
      }
    }
  }

  // ------------------------------------------------ crevasses and springs

  /** The crevasses of ice caves: a winding rent in the floor, water at its bottom, brittle ice over it. */
  private crevasses(cx: number, cz: number): Put[] {
    return kept(this.rents, `${cx},${cz}`, () => {
      const puts: Put[] = [], u = this.u, r = new Random(hashInts(this.salt, 71, cx, cz)), used = new Set<number>(), at = (x: number, z: number) => (x - cx * 16 + 64) * 256 + z - cz * 16 + 64;
      if (!(this.kinds(cx, cz) & 8)) return puts;
      for (let n = 0; n < 16; n++) {
        const x0 = cx * 16 + r.nextInt(16), z0 = cz * 16 + r.nextInt(16), y0 = MIN_Y + 24 + r.nextInt(LAND_TOP - MIN_Y - 24), own = new Random(r.nextUint());
        if (y0 > u.top(x0, z0) || u.biome(x0, y0, z0) !== BIO.ICE_CAVES) continue;
        const air = this.scan(x0, y0, z0, -1, 8);
        if (air === null) continue;
        const ground = air - 1, carve = 6 + own.nextInt(5), fill = 4 + own.nextInt(3), bed = ground - carve, level = bed + fill, cells = new Map<number, [number, number, number]>();
        if (bed < MIN_Y + 8 || u.probe(x0, bed - 1, z0) >= 0) continue;
        let turn = own.next() * Math.PI * 2, swing = 0;
        for (const way of [1, -1]) for (let i = 0, x = x0 + 0.5, z = z0 + 0.5, a = turn; i < 8; i++) {
          const wide = 2 * (1 - 0.6 * i / 8);
          for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dz * dz > wide * wide) continue;
            const px = Math.floor(x + dx), pz = Math.floor(z + dz), k = at(px, pz);
            if (cells.has(k) || used.has(k)) continue;
            // Its own floor, near that of the middle.
            let h = ground + 8;
            while (h > ground - 4 && u.probe(px, h, pz) !== AIR) h--;
            while (h > ground - 4 && u.probe(px, h, pz) === AIR) h--;
            if (h <= level + 1 || Math.abs(h - ground) > 3) continue;
            cells.set(k, [px, h, pz]);
          }
          swing = swing * 0.7 + (own.next() - 0.5) * 0.4; a += swing;
          x += Math.cos(a) * way; z += Math.sin(a) * way;
        }
        // Rock all about it, up to its own floor; what has none stays shut.
        for (let gone = true; gone;) { gone = false; for (const [k, [x, h, z]] of cells) {
          let ok = u.probe(x, bed, z) < 0;
          for (const [dx, dz] of SIDES) for (let y = bed + 1; ok && y < h; y++) if (!cells.has(at(x + dx, z + dz)) && (u.probe(x + dx, y, z + dz) >= 0)) ok = false;
          if (!ok) { cells.delete(k); gone = true; }
        } }
        if (cells.size < 10) continue;
        for (const [k, [x, h, z]] of cells) { used.add(k); for (let y = bed + 1; y < h; y++) puts.push([x, y, z, y <= level ? WATER : AIR]); puts.push([x, h, z, B.BRITTLE_ICE[0]]); }
      }
      return puts;
    });
  }

  /** What comes up to the open from lush and sulfur caves: azaleas over their roots, and springs of sulfur water. */
  private risen(cx: number, cz: number): Put[] {
    return kept(this.trees, `${cx},${cz}`, () => {
      const puts: Put[] = [], u = this.u, mask = this.kinds(cx, cz);
      for (const [kind, biome] of [[1, BIO.LUSH_CAVES], [4, BIO.SULFUR_CAVES]] as const) {
        if (!(mask & kind)) continue;
        const r = new Random(hashInts(this.salt, 81 + kind, cx, cz));
        for (let n = 1 + r.nextInt(2); n > 0; n--) for (let t = 0; t < 6; t++) {
          const x = cx * 16 + r.nextInt(16), z = cz * 16 + r.nextInt(16), y = MIN_Y + r.nextInt(LAND_TOP - MIN_Y), own = new Random(r.nextUint()), top = u.top(x, z);
          if (y > top || u.biome(x, y, z) !== biome) continue;
          const low = this.scan(x, y, z, 1, 12);
          if (low === null) continue;
          if (kind === 1 ? top - low > 100 || top < SEA_LEVEL || u.probe(x, top, z) >= 0 || !u.soil(x, z) : top - low > 184 || top < SEA_LEVEL || u.probe(x, top, z) >= 0) break;
          // Roots all the way up.
          const root = kind === 1 ? B.ROOTED_DIRT : B.SULFUR;
          for (let h = low + 1; h < top; h++) { puts.push([x, h, z, root]); for (let i = 0; i < 20; i++) { const v = own.nextUint(); puts.push([x + v % 3 - (v >>> 4) % 3, h, z + (v >>> 8) % 3 - (v >>> 12) % 3, root]); } }
          if (kind === 1) {
            const g = new Map<string, number>(), key = (a: number, b: number, d: number) => `${a},${b},${d}`;
            if (growAzalea({ get: (a, b, d) => g.get(key(a, b, d)) ?? (b > u.top(a, d) ? AIR : B.STONE), set: (a, b, d, id) => { g.set(key(a, b, d), id); } }, x, top + 1, z, own)) for (const [k, id] of g) { const [a, b, d] = k.split(',').map(Number); puts.push([a, b, d, id]); }
            for (let i = 0; i < 20; i++) puts.push([x + own.nextInt(3) - own.nextInt(3), low - own.nextInt(2), z + own.nextInt(3) - own.nextInt(3), -1]);
          } else this.spring(puts, own, x, top, z);
          break;
        }
      }
      return puts;
    });
  }
  /** A spring of sulfur water in the open: a mound of tuff and sulfur with a warm pool in it. */
  private spring(puts: Put[], r: Random, x: number, top: number, z: number): void {
    const u = this.u, ground = (a: number, b: number) => u.top(a, b);
    for (let i = 64 + r.nextInt(17); i > 0; i--) { const a = x + r.nextInt(8) - r.nextInt(8), b = z + r.nextInt(8) - r.nextInt(8), h = ground(a, b); if (Math.abs(h - top) <= 8 && h >= SEA_LEVEL) puts.push([a, h, b, B.TUFF]); }
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.sqrt(dx * dx + dz * dz) + (hashF(top, x + dx, z + dz, 3) - 0.5) * 0.9, h = ground(x + dx, z + dz);
      if (d > 4.2 || Math.abs(h - top) > 3) continue;
      const rim = d > 2.2, up = rim ? top + (d < 3.3 ? 1 : 0) : top;
      for (let y = Math.min(h, top) - 1; y <= up; y++) puts.push([x + dx, y, z + dz, d < 3.3 ? B.SULFUR : B.TUFF]);
      if (!rim) { puts.push([x + dx, top + 1, z + dz, WATER]); for (let y = top + 2; y <= Math.max(h, top + 3); y++) puts.push([x + dx, y, z + dz, AIR]); if (!dx && !dz) puts.push([x, top, z, B.POTENT_SULFUR.wet]); }
    }
  }
  private lay(c: ProtoChunk, puts: readonly Put[], ok: (old: number, id: number) => boolean): void {
    const ox = c.cx * 16, oz = c.cz * 16;
    for (const [x, y, z, id] of puts) {
      const a = x - ox, b = z - oz;
      if ((a | b) & ~15) continue;
      const at = c.get(a, y, b);
      if (id === -1) { if (at === AIR && B.IS_OPAQUE[c.get(a, y + 1, b)]) c.set(a, y, b, B.HANGING_ROOTS); } else if (ok(at, id)) c.set(a, y, b, id);
    }
  }

  // ---------------------------------------------------------- other pieces

  /** A pool on a floor of sulfur, with the block at its bottom that makes it bubble. */
  private pool(c: ProtoChunk, r: Random, x: number, y0: number, z: number): void {
    const y = this.scan(x, y0, z, -1, 12);
    if (y === null) return;
    const rx = 2 + r.next() * 2.6, rz = 2 + r.next() * 2.6, salt = r.nextUint(), h = y - 1, ox = c.cx * 16, oz = c.cz * 16, deep = 1 + r.nextInt(3);
    if (!BRIM[this.floorOf(x, h, z)]) return;
    const inside = (dx: number, dz: number) => (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz) + (hashF(salt, dx, dz, 1) - 0.5) * 0.35, held = (a: number, q: number, b: number) => this.u.probe(a, q, b) < 0;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const a = x + dx - ox, b = z + dz - oz, d = inside(dx, dz);
      if ((a | b) & ~15 || d > 1.7) continue;
      const wx = x + dx, wz = z + dz, wet = d < 1 && c.get(a, h + 1, b) === AIR && held(wx, h, wz) && held(wx, h - 1, wz) && SIDES.every(([i, j]) => held(wx + i, h, wz + j));
      let low = h;
      if (wet) { const n = d < 0.35 ? deep : d < 0.7 ? Math.min(2, deep) : 1; for (let i = 0; i < n && (!i || (held(wx, h - i - 1, wz) && SIDES.every(([p, q]) => held(wx + p, h - i, wz + q)))); i++) { c.set(a, h - i, b, WATER); low = h - i - 1; } }
      const bed = c.get(a, low, b);
      if (B.IS_OPAQUE[bed] && (BASE[bed] || BRIM[bed])) c.set(a, low, b, wet && !dx && !dz ? B.POTENT_SULFUR.wet : B.SULFUR);
    }
  }
  /** What the rock at a place is made of, whichever chunk it is in: here only whether bands of sulfur run there. */
  private floorOf(x: number, y: number, z: number): number { return this.u.biome(x, y, z) === BIO.SULFUR_CAVES ? B.SULFUR : B.STONE; }

  /** Sculk where it has spread (vanilla SculkPatchFeature): over the rock about a spot, veins at its edge, and what listens in it. */
  private sculk(c: ProtoChunk, r: Random, x: number, y: number, z: number): void {
    const u = this.u;
    if (u.probe(x, y, z) !== AIR || (u.probe(x, y - 1, z) >= 0 && u.probe(x, y + 1, z) >= 0 && SIDES.every(([a, b]) => u.probe(x + a, y, z + b) >= 0))) return;
    const salt = r.nextUint(), ox = c.cx * 16, oz = c.cz * 16, wide = 5 + r.next() * 2.5, open = (a: number, h: number, b: number) => ((a | b) & ~15 ? u.probe(ox + a, h, oz + b) === AIR : c.get(a, h, b) === AIR);
    const veins: [number, number, number][] = [];
    for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
      const a = x + dx - ox, b = z + dz - oz;
      if ((a | b) & ~15) continue;
      for (let h = y - 6; h <= y + 6; h++) {
        const d = Math.sqrt(dx * dx + dz * dz + (h - y) ** 2 * 1.3), at = c.get(a, h, b), v = hashInts(salt, dx, dz, h);
        if (d > wide) continue;
        if (at === AIR) { if (d > wide * 0.45 && (v & 7) < 3) veins.push([a, h, b]); continue; }
        if (!DARK[at] || (v & 1023) / 1024 > 1.35 - (d / wide) ** 2 * 1.35 || !(open(a, h + 1, b) || open(a, h - 1, b) || SIDES.some(([i, j]) => open(a + i, h, b + j)))) continue;
        c.set(a, h, b, B.SCULK);
        // One spot in a while where it has grown ears, or a mouth.
        if (c.get(a, h + 1, b) === AIR && hashInts(this.salt, ox + a, h, oz + b) % 48 === 0) c.set(a, h + 1, b, (v >>> 10) % 11 === 0 ? SHRIEKER : SENSOR);
      }
    }
    for (const [a, h, b] of veins) this.vein(c, a, h, b);
    if (r.next() < 0.5) { const a = x - ox, b = z - oz; if (!((a | b) & ~15) && c.get(a, y, b) === AIR && B.IS_OPAQUE[c.get(a, y - 1, b)]) c.set(a, y, b, CATALYST); }
  }
  /** A vein on one side of a cell of air whose rock is not sculk itself. */
  private vein(c: ProtoChunk, a: number, h: number, b: number): void {
    if (c.get(a, h, b) !== AIR) return;
    if (DARK[c.get(a, h - 1, b)]) { c.set(a, h, b, B.stBlock({ kind: 'sculk_vein', side: 'down' })); return; }
    for (let i = 0; i < 4; i++) { const p = a + SIDES[i][0], q = b + SIDES[i][1]; if (!((p | q) & ~15) && DARK[c.get(p, h, q)]) { c.set(a, h, b, B.stBlock({ kind: 'sculk_vein', side: WAYS[i] })); return; } }
    if (DARK[c.get(a, h + 1, b)]) c.set(a, h, b, B.stBlock({ kind: 'sculk_vein', side: 'up' }));
  }

  // ----------------------------------------------------------------- all

  /** Before structures: what is as great as they are. */
  early(c: ProtoChunk): void {
    if (!this.about(c)) return;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (this.kinds(c.cx + dx, c.cz + dz) & 10) for (const s of this.great(c.cx + dx, c.cz + dz)) this.stand(c, s);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (this.kinds(c.cx + dx, c.cz + dz) & 8) this.lay(c, this.crevasses(c.cx + dx, c.cz + dz), (old, id) => (id === B.BRITTLE_ICE[0] ? CHILL[old] === 1 : B.IS_OPAQUE[old] === 1 && old !== B.BEDROCK));
  }
  /** After them: all the rest. */
  draw(c: ProtoChunk): void {
    if (!this.about(c)) return;
    this.features.forEach((f, i) => this.each(c, i, f));
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (this.kinds(c.cx + dx, c.cz + dz) & 5) this.lay(c, this.risen(c.cx + dx, c.cz + dz), (old, id) => {
      if (id === B.ROOTED_DIRT || id === B.SULFUR || id === B.TUFF || id === B.POTENT_SULFUR.wet) return ROOTED[old] === 1 || (id !== B.ROOTED_DIRT && (old === AIR || old === WATER));
      return id === AIR || id === WATER ? ROOTED[old] === 1 || old === AIR : old === AIR;
    });
  }
  private about(c: ProtoChunk): boolean {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (this.kinds(c.cx + dx, c.cz + dz)) return true;
    return false;
  }

  private readonly features: readonly Feature[] = [
    // Dripstone caves.
    { kind: 2, from: 48, to: 96, reach: 8, draw: (c, r, x, y, z) => this.cluster(c, r, x, y, z, { of: 'pointed_dripstone', base: B.DRIPSTONE_BLOCK, takes: DRIP, on: DRIP, low: 3, more: 4, layer: 2, thick: 3, range: 12, wet: true }) },
    { kind: 2, from: 192, to: 256, reach: 10, draw: (c, r, x, y, z) => this.single(c, r, x, y, z, 'pointed_dripstone', B.DRIPSTONE_BLOCK, DRIP) },
    // Sulfur caves.
    { kind: 4, from: 48, to: 96, reach: 8, draw: (c, r, x, y, z) => this.cluster(c, r, x, y, z, { of: 'sulfur_spike', base: B.SULFUR, takes: BRIM, on: BRIM, low: 1, more: 4, layer: 2, thick: 3, range: 12 }) },
    { kind: 4, from: 24, to: 40, reach: 5, draw: (c, r, x, y, z) => this.pool(c, r, x, y, z) },
    { kind: 4, from: 192, to: 256, reach: 10, draw: (c, r, x, y, z) => this.single(c, r, x, y, z, 'sulfur_spike', B.SULFUR, BRIM) },
    // Ice caves.
    { kind: 8, from: 24, to: 64, reach: 6, draw: (c, r, x, y, z) => this.cluster(c, r, x, y, z, { of: 'icicle', base: B.PACKED_ICE, takes: NONE, on: ICY, low: 3, more: 3, layer: 2, thick: 2, range: 32, radius: 6, ceiling: true }) },
    { kind: 8, from: 48, to: 64, reach: 2, draw: (c, r, x, y, z) => { for (let i = 0; i < 2; i++) this.drop(c, r, x + r.nextInt(3) - r.nextInt(3), y, z + r.nextInt(3) - r.nextInt(3), (a, h, b) => { if (c.get(a, h - 1, b) === B.PACKED_ICE) c.set(a, h, b, B.stBlock({ kind: 'crystal', of: 'ice_crystal', facing: 'up', wet: false })); }); } },
    { kind: 8, from: 16, to: 24, reach: 4, draw: (c, r, x, y, z) => { for (let i = 0; i < 32; i++) this.drop(c, r, x + r.nextInt(5) - r.nextInt(5), y, z + r.nextInt(5) - r.nextInt(5), (a, h, b) => { const at = c.get(a, h - 1, b); if (B.IS_OPAQUE[at] && at !== B.PACKED_ICE && at !== B.ICE) c.set(a, h, b, B.SNOW); }); } },
    // The deep dark.
    { kind: 16, from: 256, to: 256, reach: 7, draw: (c, r, x, y, z) => this.sculk(c, r, x, y, z) },
    { kind: 16, from: 204, to: 250, reach: 0, draw: (c, _r, x, y, z) => this.vein(c, x & 15, y, z & 15) },
    // Lush caves.
    { kind: 1, from: 125, to: 125, reach: 8, draw: (c, r, x, y, z) => this.patch(c, r, x, y, z, { over: true, least: 4, more: 4, depth: 1 + r.nextInt(2), extra: 0, edge: 0.3, range: 5, of: B.MOSS_BLOCK, takes: MOSSY, veg: 0.08, grow: (a, h, b, o) => this.vines(c, a, h, b, (o.nextInt(6) < 5 ? o.nextInt(4) : 1 + o.nextInt(7)) + 1, o) }) },
    { kind: 1, from: 188, to: 188, reach: 0, draw: (c, r, x, y, z) => { const h = this.up(c, x & 15, y, z & 15); if (h !== null) { const n = r.nextInt(15); this.vines(c, x & 15, h, z & 15, (n < 2 ? r.nextInt(20) : n < 5 ? r.nextInt(3) : r.nextInt(7)) + 1, r); } } },
    { kind: 1, from: 62, to: 62, reach: 8, draw: (c, r, x, y, z) => { const pool = r.nextInt(2) === 0; this.patch(c, r, x, y, z, { least: 4, more: 4, depth: 3, extra: 0.8, edge: 0.7, range: pool ? 5 : 2, of: B.CLAY, takes: LUSH, veg: pool ? 0.1 : 0.05, pool, grow: (a, h, b, o) => this.leaf(c, a, h, b, o) }); } },
    { kind: 1, from: 125, to: 125, reach: 8, draw: (c, r, x, y, z) => this.patch(c, r, x, y, z, { least: 4, more: 4, depth: 1, extra: 0, edge: 0.3, range: 5, of: B.MOSS_BLOCK, takes: MOSSY, veg: 0.8, grow: (a, h, b, o) => mossPlant({ get: (p, q, s) => c.get(p, q, s), set: (p, q, s, id) => c.set(p, q, s, id) }, a, h, b, o) }) },
    { kind: 1, from: 25, to: 25, reach: 0, draw: (c, _r, x, y, z) => { const h = this.up(c, x & 15, y, z & 15); if (h !== null) c.set(x & 15, h, z & 15, B.SPORE_BLOSSOM); } },
    { kind: 1, from: 256, to: 256, reach: 0, draw: (c, r, x, y, z) => { const a = x & 15, b = z & 15; if (c.get(a, y, b) !== AIR) return; const i = r.nextInt(4), p = a + SIDES[i][0], q = b + SIDES[i][1]; if (!((p | q) & ~15) && B.IS_OPAQUE[c.get(p, y, q)]) c.set(a, y, b, B.blockByName(`blockbound:vine_${BACK[i]}`)!.id); } },
  ];
  /** The last cell of air under the ceiling over a spot, up to twelve up. */
  private up(c: ProtoChunk, a: number, y: number, b: number): number | null {
    for (let i = 0; i < 12; i++) { if (c.get(a, y + i, b) !== AIR) return null; if (B.IS_OPAQUE[c.get(a, y + i + 1, b)]) return y + i; }
    return null;
  }
  /** Down to the floor under a spot, up to 32 down. */
  private drop(c: ProtoChunk, _r: Random, x: number, y: number, z: number, put: (a: number, y: number, b: number) => void): void {
    const a = x - c.cx * 16, b = z - c.cz * 16;
    if ((a | b) & ~15) return;
    for (let i = 0; i < 32; i++) { if (c.get(a, y - i, b) !== AIR) return; if (B.IS_SOLID[c.get(a, y - i - 1, b)]) { put(a, y - i, b); return; } }
  }
}
/** How tall a great column is so far from its middle (vanilla DripstoneUtils.getDripstoneHeight). */
function tall(f: number, s: Column): number {
  const d = Math.max(f, s.blunt) / s.radius * 0.384, h = s.scale * (0.75 * d ** (4 / 3) - d ** (2 / 3) - Math.log(d) / 3);
  return Math.floor(Math.max(0, h) / 0.384 * s.radius);
}
function gauss(r: Random): number { return Math.sqrt(-2 * Math.log(1 - r.next())) * Math.cos(2 * Math.PI * r.next()); }
function round(v: number, most: number): number { return Math.max(-most, Math.min(most, Math.round(v))); }
