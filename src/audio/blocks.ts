import { BLOCKS } from '../world/blocks';
import type { SoundName } from './names';

/** What a block sounds like, named after vanilla's SoundType. */
type Family =
  | 'stone' | 'gravel' | 'grass' | 'sand' | 'snow' | 'wool' | 'wood' | 'ladder' | 'bamboo' | 'shelf' | 'hanging_sign' | 'crop' | 'hard_crop' | 'sweet_berry_bush' | 'vine' | 'wet_grass'
  | 'roots' | 'nether_sprouts' | 'fungus' | 'weeping_vines' | 'cobweb' | 'frogspawn' | 'ice' | 'shroomlight' | 'metal' | 'iron' | 'anvil' | 'spawner' | 'lantern' | 'chain'
  | 'netherrack' | 'nylium' | 'nether_ore' | 'nether_gold_ore' | 'nether_bricks' | 'soul_sand' | 'soul_soil' | 'basalt' | 'bone_block' | 'wart_block' | 'stem' | 'nether_wood' | 'nether_wood_hanging_sign'
  | 'deepslate' | 'deepslate_bricks' | 'tuff' | 'calcite' | 'ancient_debris' | 'netherite_block' | 'lodestone' | 'gilded_blackstone' | 'coral_block' | 'dried_ghast' | 'glass' | 'lily_pad' | 'nether_wart' | 'bamboo_sapling' | 'slime_block' | 'honey_block' | 'copper' | 'sculk' | 'decorated_pot';

export interface BlockSounds { break: SoundName; place: SoundName; hit: SoundName; step: SoundName; fall: SoundName; /** vanilla SoundType's own volume and pitch. */ volume: number; pitch: number }

