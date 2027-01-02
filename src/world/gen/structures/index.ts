import * as BIO from '../../biomes';
import { hashInts, Random } from '../random';
import { meets, type Box, type Page } from './page';

/**
 * Where the structures of the overworld stand (vanilla StructurePlacement and
 * StructureStart; the buildings are our own). Every kind has a grid of its own
 * with at most one in each field, so near any chunk all that may reach into it
 * can be found from the seed alone, whichever chunk is made first. A plan is
 * the whole of one structure: chunks ask its parts to draw what lies in them.
 */

/** What a structure can ask of the bare land; all of it follows from the seed. */
export interface Land {
  readonly seed: number;
  /** The highest ground of a column, before caves. */
  surface(x: number, z: number): number;
  /** The bare ground of a column: is there rock at y? */
  column(x: number, z: number): (y: number) => boolean;
  biome(x: number, z: number): number;
  /** The biome down below, in worlds whose caves have their own. */
  below?(x: number, y: number, z: number): number;
  /** Is it the floor of a sea or a river? */
  wet(x: number, z: number): boolean;
  /** A small lake within so many blocks? */
  lake(x: number, z: number, margin: number): boolean;
}

export interface Part { box: Box; /** Which piece it is, for the tests. */ name?: string; draw(page: Page): void; /** Leave this part out, not the whole, where something else stands. */ loose?: boolean; /** The lie of the land about the others: it is in nobody's way. */ ground?: boolean }
export interface Plan {
  parts: Part[];
  /** Where no tree may stand. */
  clear?: Box[];
  /** Which variant it is, for /locate, the tests and what lives there. */
  variant?: string;
  /** The place that counts as its middle. */
  heart: [x: number, y: number, z: number];
}
export interface Placed extends Plan { kind: Kind; name: string; box: Box; key: string; rank: number }

/** How trial chambers are strewn about (vanilla structure_set/trial_chambers), and how far the great ones reach. */
export const TRIAL_FIELDS = { spacing: 34, separation: 12, salt: 94251327, reach: 132 };

export interface Start { /** The middle of the chunk it begins in. */ x: number; z: number; biome: string; seed: number; r: Random; land: Land; /** In a world from before generator version 7, somewhere somebody has been: what was there stays as it was. */ older: boolean }
export interface Kind {
  name: string;
  /** In chunks: how large the fields are, and how far apart two are at least. */
  spacing: number; separation: number; salt: number;
  triangular?: boolean;
  /** How many of the places are taken at all. */
  frequency?: number;
  /** The same in worlds with Java's own land, where it differs. */
  often?: number;
  /** Rings around the origin instead of fields (vanilla ConcentricRingsStructurePlacement). */
  rings?: { count: number; distance: number; spread: number };
  /** The biomes it begins in, by short name; none: anywhere. */
  biomes?: RegExp;
  /** The same in worlds with Java's own land (generator version 6), where it differs. */
  now?: RegExp;
  /** How deep it begins, if the biome down there is what counts. */
  deep?: number;
  /** Only in worlds of this version of the generator and later. */
  since?: 6;
  /** How far it reaches from where it begins, in blocks. */
  reach: number;
  /**
   * In worlds with Java's own land, which has more hills: how far off it may begin instead, in blocks, in the same biome, where
   * the place itself will not hold it. (Java builds on any slope.)
   */
  about?: number;
  /** Not within so many chunks of another kind. */
  shuns?: [kind: string, chunks: number];
  lay(s: Start): Plan | null;
}

export const boxAround = (parts: readonly { box: Box }[]): Box => {
  const b: Box = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const { box: p } of parts) { b.x0 = Math.min(b.x0, p.x0); b.y0 = Math.min(b.y0, p.y0); b.z0 = Math.min(b.z0, p.z0); b.x1 = Math.max(b.x1, p.x1); b.y1 = Math.max(b.y1, p.y1); b.z1 = Math.max(b.z1, p.z1); }
  return b;
};
const grown = (b: Box, n: number): Box => ({ x0: b.x0 - n, y0: b.y0 - n, z0: b.z0 - n, x1: b.x1 + n, y1: b.y1 + n, z1: b.z1 + n });
/** At least so far do two structures stay from each other. */
const GAP = 3;
/** Fields of old worlds are of four by four chunks; nothing new stands within two of them of where somebody has been. */
export const FIELD = 4, SHY = 2;

