import { AIR, LAVA, WATER } from '../blocks';
import { MAX_Y, MIN_Y, SEA_LEVEL } from '../constants';
import { hash4 } from './proto';
import { smoothstep } from './noise';
import { Random } from './random';

/**
 * The caves of Stage 8.6 (generator version 4, and what lies below y 0 in
 * older worlds). Their shapes follow Java Edition's noise caves: caverns with
 * layers and pillars ("cheese"), wide winding tunnels ("spaghetti"), narrow
 * passages ("noodles") and wide mouths at the surface, on a lattice of 4 by 8
 * by 4 blocks. Added to those: regions of giant caverns, shafts that drop
 * through several floors, and ravines deep in the slate.
 *
 * What fills them follows Java's aquifers: the rock is divided into cells of
 * their own water level (or none, or lava), and where two levels meet a wall
 * is left standing. Under y -54 all that is open is a sea of lava.
 *
 * All of it depends on the seed and the place alone, so chunks fit together
 * whichever is made first.
 */

/** Gradient noise as Java's ImprovedNoise makes it (its distribution is what the numbers below are made for). */
class Perlin {
  private p = new Uint8Array(512);
  private ox: number; private oy: number; private oz: number;
  constructor(r: Random) {
    this.ox = r.next() * 256; this.oy = r.next() * 256; this.oz = r.next() * 256;
    for (let i = 0; i < 256; i++) this.p[i] = i;
    for (let i = 0; i < 256; i++) { const j = i + r.nextInt(256 - i), t = this.p[i]; this.p[i] = this.p[j]; this.p[j] = t; }
    for (let i = 0; i < 256; i++) this.p[i + 256] = this.p[i];
  }
  at(x: number, y: number, z: number): number {
    x += this.ox; y += this.oy; z += this.oz;
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), p = this.p;
    x -= i; y -= j; z -= k;
    const X = i & 255, Y = j & 255, Z = k & 255;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = p[X] + Y, AA = p[A & 255] + Z, AB = p[(A + 1) & 255] + Z, B = p[X + 1] + Y, BA = p[B & 255] + Z, BB = p[(B + 1) & 255] + Z;
    const a = grad(p[AA & 255], x, y, z), b = grad(p[BA & 255], x - 1, y, z), c = grad(p[AB & 255], x, y - 1, z), d = grad(p[BB & 255], x - 1, y - 1, z);
    const e = grad(p[(AA + 1) & 255], x, y, z - 1), f = grad(p[(BA + 1) & 255], x - 1, y, z - 1), g = grad(p[(AB + 1) & 255], x, y - 1, z - 1), h = grad(p[(BB + 1) & 255], x - 1, y - 1, z - 1);
    const ab = a + (b - a) * u, cd = c + (d - c) * u, ef = e + (f - e) * u, gh = g + (h - g) * u;
    const lo = ab + (cd - ab) * v, hi = ef + (gh - ef) * v;
    return lo + (hi - lo) * w;
  }
}
function grad(h: number, x: number, y: number, z: number): number {
  switch (h & 15) {
    case 0: case 12: return x + y; case 1: case 14: return y - x; case 2: return x - y; case 3: return -x - y;
    case 4: return x + z; case 5: return z - x; case 6: return x - z; case 7: return -x - z;
    case 8: return y + z; case 9: case 13: return z - y; case 10: return y - z; default: return -y - z;
  }
}

