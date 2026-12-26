import * as B from '../../blocks';
import { AIR } from '../../blocks';
import * as BIO from '../../biomes';
import { CHUNK_SIZE, MIN_Y, SEA_LEVEL } from '../../constants';
import { CORALS, type Coral } from '../../groveBlocks';
import { withFace } from '../../growths';
import { FractalNoise } from '../noise';
import { Random, hashFloat, hashInts } from '../random';
import type { ProtoChunk } from '../proto';

/**
 * What grows and drifts in the seas (vanilla KelpFeature, CoralFeature and its
 * three shapes, SeaPickleFeature, IcebergFeature, BlueIceFeature), and glow
 * lichen in the caves. Reefs and icebergs are planned whole from the seed and
 * the chunk they begin in, so that each chunk can draw its own part of them.
 */
type Put = [x: number, y: number, z: number, id: number];
const WAYS = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]] as const;
type Way = (typeof WAYS)[number];
const back = (w: Way): Way => WAYS[(WAYS.indexOf(w) + 2) % 4];
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const KELP: Record<string, number> = { ocean: 120, deep_ocean: 120, cold_ocean: 120, deep_cold_ocean: 120, lukewarm_ocean: 80, deep_lukewarm_ocean: 80 };
const FROZEN = new Set(['frozen_ocean', 'deep_frozen_ocean']);

export interface SeaLand {
  biome(x: number, z: number): number;
  /** The highest block of the ground. */
  floor(x: number, z: number): number;
}

export class Seas {
  private readonly salt: number;
  private readonly noise: FractalNoise;
  private readonly plans = new Map<number, Put[]>();
  private readonly stalk = (['tip', 'plant'] as const).map((part) => B.stBlock({ kind: 'kelp', part }));
  private readonly lichenOn = new Set(['stone', 'andesite', 'diorite', 'granite', 'dripstone_block', 'calcite', 'tuff', 'deepslate', 'sulfur', 'cinnabar'].map((n) => B.blockByName(`blockbound:${n}`)!.id));

  constructor(readonly seed: number, private readonly land: SeaLand) {
    this.salt = hashInts(seed, 0x5ea5);
    this.noise = new FractalNoise(this.salt, 1);
  }

  private name(x: number, z: number): string { return BIO.biomeById(this.land.biome(x, z)).name.slice('blockbound:'.length); }

  /** Everything that begins in a chunk: its icebergs and reefs. */
  from(cx: number, cz: number): Put[] {
    const k = (cx + 0x200000) * 0x400000 + cz + 0x200000;
    let p = this.plans.get(k);
    if (!p) {
      if (this.plans.size > 512) this.plans.clear();
      this.plans.set(k, p = this.plan(cx, cz));
    }
    return p;
  }

  private plan(cx: number, cz: number): Put[] {
    const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE, r = new Random(hashInts(this.salt, cx, cz)), out: Put[] = [];
    const spot = () => [ox + r.nextInt(CHUNK_SIZE), oz + r.nextInt(CHUNK_SIZE)] as const;
    // (Neighbours ask too, so what the chunk is like is looked at before anything dear is worked out.)
    const here = this.name(ox + 8, oz + 8);
    if (!/ocean/.test(here)) return out;
    if (/frozen/.test(here)) {
      for (const [one, id] of [[16, B.PACKED_ICE], [200, B.BLUE_ICE]] as const) {
        if (r.nextInt(one)) continue;
        const [x, z] = spot();
        if (FROZEN.has(this.name(x, z)) && this.land.floor(x, z) < SEA_LEVEL - 2) out.push(...iceberg(r, x, z, id));
      }
      return out;
    }
    if (here !== 'warm_ocean') return out;
    const reef = new Reef(r, (x, y, z) => y <= SEA_LEVEL && y > this.land.floor(x, z), out);
    const n = Math.ceil(this.noise.sample2(ox / 400, oz / 400) * 20);
    for (let i = 0; i < n; i++) {
      const [x, z] = spot();
      if (this.name(x, z) === 'warm_ocean') reef.grow(x, this.land.floor(x, z) + 1, z);
    }
    if (!r.nextInt(16)) {
      const [x, z] = spot();
      for (let i = 0; i < 20; i++) {
        const px = x + r.nextInt(8) - r.nextInt(8), pz = z + r.nextInt(8) - r.nextInt(8);
        if (this.name(px, pz) === 'warm_ocean') reef.pickle(px, this.land.floor(px, pz) + 1, pz);
      }
    }
    return out;
  }

