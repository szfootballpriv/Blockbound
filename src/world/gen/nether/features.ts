import * as B from '../../blocks';
import { FLUID_KIND, IS_SOLID } from '../../blocks';
import * as BIO from '../../biomes';
import { hashInts, Random } from '../random';
import { placeFossil } from './fossils';
import { LAVA_SURFACE } from './noise';

/**
 * Everything that stands, hangs, grows and glows in the Nether. The features
 * of a chunk are worked out from the bare terrain around it alone, and noted
 * down as a list of blocks; each chunk then takes what reaches into it from
 * the lists of its neighbours. So the order chunks are made in never matters.
 * Numbers and shapes follow vanilla NetherPlacements and NetherFeatures.
 */

/** What a feature may stand in the place of. */
export const enum Over { Air, AirOrLava, Ground, Soft, Any }
export const CHUNK_REACH = 16;

const GROUND = new Uint8Array(B.BLOCK_COUNT);
for (const id of [B.NETHERRACK, B.BASALT, B.BLACKSTONE, B.SOUL_SAND, B.SOUL_SOIL, B.GRAVEL, B.MAGMA_BLOCK, B.CRIMSON.nylium, B.WARPED.nylium, B.CRIMSON.wartBlock, B.WARPED.wartBlock, B.NETHER_QUARTZ_ORE, B.NETHER_GOLD_ORE]) GROUND[id] = 1;
const isAir = (id: number) => id === B.AIR;
const isLava = (id: number) => FLUID_KIND[id] === B.FLUID_LAVA;
const soft = (id: number) => !IS_SOLID[id] && !FLUID_KIND[id];
export function mayReplace(over: Over, prev: number): boolean {
  switch (over) {
    case Over.Air: return prev === B.AIR;
    case Over.AirOrLava: return prev === B.AIR || isLava(prev);
    case Over.Ground: return GROUND[prev] === 1;
    case Over.Soft: return soft(prev) || isLava(prev);
    default: return prev !== B.BEDROCK;
  }
}

/** Bare terrain: solid ground and the lava, before any feature. */
export interface Terrain {
  block(x: number, y: number, z: number): number;
  biome(x: number, z: number): number;
}

/** The terrain with what this chunk's features have added so far. */
export class Site {
  private readonly over = new Map<number, number>();
  readonly edits: number[] = [];
  constructor(private readonly t: Terrain, readonly cx: number, readonly cz: number) {}
  private key(x: number, y: number, z: number): number { return ((x - this.cx * 16 + 64) << 8 | (z - this.cz * 16 + 64)) << 8 | y; }
  get(x: number, y: number, z: number): number {
    if (y < 0) return B.BEDROCK;
    return this.over.get(this.key(x, y, z)) ?? this.t.block(x, y, z);
  }
  biome(x: number, z: number): number { return this.t.biome(x, z); }
  /** A block here, if what is there gives way; further than one chunk off is out of reach. */
  put(x: number, y: number, z: number, id: number, over: Over): boolean {
    const lx = x - this.cx * 16, lz = z - this.cz * 16;
    if (y < 1 || y > 126 || lx < -CHUNK_REACH || lz < -CHUNK_REACH || lx >= 16 + CHUNK_REACH || lz >= 16 + CHUNK_REACH) return false;
    if (!mayReplace(over, this.get(x, y, z))) return false;
    this.over.set(this.key(x, y, z), id);
    this.edits.push(x, y, z, id, over);
    return true;
  }
  /** Heights above the grounds under one another in a column, highest first (vanilla CountOnEveryLayerPlacement). */
  floors(x: number, z: number): number[] {
    const out: number[] = [];
    let above = this.get(x, 126, z);
    for (let y = 125; y >= 1; y--) {
      const here = this.get(x, y, z);
      if (here !== B.BEDROCK && IS_SOLID[here] && (soft(above) || isLava(above))) out.push(y + 1);
      above = here;
    }
    return out;
  }
}

