import * as B from '../../blocks';
import type { Kind, Plan, Start } from './index';
import { block } from './page';
import { lone } from './temples';

/**
 * Abandoned camps: a tent of white wool, somebody's cold fire in front of it,
 * a chest or a barrel left behind, and here and there something better hidden
 * under it. Where they stand, how often, and what is in them is Java's; its
 * tents and camp sites are its own, so these are other ones: a tent of one of
 * four cuts, furnished by the dice, and the wood of the land about it.
 */
const id = block, WOOL = 'white_wool';
/** The wood that is at hand, and the colour of the cloth, by biome. */
const OF: Record<string, [wood: string, cloth: string]> = {
  bamboo_jungle: ['jungle', 'lime'], birch_forest: ['birch', 'light_gray'], cherry_grove: ['cherry', 'pink'], dappled_forest: ['poplar', 'orange'], flower_forest: ['oak', 'magenta'], forest: ['oak', 'green'], meadow: ['oak', 'light_blue'],
  old_growth_birch_forest: ['birch', 'yellow'], old_growth_pine_taiga: ['spruce', 'brown'], old_growth_spruce_taiga: ['spruce', 'brown'], pale_garden: ['pale_oak', 'gray'], savanna: ['acacia', 'orange'], snowy_taiga: ['spruce', 'cyan'],
  sparse_jungle: ['jungle', 'green'], swamp: ['oak', 'purple'], taiga: ['spruce', 'blue'], windswept_forest: ['spruce', 'light_gray'], wooded_badlands: ['oak', 'red'],
};

function camp(s: Start): Plan | null {
  const r = s.r, cut = r.nextInt(4), left = r.nextInt(3), pick = Array.from({ length: 8 }, () => r.nextInt(1000)), [wood, cloth] = OF[s.biome] ?? OF.forest;
  return lone(s, 9, 12, 3, 5, { range: 4, whole: false, rim: 3, clear: 1 }, (b, page) => {
    const roof = (w: B.Horizontal) => b.stairs(WOOL, w), W = id(WOOL), log = (axis: 'x' | 'z' | '') => id(axis ? `${wood}_log_${axis}` : `${wood}_log`), F = id(`${wood}_fence`), along = b.f.way('north') === 'north' || b.f.way('north') === 'south' ? 'z' : 'x', across = along === 'z' ? 'x' : 'z';
    const carpet = id(`${cloth}_carpet`), deep = cut === 1 ? 6 : 5, d0 = 11 - deep, torn = (a: number, h: number, d: number, paint: number) => { const [x, y, z] = b.f.at(a, h, d); if (page.chance(x, y, z, 77) > 0.06) b.put(a, h, d, paint); };
    // The tent: a ridge along its length, cloth down to the ground, shut behind.
    for (let d = d0; d < 11; d++) {
      const band = cut === 2 && (d - d0) % 2 === 1 ? id(`${cloth}_wool`) : W;
      for (const [a, way] of [[-2, 'east'], [2, 'west']] as const) { torn(a, 1, d, band === W ? roof(way) : b.stairs(`${cloth}_wool`, way)); torn(a / 2, 2, d, band === W ? roof(way) : b.stairs(`${cloth}_wool`, way)); }
      b.put(0, 3, d, band === W ? B.shapeBlock({ kind: 'slab', base: WOOL, half: 'bottom' }) : B.shapeBlock({ kind: 'slab', base: `${cloth}_wool`, half: 'bottom' }));
    }
    b.fill(-1, 1, 10, 1, 1, 10, W).put(0, 2, 10, W).fill(0, 1, d0, 0, 2, d0, cut === 3 ? F : B.AIR);
    if (cut === 3) b.put(0, 1, d0, B.AIR).put(0, 2, d0, B.AIR).fill(-2, 1, d0 - 1, -2, 2, d0 - 1, F).fill(2, 1, d0 - 1, 2, 2, d0 - 1, F).fill(-2, 3, d0 - 1, 2, 3, d0 - 1, B.shapeBlock({ kind: 'slab', base: `${cloth}_wool`, half: 'bottom' }));
    // In it: something to lie on, and what was not worth carrying.
    b.fill(0, 1, d0 + 1, 0, 1, 9, carpet);
    if (pick[0] < 500) b.bed(-1, 1, 8, 'north'); else b.fill(-1, 1, 8, -1, 1, 9, id('hay_block')).put(-1, 2, 9, B.AIR);
    b.put(1, 1, 9, [B.CRAFTING_TABLE, id('cauldron'), id('decorated_pot'), id('composter')][pick[1] % 4]);
    if (pick[2] < 450) b.put(1, 1, 8, id('candle'));
    if (pick[3] < 500) b.put(0, 2, d0 + 2, B.COBWEB);
    // The fire before it, long out, with logs to sit on.
    const fire = d0 - 4;
    b.put(0, 0, fire, id('coarse_dirt')).put(0, 1, fire, B.campfireBlock({ soul: false, lit: false, facing: b.f.way('south') }));
    b.fill(-2, 1, fire - 1, -2, 1, fire, log(along));
    if (pick[4] < 600) b.fill(2, 1, fire, 2, 1, fire + 1, log(along)); else b.fill(-1, 1, fire - 2 < 0 ? 0 : fire - 2, 1, 1, fire - 2 < 0 ? 0 : fire - 2, log(across));
    if (pick[5] < 400) b.put(3, 1, d0 + 1, log('')).put(3, 2, d0 + 1, pick[5] < 200 ? id('lantern') : B.AIR);
    if (pick[6] < 350) b.put(-3, 1, d0, F).put(-3, 2, d0, B.TORCH);
    if (wood === 'poplar') b.put(3, 1, fire - 1, B.stBlock({ kind: 'petals', of: 'leaf_litter', facing: 'north', amount: 3 }));
    // What they left: a chest, a barrel, or a barrel over a hiding place.
    const a = pick[7] % 2 ? 3 : -3, d = d0 + (pick[7] % 3) - 1;
    if (left === 0) b.put(a, 0, d, B.DIRT).chest(a, 1, d, a > 0 ? 'west' : 'east', 'abandoned_camp_common_chest');
    else b.put(a, 0, d, B.DIRT).barrel(a, 1, d, 'abandoned_camp_barrel');
    if (left === 2) { const [x, y, z] = b.f.at(a, 0, d); page.chest(x, y, z, B.chestBlock(b.f.way('south'), 'single', 'oxidized_copper_chest'), 'abandoned_camp_secret_chest', b.seedAt(x, y, z)); if (pick[7] % 5 === 0) b.chest(-a, 1, d0, a > 0 ? 'east' : 'west', 'abandoned_camp_common_chest', 3); }
  }, s.biome);
}

export const CAMPS: Kind[] = [
  { name: 'abandoned_camp', spacing: 37, separation: 8, salt: 91231127, since: 6, biomes: new RegExp(`^(${Object.keys(OF).join('|')})$`), reach: 24, lay: camp },
];