  /** Reefs and icebergs in a chunk whose ground is done. */
  draw(c: ProtoChunk): void {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const [x, y, z, id] of this.from(c.cx + dx, c.cz + dz)) {
      c.setWorld(x, y, z, id, (at) => at === B.WATER || at === AIR && B.IS_OPAQUE[id] === 1 && !B.stOf(id, 'coral_block') || at === B.ICE || !!B.stOf(at, 'coral') || !!B.stOf(at, 'wall_coral') || !!B.stOf(at, 'pickle'));
    }
  }
  /** Kelp, once seagrass is there. */
  kelp(c: ProtoChunk, tops: (x: number, z: number) => number): void {
    const ox = c.cx * CHUNK_SIZE, oz = c.cz * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
      const top = tops(x, z), on = c.get(x, top, z);
      if (top >= SEA_LEVEL - 1 || c.get(x, top + 1, z) !== B.WATER || B.IS_OPAQUE[on] !== 1 || on === B.MAGMA_BLOCK) continue;
      const much = KELP[BIO.biomeById(c.biomes[z << 4 | x]).name.slice('blockbound:'.length)];
      if (!much || hashFloat(this.salt, ox + x, oz + z, 7) >= this.noise.sample2((ox + x) / 80, (oz + z) / 80) * much / 256) continue;
      const high = 2 + hashInts(this.salt, ox + x, oz + z, 8) % 10;
      let h = 0;
      while (h < high && c.get(x, top + 1 + h, z) === B.WATER && c.get(x, top + 2 + h, z) === B.WATER) h++;
      for (let i = 0; i < h; i++) c.set(x, top + 1 + i, z, this.stalk[i === h - 1 ? 0 : 1]);
    }
  }

  /** Glow lichen on the walls and roofs of caves (vanilla MultifaceGrowthFeature), well below the ground. */
  lichen(c: ProtoChunk, tops: (x: number, z: number) => number): void {
    const r = new Random(hashInts(this.salt, c.cx, c.cz, 9)), n = 104 + r.nextInt(54);
    for (let i = 0; i < n; i++) {
      const x = r.nextInt(CHUNK_SIZE), y = MIN_Y + r.nextInt(256 - MIN_Y + 1), z = r.nextInt(CHUNK_SIZE), first = r.nextInt(5), more = r.next() < 0.5, turn = r.nextInt(5);
      if (y > tops(x, z) - 13) continue;
      // The place itself, or else one beside it.
      for (const [dx, dy, dz] of [[0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]]) {
        const px = x + dx, py = y + dy, pz = z + dz;
        if (!this.cling(c, px, py, pz, first)) continue;
        if (more) for (let k = 0; k < 5; k++) { const [sx, sy, sz] = SIDES[(turn + k) % 5]; if (this.cling(c, px + sx, py + sy, pz + sz, first)) break; }
        break;
      }
    }
  }
  private cling(c: ProtoChunk, x: number, y: number, z: number, first: number): boolean {
    if (x < 0 || z < 0 || x > 15 || z > 15 || y <= MIN_Y) return false;
    const at = c.get(x, y, z);
    if (at !== AIR && at !== B.WATER) return false;
    for (let k = 0; k < 5; k++) {
      const side = SIDES[(first + k) % 5], nx = x + side[0], nz = z + side[2];
      if (nx < 0 || nz < 0 || nx > 15 || nz > 15 || !this.lichenOn.has(c.get(nx, y + side[1], nz))) continue;
      c.set(x, y, z, withFace(at, side[3], 'glow_lichen'));
      return true;
    }
    return false;
  }
}
/** Roof and walls, with the side of a cell that is (east, west, up, down, south, north). */
const SIDES = [[0, 1, 0, 2], [1, 0, 0, 0], [-1, 0, 0, 1], [0, 0, 1, 4], [0, 0, -1, 5]] as const;