/** Where people have been in a world from before there were structures: "x,z" of fields, joined by blanks. */
export function readExplored(text: string | undefined): Set<string> | null {
  if (text === undefined) return null;
  const out = new Set<string>();
  for (const k of text.split(' ')) {
    const m = /^(-?\d+),(-?\d+)$/.exec(k);
    if (m) for (let dz = -SHY; dz <= SHY; dz++) for (let dx = -SHY; dx <= SHY; dx++) out.add(`${+m[1] + dx},${+m[2] + dz}`);
  }
  return out;
}
export function writeExplored(chunks: Iterable<readonly [cx: number, cz: number]>): string {
  const out = new Set<string>();
  for (const [x, z] of chunks) out.add(`${Math.floor(x / FIELD)},${Math.floor(z / FIELD)}`);
  return [...out].sort().join(' ');
}

/** What a world of its age has to be told about where people have been, or undefined when it was made with structures or cannot have them. */
/** Where trial chambers begin that a saved chunk may be a part of: "t:x,z" of those chunks, joined by blanks. They stay as small as they were. */
export function writeOlder(seed: number, chunks: Iterable<readonly [cx: number, cz: number]>): string {
  const out = new Set<string>(), { spacing, separation, salt, reach } = TRIAL_FIELDS, far = reach >> 4;
  for (const [cx, cz] of chunks) for (let rz = Math.floor((cz - far - 1) / spacing); rz <= Math.floor((cz + far + 1) / spacing); rz++) for (let rx = Math.floor((cx - far - 1) / spacing); rx <= Math.floor((cx + far + 1) / spacing); rx++) {
    const r = new Random(hashInts(seed, rx, rz, salt)), x = rx * spacing + r.nextInt(spacing - separation), z = rz * spacing + r.nextInt(spacing - separation);
    if (Math.abs(x - cx) <= far + 1 && Math.abs(z - cz) <= far + 1) out.add(`t:${x},${z}`);
  }
  return [...out].sort().join(' ');
}

export function exploredBy(meta: { seed?: number; generator?: number; dimension: string; explored?: string; inhabited?: Record<string, number>; spawn?: { x: number; z: number } | null }, saved: Iterable<readonly [cx: number, cz: number]>, ...places: ({ x: number; z: number } | null | undefined)[]): string | undefined {
  const v = meta.generator ?? 1;
  if (meta.explored === undefined && (v === 5 || v === 6) && meta.seed !== undefined && meta.dimension === 'blockbound:overworld') return writeOlder(meta.seed, saved);
  if (meta.explored !== undefined || v < 2 || v >= 5 || meta.dimension !== 'blockbound:overworld') return meta.explored;
  const been: (readonly [number, number])[] = [...saved];
  for (const k of Object.keys(meta.inhabited ?? {})) { const m = /^(-?\d+),(-?\d+)$/.exec(k); if (m) been.push([+m[1], +m[2]]); }
  // (A world nobody has walked in yet has nothing to keep but the place it begins at.)
  for (const p of [meta.spawn, ...places]) if (p) for (const dz of [-8, 0, 8]) for (const dx of [-8, 0, 8]) been.push([Math.floor(p.x / 16) + dx, Math.floor(p.z / 16) + dz]);
  return writeExplored(been);
}

const ABOUT = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

export class Structures {
  private readonly laid = new Map<string, Placed | null>();
  private readonly nearby = new Map<string, Placed[]>();
  private readonly rings = new Map<string, Map<string, number>>();
  /** `others`: boxes of what is placed by other rules (ruined portals), which goes before all of it. */
  constructor(readonly kinds: readonly Kind[], readonly land: Land, private readonly explored: Set<string> | null, private readonly others: (b: Box) => Box[], private readonly older: (cx: number, cz: number) => boolean = () => false) {}

  kind(name: string): Kind | undefined { return this.kinds.find((k) => k.name === name); }

  /** The chunk the one of a field begins in, or null when that field stays empty. */
  private startOf(k: Kind, rx: number, rz: number): [number, number, number] | null {
    const seed = hashInts(this.land.seed, rx, rz, k.salt), r = new Random(seed);
    if (k.rings) return this.ringsOf(k).has(`${rx},${rz}`) ? [rx, rz, seed] : null;
    const room = k.spacing - k.separation, roll = () => (room <= 1 ? 0 : k.triangular ? (r.nextInt(room) + r.nextInt(room)) >> 1 : r.nextInt(room));
    const cx = rx * k.spacing + roll(), cz = rz * k.spacing + roll();
    return k.frequency !== undefined && r.next() >= ((this.land.below && k.often) || k.frequency) ? null : [cx, cz, seed];
  }
  private ringsOf(k: Kind): Map<string, number> {
    let out = this.rings.get(k.name);
    if (out) return out;
    this.rings.set(k.name, out = new Map());
    const r = new Random(hashInts(this.land.seed, k.salt, 0x51)), { count, distance } = k.rings!;
    let { spread } = k.rings!, angle = r.next() * Math.PI * 2;
    for (let i = 0, on = 0, ring = 0; i < count; i++) {
      const far = 4 * distance + distance * ring * 6 + (r.next() - 0.5) * distance * 2.5;
      out.set(`${Math.round(Math.cos(angle) * far)},${Math.round(Math.sin(angle) * far)}`, i);
      angle += Math.PI * 2 / spread;
      if (++on === spread) { ring++; on = 0; spread = Math.min(spread + Math.floor(2 * spread / (ring + 1)), count - i); angle += r.next() * Math.PI * 2; }
    }
    return out;
  }

