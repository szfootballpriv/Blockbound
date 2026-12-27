import { AIR } from '../world/blocks';
import { biomeByName } from '../world/biomes';
import { COLUMN_AREA, SECTIONS_PER_CHUNK, chunkKey } from '../world/constants';
import type { ChunkGenerator, GeneratedChunk } from '../world/gen/ChunkGenerator';
import { Canvas } from './maps/Canvas';
import { PLANS, type MapPlan } from './maps';

/**
 * Where everything is in the world of the minigames. Each map (the lobby is
 * the first) has a strip of its own from west to east, `PLOT` blocks wide,
 * and in it matches lie one behind the other to the south, as far apart:
 * the first row (slot 0) is only the lobby.
 */
export const PLOT = 512;
/** The most matches that ever run side by side. */
export const MAX_SLOTS = 24;
export const plotOf = (x: number): number => Math.floor((x + PLOT / 2) / PLOT);
export const slotOf = (z: number): number => Math.floor((z + PLOT / 2) / PLOT);

const built = new Map<string, Canvas>();
/** A map drawn: once in every page, worker and server that needs it. */
export function drawn(plan: MapPlan): Canvas {
  let c = built.get(plan.id);
  if (!c) { built.set(plan.id, c = new Canvas()); plan.draw(c); }
  return c;
}

export class MccGenerator implements ChunkGenerator {
  readonly id = 'blockbound:mcc';
  readonly version = 1;
  constructor(readonly seed: number) {}

  generate(cx: number, cz: number): GeneratedChunk {
    const n = PLOT / 16, plot = Math.floor((cx + n / 2) / n), slot = Math.floor((cz + n / 2) / n), plan = PLANS[plot];
    const biomes = new Uint8Array(COLUMN_AREA), plains = biomeByName('blockbound:plains')!.id;
    if (!plan || slot < 0 || slot > MAX_SLOTS || (plot === 0) !== (slot === 0)) return { cx, cz, sections: new Array<Uint16Array | null>(SECTIONS_PER_CHUNK).fill(null), biomes: biomes.fill(plains) };
    const c = drawn(plan), lx = cx - plot * n, lz = cz - slot * n, have = c.chunks.get(chunkKey(lx, lz));
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) biomes[z * 16 + x] = (biomeByName(`blockbound:${c.biome(lx * 16 + x, lz * 16 + z)}`) ?? biomeByName('blockbound:plains')!).id;
    return { cx, cz, sections: have ? have.map((s) => (s && s.some((b) => b !== AIR) ? s.slice() : null)) : new Array<Uint16Array | null>(SECTIONS_PER_CHUNK).fill(null), biomes };
  }

  findSpawnColumn(): { x: number; z: number } { const a = drawn(PLANS[0]).marks.spawn[0]; return { x: Math.floor(a.x), z: Math.floor(a.z) }; }
}
