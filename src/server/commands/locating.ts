import { DEEP_DARK, DRIPSTONE_CAVES, ICE_CAVES, LUSH_CAVES, SULFUR_CAVES, biomeById } from '../../world/biomes';
import { CHUNK_SIZE, MIN_Y } from '../../world/constants';
import { EndGenerator } from '../../world/gen/EndGenerator';
import { NetherGenerator } from '../../world/gen/NetherGenerator';
import { OverworldGenerator } from '../../world/gen/OverworldGenerator';
import { createGenerator } from '../../world/gen/TerrainGenerator';

export const CAVE_BIOMES: readonly number[] = [LUSH_CAVES, DRIPSTONE_CAVES, SULFUR_CAVES, ICE_CAVES, DEEP_DARK];

/** What /locate looks through, step by step. */
export type Spot = [x: number, y: number | null, z: number];

/** Rings around a place, nearest first: so far out, so far from one to the next. */
function* rings(x0: number, z0: number, reach: number, step: number): Generator<[number, number]> {
  const n = Math.floor(reach / step);
  for (let r = 0; r <= n; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += Math.abs(dz) === r ? 1 : Math.max(1, 2 * r)) yield [x0 + dx * step, z0 + dz * step];
}

/** What the land is made from. */
export interface Ground { seed: number; version: number; explored?: string }

export function* searchBiome(dimension: string, { seed, version, explored }: Ground, biome: number, x0: number, z0: number, reach: number, step: number): Generator<void, Spot | null> {
  const g = createGenerator(dimension, seed, version, explored), at = g instanceof OverworldGenerator ? (x: number, z: number) => g.climateAt(x, z).biome : g instanceof NetherGenerator ? (x: number, z: number) => g.biomeAt(x, z) : null;
  if (!at) { const c = g.generate(Math.floor(x0 / CHUNK_SIZE), Math.floor(z0 / CHUNK_SIZE)); return c.biomes[(z0 & 15) << 4 | (x0 & 15)] === biome ? [x0, null, z0] : null; }
  let n = 0;
  // Those of the caves lie at some depth: the whole of a place is looked through, from below.
  if (g instanceof OverworldGenerator && CAVE_BIOMES.includes(biome)) {
    if (!g.land) return null;
    for (const [x, z] of rings(x0, z0, reach, step)) { const l = g.land.layers(g.land.near(x, z)), i = l ? l.indexOf(biome) : -1; if (i >= 0) return [x, MIN_Y + i * 4 + 2, z]; if (++n % 16 === 0) yield; }
    return null;
  }
  for (const [x, z] of rings(x0, z0, reach, step)) { if (at(x, z) === biome) return [x, null, z]; if (++n % 16 === 0) yield; }
  return null;
}

/** The nearest of a kind of structure, up to so many regions away (vanilla: 100 of the chunks they are spaced by). */
export function* searchStructure(dimension: string, { seed, version, explored }: Ground, name: string, x0: number, z0: number): Generator<void, Spot | null> {
  const g = createGenerator(dimension, seed, version, explored), [kind, variant] = name.split(':');
  if (g instanceof OverworldGenerator && g.structures) {
    // Those in rings: every place there is, nearest first.
    const s = g.structures, all = s.ring(kind).sort((p, q) => Math.hypot(p[0] * 16 - x0, p[1] * 16 - z0) - Math.hypot(q[0] * 16 - x0, q[1] * 16 - z0)), fields = s.fields(kind);
    if (all.length) { for (const [x, z] of all) { const p = fields!.find(x, z); if (p) return p.heart; yield; } return null; }
  }
  const spots = placed(g, kind, variant);
  if (!spots) return null;
  const { size, find } = spots, cx = Math.floor(x0 / size), cz = Math.floor(z0 / size);
  let best: Spot | null = null, near = Infinity;
  for (let r = 0, most = Math.max(40, Math.ceil(6400 / size)); r <= most; r++) {
    // One ring more after the first find: a nearer one may be there.
    if (best && (r - 1) * size > near) break;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += Math.abs(dz) === r ? 1 : Math.max(1, 2 * r)) {
      const p = find(cx + dx, cz + dz), d = p ? Math.hypot(p[0] - x0, p[2] - z0) : Infinity;
      if (d < near) { near = d; best = p; }
      yield;
    }
  }
  return best;
}
function placed(g: unknown, name: string, variant?: string): { size: number; find(rx: number, rz: number): Spot | null } | null {
  if (g instanceof OverworldGenerator && name === 'ruin' && g.ruins) { const { ruins } = g; return { size: 40 * 16, find: (x, z) => { const r = ruins.region(x, z); return r && [r.x, r.y, r.z]; } }; }
  const fields = g instanceof OverworldGenerator || g instanceof EndGenerator ? g.structures?.fields(name) : null;
  if (fields) return { size: fields.size, find: (x, z) => { const p = fields.find(x, z); return p && (!variant || p.variant?.includes(variant)) ? p.heart : null; } };
  if (g instanceof NetherGenerator && g.structures) { const s = g.structures; return { size: 27 * 16, find: (x, z) => { const p = s.region(x, z); return p.kind === name ? [Math.floor((p.box.x0 + p.box.x1) / 2), null, Math.floor((p.box.z0 + p.box.z1) / 2)] : null; } }; }
  return null;
}

/** Is there water at a place, as far as its biome says? */
export function watery(dimension: string, { seed, version, explored }: Ground): (x: number, z: number) => boolean {
  const g = createGenerator(dimension, seed, version, explored);
  return g instanceof OverworldGenerator ? (x, z) => ['ocean', 'river', 'swamp'].includes(biomeById(g.climateAt(x, z).biome).category) : () => false;
}
