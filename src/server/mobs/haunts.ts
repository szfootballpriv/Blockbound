import type { MobCategory } from '../../mobs/defs';
import { HAUNT_FIELD, type HauntPlace } from '../../world/gen/structures/haunts';
import type { SpawnEntry } from './spawner';

/**
 * Who comes by itself where a structure of the overworld stands (vanilla
 * StructureSpawnOverride): pillagers about their outpost, witches at their
 * hut, guardians in the monument, and nobody at all in an ancient city or in
 * trial chambers.
 */
const HAUNTS: Record<string, { monsters: SpawnEntry[]; /** No squid and fish in it either. */ dry?: boolean }> = {
  pillager_outpost: { monsters: [['pillager', 1, 1]] },
  witch_hut: { monsters: [['witch', 1, 1]] },
  ocean_monument: { monsters: [['guardian', 1, 2, 4]], dry: true },
  ancient_city: { monsters: [], dry: true },
  trial_chambers: { monsters: [], dry: true },
};
const NONE: SpawnEntry[] = [], KEEP = 256;

export class Haunts {
  private readonly known = new Map<string, HauntPlace[] | null>();
  /** `look`: what stands in a field, worked out by whoever makes the land (in the background: to plan a village takes a while). */
  constructor(private readonly look: (fx: number, fz: number) => Promise<HauntPlace[]>) {}

  private places(fx: number, fz: number): HauntPlace[] | null {
    const key = `${fx},${fz}`, had = this.known.get(key);
    if (had !== undefined) return had;
    this.known.set(key, null);
    while (this.known.size > KEEP) this.known.delete(this.known.keys().next().value!);
    // (When it cannot be worked out nothing is special there.)
    this.look(fx, fz).then((p) => this.known.set(key, p), () => this.known.set(key, []));
    return null;
  }
  /** What comes at a place in place of what its biome has; null: nothing special there. Nobody comes while that is still being found out. */
  at(category: MobCategory, x: number, y: number, z: number): SpawnEntry[] | null {
    if (category === 'creature') return null;
    const places = this.places(Math.floor(x / HAUNT_FIELD), Math.floor(z / HAUNT_FIELD));
    if (!places) return NONE;
    for (const { name, boxes } of places) {
      if (!boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && z >= b.z0 && z <= b.z1)) continue;
      if (category === 'monster') return HAUNTS[name].monsters;
      if (HAUNTS[name].dry) return NONE;
    }
    return null;
  }
}