/** A reef being grown (vanilla CoralTreeFeature, CoralClawFeature, CoralMushroomFeature). */
class Reef {
  private readonly at = new Map<string, number>();
  constructor(private readonly r: Random, private readonly sea: (x: number, y: number, z: number) => boolean, private readonly out: Put[]) {}
  private put(x: number, y: number, z: number, id: number): void { this.at.set(key(x, y, z), id); this.out.push([x, y, z, id]); }
  private water(x: number, y: number, z: number): boolean { return !this.at.has(key(x, y, z)) && this.sea(x, y, z); }
  private shuffled<T>(l: readonly T[]): T[] { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = this.r.nextInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  pickle(x: number, y: number, z: number): void { if (this.water(x, y, z)) this.put(x, y, z, B.stBlock({ kind: 'pickle', count: 1 + this.r.nextInt(4), wet: true })); }

  grow(x: number, y: number, z: number): void {
    const of = CORALS[this.r.nextInt(CORALS.length)];
    [() => this.tree(x, y, z, of), () => this.claw(x, y, z, of), () => this.mushroom(x, y, z, of)][this.r.nextInt(3)]();
  }

  private block(x: number, y: number, z: number, of: Coral): boolean {
    const r = this.r, there = this.at.get(key(x, y, z)), soft = there !== undefined && (B.stOf(there, 'coral') || B.stOf(there, 'wall_coral'));
    if (!soft && !this.water(x, y, z) || !this.water(x, y + 1, z)) return false;
    this.put(x, y, z, B.stBlock({ kind: 'coral_block', of, dead: false }));
    if (r.next() < 0.25) this.put(x, y + 1, z, B.stBlock({ kind: 'coral', of: CORALS[r.nextInt(5)], shape: r.next() < 0.5 ? 'plant' : 'fan', dead: false, wet: true }));
    else if (r.next() < 0.05) this.pickle(x, y + 1, z);
    for (const [facing, dx, dz] of WAYS) {
      if (r.next() < 0.2 && this.water(x + dx, y, z + dz)) this.put(x + dx, y, z + dz, B.stBlock({ kind: 'wall_coral', of: CORALS[r.nextInt(5)], facing, dead: false, wet: true }));
    }
    return true;
  }

  private tree(x: number, y: number, z: number, of: Coral): void {
    const r = this.r;
    for (let n = r.nextInt(3) + 1; n > 0; n--, y++) if (!this.block(x, y, z, of)) return;
    const arms = r.nextInt(3) + 2;
    for (const [, dx, dz] of this.shuffled(WAYS).slice(0, arms)) {
      let ax = x + dx, ay = y, az = z + dz, up = 0;
      const long = r.nextInt(5) + 2;
      for (let j = 0; j < long && this.block(ax, ay, az, of); j++) {
        up++; ay++;
        if (j === 0 || up >= 2 && r.next() < 0.25) { ax += dx; az += dz; up = 0; }
      }
    }
  }

  private claw(x: number, y: number, z: number, of: Coral): void {
    const r = this.r;
    if (!this.block(x, y, z, of)) return;
    const main = WAYS[r.nextInt(4)], i = WAYS.indexOf(main), fingers = r.nextInt(2) + 2;
    for (const way of this.shuffled([main, WAYS[(i + 1) % 4], back(WAYS[(i + 1) % 4])]).slice(0, fingers)) {
      const n = r.nextInt(2) + 1;
      let p: [number, number, number] = [x + way[1], y, z + way[2]], step: readonly [number, number, number], long: number;
      if (way === main) { step = [main[1], 0, main[2]]; long = r.nextInt(3) + 2; } else { p[1]++; step = r.next() < 0.5 ? [way[1], 0, way[2]] : [0, 1, 0]; long = r.nextInt(3) + 3; }
      for (let l = 0; l < n && this.block(...p, of); l++) p = [p[0] + step[0], p[1] + step[1], p[2] + step[2]];
      p = [p[0] - step[0], p[1] - step[1] + 1, p[2] - step[2]];
      for (let l = 0; l < long; l++) {
        p = [p[0] + main[1], p[1], p[2] + main[2]];
        if (!this.block(...p, of)) break;
        if (r.next() < 0.25) p[1]++;
      }
    }
  }

  private mushroom(x: number, y: number, z: number, of: Coral): void {
    const r = this.r, h = r.nextInt(3) + 3, w = r.nextInt(3) + 3, d = r.nextInt(3) + 3, sunk = r.nextInt(3) + 1;
    for (let a = 0; a <= w; a++) for (let b = 0; b <= h; b++) for (let c = 0; c <= d; c++) {
      const ea = a === 0 || a === w, eb = b === 0 || b === h, ec = c === 0 || c === d;
      // The faces of a box without its edges, one block in ten missing.
      if (+ea + +eb + +ec !== 1 || r.next() < 0.1) continue;
      this.block(x + a, y + b - sunk, z + c, of);
    }
  }
}

/** An iceberg (vanilla IcebergFeature, then BlueIceFeature on its foot). */
function iceberg(r: Random, ox: number, oz: number, main: number): Put[] {
  const at = new Map<string, Put>(), put = (x: number, y: number, z: number, id: number) => { if (id === AIR || id === B.WATER) at.delete(key(x, y, z)); else at.set(key(x, y, z), [ox + x, SEA_LEVEL + 1 + y, oz + z, id]); };
  const snowy = r.next() > 0.7, turn = r.next() * Math.PI * 2, ea = 11 - r.nextInt(5), ec = 3 + r.nextInt(3), long = r.next() > 0.7;
  let over = long ? r.nextInt(6) + 6 : r.nextInt(15) + 3;
  if (!long && r.next() > 0.9) over += r.nextInt(19) + 7;
  const under = Math.min(over + r.nextInt(11), 18), width = Math.min(over + r.nextInt(7) - r.nextInt(5), 11), a = long ? ea : 11;
  const sin = Math.sin(turn), cos = Math.cos(turn);
  const oval = (x: number, z: number, p: number, q: number, s = sin, c = cos) => ((x * c - z * s) / p) ** 2 + ((x * s + z * c) / q) ** 2 - 1;
  const round = (y: number, h: number) => {
    const k = 3.5 - r.next();
    let s = (1 - y * y / (h * k)) * width;
    if (h > 15 + r.nextInt(5)) s = (1 - (y < 3 + r.nextInt(6) ? y / 2 : y) / (h * k * 0.4)) * width;
    return Math.ceil(s / 2);
  };
  const steep = (y: number, h: number) => Math.ceil((1 - y / (h * (1 + r.next() / 2))) * width / 2);
  const block = (y: number, x: number, z: number, radius: number, h: number) => {
    const c = y > 0 && h - y <= 3 ? ec - (4 - (h - y)) : ec;
    const d = long ? oval(x, z, a, Math.max(c, 0.01)) : 10 * Math.min(0.8, Math.max(0.2, r.next())) / radius + x * x + z * z - radius * radius;
    if (d >= 0 || d > (long ? -0.5 : -6 - r.nextInt(3)) && r.next() > 0.9) return;
    const down = h - y;
    put(x, y, z, snowy && y >= 0 && down <= r.nextInt(Math.max(1, Math.trunc(h / (long ? 3 : 2)))) + h * 0.6 && (!long || r.next() > 0.05) ? B.SNOW_BLOCK : main);
  };
  for (let x = -a; x < a; x++) for (let z = -a; z < a; z++) for (let y = 0; y < over; y++) {
    const radius = long ? Math.ceil((1 - y * y / over) * width / 2) : round(y, over);
    if (long || x < radius) block(y, x, z, radius, over);
  }
  // Nothing hangs or stands alone above the water.
  for (let x = -a; x <= a; x++) for (let z = -a; z <= a; z++) for (let y = 0; y <= over; y++) {
    if (!at.has(key(x, y, z))) continue;
    if (y > 0 && !at.has(key(x, y - 1, z)) || WAYS.filter(([, dx, dz]) => !at.has(key(x + dx, y, z + dz))).length >= 3) put(x, y, z, AIR);
  }
  for (let x = -a; x < a; x++) for (let z = -a; z < a; z++) for (let y = -1; y > -under; y--) {
    const reach = long ? Math.ceil(a * (1 - y * y / (under * 8))) : a, radius = steep(-y, under);
    if (x < radius && (!long || Math.abs(x) <= reach && Math.abs(z) <= reach)) block(y, x, z, radius, under);
  }
  // A cleft through it.
  if (long ? r.next() > 0.1 : r.next() > 0.7) {
    const side = () => (r.next() < 0.5 ? -1 : 1), half = Math.trunc(width / 2);
    const off = () => (long ? r.nextInt(Math.max(a - 5, 1)) : r.next() < 0.5 ? half + 1 - r.nextInt(Math.max(width - half - 1, 1)) : r.nextInt(Math.max(half - 2, 1)));
    const lx = side() * off(), lz = side() * off(), way = long ? turn + Math.PI / 2 : r.next() * Math.PI * 2, s = Math.sin(way), c = Math.cos(way);
    const cut = (radius: number, y: number) => {
      const p = radius + 1 + a / 3, q = Math.min(radius - 3, 3) + ec / 2 - 1;
      if (q <= 0) return;
      for (let x = Math.ceil(-p); x < p; x++) for (let z = Math.ceil(-p); z < p; z++) if (oval(x - lx, z - lz, p, q, s, c) < 0) put(x, y, z, AIR);
    };
    for (let y = 0; y < over - 3; y++) cut(round(y, over), y);
    for (let y = -1, low = -over + r.nextInt(5); y > low; y--) cut(steep(-y, over), y);
  }
  // Blue ice on its flanks under water.
  if (main === B.PACKED_ICE) for (let i = 0; i < 40; i++) {
    const x = r.nextInt(32) - 16, y = -1 - r.nextInt(32), z = r.nextInt(32) - 16, near = (px: number, py: number, pz: number, id: number) => at.get(key(px, py, pz))?.[3] === id;
    if (at.has(key(x, y, z)) || ![[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([p, q, s]) => near(x + p, y + q, z + s, B.PACKED_ICE))) continue;
    put(x, y, z, B.BLUE_ICE);
    for (let k = 0; k < 200; k++) {
      const h = r.nextInt(5) - r.nextInt(6), w = 3 + (h < 2 ? Math.trunc(h / 2) : 0);
      if (w < 1) continue;
      const px = x + r.nextInt(w) - r.nextInt(w), py = y + h, pz = z + r.nextInt(w) - r.nextInt(w);
      if (py < 0 && [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([p, q, s]) => near(px + p, py + q, pz + s, B.BLUE_ICE))) put(px, py, pz, B.BLUE_ICE);
    }
  }
  return [...at.values()];
}