/** Java's NormalNoise: two stacks of octaves slightly out of step, scaled to a deviation of a third. */
class Normal {
  private layers: { a: Perlin; b: Perlin; f: number; k: number }[] = [];
  constructor(r: Random, octave: number, amps: number[] = [1]) {
    const used = amps.map((a, i) => (a ? i : -1)).filter((i) => i >= 0), span = used[used.length - 1] - used[0];
    const all = 1 / 6 / (0.1 * (1 + 1 / (span + 1)));
    let value = 2 ** (amps.length - 1) / (2 ** amps.length - 1), f = 2 ** octave;
    for (const a of amps) {
      const one = new Perlin(r), two = new Perlin(r);
      if (a) this.layers.push({ a: one, b: two, f, k: a * value * all });
      f *= 2; value /= 2;
    }
  }
  at(x: number, y: number, z: number): number {
    let sum = 0;
    for (const l of this.layers) { const f = l.f, g = f * 1.0181268882175227; sum += (l.a.at(x * f, y * f, z * f) + l.b.at(x * g, y * g, z * g)) * l.k; }
    return sum;
  }
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Java's yClampedGradient. */
const slope = (y: number, y0: number, y1: number, a: number, b: number): number => a + (b - a) * clamp((y - y0) / (y1 - y0), 0, 1);
const between = (n: number, a: number, b: number): number => (a + b) / 2 + ((b - a) / 2) * n;

const LX = 4, LY = 8;
const LEVELS = (MAX_Y - MIN_Y) / LY + 1;
const F_MOUTH = 0, F_TUNNEL = 1, F_CHEESE = 2, F_PILLAR = 3, F_NOODLE = 4, F_NOODLE_WIDTH = 5, F_NOODLE_A = 6, F_NOODLE_B = 7, F_VEIN = 8, FIELDS = 9;
export const COLUMN_FIELDS = LEVELS * FIELDS;
const LATTICE_LIMIT = 6000;

/** Blocks a cave must keep from the top of older worlds' depths (y -1), so that their old floor stays shut. */
const OLD_LID = 9;

/** Aquifer cells, and the levels in them. */
const AX = 16, AY = 12, NO_FLUID = -4096;
/** The level of the sea, as Java counts it: the first block over the water. */
const SEA = SEA_LEVEL + 1;
const LAVA_SEA = -54;
/** Where Java looks for the lowest land around a cell, in chunks. */
const AROUND = [[0, 0], [-2, -1], [-1, -1], [0, -1], [1, -1], [-3, 0], [-2, 0], [-1, 0], [1, 0], [-2, 1], [-1, 1], [0, 1], [1, 1]];
interface Aquifer { x: number; y: number; z: number; level: number; lava: boolean }

/** A drop through the floors: a leaning tube. */
interface Shaft { x: number; z: number; r: number; lo: number; hi: number; dx: number; dz: number }
const SHAFT_CELL = 56;

export interface CaveColumn { x: number; z: number; /** Good for blocks up to here. */ top: number; levels: Float64Array; shafts: Shaft[]; ravine: Ravine | null }
interface Ravine { floor: number; top: number; dist: number; strength: number }

export class Caves {
  private n: Record<'cheese' | 'layer' | 'entrance' | 'rough' | 'roughMod' | 'rare3' | 'thick3' | 'a3' | 'b3' | 'mod2' | 'thick2' | 'rise2' | 'n2' | 'pillar' | 'pillarRare' | 'pillarThick'
    | 'noodle' | 'noodleThick' | 'ridgeA' | 'ridgeB' | 'vein' | 'veinA' | 'veinB' | 'gap' | 'barrier' | 'flood' | 'spread' | 'lava' | 'giant' | 'crackMask' | 'crack' | 'crackFloor', Normal>;
  private lattice = new Map<number, { v: Float64Array; done: number }>();
  private aquifers = new Map<number, Aquifer>();
  private shafts = new Map<number, Shaft[]>();
  private lands = new Map<number, number>();
  /** The cells around the place last asked for: the next is mostly beside it. */
  private near: Aquifer[] = [];
  private nearAt = [NaN, NaN, NaN];

  constructor(
    readonly seed: number,
    /** The top of the land at a column, caves aside. */
    private land: (x: number, z: number) => number,
    /** Older worlds: only what is below y 0 is asked for, and closed towards the top. */
    private old: boolean,
  ) {
    const r = new Random(seed ^ 0x3cafe5), one = (octave: number, amps?: number[]) => new Normal(new Random(r.nextUint()), octave, amps);
    this.n = {
      cheese: one(-8, [0.5, 1, 2, 1, 2, 1, 0, 2, 0]), layer: one(-8), entrance: one(-7, [0.4, 0.5, 1]), rough: one(-5), roughMod: one(-8),
      rare3: one(-11), thick3: one(-8), a3: one(-7), b3: one(-7), mod2: one(-11), thick2: one(-11), rise2: one(-8), n2: one(-7),
      pillar: one(-7, [1, 1]), pillarRare: one(-8), pillarThick: one(-8), noodle: one(-8), noodleThick: one(-8), ridgeA: one(-7), ridgeB: one(-7),
      vein: one(-8), veinA: one(-7), veinB: one(-7), gap: one(-5), barrier: one(-3), flood: one(-7), spread: one(-5), lava: one(-1),
      giant: one(-8), crackMask: one(-8), crack: one(-7, [1, 1]), crackFloor: one(-7),
    };
  }