const between = (r: Random, lo: number, hi: number) => lo + r.nextInt(hi - lo + 1);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Lava with a crust of magma let into the ground (vanilla DeltaFeature). */
function delta(s: Site, r: Random, x: number, y: number, z: number): void {
  const rim = r.next() < 0.9, ox = rim ? r.nextInt(3) : 0, oz = rim ? r.nextInt(3) : 0, edge = rim && ox !== 0 && oz !== 0;
  const rx = between(r, 3, 7), rz = between(r, 3, 7), far = Math.max(rx, rz);
  const clear = (px: number, pz: number) => {
    const here = s.get(px, y, pz);
    if (isLava(here) || !GROUND[here] || !isAir(s.get(px, y + 1, pz)) || !IS_SOLID[s.get(px, y - 1, pz)]) return false;
    for (const [dx, dz] of SIDES) if (isAir(s.get(px + dx, y, pz + dz))) return false;
    return true;
  };
  for (let d = 0; d <= far; d++) for (let dx = -Math.min(d, rx); dx <= Math.min(d, rx); dx++) for (const dz of d === Math.abs(dx) ? [0] : [d - Math.abs(dx), Math.abs(dx) - d]) {
    if (Math.abs(dz) > rz || !clear(x + dx, z + dz)) continue;
    if (edge) s.put(x + dx, y, z + dz, B.MAGMA_BLOCK, Over.Ground);
    if (clear(x + dx + ox, z + dz + oz)) s.put(x + dx + ox, y, z + dz + oz, B.LAVA, Over.Ground);
  }
}

/** Clusters of basalt columns, taller toward the middle (vanilla BasaltColumnsFeature). */
function columns(s: Site, r: Random, x: number, y: number, z: number, reach: number, height: number): void {
  const stands = (a: number, b: number, c: number) => {
    if (!isAir(s.get(a, b, c)) && !(isLava(s.get(a, b, c)) && b < LAVA_SURFACE)) return false;
    const below = s.get(a, b - 1, c);
    return IS_SOLID[below] === 1 && below !== B.BEDROCK && below !== B.MAGMA_BLOCK;
  };
  if (!stands(x, y, z)) return;
  const wide = r.next() < 0.9, spread = Math.min(height, wide ? 5 : 8);
  const open = (a: number, b: number, c: number) => { const id = s.get(a, b, c); return isAir(id) || (isLava(id) && b < LAVA_SURFACE); };
  for (let n = wide ? 50 : 15; n > 0; n--) {
    const px = x + between(r, -spread, spread), pz = z + between(r, -spread, spread);
    const tall = height - Math.abs(px - x) - Math.abs(pz - z);
    if (tall < 0) continue;
    for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
      const off = Math.abs(dx) + Math.abs(dz);
      let h = tall - (off >> 1), at = y;
      const ax = px + dx, az = pz + dz;
      if (open(ax, at, az)) { let k = off; while (at > 1 && k > 0 && !stands(ax, at, az)) { at--; k--; } if (!stands(ax, at, az)) continue; }
      else { let k = off; while (at < 125 && k > 0 && !open(ax, at, az)) { at++; k--; } if (!open(ax, at, az)) continue; }
      for (; h >= 0; h--, at++) {
        if (open(ax, at, az)) s.put(ax, at, az, B.BASALT, Over.AirOrLava);
        else if (s.get(ax, at, az) !== B.BASALT) break;
      }
    }
  }
}

/** Glowstone hanging in a lump from the ceiling (vanilla GlowstoneFeature). */
function glowstone(s: Site, r: Random, x: number, y: number, z: number): void {
  if (!isAir(s.get(x, y, z))) return;
  const above = s.get(x, y + 1, z);
  if (above !== B.NETHERRACK && above !== B.BASALT && above !== B.BLACKSTONE) return;
  s.put(x, y, z, B.GLOWSTONE, Over.Air);
  for (let i = 0; i < 1500; i++) {
    const px = x + r.nextInt(8) - r.nextInt(8), py = y - r.nextInt(12), pz = z + r.nextInt(8) - r.nextInt(8);
    if (!isAir(s.get(px, py, pz))) continue;
    let near = 0;
    for (const [dx, dz] of SIDES) if (s.get(px + dx, py, pz + dz) === B.GLOWSTONE) near++;
    if (s.get(px, py + 1, pz) === B.GLOWSTONE) near++;
    if (s.get(px, py - 1, pz) === B.GLOWSTONE) near++;
    if (near === 1) s.put(px, py, pz, B.GLOWSTONE, Over.Air);
  }
}