  /** The one of a field, before asking whether something else is in its way. */
  private lay(rank: number, rx: number, rz: number): Placed | null {
    const k = this.kinds[rank], key = `${rank}|${rx},${rz}`, had = this.laid.get(key);
    if (had !== undefined) return had;
    let out: Placed | null = null;
    const at = k.since && !this.land.below ? null : this.startOf(k, rx, rz);
    if (at) {
      const x = at[0] * 16 + 8, z = at[1] * 16 + 8, biome = BIO.biomeById(this.land.biome(x, z)).name.slice('blockbound:'.length), { below } = this.land;
      const right = below ? (k.now ?? k.biomes)?.test(k.deep === undefined ? biome : BIO.biomeById(below(x, k.deep, z)).name.slice('blockbound:'.length)) ?? true : k.biomes?.test(biome) ?? true;
      if (right && !(k.shuns && this.shunned(k.shuns, at[0], at[1])) && !this.seen(x, z)) {
        const r = new Random(hashInts(at[2], 0x1a7)), start = { x, z, biome, seed: at[2], r, land: this.land, older: this.older(at[0], at[1]) };
        let p = k.lay(start);
        if (!p && below && k.about) search: for (const far of [k.about >> 1, k.about]) for (const [a, b] of ABOUT) {
          const o = { ...start, x: x + a * far, z: z + b * far };
          if (this.land.biome(o.x, o.z) === this.land.biome(x, z) && (p = k.lay(o))) break search;
        }
        if (p?.parts.length) out = { ...p, kind: k, name: k.name, box: boxAround(p.parts), key, rank };
      }
    }
    if (this.laid.size >= 16384) { let n = 4096; for (const o of this.laid.keys()) { this.laid.delete(o); if (--n <= 0) break; } }
    this.laid.set(key, out);
    return out;
  }
  private shunned([name, chunks]: [string, number], cx: number, cz: number): boolean {
    const k = this.kind(name);
    if (!k) return false;
    for (let rz = Math.floor((cz - chunks) / k.spacing); rz <= Math.floor((cz + chunks) / k.spacing); rz++) for (let rx = Math.floor((cx - chunks) / k.spacing); rx <= Math.floor((cx + chunks) / k.spacing); rx++) {
      const s = this.startOf(k, rx, rz);
      if (s && Math.abs(s[0] - cx) <= chunks && Math.abs(s[1] - cz) <= chunks) return true;
    }
    return false;
  }
  private seen(x: number, z: number): boolean { return !!this.explored?.has(`${Math.floor(x / (16 * FIELD))},${Math.floor(z / (16 * FIELD))}`); }
  private known(b: Box): boolean {
    if (!this.explored) return false;
    const s = 16 * FIELD;
    for (let z = Math.floor(b.z0 / s); z <= Math.floor(b.z1 / s); z++) for (let x = Math.floor(b.x0 / s); x <= Math.floor(b.x1 / s); x++) if (this.explored.has(`${x},${z}`)) return true;
    return false;
  }

  /** All that is placed of a kind with a start near enough to touch a box. */
  private *around(rank: number, b: Box): Generator<Placed> {
    const k = this.kinds[rank], f = (v: number) => Math.floor(Math.floor(v / 16) / k.spacing), reach = k.reach + (this.land.below ? k.about ?? 0 : 0);
    // Rings are looked up by chunk, as fields of one.
    for (let rz = f(b.z0 - reach); rz <= f(b.z1 + reach); rz++) for (let rx = f(b.x0 - reach); rx <= f(b.x1 + reach); rx++) {
      const p = this.region(rank, rx, rz);
      if (p) yield p;
    }
  }

  private weight(key: string): number { const [, x, z] = key.split(/[|,]/).map(Number); return hashInts(this.land.seed, x, z, 0x9e1); }
  /** As `around`, but as they were laid, and without one of them. */
  private *beside(rank: number, b: Box, but: string): Generator<Placed> {
    const k = this.kinds[rank], f = (v: number) => Math.floor(Math.floor(v / 16) / k.spacing), reach = k.reach + (this.land.below ? k.about ?? 0 : 0);
    for (let rz = f(b.z0 - reach); rz <= f(b.z1 + reach); rz++) for (let rx = f(b.x0 - reach); rx <= f(b.x1 + reach); rx++) {
      const p = this.lay(rank, rx, rz);
      if (p && p.key !== but) yield p;
    }
  }