  /** The fields of one lattice column, its lowest `levels` levels (or more). */
  private column4(lx: number, lz: number, levels: number): Float64Array {
    const key = (lx + 0x100000) * 0x200000 + (lz + 0x100000);
    let kept = this.lattice.get(key);
    if (kept && kept.done >= levels) return kept.v;
    if (!kept) {
      if (this.lattice.size >= LATTICE_LIMIT) trim(this.lattice, LATTICE_LIMIT);
      this.lattice.set(key, kept = { v: new Float64Array(COLUMN_FIELDS), done: 0 });
    }
    const c = kept.v, n = this.n, x = lx * LX, z = lz * LX;
    const giant = smoothstep(0.12, 0.42, n.giant.at(x, 0, z)), rise = between(n.rise2.at(x, 0, z), -8, 8);
    for (let i = kept.done; i < levels; i++) {
      const y = MIN_Y + i * LY, o = i * FIELDS;
      const rough = between(n.roughMod.at(x, y, z), 0, -0.1) * (Math.abs(n.rough.at(x, y, z)) - 0.4);
      // Spaghetti: where two noises are near nought at once.
      const v3 = n.rare3.at(x * 2, y, z * 2), r3 = v3 < -0.5 ? 0.75 : v3 < 0 ? 1 : v3 < 0.5 ? 1.5 : 2;
      const tube = Math.max(Math.abs(n.a3.at(x / r3, y / r3, z / r3)), Math.abs(n.b3.at(x / r3, y / r3, z / r3))) * r3;
      const mouth = Math.min(n.entrance.at(x * 0.75, y * 0.5, z * 0.75) + 0.37 + slope(y, -10, 30, 0.3, 0), rough + clamp(tube + between(n.thick3.at(x, y, z), -0.065, -0.088), -1, 1));
      // Wide flat tunnels that wander up and down.
      const v2 = n.mod2.at(x * 2, y, z * 2), r2 = v2 < -0.75 ? 0.5 : v2 < -0.5 ? 0.75 : v2 < 0.5 ? 1 : v2 < 0.75 ? 2 : 3;
      const thick = between(n.thick2.at(x * 2, y, z * 2), -0.6, -1.3), off = Math.abs(rise + slope(y, -64, 320, 8, -40)) + thick;
      const flat = clamp(Math.max(r2 * Math.abs(n.n2.at(x / r2, y / r2, z / r2)) + 0.083 * thick, off * off * off), -1, 1);
      c[o + F_MOUTH] = mouth;
      c[o + F_TUNNEL] = Math.min(mouth, flat + rough);
      // Caverns. In some regions the rock gives way for hundreds of blocks: halls from the slate up to the stone.
      const layer = n.layer.at(x, y * 8, z), hall = giant * smoothstep(-60, -46, y) * (1 - smoothstep(this.old ? -22 : 8, this.old ? -8 : 34, y));
      c[o + F_CHEESE] = (4 - 2.6 * hall) * layer * layer + clamp(0.27 - 0.34 * hall + n.cheese.at(x, y * 2 / 3, z), -1, 1);
      const t = between(n.pillarThick.at(x, y, z), 0, 1.1), pillar = (2 * n.pillar.at(x * 25, y * 0.3, z * 25) + between(n.pillarRare.at(x, y, z), 0, -2)) * t * t * t;
      c[o + F_PILLAR] = pillar > 0.03 ? pillar + 0.25 : -0.3; // (broad enough between the lattice's points to be seen)
      c[o + F_NOODLE] = y < -60 ? -1 : n.noodle.at(x, y, z);
      c[o + F_NOODLE_WIDTH] = between(n.noodleThick.at(x, y, z), -0.05, -0.1);
      c[o + F_NOODLE_A] = n.ridgeA.at(x * 8 / 3, y * 8 / 3, z * 8 / 3);
      c[o + F_NOODLE_B] = n.ridgeB.at(x * 8 / 3, y * 8 / 3, z * 8 / 3);
      c[o + F_VEIN] = y > 56 ? 0 : n.vein.at(x * 1.5, y * 1.5, z * 1.5);
    }
    kept.done = levels;
    return c;
  }