/** Tries at one block around a place, where it can stand (vanilla RandomPatchFeature). */
function patch(s: Site, r: Random, x: number, y: number, z: number, id: number, on: (below: number) => boolean, tries = 96): void {
  for (let i = 0; i < tries; i++) {
    const px = x + r.nextInt(8) - r.nextInt(8), py = y + r.nextInt(4) - r.nextInt(4), pz = z + r.nextInt(8) - r.nextInt(8);
    if (isAir(s.get(px, py, pz)) && on(s.get(px, py - 1, pz))) s.put(px, py, pz, id, Over.Air);
  }
}

/** Lava in a wall or a ceiling. In the open it falls: the fall is already there when somebody comes (vanilla SpringFeature). */
function spring(s: Site, x: number, y: number, z: number, openings: 0 | 1, on: (id: number) => boolean): void {
  const here = s.get(x, y, z);
  if (!on(s.get(x, y + 1, z)) || (!isAir(here) && !on(here))) return;
  let rock = 0, holes = 0, hx = 0, hy = 0, hz = 0;
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
    const id = s.get(x + dx, y + dy, z + dz);
    if (on(id)) rock++; else if (isAir(id)) { holes++; hx = dx; hy = dy; hz = dz; }
  }
  if (holes !== openings || rock !== 5 - openings) return;
  if (!s.put(x, y, z, B.LAVA, Over.Any) || !openings) return;
  let fy = y - 1;
  if (!hy) { // out of the side first, then over the edge
    if (!isAir(s.get(x + hx, y - 1, z + hz))) return; // it runs on by itself once ticked
    if (!s.put(x + hx, y, z + hz, B.fluidBlock(B.FLUID_LAVA, 1), Over.Air)) return;
  }
  for (; fy > 1 && isAir(s.get(x + hx, fy, z + hz)); fy--) s.put(x + hx, fy, z + hz, B.fluidBlock(B.FLUID_LAVA, 8), Over.Air);
}

/** A column of basalt from ceiling to floor, ragged at both ends (vanilla BasaltPillarFeature). */
function pillar(s: Site, r: Random, x: number, y: number, z: number): void {
  if (!isAir(s.get(x, y, z)) || isAir(s.get(x, y + 1, z)) || isLava(s.get(x, y + 1, z))) return;
  const hang = [true, true, true, true];
  let at = y;
  for (; at > 1 && isAir(s.get(x, at, z)); at--) {
    s.put(x, at, z, B.BASALT, Over.Air);
    SIDES.forEach(([dx, dz], i) => { if (hang[i]) { hang[i] = r.nextInt(10) !== 0; if (hang[i]) s.put(x + dx, at, z + dz, B.BASALT, Over.Air); } });
  }
  at++;
  for (const [dx, dz] of SIDES) if (r.next() < 0.5) s.put(x + dx, at, z + dz, B.BASALT, Over.Air);
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    if (r.nextInt(10) >= 10 - Math.abs(dx) * Math.abs(dz)) continue;
    let py = at - 1;
    for (let k = 3; k > 0 && isAir(s.get(x + dx, py - 1, z + dz)); k--) py--;
    if (!isAir(s.get(x + dx, py - 1, z + dz))) s.put(x + dx, py, z + dz, B.BASALT, Over.Air);
  }
}

/** A string of vine from (x, y, z) on, ending in its tip. A few tips go on growing. */
function vine(s: Site, r: Random, x: number, y: number, z: number, length: number, up: boolean): void {
  const f = up ? B.TWISTING_VINES : B.WEEPING_VINES, step = up ? 1 : -1;
  for (let i = 0; i <= length; i++, y += step) {
    if (!isAir(s.get(x, y, z))) return;
    const last = i === length || !isAir(s.get(x, y + step, z));
    if (!s.put(x, y, z, last ? r.nextInt(4) ? f.still : f.tip : f.plant, Over.Air) || last) return;
  }
}
const vineLength = (r: Random, max: number) => { let n = between(r, 1, max); if (r.nextInt(6) === 0) n *= 2; return r.nextInt(5) === 0 ? 1 : n; };

