import * as B from '../world/blocks';
import { getBlock } from '../world/blocks';
import { STATUE_POSES } from '../world/copperBlocks';
import type { GameMode } from '../game/protocol';
import { getItem, type ItemDef } from '../inventory/items';
import type { ItemStack } from '../inventory/Inventory';
import { efficiencyBonus, enchantsOf, type Enchants } from '../inventory/enchantments';

/** What breaks a block: an item, or the very stack with its enchantments. */
export type Tool = string | { item: string; ench?: Enchants } | null;
const toolDef = (t: Tool): ItemDef | null => (t ? getItem(typeof t === 'string' ? t : t.item) ?? null : null);
const toolEnch = (t: Tool): Enchants => (t && typeof t !== 'string' ? enchantsOf(t) : {});

/** Survival reach (Java 1.20.5+) and creative reach in blocks. */
export const REACH_SURVIVAL = 4.5;
export const REACH_CREATIVE = 5;

export function reachFor(mode: GameMode): number {
  return mode === 'creative' ? REACH_CREATIVE : REACH_SURVIVAL;
}

/** Natural and player-placed leaves of every kind. */
const LEAVES = new Set(B.BLOCKS.filter((b) => B.ANY_LEAF_KIND[b.id]).map((b) => b.id));
const VINES = new Set([B.VINE_NORTH, B.VINE_SOUTH, B.VINE_EAST, B.VINE_WEST]);
/** Blocks shears harvest as themselves (vanilla loot tables with a shears condition). */
const SHEARABLE = new Set([B.COBWEB, ...LEAVES, ...VINES, B.SHORT_GRASS, B.FERN, B.DEAD_BUSH, B.TALL_GRASS, B.TALL_GRASS_UPPER, B.LARGE_FERN, B.LARGE_FERN_UPPER, B.SEAGRASS, B.TALL_SEAGRASS, B.TALL_SEAGRASS_UPPER, B.NETHER_SPROUTS, ...B.BLOCKS.filter((b) => /^(small_dripleaf|hanging_roots|hanging_moss)$/.test(B.ST_STATE[b.id]?.kind ?? '') || B.stOf(b.id, 'growth')?.of === 'glow_lichen' || /:(bush|short_dry_grass|tall_dry_grass)$/.test(b.name)).map((b) => b.id)]);
const NETHER_VINES = new Set([...Object.values(B.WEEPING_VINES), ...Object.values(B.TWISTING_VINES)]);
/** Swords cut these 1.5x faster (vanilla #sword_efficient). */
const SWORD_EFFICIENT = new Set([...LEAVES, ...VINES, B.SHORT_GRASS, B.FERN, B.TALL_GRASS, B.TALL_GRASS_UPPER, B.LARGE_FERN, B.LARGE_FERN_UPPER, B.DEAD_BUSH, B.SUGAR_CANE, B.CACTUS, B.LILY_PAD, B.BROWN_MUSHROOM_BLOCK, B.RED_MUSHROOM_BLOCK, B.MUSHROOM_STEM]);

/** Blocks Silk Touch takes up whole (vanilla loot tables with tool/can_silk_touch). */
const SILKABLE = new Set([...LEAVES, ...B.BLOCKS.filter((b) => b.item && (/:(\w+_stained_glass(_pane)?|ender_chest|chiseled_bookshelf|glass_pane|packed_ice|blue_ice|sea_lantern|sculk(_vein|_catalyst|_sensor|_shrieker)?|dirt_path|stone|deepslate|(?:\w+_)?grass_block|gravel|snow_block|clay|glass|podzol|mycelium|ice|snow|(deepslate_)?(coal|iron|copper|gold|redstone|lapis|diamond|emerald)_ore|mushroom_stem|(red|brown)_mushroom_block|turtle_egg|bee_nest|beehive|glowstone|cobweb|(crimson|warped)_nylium|nether_(quartz|gold)_ore|gilded_blackstone|nether_sprouts|weeping_vines|twisting_vines|melon|bookshelf|brittle_ice|calibrated_sculk_sensor|tinted_glass|creaking_heart|(dead_)?(tube|brain|bubble|fire|horn)_coral(_block|_fan)?|pale_hanging_moss|bush|short_dry_grass|tall_dry_grass)$/.test(b.item))).map((b) => b.id)]);

export function isLeaves(id: number): boolean {
  return LEAVES.has(id);
}