  /** Everything needed for the blocks of one column up to `top`; `into` is used again. */
  column(x: number, z: number, top: number, into?: CaveColumn): CaveColumn {
    const c = into ?? { x, z, top, levels: new Float64Array(COLUMN_FIELDS), shafts: [], ravine: null };
    c.x = x; c.z = z; c.top = top;
    const lx = Math.floor(x / LX), lz = Math.floor(z / LX), fx = x / LX - lx, fz = z / LX - lz;
    const levels = this.old ? -MIN_Y / LY + 1 : Math.max(2, Math.min(LEVELS, Math.floor((top - MIN_Y) / LY) + 2)), n = levels * FIELDS;
    const a = this.column4(lx, lz, levels), b = this.column4(lx + 1, lz, levels), d = this.column4(lx, lz + 1, levels), e = this.column4(lx + 1, lz + 1, levels), out = c.levels;
    const wa = (1 - fx) * (1 - fz), wb = fx * (1 - fz), wd = (1 - fx) * fz, we = fx * fz;
    for (let i = 0; i < n; i++) out[i] = a[i] * wa + b[i] * wb + d[i] * wd + e[i] * we;
    c.shafts = this.shaftsNear(x, z);
    c.ravine = this.ravineAt(x, z);
    return c;
  }

  /** Cracks in the deep, up to forty blocks high. */
  private ravineAt(x: number, z: number): Ravine | null {
    const m = this.n.crackMask.at(x * 0.8, 40, z * 0.8);
    if (m < 0.26) return null;
    const dist = Math.abs(this.n.crack.at(x * 0.9, 0, z * 0.9));
    if (dist > 0.05) return null;
    const floor = Math.floor(between(clamp(this.n.crackFloor.at(x, 0, z) * 1.8, -1, 1), -58, -24));
    return { floor, top: Math.min(floor + 34 + Math.floor(8 * m), this.old ? -10 : 40), dist, strength: smoothstep(0.26, 0.36, m) };
  }

  private shaftsNear(x: number, z: number): Shaft[] {
    const cx = Math.floor(x / SHAFT_CELL), cz = Math.floor(z / SHAFT_CELL), k = (cx + 0x100000) * 0x200000 + (cz + 0x100000);
    let near = this.shafts.get(k);
    if (!near) {
      near = [];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const h = hash4(this.seed ^ 0x5af7, cx + dx, cz + dz, 1), g = hash4(this.seed ^ 0x5af7, cx + dx, cz + dz, 2);
        if (h % 5 > 1) continue;
        const r = 2.5 + (g & 15) / 15 * 3.5, lo = -56 + ((g >>> 4) & 15), hi = this.old ? -10 : lo + 34 + ((g >>> 8) & 31), lean = (v: number) => ((v & 15) - 7.5) / 7.5 * 5;
        near.push({ x: (cx + dx) * SHAFT_CELL + (h >>> 4) % SHAFT_CELL, z: (cz + dz) * SHAFT_CELL + (h >>> 14) % SHAFT_CELL, r, lo, hi, dx: lean(g >>> 13), dz: lean(g >>> 17) });
      }
      if (this.shafts.size > 400) this.shafts.clear();
      this.shafts.set(k, near);
    }
    return near.length ? near.filter((s) => Math.abs(s.x - x) < s.r + 8 && Math.abs(s.z - z) < s.r + 8) : near;
  }