/** Wart on the ceiling with vines weeping from it (vanilla WeepingVinesFeature). */
function weeping(s: Site, r: Random, x: number, y: number, z: number): void {
  const roof = (id: number) => id === B.NETHERRACK || id === B.CRIMSON.wartBlock;
  if (!isAir(s.get(x, y, z)) || !roof(s.get(x, y + 1, z))) return;
  s.put(x, y, z, B.CRIMSON.wartBlock, Over.Air);
  for (let i = 0; i < 200; i++) {
    const px = x + r.nextInt(6) - r.nextInt(6), py = y + r.nextInt(2) - r.nextInt(5), pz = z + r.nextInt(6) - r.nextInt(6);
    if (!isAir(s.get(px, py, pz))) continue;
    let near = 0;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) if (roof(s.get(px + dx, py + dy, pz + dz))) near++;
    if (near === 1) s.put(px, py, pz, B.CRIMSON.wartBlock, Over.Air);
  }
  for (let i = 0; i < 100; i++) {
    const px = x + r.nextInt(8) - r.nextInt(8), py = y + r.nextInt(2) - r.nextInt(7), pz = z + r.nextInt(8) - r.nextInt(8);
    if (isAir(s.get(px, py, pz)) && roof(s.get(px, py + 1, pz))) vine(s, r, px, py, pz, vineLength(r, 8), false);
  }
}

/** Vines twisting up from the ground (vanilla TwistingVinesFeature). */
export function twisting(s: Site, r: Random, x: number, y: number, z: number, wide: number, high: number, tall: number): boolean {
  const stands = (a: number, b: number, c: number) => {
    const below = s.get(a, b - 1, c);
    return isAir(s.get(a, b, c)) && (below === B.NETHERRACK || below === B.WARPED.nylium || below === B.WARPED.wartBlock);
  };
  if (!stands(x, y, z)) return false;
  for (let i = 0; i < wide * wide; i++) {
    const px = x + between(r, -wide, wide), pz = z + between(r, -wide, wide);
    let py = y + between(r, -high, high);
    while (py > 1 && isAir(s.get(px, py, pz))) py--;
    if (stands(px, py + 1, pz)) vine(s, r, px, py + 1, pz, vineLength(r, tall) - 1, true);
  }
  return true;
}

/** Fungi and roots on nylium (vanilla NetherForestVegetationFeature). */
export function vegetation(s: Site, r: Random, x: number, y: number, z: number, wood: 'crimson' | 'warped' | 'sprouts', wide: number, high: number): boolean {
  const nylium = (id: number) => id === B.CRIMSON.nylium || id === B.WARPED.nylium;
  if (!nylium(s.get(x, y - 1, z))) return false;
  let any = false;
  for (let i = 0; i < wide * wide; i++) {
    const px = x + r.nextInt(wide) - r.nextInt(wide), py = y + r.nextInt(high) - r.nextInt(high), pz = z + r.nextInt(wide) - r.nextInt(wide);
    if (!isAir(s.get(px, py, pz)) || !nylium(s.get(px, py - 1, pz))) continue;
    const n = r.nextInt(100);
    const id = wood === 'sprouts' ? B.NETHER_SPROUTS
      : wood === 'crimson' ? n < 87 ? B.CRIMSON.roots : n < 98 ? B.CRIMSON.fungus : B.WARPED.fungus
        : n < 85 ? B.WARPED.roots : n < 86 ? B.CRIMSON.roots : n < 99 ? B.WARPED.fungus : B.CRIMSON.fungus;
    any = s.put(px, py, pz, id, Over.Air) || any;
  }
  return any;
}

