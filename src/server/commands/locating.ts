import { CHUNK_SIZE } from '../../world/constants';
import { NetherGenerator } from '../../world/gen/NetherGenerator';
import { OverworldGenerator } from '../../world/gen/OverworldGenerator';
import { createGenerator } from '../../world/gen/TerrainGenerator';

/** What /locate looks through, step by step. Only loaded when somebody asks. */
export type Spot = [x: number, y: number | null, z: number];

/** Rings around a place, nearest first: so far out, so far from one to the next. */
function* rings(x0: number, z0: number, reach: number, step: number): Generator<[number, number]> {
  const n = Math.floor(reach / step);
  for (let r = 0; r <= n; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += Math.abs(dz) === r ? 1 : Math.max(1, 2 * r)) yield [x0 + dx * step, z0 + dz * step];
}

export function* searchBiome(dimension: string, seed: number, version: number, biome: number, x0: number, z0: number, reach: number, step: number): Generator<void, Spot | null> {
  const g = createGenerator(dimension, seed, version), at = g instanceof OverworldGenerator ? (x: number, z: number) => g.climateAt(x, z).biome : g instanceof NetherGenerator ? (x: number, z: number) => g.biomeAt(x, z) : null;
  if (!at) { const c = g.generate(Math.floor(x0 / CHUNK_SIZE), Math.floor(z0 / CHUNK_SIZE)); return c.biomes[(z0 & 15) << 4 | (x0 & 15)] === biome ? [x0, null, z0] : null; }
  let n = 0;
  for (const [x, z] of rings(x0, z0, reach, step)) { if (at(x, z) === biome) return [x, null, z]; if (++n % 16 === 0) yield; }
  return null;
}

/** The nearest of a kind of structure, up to so many regions away (vanilla: 100 of the chunks they are spaced by). */
export function* searchStructure(dimension: string, seed: number, version: number, name: string, x0: number, z0: number): Generator<void, Spot | null> {
  const g = createGenerator(dimension, seed, version), spots = placed(g, name);
  if (!spots) return null;
  const { size, find } = spots, cx = Math.floor(x0 / size), cz = Math.floor(z0 / size);
  let best: Spot | null = null, near = Infinity;
  for (let r = 0; r <= 40; r++) {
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
function placed(g: unknown, name: string): { size: number; find(rx: number, rz: number): Spot | null } | null {
  if (g instanceof OverworldGenerator && name === 'ruin' && g.ruins) { const { ruins } = g; return { size: 40 * 16, find: (x, z) => { const r = ruins.region(x, z); return r && [r.x, r.y, r.z]; } }; }
  if (g instanceof NetherGenerator && g.structures) { const s = g.structures; return { size: 27 * 16, find: (x, z) => { const p = s.region(x, z); return p.kind === name ? [Math.floor((p.box.x0 + p.box.x1) / 2), null, Math.floor((p.box.z0 + p.box.z1) / 2)] : null; } }; }
  return null;
}