/** Mining speed of the held item on a block (vanilla Tool component rules). */
export function toolSpeed(blockId: number, held: ItemDef | null | undefined): number {
  const tool = held?.tool;
  if (!tool) return 1;
  const def = getBlock(blockId);
  if (tool.kind === 'shears') {
    if (LEAVES.has(blockId) || blockId === B.COBWEB) return 15;
    if (def.name.endsWith('_wool')) return 5;
    if (VINES.has(blockId)) return 2;
    return 1;
  }
  if (tool.kind === 'sword' && def.survive === 'bamboo') return Infinity; // vanilla #sword_instantly_mines
  if (tool.kind === 'sword' && blockId === B.COBWEB) return 15; // vanilla SwordItem's tool rule for cobwebs
  if (tool.kind === 'sword') return SWORD_EFFICIENT.has(blockId) ? 1.5 : 1;
  return tool.kind === def.tool && tool.tier ? tool.tier.speed : 1;
}

/** Does the held item harvest the block (drops anything)? */
export function canHarvest(blockId: number, held: ItemDef | null | undefined): boolean {
  const def = getBlock(blockId);
  if (!def.requiresTool) return true;
  const tool = held?.tool;
  if (blockId === B.COBWEB) return tool?.kind === 'sword' || tool?.kind === 'shears';
  if (!tool || !tool.tier || tool.kind !== def.tool) return false;
  return tool.tier.level >= def.harvestLevel;
}

/**
 * Ticks needed to break a block, following vanilla: damage per tick =
 * speed / hardness / (canHarvest ? 30 : 100), divided by 5 when airborne and
 * again when underwater (unless `aqua`: Aqua Affinity). Efficiency adds to a
 * tool that suits the block, and Haste (`haste` levels) speeds up everything.
 * Instant (0) when the damage reaches 1 in one tick.
 */
export function breakTicks(blockId: number, mode: GameMode, onGround: boolean, inWater: boolean, heldItem: Tool = null, boost: { aqua?: boolean; haste?: number; fatigue?: number } = {}): number {
  const def = getBlock(blockId);
  if (mode === 'creative') return 0;
  if (mode === 'adventure') return Infinity;
  if (def.hardness < 0) return Infinity;
  if (def.hardness === 0) return 0;
  const held = toolDef(heldItem);
  let speed = toolSpeed(blockId, held);
  if (speed > 1) speed += efficiencyBonus(toolEnch(heldItem).efficiency ?? 0);
  speed *= 1 + 0.2 * (boost.haste ?? 0);
  if (boost.fatigue) speed *= [0.3, 0.09, 0.0027, 0.00081][Math.min(4, boost.fatigue) - 1]; // vanilla Mining Fatigue
  let dmg = speed / def.hardness / (canHarvest(blockId, held) ? 30 : 100);
  if (!onGround) dmg /= 5;
  if (inWater && !boost.aqua) dmg /= 5;
  if (dmg >= 1) return 0;
  return Math.ceil(1 / dmg);
}

