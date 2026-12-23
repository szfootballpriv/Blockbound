import type { World } from '../world/World';
import * as B from '../world/blocks';
import { IS_OPAQUE, IS_SOLID } from '../world/blocks';
import { WORLD_HEIGHT } from '../world/constants';
import { vineFamily } from '../world/rules';
import { hugeFungus, Site, twisting, vegetation } from '../world/gen/nether/features';
import type { Random } from '../world/gen/random';

/** What features note down for a place in a world that is being played in, and then put there. */
function site(w: World, x: number, z: number): Site {
  return new Site({ block: (a, b, c) => (w.isLoadedAt(a, c) ? w.getBlock(a, b, c) : B.BEDROCK), biome: () => 0 }, x >> 4, z >> 4);
}
function build(w: World, s: Site): void {
  for (let i = 0; i < s.edits.length; i += 5) w.setBlock(s.edits[i], s.edits[i + 1], s.edits[i + 2], s.edits[i + 3]);
}

/**
 * Bone meal on what grows in the Nether: a fungus becomes a huge one four
 * times in ten, on nylium of its own; nylium sprouts; netherrack next to
 * nylium turns into it; and vines gain a length. 'wide' for what spreads,
 * 'here' for what grows on the spot, null where nothing can.
 */
export function fertilizeNether(w: World, x: number, y: number, z: number, r: Random): 'here' | 'wide' | null {
  const id = w.getBlock(x, y, z);
  for (const wood of ['crimson', 'warped'] as const) {
    const f = wood === 'crimson' ? B.CRIMSON : B.WARPED;
    if (id === f.fungus) {
      if (w.getBlock(x, y - 1, z) !== f.nylium) return null;
      if (r.next() < 0.4) { const s = site(w, x, z); if (hugeFungus(s, r, x, y, z, wood, true)) build(w, s); }
      return 'here';
    }
    if (id === f.nylium) {
      if (y + 1 >= WORLD_HEIGHT || w.getBlock(x, y + 1, z) !== B.AIR) return null;
      const s = site(w, x, z);
      vegetation(s, r, x, y + 1, z, wood, 3, 1);
      if (wood === 'warped') {
        vegetation(s, r, x, y + 1, z, 'sprouts', 3, 1);
        if (r.nextInt(8) === 0) twisting(s, r, x, y + 1, z, 3, 1, 2);
      }
      build(w, s);
      return 'wide';
    }
  }
  if (id === B.NETHERRACK) {
    const above = w.getBlock(x, y + 1, z);
    if (IS_OPAQUE[above] || IS_SOLID[above]) return null;
    let crimson = false, warped = false;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const n = w.getBlock(x + dx, y + dy, z + dz);
      crimson ||= n === B.CRIMSON.nylium; warped ||= n === B.WARPED.nylium;
    }
    if (!crimson && !warped) return null;
    w.setBlock(x, y, z, crimson && (!warped || r.nextInt(2) === 0) ? B.CRIMSON.nylium : B.WARPED.nylium);
    return 'here';
  }
  const vine = vineFamily(id);
  if (vine) {
    const step = vine === B.TWISTING_VINES ? 1 : -1;
    let at = y;
    while (at > 0 && at < WORLD_HEIGHT - 1 && vineFamily(w.getBlock(x, at + step, z)) === vine) at += step;
    if (w.getBlock(x, at + step, z) !== B.AIR) return null;
    // Vanilla NetherVines.getBlocksToGrowWhenBonemealed: one, and each further one a little less likely.
    let more = 1;
    for (let odds = 0.826; r.next() < odds; odds *= 0.826) more++;
    for (; more > 0 && at + step > 0 && at + step < WORLD_HEIGHT && w.getBlock(x, at + step, z) === B.AIR; more--) { at += step; w.setBlock(x, at, z, vine.tip); }
    return 'here';
  }
  return null;
}