/** The first line that fits a name wins; what fits none is stone. */
const RULES: readonly (readonly [RegExp, Family])[] = [
  // What the structures of Stage 10 are made of.
  [/^(exposed_|weathered_|oxidized_)?(cut_|chiseled_)?copper(?!_ore)|^(exposed|weathered|oxidized)_/, 'copper'], [/^sculk|^calibrated/, 'sculk'], [/^decorated_pot/, 'decorated_pot'], [/^candle/, 'wool'], [/^bell/, 'anvil'], [/^(trial_spawner|vault)/, 'spawner'],
  [/^heavy_core/, 'iron'], [/^(sea_lantern|end_portal_frame|glass_pane|conduit)/, 'glass'], [/^(wet_)?sponge|^dirt_path/, 'grass'], [/^suspicious_sand/, 'sand'], [/^suspicious_gravel/, 'gravel'], [/^reinforced_deepslate/, 'deepslate'],
  // The two woods of the Nether, before the woods.
  [/^(crimson|warped)_(wall_)?hanging_sign/, 'nether_wood_hanging_sign'], [/hanging_sign/, 'hanging_sign'], [/shelf(_|$)/, 'shelf'],
  [/^(stripped_)?(crimson|warped)_(stem|hyphae)/, 'stem'], [/^(crimson|warped)_nylium/, 'nylium'], [/^(crimson|warped)_fungus/, 'fungus'], [/^(crimson|warped)_roots/, 'roots'],
  [/^(crimson|warped)_/, 'nether_wood'],
  [/^nether_wart_block|^warped_wart_block/, 'wart_block'], [/^nether_wart/, 'nether_wart'], [/^nether_sprouts/, 'nether_sprouts'], [/^(weeping|twisting)_vines/, 'weeping_vines'], [/^shroomlight/, 'shroomlight'],
  [/^netherrack/, 'netherrack'], [/^nether_quartz_ore/, 'nether_ore'], [/^nether_gold_ore/, 'nether_gold_ore'], [/nether_brick/, 'nether_bricks'], [/^soul_sand/, 'soul_sand'], [/^soul_soil/, 'soul_soil'],
  [/basalt/, 'basalt'], [/^bone_block/, 'bone_block'], [/^ancient_debris/, 'ancient_debris'], [/^netherite_block/, 'netherite_block'], [/^lodestone/, 'lodestone'], [/^gilded_blackstone/, 'gilded_blackstone'], [/^dried_ghast/, 'dried_ghast'],
  // Redstone, by what vanilla says each is made of.
  [/^slime_block/, 'slime_block'], [/^honey_block/, 'honey_block'], [/^redstone_lamp/, 'glass'], [/^(tnt|target)/, 'grass'], [/^(note_block|daylight_detector|tripwire_hook)/, 'wood'],
  [/^redstone_(wire|ore)|^(lever|repeater|comparator|observer|tripwire|(sticky_|moving_)?piston|dispenser|dropper)/, 'stone'], [/rail(_|$)|command_block/, 'metal'],
  // Things that hang, burn and close.
  [/^(soul_)?lantern/, 'lantern'], [/chain/, 'chain'], [/anvil/, 'anvil'], [/^spawner/, 'spawner'], [/^cobweb/, 'cobweb'], [/^ladder/, 'ladder'], [/^frogspawn/, 'frogspawn'], [/^lily_pad/, 'lily_pad'], [/^honeycomb/, 'coral_block'],
  // The deep: worked deepslate rings a little brighter than the raw stone.
  [/^powder_snow/, 'snow'], [/_coral|^mud$|^muddy_|^pale_moss|^pale_hanging|petals|wildflowers|leaf_litter|^kelp|^dried_kelp|_shrub$|bush$|dry_grass$|_leaves$|eyeblossom|_rose$|torchflower|sunflower|dandelion|propagule|cactus_flower|_poplar_leaves/, 'grass'], [/^resin/, 'glass'], [/_froglight|^sea_pickle|^shelf_mushroom/, 'wool'],
  [/amethyst|^icicle|^ice_crystal|packed_ice|brittle_ice/, 'glass'], [/dripstone/, 'basalt'], [/sulfur/, 'tuff'], [/cinnabar/, 'deepslate'], [/^moss|dripleaf|^spore_blossom|azalea|^glow_lichen/, 'grass'], [/^cave_vines/, 'vine'], [/^hanging_roots/, 'roots'], [/^rooted_dirt/, 'gravel'],
  [/deepslate_(brick|tile)|(polished|chiseled)_deepslate/, 'deepslate_bricks'], [/deepslate/, 'deepslate'], [/tuff/, 'tuff'], [/calcite/, 'calcite'],
  // Earth.
  [/^(sand|red_sand|\w+_concrete_powder)$/, 'sand'], [/^((?:\w+_)?grass_block|mycelium)/, 'grass'], [/^snow/, 'snow'], [/^(dirt|coarse_dirt|podzol|gravel|clay|farmland)(_\d+)?$/, 'gravel'],
  // Clear and cold. Java's ice and portals are glass to the ear; packed ice too.
  [/glass|^ice$|_ice(_\d+)?$|^glowstone|portal/, 'glass'],
  // Metal.
  [/^(gold|diamond|emerald|redstone|lapis|copper)_block|^iron_(door|trapdoor|bars)|heavy_weighted|light_weighted|^turtle_egg|^hopper/, 'metal'], [/^iron_block/, 'iron'],
  // Growing things.
  [/^bamboo_sapling/, 'bamboo_sapling'], [/^bamboo/, 'bamboo'], [/^sweet_berry_bush/, 'sweet_berry_bush'], [/^(wheat|carrots|potatoes|beetroots)/, 'crop'], [/(melon|pumpkin)_stem/, 'hard_crop'], [/^vine/, 'vine'], [/seagrass|kelp/, 'wet_grass'],
  [/leaves|sapling|^hay_block|sugar_cane|dead_bush|^(short|tall)_grass|fern|dandelion|poppy|orchid|allium|bluet|tulip|daisy|cornflower|lily_of|lilac|rose|peony|sunflower|^(red|brown)_mushroom$/, 'grass'],
  // Soft.
  [/wool|carpet|cactus|^cake/, 'wool'],
  // Everything a carpenter made, and what an axe opens.
  [/^(oak|birch|spruce|jungle|acacia|dark_oak|stripped)_|(^|_)(log|planks|wood)(_|$)|crafting_table|bookshelf|chest|barrel|loom|fletching|smithing|composter|lectern|bee_nest|beehive|torch|_bed(_|$)|banner|^mushroom_stem|mushroom_block|pumpkin|melon|jack_o|campfire|jukebox|note_block|cartography/, 'wood'],
  [/^fire|^soul_fire|^(lit_)?redstone_wire/, 'wool'],
];