/** A random source in [0, 1) (the server's seeded RNG in game, Math.random in tools). */
export type Rand = () => number;
const between = (rand: Rand, lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

/**
 * Items dropped when a block is broken in survival with `heldItem`
 * (vanilla block loot tables). Silk Touch takes most blocks up whole, and
 * Fortune raises what the others give. A blast gets at everything that
 * takes a tool.
 */
export function lootFor(blockId: number, heldItem: Tool, rand: Rand, blast = false): ItemStack[] {
  blockId = B.UNLIT_ORE[blockId] ?? blockId; // (Glowing or not, it is the same ore.)
  const def = getBlock(blockId);
  const held = toolDef(heldItem), { silk_touch: silk, fortune = 0 } = toolEnch(heldItem);
  if (!blast && !canHarvest(blockId, held)) return [];
  if (silk && B.INFESTED_HOST[blockId] !== undefined) return [{ item: getBlock(B.INFESTED_HOST[blockId]).item!, count: 1 }];
  const statue = B.stOf(blockId, 'statue');
  if (statue) { const pose = STATUE_POSES.indexOf(statue.pose); return [{ item: def.item!, count: 1, ...(pose ? { data: pose } : {}) }]; } // (it stands again as it stood)
  if (silk && SILKABLE.has(blockId) && def.item) return [{ item: def.item, count: 1 }];
  /** The three ways Fortune counts (vanilla ApplyBonusCount). */
  const uniform = (n: number, k = 1) => n + (fortune > 0 ? Math.floor(rand() * (k * fortune + 1)) : 0);
  const ore = (n: number) => (fortune > 0 ? n * (Math.max(0, Math.floor(rand() * (fortune + 2)) - 1) + 1) : n);
  const crop = () => { let n = 0; for (let i = 0; i < 3 + fortune; i++) if (rand() < 0.5714286) n++; return n; };
  const chance = (table: number[]) => rand() < table[Math.min(fortune, table.length - 1)];
  const shears = held?.tool?.kind === 'shears';
  const one = (item: string | null, count = 1): ItemStack[] => (item && count > 0 ? [{ item, count }] : []);
  if (shears && SHEARABLE.has(blockId)) {
    if (blockId === B.TALL_GRASS || blockId === B.TALL_GRASS_UPPER) return one('blockbound:short_grass', 2);
    if (blockId === B.TALL_SEAGRASS || blockId === B.TALL_SEAGRASS_UPPER) return one('blockbound:seagrass', 2);
    if (blockId === B.LARGE_FERN || blockId === B.LARGE_FERN_UPPER) return one('blockbound:fern', 2);
    const growth = B.stOf(blockId, 'growth');
    if (growth) return one(def.item, [0, 1, 2, 3, 4, 5].filter((f) => growth.faces >> f & 1).length);
    if (B.stOf(blockId, 'small_dripleaf')) return one(def.item, 2);
    return one(def.item);
  }
  if (LEAVES.has(blockId)) {
    const out: ItemStack[] = [];
    // vanilla BlockLootSubProvider.createLeavesDrops: a sapling 1/20 (jungle 1/40), sticks 1/50, apples 1/200 (oak, dark oak).
    const kind = B.LEAF_NAMES[B.ANY_LEAF_KIND[blockId] - 1], young = /azalea$/.test(kind) ? kind : `${kind.replace(/^\w+_poplar$/, 'poplar')}_sapling`;
    if (kind !== 'mangrove' && chance(kind === 'jungle' ? [0.025, 0.027777778, 0.03125, 0.041666668, 0.1] : [0.05, 0.0625, 0.083333336, 0.1])) out.push({ item: `blockbound:${young}`, count: 1 });
    if (chance([0.02, 0.022222223, 0.025, 0.033333335, 0.1])) out.push({ item: 'blockbound:stick', count: between(rand, 1, 2) });
    if ((kind === 'oak' || kind === 'dark_oak') && chance([0.005, 0.0055555557, 0.00625, 0.008333334, 0.025])) out.push({ item: 'blockbound:apple', count: 1 });
    return out;
  }
  if (NETHER_VINES.has(blockId)) return shears || chance([0.33, 0.55, 0.77, 1]) ? one(def.item) : [];
  const shape = B.SHAPE_STATE[blockId];
  if (shape?.kind === 'slab' && shape.half === 'double') return one(def.item, 2);
  // vanilla: a stem gives a fruit half the time; a flower only to whoever broke it, never when what held it is gone.
  const crystal = B.stOf(blockId, 'crystal');
  if (crystal) {
    // vanilla: whole with Silk Touch; four shards (and Fortune) with a pickaxe, two without.
    if (crystal.of === 'ice_crystal' || silk) return one(def.item);
    return crystal.of !== 'amethyst_cluster' ? [] : held?.tool?.kind === 'pickaxe' ? one('blockbound:amethyst_shard', ore(4)) : one('blockbound:amethyst_shard', 2);
  }
  // Petals, leaves, pickles, resin and shelf mushrooms: as many as there are.
  const some = B.ST_STATE[blockId];
  if (some?.kind === 'petals') return one(def.item, some.amount);
  if (some?.kind === 'pickle') return one(def.item, some.count);
  if (some?.kind === 'shelf_mushroom') return one(def.item, some.age + 1);
  if (some?.kind === 'growth') return one(some.of === 'resin_clump' ? def.item : null, [0, 1, 2, 3, 4, 5].filter((f) => some.faces >> f & 1).length);
  // vanilla blocks/creaking_heart: one to three clumps, and up to one more for each level of Fortune.
  if (some?.kind === 'heart') return one('blockbound:resin_clump', Math.min(9, between(rand, 1, 3) + between(rand, 0, fortune)));
  if (some?.kind === 'cocoa') return one(def.item, some.age === 2 ? 3 : 1);
  if (some?.kind === 'ender_chest') return one(def.drops, 8);
  if (some?.kind === 'candle') return one(def.item, some.count);
  if (blockId === B.CHORUS_PLANT) return one('blockbound:chorus_fruit', between(rand, 0, 1));
  if (blast && B.stOf(blockId, 'chorus_flower')) return [];
  if (blockId === B.GLOWSTONE) return one('blockbound:glowstone_dust', Math.min(4, uniform(between(rand, 2, 4)))); // vanilla: 2 to 4, never more than the block takes
  if (B.COMPOST_LEVEL[blockId] === 8) return [{ item: 'blockbound:composter', count: 1 }, { item: 'blockbound:bone_meal', count: 1 }];
  // Grass and ferns sometimes hide wheat seeds (vanilla: 1 in 8, the lower half of tall ones).
  if (blockId === B.SHORT_GRASS || blockId === B.FERN || blockId === B.TALL_GRASS || blockId === B.LARGE_FERN) {
    return rand() < 0.125 ? one('blockbound:wheat_seeds', blockId === B.SHORT_GRASS || blockId === B.FERN ? uniform(1, 2) : 1) : [];
  }
  if (B.WHEAT_AGE[blockId] >= 0) {
    // vanilla wheat loot: ripe gives wheat and 1 + binomial(3, 4/7) seeds; unripe gives the seed back.
    if (B.WHEAT_AGE[blockId] < 7) return one('blockbound:wheat_seeds');
    return [{ item: 'blockbound:wheat', count: 1 }, { item: 'blockbound:wheat_seeds', count: 1 + crop() }];
  }
  if (B.CROP_KIND[blockId] === 2 || B.CROP_KIND[blockId] === 3) {
    // vanilla carrots / potatoes loot: one back while growing; ripe, 1 + binomial(3, 4/7), and ripe potatoes 2% a poisonous one.
    const item = B.CROP_KIND[blockId] === 2 ? 'blockbound:carrot' : 'blockbound:potato';
    if (B.CROP_AGE[blockId] < 7) return one(item);
    const out = [{ item, count: 1 + crop() }];
    if (B.CROP_KIND[blockId] === 3 && rand() < 0.02) out.push({ item: 'blockbound:poisonous_potato', count: 1 });
    return out;
  }
  if (B.CROP_KIND[blockId] === 4) {
    // vanilla beetroots: a beetroot when ripe, and seeds: one, and up to three more of the ripe.
    return B.CROP_AGE[blockId] < 3 ? one('blockbound:beetroot_seeds') : [{ item: 'blockbound:beetroot', count: 1 }, { item: 'blockbound:beetroot_seeds', count: 1 + crop() }];
  }
  if (B.CROP_KIND[blockId] === 5) return one('blockbound:torchflower_seeds');
  if (B.CROP_KIND[blockId] === 6) return one(B.CROP_AGE[blockId] === 4 ? 'blockbound:pitcher_plant' : 'blockbound:pitcher_pod');
  if (B.BERRY_AGE[blockId] >= 0) {
    // vanilla sweet berry bush loot: 2-3 berries when ripe (age 3), 1-2 at age 2, none younger.
    const age = B.BERRY_AGE[blockId];
    return age === 3 ? one('blockbound:sweet_berries', uniform(between(rand, 2, 3))) : age === 2 ? one('blockbound:sweet_berries', uniform(between(rand, 1, 2))) : [];
  }
  if (B.WART_AGE[blockId] >= 0) return one('blockbound:nether_wart', B.WART_AGE[blockId] === 3 ? uniform(between(rand, 2, 4)) : 1);
  const fire = B.CAMPFIRE_STATE[blockId];
  if (fire) return silk ? one(def.item) : fire.soul ? one('blockbound:soul_soil') : one('blockbound:charcoal', 2);
  const stem = B.STEM_STATE[blockId];
  if (stem) { let n = 0; for (let i = 0; i < 3; i++) if (rand() < (stem.age + 1) / 15) n++; return one(def.drops, n); } // vanilla createStemDrops
  switch (blockId) {
    case B.BOOKSHELF: return one('blockbound:book', 3);
    case B.MELON: return one('blockbound:melon_slice', Math.min(9, uniform(between(rand, 3, 7))));
    case B.DEAD_BUSH: return one('blockbound:stick', between(rand, 0, 2));
    case B.CLAY: return one('blockbound:clay_ball', 4);
    // vanilla: a snowball for the layer, four for the block.
    case B.SNOW: return one('blockbound:snowball');
    case B.SNOW_BLOCK: return one('blockbound:snowball', 4);
    case B.GRAVEL: return one(chance([0.1, 0.14285715, 0.25, 1]) ? 'blockbound:flint' : 'blockbound:gravel');
    case B.REDSTONE_ORE: case B.DEEP_ORE.redstone: return one('blockbound:redstone', uniform(between(rand, 4, 5)));
    case B.LAPIS_ORE: case B.DEEP_ORE.lapis: return one('blockbound:lapis_lazuli', ore(between(rand, 4, 9)));
    case B.NETHER_GOLD_ORE: return one('blockbound:gold_nugget', ore(between(rand, 2, 6)));
    case B.NETHER_QUARTZ_ORE: return one('blockbound:quartz', ore(1));
    case B.GILDED_BLACKSTONE: return chance([0.1, 0.14285715, 0.25, 1]) ? one('blockbound:gold_nugget', between(rand, 2, 5)) : one(def.item);
    case B.COPPER_ORE: case B.DEEP_ORE.copper: return one('blockbound:raw_copper', ore(between(rand, 2, 5)));
    case B.COAL_ORE: case B.IRON_ORE: case B.GOLD_ORE: case B.DIAMOND_ORE: case B.EMERALD_ORE:
    case B.DEEP_ORE.coal: case B.DEEP_ORE.iron: case B.DEEP_ORE.gold: case B.DEEP_ORE.diamond: case B.DEEP_ORE.emerald: return one(def.drops, ore(1));
    case B.RED_MUSHROOM_BLOCK: case B.BROWN_MUSHROOM_BLOCK: return one(def.drops, Math.max(0, between(rand, -6, 2)));
  }
  return one(def.drops);
}

/** Experience an ore leaves when it is mined (vanilla DropExperienceBlock); metals keep theirs for the furnace, and Silk Touch leaves it in the ore. */
const ORE_XP: Record<number, [number, number]> = {
  [B.COAL_ORE]: [0, 2], [B.LAPIS_ORE]: [2, 5], [B.REDSTONE_ORE]: [1, 5], [B.DIAMOND_ORE]: [3, 7], [B.EMERALD_ORE]: [3, 7],
  [B.DEEP_ORE.coal]: [0, 2], [B.DEEP_ORE.lapis]: [2, 5], [B.DEEP_ORE.redstone]: [1, 5], [B.DEEP_ORE.diamond]: [3, 7], [B.DEEP_ORE.emerald]: [3, 7],
  [B.NETHER_QUARTZ_ORE]: [2, 5], [B.NETHER_GOLD_ORE]: [0, 1], [B.SPAWNER]: [15, 43], [B.SCULK]: [1, 1],
};
for (const b of B.BLOCKS) if (/^(sensor|calibrated|shrieker|catalyst)$/.test(B.ST_STATE[b.id]?.kind ?? '')) ORE_XP[b.id] = [5, 5];
export function blockXp(blockId: number, heldItem: Tool, rand: Rand): number {
  // vanilla CreakingHeartBlock: twenty to twenty-four from one that grew in a tree.
  if (B.stOf(blockId, 'heart')?.grown) return between(rand, 20, 24);
  const xp = ORE_XP[B.UNLIT_ORE[blockId] ?? blockId];
  return xp && !toolEnch(heldItem).silk_touch && canHarvest(blockId, toolDef(heldItem)) ? between(rand, xp[0], xp[1]) : 0;
}

/** Durability a tool loses for breaking `blockId` (vanilla mineBlock rules). */
export function durabilityCost(blockId: number, held: ItemDef | null | undefined): number {
  const tool = held?.tool;
  if (!tool || !held?.maxDamage) return 0;
  if (tool.kind === 'shears') return SHEARABLE.has(blockId) || getBlock(blockId).name.endsWith('_wool') ? 1 : 0;
  if (getBlock(blockId).hardness === 0) return 0;
  return tool.kind === 'sword' || tool.kind === 'trident' ? 2 : 1;
}