  /** How much rock there is at a height: what is under nought is open. `depth` counts from the top of the land. */
  density(c: CaveColumn, y: number, depth: number): number {
    const t = (y - MIN_Y) / LY, i = Math.min(LEVELS - 2, Math.floor(t)), f = t - i, l = c.levels, o = i * FIELDS, q = o + FIELDS;
    const sloped = depth * 0.156;
    let d: number;
    if (sloped < 1.5625) d = Math.min(sloped, 5 * (l[o + F_MOUTH] + (l[q + F_MOUTH] - l[o + F_MOUTH]) * f));
    else {
      d = Math.min(l[o + F_CHEESE] + (l[q + F_CHEESE] - l[o + F_CHEESE]) * f + clamp(1.5 - 0.64 * sloped, 0, 0.5), l[o + F_TUNNEL] + (l[q + F_TUNNEL] - l[o + F_TUNNEL]) * f);
      const p = l[o + F_PILLAR] + (l[q + F_PILLAR] - l[o + F_PILLAR]) * f;
      if (p > 0 && p > d) d = p;
    }
    for (const s of c.shafts) {
      if (y < s.lo || y > s.hi) continue;
      const u = (y - s.lo) / (s.hi - s.lo), wave = Math.sin(y * 0.21 + s.r * 9) * 1.3, dx = c.x - s.x - s.dx * u - wave, dz = c.z - s.z - s.dz * u - Math.cos(y * 0.17 + s.r * 5) * 1.3;
      const r = s.r * Math.min(1, 0.35 + Math.min(u, 1 - u) * 5);
      d = Math.min(d, (Math.hypot(dx, dz) - r) * 0.12);
    }
    const v = c.ravine;
    if (v && y >= v.floor && y <= v.top) {
      const u = (y - v.floor) / (v.top - v.floor) * 2 - 1, w = 0.036 * v.strength * Math.sqrt(1 - u * u * u * u) * (0.8 + 0.2 * Math.sin(y * 1.7));
      d = Math.min(d, (v.dist - w) * 6);
    }
    // The floor of the world stays whole (Java's slide at its bottom, somewhat lower, for lakes of lava), and so does the lid under an older one.
    if (y < -48) d = 0.1171875 + (d - 0.1171875) * clamp((y - MIN_Y - 2) / 14, 0, 1);
    if (this.old && y > -1 - OLD_LID) d += (y + 1 + OLD_LID) * 0.09;
    d *= 0.32; // Java squeezes the density before what follows
    const at = (k: number) => l[o + k] + (l[q + k] - l[o + k]) * f;
    if (l[o + F_NOODLE] + (l[q + F_NOODLE] - l[o + F_NOODLE]) * f >= 0 && y >= -60 && sloped > 0.6 && !(this.old && y > -4)) d = Math.min(d, at(F_NOODLE_WIDTH) + 1.5 * Math.max(Math.abs(at(F_NOODLE_A)), Math.abs(at(F_NOODLE_B))));
    return d;
  }

  /** What is in an open place (`d` below nought): air, water or lava, or -1 where a wall stands between two waters. */
  content(x: number, y: number, z: number, d: number): number {
    if (y < LAVA_SEA) return LAVA;
    const ax = Math.floor((x - 5) / AX), ay = Math.floor((y + 1) / AY), az = Math.floor((z - 5) / AX);
    let d1 = 1e9, d2 = 1e9, d3 = 1e9, a1!: Aquifer, a2!: Aquifer, a3!: Aquifer;
    const near = this.near, b = this.nearAt;
    if (b[0] !== ax || b[1] !== ay || b[2] !== az) {
      let n = 0;
      for (let i = 0; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = 0; k <= 1; k++) near[n++] = this.aquifer(ax + i, ay + j, az + k);
      b[0] = ax; b[1] = ay; b[2] = az;
    }
    for (let n = 0; n < 12; n++) {
      const a = near[n], e = (a.x - x) ** 2 + (a.y - y) ** 2 + (a.z - z) ** 2;
      if (e <= d1) { d3 = d2; a3 = a2; d2 = d1; a2 = a1; d1 = e; a1 = a; } else if (e <= d2) { d3 = d2; a3 = a2; d2 = e; a2 = a; } else if (e <= d3) { d3 = e; a3 = a; }
    }
    const what = y < a1.level ? (a1.lava ? LAVA : WATER) : AIR, s12 = 1 - (d2 - d1) / 25;
    if (s12 <= 0) return what;
    if (what === WATER && y - 1 < LAVA_SEA) return what;
    if (d + s12 * this.pressure(x, y, z, a1, a2) > 0) return -1;
    const s13 = 1 - (d3 - d1) / 25, s23 = 1 - (d3 - d2) / 25;
    if (s13 > 0 && d + s12 * s13 * this.pressure(x, y, z, a1, a3) > 0) return -1;
    if (s23 > 0 && d + s12 * s23 * this.pressure(x, y, z, a2, a3) > 0) return -1;
    return what;
  }

  private pressure(x: number, y: number, z: number, a: Aquifer, b: Aquifer): number {
    const wetA = y < a.level, wetB = y < b.level;
    if (wetA && wetB && a.lava !== b.lava) return 2;
    const gap = Math.abs(a.level - b.level);
    if (!gap) return 0;
    const over = y + 0.5 - (a.level + b.level) / 2, inside = gap / 2 - Math.abs(over);
    const q = over > 0 ? (inside > 0 ? inside / 1.5 : inside / 2.5) : 3 + inside > 0 ? (3 + inside) / 3 : (3 + inside) / 10;
    return 2 * ((q < -2 || q > 2 ? 0 : this.n.barrier.at(x, y * 0.5, z)) + q);
  }