  private readonly settled = new Map<string, Placed | null>();
  /** The structure of a field as it really stands: kinds earlier in the list go first where two would meet. */
  region(rank: number, rx: number, rz: number): Placed | null {
    const key = `${rank}|${rx},${rz}`, had = this.settled.get(key);
    if (had !== undefined) return had;
    let p = this.lay(rank, rx, rz);
    if (p && this.known(p.box)) p = null;
    if (p) {
      const wide = grown(p.box, GAP), taken = this.others(wide);
      for (let i = 0; i < rank; i++) for (const o of this.around(i, wide)) if (meets(o.box, wide)) for (const q of o.parts) if (!q.ground && meets(q.box, wide)) taken.push(q.box);
      // Of its own kind: those near enough to meet, each giving way to the one with the higher number, whether that one stands whole or not.
      if (this.kinds[rank].spacing * 16 < this.kinds[rank].reach * 2 && !this.kinds[rank].rings) for (const o of this.beside(rank, wide, key)) if (this.weight(o.key) > this.weight(key) && meets(o.box, wide)) for (const q of o.parts) if (!q.ground && meets(q.box, wide)) taken.push(q.box);
      const free = (b: Box) => { const w = grown(b, GAP); return !taken.some((t) => meets(t, w)); };
      if (taken.length && !p.parts.every((q) => q.ground || free(q.box))) {
        const parts = p.parts.filter((q) => q.ground || free(q.box));
        // Only what may be cut short is; the rest stands whole or not at all.
        p = parts.length && p.parts.every((q) => q.loose || q.ground || free(q.box)) ? { ...p, parts, box: boxAround(parts) } : null;
      }
    }
    if (this.settled.size >= 16384) { let n = 4096; for (const o of this.settled.keys()) { this.settled.delete(o); if (--n <= 0) break; } }
    this.settled.set(key, p);
    return p;
  }

  /** All that reaches into a chunk, first come first. */
  near(cx: number, cz: number): Placed[] {
    const key = `${cx},${cz}`, had = this.nearby.get(key);
    if (had) return had;
    const b: Box = { x0: cx * 16, y0: -64, z0: cz * 16, x1: cx * 16 + 15, y1: 320, z1: cz * 16 + 15 }, out: Placed[] = [];
    for (let i = 0; i < this.kinds.length; i++) for (const p of this.around(i, b)) if (meets(p.box, b)) out.push(p);
    if (this.nearby.size >= 1024) { let n = 256; for (const o of this.nearby.keys()) { this.nearby.delete(o); if (--n <= 0) break; } }
    this.nearby.set(key, out);
    return out;
  }
  /** Those of some kinds that reach into a box. */
  reaching(names: readonly string[], b: Box): Placed[] {
    const out: Placed[] = [];
    this.kinds.forEach((k, i) => { if (names.includes(k.name)) for (const p of this.around(i, b)) if (meets(p.box, b)) out.push(p); });
    return out;
  }
  draw(page: Page): void {
    const { cx, cz } = page.chunk, b: Box = { x0: cx * 16, y0: -64, z0: cz * 16, x1: cx * 16 + 15, y1: 320, z1: cz * 16 + 15 };
    for (const p of this.near(cx, cz)) for (const q of p.parts) if (meets(q.box, b)) q.draw(page);
  }
  /** Is there no room for a tree? */
  covers(x: number, z: number): boolean {
    return this.near(x >> 4, z >> 4).some((p) => p.clear?.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1));
  }
  /** What stands at a place, if anything. */
  at(x: number, y: number, z: number, margin = 0): Placed | null {
    const hit = (b: Box) => x >= b.x0 - margin && x <= b.x1 + margin && y >= b.y0 - margin && y <= b.y1 + margin && z >= b.z0 - margin && z <= b.z1 + margin;
    return this.near(Math.floor(x / 16), Math.floor(z / 16)).find((p) => hit(p.box) && p.parts.some((q) => hit(q.box))) ?? null;
  }
  /** For /locate and maps: the kind's fields, and what is in one. */
  fields(name: string): { size: number; find(rx: number, rz: number): Placed | null } | null {
    const rank = this.kinds.findIndex((k) => k.name === name);
    return rank < 0 ? null : { size: this.kinds[rank].spacing * 16, find: (rx, rz) => this.region(rank, rx, rz) };
  }
  /** Every place of a kind that goes by rings. */
  ring(name: string): [cx: number, cz: number][] { const k = this.kind(name); return k?.rings ? [...this.ringsOf(k).keys()].map((s) => s.split(',').map(Number) as [number, number]) : []; }
}