/** A huge fungus (vanilla HugeFungusFeature): the stem, and a cap that droops low, crimson ones hung with vines. */
export function hugeFungus(s: Site, r: Random, x: number, y: number, z: number, wood: 'crimson' | 'warped', planted: boolean): boolean {
  const f = wood === 'crimson' ? B.CRIMSON : B.WARPED, weeps = wood === 'crimson';
  if (s.get(x, y - 1, z) !== f.nylium) return false;
  let height = between(r, 4, 13);
  if (r.nextInt(12) === 0) height *= 2;
  if (!planted && y + height + 1 >= 128) return false;
  const thick = !planted && r.next() < 0.06, over = planted ? Over.Soft : Over.Any, w = thick ? 1 : 0;
  s.put(x, y, z, B.AIR, Over.Soft);
  const free = (a: number, b: number, c: number) => { const id = s.get(a, b, c); return soft(id) || isLava(id) || id === f.wartBlock; };
  for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) {
    const corner = thick && Math.abs(dx) === w && Math.abs(dz) === w;
    for (let i = 0; i < height; i++) {
      if (!free(x + dx, y + i, z + dz) || (corner && r.next() >= 0.1)) continue;
      s.put(x + dx, y + i, z + dz, f.stem[0], over);
    }
  }
  const hang = (a: number, b: number, c: number) => { if (isAir(s.get(a, b - 1, c))) vine(s, r, a, b - 1, c, between(r, 1, 5), false); };
  const cap = Math.min(r.nextInt(1 + Math.floor(height / 3)) + 5, height), from = height - cap;
  for (let k = from; k <= height; k++) {
    let wide = k < height - r.nextInt(3) ? 2 : 1;
    if (cap > 8 && k < from + 4) wide = 3;
    if (thick) wide++;
    for (let dx = -wide; dx <= wide; dx++) for (let dz = -wide; dz <= wide; dz++) {
      const ex = Math.abs(dx) === wide, ez = Math.abs(dz) === wide, inside = !ex && !ez && k !== height, corner = ex && ez, low = k < from + 3;
      const px = x + dx, py = y + k, pz = z + dz;
      if (!free(px, py, pz)) continue;
      if (low) {
        if (inside) continue;
        if (s.get(px, py - 1, pz) === f.wartBlock) s.put(px, py, pz, f.wartBlock, over);
        else if (r.next() < 0.15) { s.put(px, py, pz, f.wartBlock, over); if (weeps && r.nextInt(11) === 0) hang(px, py, pz); }
        continue;
      }
      const [light, wart, vines] = inside ? [0.1, 0.2, 0.1] : corner ? [0.01, 0.7, 0.083] : [0.0005, 0.98, 0.07];
      if (r.next() < light) s.put(px, py, pz, B.SHROOMLIGHT, over);
      else if (r.next() < wart) { s.put(px, py, pz, f.wartBlock, over); if (weeps && r.next() < vines) hang(px, py, pz); }
    }
  }
  return true;
}

const SPRING_IN = (id: number) => id === B.NETHERRACK || id === B.SOUL_SAND || id === B.GRAVEL || id === B.MAGMA_BLOCK || id === B.BLACKSTONE;
const DELTA_IN = (id: number) => SPRING_IN(id) || id === B.BASALT;