  /** Land heights for aquifers, by chunk. */
  private landAt(ax: number, az: number): number {
    const k = (ax + 0x100000) * 0x200000 + (az + 0x100000);
    let v = this.lands.get(k);
    if (v === undefined) {
      if (this.lands.size > 4000) trim(this.lands, 4000);
      this.lands.set(k, v = this.land(ax * AX + 5, az * AX + 5));
    }
    return v;
  }

  private aquifer(i: number, j: number, k: number): Aquifer {
    const key = ((i + 0x80000) * 0x100000 + (k + 0x80000)) * 64 + (j + 16);
    let a = this.aquifers.get(key);
    if (!a) {
      const h = hash4(this.seed ^ 0xa9f1, i, j, k);
      a = { x: i * AX + h % 10, y: j * AY + (h >>> 8) % 9, z: k * AX + (h >>> 16) % 10, level: SEA, lava: false };
      this.settle(a, i, k);
      if (this.aquifers.size > 12000) trim(this.aquifers, 12000);
      this.aquifers.set(key, a);
    }
    return a;
  }

  /** Java's Aquifer.computeFluid: near the land the level is the sea's, deeper down each place has its own. */
  private settle(a: Aquifer, i: number, k: number): void {
    const { x, y, z } = a;
    if (y < LAVA_SEA) { a.level = LAVA_SEA; a.lava = true; return; }
    let lowest = 1e9, under = false;
    for (const [dx, dz] of AROUND) {
      const s = this.landAt(i + dx, k + dz), t = s + 8, here = !dx && !dz;
      if (here && y - AY > t) return;
      const close = y + AY > t;
      if ((close || here) && t < SEA) { if (here) under = true; if (close) return; }
      lowest = Math.min(lowest, s);
    }
    const f = under ? slope(lowest + 8 - y, 0, 64, 1, 0) : 0, n = clamp(this.n.flood.at(x, y * 0.67, z), -1, 1);
    if (n > 0.8 - 1.1 * f) return;
    if (n > 0.4 - 1.2 * f) {
      const gy = Math.floor(y / 40), spread = this.n.spread.at(Math.floor(x / 16), gy * 0.7142857142857143, Math.floor(z / 16)) * 10;
      a.level = Math.min(lowest, gy * 40 + 20 + Math.floor(spread / 3) * 3);
    } else a.level = NO_FLUID;
    if (a.level <= -10 && a.level !== NO_FLUID && Math.abs(this.n.lava.at(Math.floor(x / 64), Math.floor(y / 40), Math.floor(z / 64))) > 0.3) a.lava = true;
  }

  /** How much of a great vein's rock this is, or 0: above nought copper's, under it iron's. (Nearly everywhere none.) */
  veined(c: CaveColumn, y: number): number {
    if (y < -60 || y > 50) return 0;
    const t = (y - MIN_Y) / LY, i = Math.floor(t), v = c.levels[i * FIELDS + F_VEIN] + (c.levels[(i + 1) * FIELDS + F_VEIN] - c.levels[i * FIELDS + F_VEIN]) * (t - i), e = Math.abs(v);
    if (e < 0.4) return 0;
    const m = v > 0 ? Math.min(50 - y, y) : Math.min(-8 - y, y + 60);
    return m < 0 || e + slope(m, 0, 20, -0.2, 0) < 0.4 ? 0 : v;
  }

  /** Java's OreVeinifier: 0 for nothing, else 1 to 6: copper ore, raw copper, granite; iron ore, raw iron, tuff. */
  vein(c: CaveColumn, y: number, v: number, roll: number): number {
    const copper = v > 0, e = Math.abs(v);
    const r1 = (roll & 1023) / 1024, r2 = ((roll >>> 10) & 1023) / 1024, r3 = ((roll >>> 20) & 1023) / 1024;
    if (r1 > 0.7 || Math.max(Math.abs(this.n.veinA.at(c.x * 4, y * 4, c.z * 4)), Math.abs(this.n.veinB.at(c.x * 4, y * 4, c.z * 4))) >= 0.08) return 0;
    const ore = r2 < slope(e, 0.4, 0.6, 0.1, 0.3) && this.n.gap.at(c.x, y, c.z) > -0.3;
    return (copper ? 0 : 3) + (ore ? (r3 < 0.02 ? 2 : 1) : 3);
  }
}

function trim<K, V>(m: Map<K, V>, limit: number): void {
  let n = limit >> 2;
  for (const k of m.keys()) { m.delete(k); if (--n <= 0) break; }
}