/** Those whose way of breaking, or whose steps, vanilla borrows elsewhere. */
const ODD: Partial<Record<Family, Partial<Record<'break' | 'place' | 'hit' | 'step' | 'fall', string>>>> = {
  decorated_pot: { break: 'block.decorated_pot.shatter', place: 'block.glass.place', hit: 'block.glass.hit', step: 'block.glass.step', fall: 'block.glass.fall' },
  lily_pad: { break: 'block.vine.break', hit: 'block.vine.hit', step: 'block.vine.step', fall: 'block.vine.fall' },
  nether_wart: { place: 'item.nether_wart.plant', hit: 'block.stone.hit', step: 'block.stone.step', fall: 'block.stone.fall' },
  crop: { place: 'item.crop.plant' },
  bamboo_sapling: { step: 'block.bamboo.step', fall: 'block.bamboo.fall' },
};
/** vanilla: metal rings half as high again, anvils are quiet. */
const TUNE: Partial<Record<Family, readonly [number, number]>> = { anvil: [0.3, 1] };

function familyOf(name: string): Family {
  const n = name.replace('blockbound:', '').replace(/^(waxed_|lit_(?=furnace|smoker|blast)|persistent_|wall_|potted_)/, '');
  for (const [rx, f] of RULES) if (rx.test(n)) return f;
  return 'stone';
}

const CACHE = new Map<Family, BlockSounds>();
function sounds(f: Family): BlockSounds {
  let s = CACHE.get(f);
  if (!s) {
    const of = (what: 'break' | 'place' | 'hit' | 'step' | 'fall') => (ODD[f]?.[what] ?? `block.${f}.${what}`) as SoundName;
    const [volume, pitch] = TUNE[f] ?? [1, 1];
    CACHE.set(f, (s = { break: of('break'), place: of('place'), hit: of('hit'), step: of('step'), fall: of('fall'), volume, pitch }));
  }
  return s;
}

const TABLE: BlockSounds[] = [];
for (const b of BLOCKS) TABLE[b.id] = sounds(familyOf(b.name));

/** The sounds of a block, by its id. */
export const blockSounds = (id: number): BlockSounds => TABLE[id] ?? sounds('stone');

/** Doors, trapdoors, gates, buttons and plates: which wood or metal they are of. */
export function openSound(name: string, open: boolean): SoundName {
  const n = name.replace('blockbound:', ''), way = open ? 'open' : 'close';
  const of = /copper/.test(n) ? 'copper' : /^(crimson|warped)/.test(n) ? 'nether_wood' : /^iron/.test(n) ? 'iron' : 'wooden';
  if (/trapdoor/.test(n)) return `block.${of}_trapdoor.${way}` as SoundName;
  if (/fence_gate/.test(n)) return `block.${of === 'nether_wood' ? 'nether_wood_' : ''}fence_gate.${way}` as SoundName;
  return `block.${of}_door.${way}` as SoundName;
}

export function clickSound(name: string, on: boolean): SoundName {
  const n = name.replace('blockbound:', ''), way = on ? 'click_on' : 'click_off';
  if (/lever/.test(n)) return 'block.lever.click';
  const wood = !/stone|weighted|iron|gold/.test(n), nether = /^(crimson|warped)/.test(n);
  if (/plate/.test(n)) return `block.${/weighted/.test(n) ? 'metal' : !wood ? 'stone' : nether ? 'nether_wood' : 'wooden'}_pressure_plate.${way}` as SoundName;
  return `block.${!wood ? 'stone' : nether ? 'nether_wood' : 'wooden'}_button.${way}` as SoundName;
}