/** All features that start in one chunk: those that shape the ground, then those that stand on it. */
export function decorate(t: Terrain, seed: number, cx: number, cz: number): { early: number[]; late: number[] } {
  const early = new Site(t, cx, cz);
  const x0 = cx * 16, z0 = cz * 16;
  let n = 0;
  /** So many tries at a feature, each with a place in the chunk and dice of its own. */
  const each = (count: number, go: (r: Random, x: number, z: number, biome: number) => void) => {
    const r = new Random(hashInts(seed, cx, cz, 0x6e1 + n++));
    for (let i = 0; i < count; i++) { const x = x0 + r.nextInt(16), z = z0 + r.nextInt(16); go(r, x, z, t.biome(x, z)); }
  };
  /** The same on every ground there is, one above the other. */
  const layers = (site: Site, count: number, go: (r: Random, x: number, y: number, z: number, biome: number) => void) => each(count, (r, x, z, b) => { for (const y of site.floors(x, z)) go(r, x, y, z, b); });

  let deltas = false, valley = false, crimson = false, warped = false, wastes = false;
  for (let z = 0; z < 16; z += 3) for (let x = 0; x < 16; x += 3) {
    const b = t.biome(x0 + x, z0 + z);
    if (b === BIO.BASALT_DELTAS) deltas = true; else if (b === BIO.SOUL_SAND_VALLEY) valley = true; else if (b === BIO.CRIMSON_FOREST) crimson = true;
    else if (b === BIO.WARPED_FOREST) warped = true; else wastes = true;
  }

  if (deltas) {
    layers(early, 40, (r, x, y, z, b) => { if (b === BIO.BASALT_DELTAS && r.next() < 0.6) delta(early, r, x, y - 1, z); });
    layers(early, 4, (r, x, y, z, b) => { if (b === BIO.BASALT_DELTAS) columns(early, r, x, y, z, 1, between(r, 1, 4)); });
    layers(early, 2, (r, x, y, z, b) => { if (b === BIO.BASALT_DELTAS) columns(early, r, x, y, z, between(r, 2, 3), between(r, 5, 10)); });
  } else n += 3;
  if (valley) {
    each(10, (r, x, z, b) => { const y = between(r, 1, 126); if (b === BIO.SOUL_SAND_VALLEY) pillar(early, r, x, y, z); });
    // Vanilla places one try in every second chunk each way (NETHER_FOSSIL, spacing 2).
    const fr = new Random(hashInts(seed, cx >> 1, cz >> 1, 0xf055));
    if (fr.nextInt(2) === (cx & 1) && fr.nextInt(2) === (cz & 1)) { const br = new Random(hashInts(seed, cx, cz, 0xb01e)); for (let i = 0; i < 4 && !placeFossil(early, br); i++); }
  } else n += 1;

  const late = new Site({ block: (x, y, z) => early.get(x, y, z), biome: t.biome }, cx, cz);
  // Vanilla has 8 a chunk; walls here are smoother than its own, and fewer of them would take.
  each(20, (r, x, z, b) => { const y = between(r, 4, 123); if (b !== BIO.BASALT_DELTAS) spring(late, x, y, z, 1, SPRING_IN); });
  each(16, (r, x, z, b) => { const y = between(r, 10, 117); if (b === BIO.BASALT_DELTAS) spring(late, x, y, z, 1, DELTA_IN); else spring(late, x, y, z, 0, (id) => id === B.NETHERRACK); });
  each(1, (r) => {
    for (const [fire, on] of [[B.FIRE, (id: number) => id === B.NETHERRACK], [B.SOUL_FIRE, (id: number) => id === B.SOUL_SOIL]] as const)
      for (let i = r.nextInt(6); i > 0; i--) patch(late, r, x0 + r.nextInt(16), between(r, 4, 123), z0 + r.nextInt(16), fire, on);
  });
  each(1, (r) => { for (let i = r.nextInt(r.nextInt(9) + 1); i > 0; i--) glowstone(late, r, x0 + r.nextInt(16), between(r, 4, 123), z0 + r.nextInt(16)); });
  each(10, (r, x, z) => glowstone(late, r, x, between(r, 1, 126), z));
  if (wastes) {
    for (const mushroom of [B.BROWN_MUSHROOM, B.RED_MUSHROOM]) each(1, (r, x, z, b) => { const y = between(r, 1, 126); if (r.nextInt(2) && b === BIO.NETHER_WASTES) patch(late, r, x, y, z, mushroom, (id) => IS_SOLID[id] === 1 && id !== B.BEDROCK); });
  } else n += 2;
  if (valley) each(1, (r, x, z, b) => { const y = between(r, 1, 126); if (b === BIO.SOUL_SAND_VALLEY) patch(late, r, x, y, z, B.CRIMSON.roots, (id) => id === B.SOUL_SOIL); });
  else n++;
  if (crimson) {
    each(10, (r, x, z, b) => { const y = between(r, 1, 126); if (b === BIO.CRIMSON_FOREST) weeping(late, r, x, y, z); });
    layers(late, 8, (r, x, y, z, b) => { if (b === BIO.CRIMSON_FOREST) hugeFungus(late, r, x, y, z, 'crimson', false); });
    layers(late, 6, (r, x, y, z, b) => { if (b === BIO.CRIMSON_FOREST) vegetation(late, r, x, y, z, 'crimson', 8, 4); });
  } else n += 3;
  if (warped) {
    layers(late, 8, (r, x, y, z, b) => { if (b === BIO.WARPED_FOREST) hugeFungus(late, r, x, y, z, 'warped', false); });
    layers(late, 5, (r, x, y, z, b) => { if (b === BIO.WARPED_FOREST) vegetation(late, r, x, y, z, 'warped', 8, 4); });
    layers(late, 4, (r, x, y, z, b) => { if (b === BIO.WARPED_FOREST) vegetation(late, r, x, y, z, 'sprouts', 8, 4); });
    each(10, (r, x, z, b) => { let y = between(r, 8, 126); for (let k = 0; k < 10 && isAir(late.get(x, y - 1, z)); k++) y--; if (b === BIO.WARPED_FOREST) twisting(late, r, x, y, z, 8, 4, 8); });
  }
  return { early: early.edits, late: late.edits };
}
