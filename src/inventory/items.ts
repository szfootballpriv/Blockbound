import type { PropType } from '../mobs/props';
import { BARRIER, BEDS, BLOCKS, blockByName, POWDER_SNOW, NETHER_WART, WHEAT, CARROTS, POTATOES, SWEET_BERRY_BUSH, BEETROOTS, TORCHFLOWER_CROP, PITCHER, CAVE_VINES, COLOUR_NAMES, DYE_COLOURS, PLACED_LEAVES, MELON_STEMS, PUMPKIN_STEMS, WOOD_KINDS, getBlock, type ToolType, WIRE, rsBlock } from '../world/blocks';
import { COPPER_AGES } from '../world/copperBlocks';
import { PAINTS } from '../world/colourBlocks';
import { title } from '../world/restBlocks';
import { NETHER_WOODS } from '../world/netherBlocks';
import { ALL_WOODS } from '../world/buildingBlocks';
import { DISCS } from './discs';
import { MEAT_ANIMALS, WILD_MEAT } from './wildMeat';
import { TRIM_PATTERNS, trimTemplate } from './trims';
import { FOUND_ITEMS, SHERDS } from './structureItems';
import { END_ITEMS } from './endItems';
import { BUNDLE_COLOURS, HAND_ITEMS, bundleName, type HandUse } from './handItems';
import { BOX_COLOURS, boxName } from '../world/endBlocks';
import { POTIONS, POTION_IDS, arrowItem, arrowName, potionItem, potionName, type PotionId } from './potions';
import { CART_TYPES, type CartType } from '../mobs/carts';
import { BOAT_TYPES, CRAFT_TYPES, type CraftType } from '../mobs/crafts';
import { EGG_TYPES, HORSE_ARMOR_MATERIALS, MOBS, type HorseArmorMaterial } from '../mobs/defs';

/**
 * Item registry. Items are referenced by stable string ids everywhere
 * (inventory, saves, network). Every placeable block has an item form; some
 * block variants share one item (both halves of a tall plant, the four vine
 * orientations, furnace facings). Plain items such as ingots have no block.
 */
export interface ToolTier {
  name: 'wooden' | 'stone' | 'copper' | 'iron' | 'golden' | 'diamond' | 'netherite';
  /** Harvest level: 0 wood/gold, 1 stone, 2 iron, 3 diamond, 4 netherite (vanilla Tiers). */
  level: number;
  /** Durability (uses). */
  uses: number;
  /** Mining speed on blocks of the tool's type. */
  speed: number;
}

export const TIERS: Record<ToolTier['name'], ToolTier> = {
  wooden: { name: 'wooden', level: 0, uses: 59, speed: 2 },
  stone: { name: 'stone', level: 1, uses: 131, speed: 4 },
  copper: { name: 'copper', level: 1, uses: 190, speed: 5 },
  iron: { name: 'iron', level: 2, uses: 250, speed: 6 },
  golden: { name: 'golden', level: 0, uses: 32, speed: 12 },
  diamond: { name: 'diamond', level: 3, uses: 1561, speed: 8 },
  netherite: { name: 'netherite', level: 4, uses: 2031, speed: 9 },
};

export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'shears' | 'spear' | 'mace' | 'trident';

export interface ToolInfo {
  kind: ToolKind;
  tier: ToolTier | null;
  /** Attack damage in half-hearts, including the base 1 (vanilla tooltip value). */
  attackDamage: number;
  /** Attacks per second at full strength (vanilla attack_speed attribute with the item's modifier). */
  attackSpeed: number;
  /** Spears: what charging with one does (vanilla kinetic_weapon). */
  charge?: ChargeInfo;
}

/** Vanilla KineticWeapon: how long until a lowered spear counts, how much a block a second is worth, and for how long and from what speed it hurts, pushes and unseats. */
export interface ChargeInfo { delay: number; multiplier: number; hurts: number; pushes: number; unseats: [ticks: number, speed: number] }
/** Speeds, in blocks a second, a charge needs to hurt (against the target) and to push (its own). */
export const CHARGE_HURTS = 4.6, CHARGE_PUSHES = 5.1;
/** How near and how far a spear reaches (vanilla attack_range). */
export const SPEAR_MIN = 2, SPEAR_REACH = 4.5, SPEAR_REACH_CREATIVE = 6.5, SPEAR_MARGIN = 0.125;
/** Ticks before the same body can be run into again (vanilla contact_cooldown_ticks). */
export const CHARGE_AGAIN = 10;

export interface FoodInfo {
  /** Hunger points restored (half-shanks). */
  nutrition: number;
  /** Vanilla saturation modifier: saturation gained = nutrition * modifier * 2. */
  saturationModifier: number;
  /** Item left behind after eating (mushroom stew leaves a bowl). */
  remainder?: string;
  /** Status effects eating may give (vanilla FoodProperties effects): id, ticks, amplifier, chance. */
  effects?: { id: EffectId; duration: number; amplifier: number; chance: number }[];
  /** Only one of the effects, whichever it turns out to be (suspicious stew). */
  oneEffect?: boolean;
  /** An effect it takes away (honey: poison). */
  cures?: EffectId;
  /** Ticks it takes to get down, when not the usual 32. */
  ticks?: number;
  /** Can be eaten on a full stomach (vanilla FoodProperties.canAlwaysEat). */
  alwaysEdible?: boolean;
  /** Whoever eats it finds themselves somewhere near (chorus fruit). */
  moves?: true;
}

/** Armor slots, top to bottom as the inventory shows them (vanilla EquipmentSlot HEAD..FEET). */
export const ARMOR_SLOTS = ['head', 'chest', 'legs', 'feet'] as const;
export type ArmorSlot = (typeof ARMOR_SLOTS)[number];
export type ArmorMaterial = 'leather' | 'copper' | 'chainmail' | 'iron' | 'golden' | 'diamond' | 'turtle' | 'netherite';

export interface ArmorInfo {
  slot: ArmorSlot;
  /** 'elytra' is no armor, but worn as it is. */
  material: ArmorMaterial | 'elytra';
  /** Armor points (half chestplates on the HUD). */
  defense: number;
  /** Armor toughness: lessens how much big hits get through. */
  toughness: number;
  /** How much of a knock it swallows (vanilla knockback_resistance: a tenth for each netherite piece). */
  steady?: number;
}

/** Status effects (vanilla MobEffects) the game uses so far. */
export type EffectId = 'hunger' | 'poison' | 'speed' | 'slowness' | 'strength' | 'weakness' | 'regeneration' | 'invisibility' | 'absorption' | 'nausea' | 'dolphins_grace' | 'water_breathing' | 'fire_resistance'
  | 'haste' | 'jump_boost' | 'resistance' | 'blindness' | 'night_vision' | 'wither' | 'health_boost' | 'saturation' | 'slow_falling' | 'luck' | 'unluck' | 'glowing'
  | 'mining_fatigue' | 'darkness' | 'bad_omen' | 'trial_omen' | 'wind_charged' | 'levitation' | 'breath_of_the_nautilus' | 'infested' | 'oozing' | 'weaving' | 'freezing';

/** What takes the colour of dyes (vanilla #dyeable). */
export const dyeable = (item: string): boolean => /^blockbound:(leather_(helmet|chestplate|leggings|boots|horse_armor)|wolf_armor)$/.test(item);

export interface ItemDef {
  id: string;
  displayName: string;
  maxStack: number;
  /** Numeric block id this item places, if any (the default variant). */
  block: number | null;
  /** Texture tile used for a flat icon (plain items and plant-like blocks). */
  icon: string | null;
  creative: boolean;
  /** Durability for tools (0 = not damageable). */
  maxDamage: number;
  tool: ToolInfo | null;
  food: FoodInfo | null;
  /** Burn time in a furnace, in ticks (0 = not a fuel). */
  fuel: number;
  /** What using the item does when it does not place a block (hoes till soil). */
  use: 'ignite' | 'bucket' | 'till' | 'equip' | 'fertilize' | 'drink' | 'spawn' | 'throw' | 'block' | 'bottle' | 'lure' | 'spear' | 'hurl' | 'fish' | 'craft' | 'cart' | 'map' | 'hang' | HandUse | null;
  /** What it hangs on a wall or puts down (see mobs/props.ts). */
  hangs?: PropType;
  /** Drawn back and loaded with an arrow, which it then keeps (crossbows). */
  loads?: boolean;
  /** Potions: what is in the bottle; `splash` ones are thrown, not drunk. */
  potion?: PotionId;
  /** An arrow dipped in this potion. */
  tip?: PotionId;
  /** A splash potion that leaves a cloud. */
  lingers?: boolean;
  splash?: boolean;
  /** Boats: which one it puts down. */
  craft?: CraftType;
  /** Minecarts: which one it sets on the rails. */
  cart?: CartType;
  /** Spawn eggs: the mob they hatch. */
  spawns?: string;
  /** Armor pieces: where they are worn and how much they protect. */
  armor?: ArmorInfo;
  /** Not armor, but goes on the head all the same (vanilla Equippable: carved pumpkins, skulls). */
  hat?: true;
  /** How its name is coloured (vanilla Rarity; common when absent), and whether it always shimmers. */
  rarity?: 'uncommon' | 'rare' | 'epic';
  glint?: boolean;
  /** Horse armor: the points it gives the horse wearing it (it never wears out). */
  horseArmor?: { material: HorseArmorMaterial; defense: number; toughness: number };
  nautilusArmor?: { material: HorseArmorMaterial; defense: number; toughness: number };
  /** Buckets: the fluid this one holds ('' for an empty bucket). */
  fluid?: 'water' | 'lava' | '';
  /** Buckets with an animal in them: the mob that comes out with the water. */
  holds?: string;
  /** Neither fire nor lava harms it when it lies about (vanilla damage_resistant is_fire). */
  fireproof?: boolean;
  /** Item left in the furnace's fuel slot once this fuel is used (a lava bucket leaves its bucket). */
  craftRemainder?: string;
}

export const ITEMS = new Map<string, ItemDef>();

function add(def: Partial<ItemDef> & { id: string; displayName: string }): ItemDef {
  const full: ItemDef = {
    maxStack: 64, block: null, icon: def.id.replace('blockbound:', ''), creative: true, maxDamage: 0,
    tool: null, food: null, fuel: 0, use: null, ...def,
  };
  ITEMS.set(full.id, full);
  return full;
}

for (const b of BLOCKS) {
  if (!b.item || b.item !== b.name) continue; // variants are registered through their default block
  add({ id: b.name, displayName: b.displayName, block: b.id, icon: null, creative: b.creative });
}
// Leaves a player places never decay (vanilla sets persistent=true).
for (const [grown, put] of PLACED_LEAVES) ITEMS.get(BLOCKS[grown].name)!.block = put;
// Vines: the item places an orientation chosen from the clicked face.
{
  const north = BLOCKS.find((b) => b.name === 'blockbound:vine_north')!;
  add({ id: 'blockbound:vine', displayName: 'Vines', block: north.id, icon: 'vine' });
}
// Beds: the item places a foot and a head half facing the way the player looks. (One of straw is slept in once, and stacks.)
for (const [colour, halves] of Object.entries(BEDS)) add({ id: `blockbound:${colour}_bed`, displayName: `${title(colour)} Bed`, block: halves.foot_south, icon: `${colour}_bed`, maxStack: colour === 'straw' ? 16 : 1 });
add({ id: 'blockbound:cocoa_beans', displayName: 'Cocoa Beans', block: BLOCKS.find((b) => b.name === 'blockbound:cocoa_0_south')!.id, icon: 'cocoa_beans' });
add({ id: 'blockbound:barrier', displayName: 'Barrier', block: BARRIER, icon: 'barrier_item', rarity: 'epic' });

const PLAIN_ITEMS: [string, string][] = [
  ['coal', 'Coal'], ['charcoal', 'Charcoal'], ['raw_iron', 'Raw Iron'], ['raw_copper', 'Raw Copper'], ['raw_gold', 'Raw Gold'],
  ['iron_ingot', 'Iron Ingot'], ['copper_ingot', 'Copper Ingot'], ['gold_ingot', 'Gold Ingot'],
  ['redstone', 'Redstone Dust'], ['lapis_lazuli', 'Lapis Lazuli'], ['diamond', 'Diamond'], ['emerald', 'Emerald'],
  ['stick', 'Stick'], ['bowl', 'Bowl'], ['clay_ball', 'Clay Ball'], ['brick', 'Brick'], ['flint', 'Flint'],
];
for (const [id, name] of PLAIN_ITEMS) add({ id: `blockbound:${id}`, displayName: name });

// Farming: seeds plant wheat on farmland; wheat bakes into bread.
add({ id: 'blockbound:wheat_seeds', displayName: 'Wheat Seeds', block: WHEAT[0], icon: 'wheat_seeds' });
add({ id: 'blockbound:wheat', displayName: 'Wheat' });

// Food (vanilla Foods values).
add({ id: 'blockbound:apple', displayName: 'Apple', food: { nutrition: 4, saturationModifier: 0.3 } });
add({ id: 'blockbound:bread', displayName: 'Bread', food: { nutrition: 5, saturationModifier: 0.6 } });
add({ id: 'blockbound:mushroom_stew', displayName: 'Mushroom Stew', maxStack: 1, food: { nutrition: 6, saturationModifier: 0.6, remainder: 'blockbound:bowl' } });
// Meat from animals (raw and cooked) and monster drops.
add({ id: 'blockbound:porkchop', displayName: 'Raw Porkchop', food: { nutrition: 3, saturationModifier: 0.3 } });
add({ id: 'blockbound:cooked_porkchop', displayName: 'Cooked Porkchop', food: { nutrition: 8, saturationModifier: 0.8 } });
add({ id: 'blockbound:beef', displayName: 'Raw Beef', food: { nutrition: 3, saturationModifier: 0.3 } });
add({ id: 'blockbound:cooked_beef', displayName: 'Steak', food: { nutrition: 8, saturationModifier: 0.8 } });
add({ id: 'blockbound:mutton', displayName: 'Raw Mutton', food: { nutrition: 2, saturationModifier: 0.3 } });
add({ id: 'blockbound:cooked_mutton', displayName: 'Cooked Mutton', food: { nutrition: 6, saturationModifier: 0.8 } });
add({ id: 'blockbound:chicken', displayName: 'Raw Chicken', food: { nutrition: 2, saturationModifier: 0.3, effects: [{ id: 'hunger', duration: 600, amplifier: 0, chance: 0.3 }] } });
add({ id: 'blockbound:cooked_chicken', displayName: 'Cooked Chicken', food: { nutrition: 6, saturationModifier: 0.6 } });
for (const a of MEAT_ANIMALS) {
  const m = WILD_MEAT[a];
  add({ id: `blockbound:${a}_meat`, displayName: `Raw ${m.name}`, food: { nutrition: m.raw, saturationModifier: 0.3, effects: [{ id: 'hunger', duration: 600, amplifier: 0, chance: 0.3 }] } });
  add({ id: `blockbound:cooked_${a}_meat`, displayName: `Cooked ${m.name}`, food: { nutrition: m.cooked, saturationModifier: m.fill } });
}
add({ id: 'blockbound:rotten_flesh', displayName: 'Rotten Flesh', food: { nutrition: 4, saturationModifier: 0.1, effects: [{ id: 'hunger', duration: 600, amplifier: 0, chance: 0.8 }] } });
add({ id: 'blockbound:spider_eye', displayName: 'Spider Eye', food: { nutrition: 2, saturationModifier: 0.8, effects: [{ id: 'poison', duration: 100, amplifier: 0, chance: 1 }] } });
add({ id: 'blockbound:leather', displayName: 'Leather' });
add({ id: 'blockbound:feather', displayName: 'Feather' });
add({ id: 'blockbound:egg', displayName: 'Egg', maxStack: 16, use: 'throw' });
add({ id: 'blockbound:snowball', displayName: 'Snowball', maxStack: 16, use: 'throw' });
add({ id: 'blockbound:string', displayName: 'String' });
add({ id: 'blockbound:bone', displayName: 'Bone' });
// Bone meal (vanilla BoneMealItem): grows crops, saplings and grass.
add({ id: 'blockbound:bone_meal', displayName: 'Bone Meal', use: 'fertilize' });
add({ id: 'blockbound:arrow', displayName: 'Arrow' });
/** Lights up whom it hits, so that they show through walls (vanilla SpectralArrow). */
add({ id: 'blockbound:spectral_arrow', displayName: 'Spectral Arrow' });
/** What bows and crossbows shoot. */
export const isAmmo = (item: string | null | undefined): boolean => item === 'blockbound:arrow' || item === 'blockbound:spectral_arrow' || !!(item && tipOf(item));
/** The potion an arrow has been dipped in. */
export const tipOf = (item: string | null | undefined): PotionId | undefined => (item ? getItem(item)?.tip : undefined);

// Stage 5: carrots and potatoes plant themselves on farmland and are eaten raw (vanilla Foods).
add({ id: 'blockbound:carrot', displayName: 'Carrot', block: CARROTS[0], food: { nutrition: 3, saturationModifier: 0.6 } });
add({ id: 'blockbound:potato', displayName: 'Potato', block: POTATOES[0], food: { nutrition: 1, saturationModifier: 0.3 } });
add({ id: 'blockbound:beetroot', displayName: 'Beetroot', food: { nutrition: 1, saturationModifier: 0.6 } });
add({ id: 'blockbound:beetroot_seeds', displayName: 'Beetroot Seeds', block: BEETROOTS[0], icon: 'beetroot_seeds' });
add({ id: 'blockbound:beetroot_soup', displayName: 'Beetroot Soup', maxStack: 1, food: { nutrition: 6, saturationModifier: 0.6, remainder: 'blockbound:bowl' } });
// Stage 12: what sniffers dig up.
add({ id: 'blockbound:torchflower_seeds', displayName: 'Torchflower Seeds', block: TORCHFLOWER_CROP[0], icon: 'torchflower_seeds' });
add({ id: 'blockbound:pitcher_pod', displayName: 'Pitcher Pod', block: PITCHER[0], icon: 'pitcher_pod' });
add({ id: 'blockbound:baked_potato', displayName: 'Baked Potato', food: { nutrition: 5, saturationModifier: 0.6 } });
add({ id: 'blockbound:poisonous_potato', displayName: 'Poisonous Potato', food: { nutrition: 2, saturationModifier: 0.3, effects: [{ id: 'poison', duration: 100, amplifier: 0, chance: 0.6 }] } });
// Stage 5 H: food and drops of the new animals (vanilla Foods). Sweet berries plant a bush where used on soil.
add({ id: 'blockbound:sweet_berries', displayName: 'Sweet Berries', block: SWEET_BERRY_BUSH[0], food: { nutrition: 2, saturationModifier: 0.1 } });
add({ id: 'blockbound:rabbit', displayName: 'Raw Rabbit', food: { nutrition: 3, saturationModifier: 0.3 } });
add({ id: 'blockbound:cooked_rabbit', displayName: 'Cooked Rabbit', food: { nutrition: 5, saturationModifier: 0.6 } });
add({ id: 'blockbound:rabbit_stew', displayName: 'Rabbit Stew', maxStack: 1, food: { nutrition: 10, saturationModifier: 0.6, remainder: 'blockbound:bowl' } });
add({ id: 'blockbound:rabbit_hide', displayName: 'Rabbit Hide' });
add({ id: 'blockbound:rabbit_foot', displayName: "Rabbit's Foot" });
add({ id: 'blockbound:cod', displayName: 'Raw Cod', food: { nutrition: 2, saturationModifier: 0.1 } });
add({ id: 'blockbound:cooked_cod', displayName: 'Cooked Cod', food: { nutrition: 5, saturationModifier: 0.6 } });
add({ id: 'blockbound:salmon', displayName: 'Raw Salmon', food: { nutrition: 2, saturationModifier: 0.1 } });
add({ id: 'blockbound:cooked_salmon', displayName: 'Cooked Salmon', food: { nutrition: 6, saturationModifier: 0.8 } });
// Armadillo scutes, the brush that gets them (vanilla BrushItem, 64 uses) and the wolf armor they make.
add({ id: 'blockbound:armadillo_scute', displayName: 'Armadillo Scute' });
add({ id: 'blockbound:brush', displayName: 'Brush', maxStack: 1, maxDamage: 64 });
add({ id: 'blockbound:wolf_armor', displayName: 'Wolf Armor', maxStack: 1, maxDamage: 64 });
// Slimeballs, so far only from a baby panda's sneeze: what frogs and tadpoles eat.
add({ id: 'blockbound:slime_ball', displayName: 'Slimeball' });
// Goat horns, one for each tune (vanilla Instruments); blowing one waits for the sound rework.
for (const t of ['Ponder', 'Sing', 'Seek', 'Feel', 'Admire', 'Call', 'Yearn', 'Dream']) add({ id: `blockbound:${t.toLowerCase()}_goat_horn`, displayName: 'Goat Horn', use: 'toot', icon: 'goat_horn', maxStack: 1 });
// Stage 5 I: what riding needs. Horse armor (vanilla ArmorMaterials' body values): only leather can be crafted.
for (const [id, name] of [['sugar', 'Sugar'], ['paper', 'Paper'], ['iron_nugget', 'Iron Nugget'], ['gold_nugget', 'Gold Nugget'], ['copper_nugget', 'Copper Nugget'], ['lead', 'Lead'], ['name_tag', 'Name Tag']]) add({ id: `blockbound:${id}`, displayName: name });
add({ id: 'blockbound:golden_carrot', displayName: 'Golden Carrot', food: { nutrition: 6, saturationModifier: 1.2 } });
add({ id: 'blockbound:golden_apple', displayName: 'Golden Apple', food: { nutrition: 4, saturationModifier: 1.2, alwaysEdible: true, effects: [{ id: 'regeneration', duration: 100, amplifier: 1, chance: 1 }, { id: 'absorption', duration: 2400, amplifier: 0, chance: 1 }] } });
add({ id: 'blockbound:enchanted_golden_apple', displayName: 'Enchanted Golden Apple', icon: 'golden_apple', rarity: 'rare', glint: true, food: { nutrition: 4, saturationModifier: 1.2, alwaysEdible: true, effects: [
  { id: 'regeneration', duration: 400, amplifier: 1, chance: 1 }, { id: 'resistance', duration: 6000, amplifier: 0, chance: 1 }, { id: 'fire_resistance', duration: 6000, amplifier: 0, chance: 1 }, { id: 'absorption', duration: 2400, amplifier: 3, chance: 1 }] } });
add({ id: 'blockbound:saddle', displayName: 'Saddle', maxStack: 1 });
const HORSE_ARMOR: Record<HorseArmorMaterial, [name: string, defense: number, toughness: number]> = { leather: ['Leather', 3, 0], copper: ['Copper', 4, 0], iron: ['Iron', 5, 0], golden: ['Golden', 7, 0], diamond: ['Diamond', 11, 2], netherite: ['Netherite', 19, 3] };
for (const material of HORSE_ARMOR_MATERIALS) {
  const [name, defense, toughness] = HORSE_ARMOR[material];
  add({ id: `blockbound:${material}_horse_armor`, displayName: `${name} Horse Armor`, maxStack: 1, horseArmor: { material, defense, toughness }, fireproof: material === 'netherite' });
  if (material !== 'leather') add({ id: `blockbound:${material}_nautilus_armor`, displayName: `${name} Nautilus Armor`, maxStack: 1, nautilusArmor: { material, defense, toughness }, fireproof: material === 'netherite' });
}
// The 16 dyes (vanilla DyeItem): dye sheep, colour wool.
for (const c of DYE_COLOURS) add({ id: `blockbound:${c}_dye`, displayName: `${COLOUR_NAMES[c]} Dye` });
// Bow: drawn by holding use, 384 durability (vanilla BowItem).
add({ id: 'blockbound:bow', displayName: 'Bow', maxStack: 1, maxDamage: 384 });
// Crossbow: pulled back for 25 ticks, then it keeps its arrow until it is shot (vanilla CrossbowItem).
add({ id: 'blockbound:crossbow', displayName: 'Crossbow', maxStack: 1, maxDamage: 465, loads: true });
/** Ticks a crossbow takes to load (vanilla getChargeDuration: 1.25 seconds). */
export const CROSSBOW_LOAD_TICKS = 25;
/** How fast it sends an arrow, in blocks a tick (vanilla CrossbowItem.ARROW_POWER; a full bow: 3). */
export const CROSSBOW_SPEED = 3.15;
// The crossbow's trigger. (Redstone is not in the game, so it cannot be hung on a wall yet.)
add({ id: 'blockbound:tripwire_hook', displayName: 'Tripwire Hook', block: rsBlock({ kind: 'hook', facing: 'north', attached: false, powered: false }) });
// Dust is strewn, and string is stretched out.
ITEMS.get('blockbound:redstone')!.block = WIRE[0];
ITEMS.get('blockbound:string')!.block = rsBlock({ kind: 'string', attached: false, disarmed: false, powered: false });

// Tools: vanilla attack damage per kind and tier (sword, axe, pickaxe, shovel, hoe).
const DAMAGE: Record<Exclude<ToolKind, 'shears' | 'spear' | 'mace' | 'trident'>, Record<ToolTier['name'], number>> = {
  sword: { wooden: 4, stone: 5, copper: 5, iron: 6, golden: 4, diamond: 7, netherite: 8 },
  axe: { wooden: 7, stone: 9, copper: 9, iron: 9, golden: 7, diamond: 9, netherite: 10 },
  pickaxe: { wooden: 2, stone: 3, copper: 3, iron: 4, golden: 2, diamond: 5, netherite: 6 },
  shovel: { wooden: 2.5, stone: 3.5, copper: 3.5, iron: 4.5, golden: 2.5, diamond: 5.5, netherite: 6.5 },
  hoe: { wooden: 1, stone: 1, copper: 1, iron: 1, golden: 1, diamond: 1, netherite: 1 },
};
// Vanilla attack speed per kind and tier (the player's base 4.0 plus the item's modifier).
const SPEED: Record<Exclude<ToolKind, 'shears' | 'spear' | 'mace' | 'trident'>, Record<ToolTier['name'], number>> = {
  sword: { wooden: 1.6, stone: 1.6, copper: 1.6, iron: 1.6, golden: 1.6, diamond: 1.6, netherite: 1.6 },
  axe: { wooden: 0.8, stone: 0.8, copper: 0.8, iron: 0.9, golden: 1, diamond: 1, netherite: 1 },
  pickaxe: { wooden: 1.2, stone: 1.2, copper: 1.2, iron: 1.2, golden: 1.2, diamond: 1.2, netherite: 1.2 },
  shovel: { wooden: 1, stone: 1, copper: 1, iron: 1, golden: 1, diamond: 1, netherite: 1 },
  hoe: { wooden: 1, stone: 2, copper: 2, iron: 3, golden: 1, diamond: 4, netherite: 4 },
};
/** Attack speed of the player with nothing (or a non-weapon) in hand (vanilla Attributes.ATTACK_SPEED). */
export const BASE_ATTACK_SPEED = 4;
const TIER_NAMES: Record<ToolTier['name'], string> = { wooden: 'Wooden', stone: 'Stone', copper: 'Copper', iron: 'Iron', golden: 'Golden', diamond: 'Diamond', netherite: 'Netherite' };
const KIND_NAMES: Record<Exclude<ToolKind, 'shears' | 'spear' | 'mace' | 'trident'>, string> = { pickaxe: 'Pickaxe', axe: 'Axe', shovel: 'Shovel', hoe: 'Hoe', sword: 'Sword' };
for (const tier of Object.values(TIERS)) {
  for (const kind of ['pickaxe', 'axe', 'shovel', 'hoe', 'sword'] as const) {
    add({
      id: `blockbound:${tier.name}_${kind}`, displayName: `${TIER_NAMES[tier.name]} ${KIND_NAMES[kind]}`, maxStack: 1,
      maxDamage: tier.uses, tool: { kind, tier, attackDamage: DAMAGE[kind][tier.name], attackSpeed: SPEED[kind][tier.name] },
      fuel: tier.name === 'wooden' ? 200 : 0, use: kind === 'hoe' ? 'till' : null, fireproof: tier.name === 'netherite',
    });
  }
}
// Spears (vanilla 1.21.11): damage with its base 1, ticks a jab takes, and the numbers of a charge.
const SPEARS: Record<ToolTier['name'], [damage: number, ticks: number, delay: number, multiplier: number, hurts: number, pushes: number, unseats: [number, number]]> = {
  wooden: [1, 13, 15, 0.7, 300, 200, [100, 14]], stone: [2, 15, 14, 0.82, 275, 180, [90, 13]], copper: [2, 17, 13, 0.82, 250, 165, [80, 12]], iron: [3, 19, 12, 0.95, 225, 135, [50, 11]],
  golden: [1, 19, 14, 0.7, 275, 170, [70, 13]], diamond: [4, 21, 10, 1.075, 200, 130, [60, 10]], netherite: [5, 23, 8, 1.2, 175, 110, [50, 9]],
};
for (const tier of Object.values(TIERS)) {
  const [attackDamage, ticks, delay, multiplier, hurts, pushes, unseats] = SPEARS[tier.name];
  add({
    id: `blockbound:${tier.name}_spear`, displayName: `${TIER_NAMES[tier.name]} Spear`, maxStack: 1, maxDamage: tier.uses, use: 'spear',
    tool: { kind: 'spear', tier, attackDamage, attackSpeed: 20 / ticks, charge: { delay, multiplier, hurts, pushes, unseats } }, fuel: tier.name === 'wooden' ? 200 : 0, fireproof: tier.name === 'netherite',
  });
}
// Armor (vanilla ArmorMaterials): points per slot, toughness, and durability = slot base x material multiplier.
const ARMOR: Record<ArmorMaterial, { name: string; defense: [number, number, number, number]; toughness: number; durability: number }> = {
  leather: { name: 'Leather', defense: [1, 3, 2, 1], toughness: 0, durability: 5 },
  copper: { name: 'Copper', defense: [2, 4, 3, 1], toughness: 0, durability: 11 },
  chainmail: { name: 'Chainmail', defense: [2, 5, 4, 1], toughness: 0, durability: 15 },
  iron: { name: 'Iron', defense: [2, 6, 5, 2], toughness: 0, durability: 15 },
  golden: { name: 'Golden', defense: [2, 5, 3, 1], toughness: 0, durability: 7 },
  diamond: { name: 'Diamond', defense: [3, 8, 6, 3], toughness: 2, durability: 33 },
  netherite: { name: 'Netherite', defense: [3, 8, 6, 3], toughness: 3, durability: 37 },
  turtle: { name: 'Turtle', defense: [2, 0, 0, 0], toughness: 0, durability: 25 }, // a shell for the head only
};
const ARMOR_PIECES: { slot: ArmorSlot; id: string; name: string; base: number }[] = [
  { slot: 'head', id: 'helmet', name: 'Helmet', base: 11 },
  { slot: 'chest', id: 'chestplate', name: 'Chestplate', base: 16 },
  { slot: 'legs', id: 'leggings', name: 'Leggings', base: 15 },
  { slot: 'feet', id: 'boots', name: 'Boots', base: 13 },
];
const LEATHER_NAMES: Record<ArmorSlot, string> = { head: 'Leather Cap', chest: 'Leather Tunic', legs: 'Leather Pants', feet: 'Leather Boots' };
for (const [material, m] of Object.entries(ARMOR) as [ArmorMaterial, (typeof ARMOR)[ArmorMaterial]][]) {
  ARMOR_PIECES.forEach((piece, i) => {
    if (m.defense[i] === 0) return;
    add({
      id: `blockbound:${material}_${piece.id}`,
      displayName: material === 'turtle' ? 'Turtle Shell' : material === 'leather' ? LEATHER_NAMES[piece.slot] : `${m.name} ${piece.name}`,
      maxStack: 1, maxDamage: piece.base * m.durability, use: 'equip',
      armor: { slot: piece.slot, material, defense: m.defense[i], toughness: m.toughness, ...(material === 'netherite' ? { steady: 0.1 } : {}) }, fireproof: material === 'netherite',
    });
  });
}

/**
 * The shield (vanilla Items.SHIELD, blocks_attacks component): raised after a
 * quarter of a second, it takes whatever comes from the front half.
 */
add({ id: 'blockbound:shield', displayName: 'Shield', maxStack: 1, maxDamage: 336, use: 'block' });
export const SHIELD_DELAY_TICKS = 5;
/** Hits of at least this much wear it, by 1 + the damage rounded down. */
export const SHIELD_WEAR_FROM = 3;
/** An axe knocks it aside for five seconds (vanilla Weapon.disable_blocking_for_seconds). */
export const AXE_DISABLE_TICKS = 100;
add({ id: 'blockbound:flint_and_steel', displayName: 'Flint and Steel', maxStack: 1, maxDamage: 64, use: 'ignite' });
// Buckets (vanilla BucketItem): scoop up a source block, pour it out again.
add({ id: 'blockbound:bucket', displayName: 'Bucket', maxStack: 16, use: 'bucket', fluid: '' });
add({ id: 'blockbound:water_bucket', displayName: 'Water Bucket', maxStack: 1, use: 'bucket', fluid: 'water', craftRemainder: 'blockbound:bucket' });
// Stage 5 J: fish, what they are carried in, and ink.
add({ id: 'blockbound:tropical_fish', displayName: 'Tropical Fish', food: { nutrition: 1, saturationModifier: 0.1 } });
add({ id: 'blockbound:pufferfish', displayName: 'Pufferfish', food: { nutrition: 1, saturationModifier: 0.1, effects: [{ id: 'hunger', duration: 300, amplifier: 2, chance: 1 }, { id: 'poison', duration: 1200, amplifier: 1, chance: 1 }, { id: 'nausea', duration: 300, amplifier: 0, chance: 1 }] } });
add({ id: 'blockbound:ink_sac', displayName: 'Ink Sac' });
add({ id: 'blockbound:glow_ink_sac', displayName: 'Glow Ink Sac' });
for (const [fish, name] of [['cod', 'Cod'], ['salmon', 'Salmon'], ['tropical_fish', 'Tropical Fish'], ['pufferfish', 'Pufferfish']]) add({ id: `blockbound:${fish}_bucket`, displayName: `Bucket of ${name}`, maxStack: 1, use: 'bucket', fluid: 'water', holds: fish });
add({ id: 'blockbound:turtle_scute', displayName: 'Turtle Scute' });
// Stage 5 K: honey (vanilla HoneyBottleItem: sweet, filling, cures poison, leaves its bottle).
add({ id: 'blockbound:amethyst_shard', displayName: 'Amethyst Shard' });
add({ id: 'blockbound:glow_berries', displayName: 'Glow Berries', block: CAVE_VINES[0], icon: 'glow_berries', food: { nutrition: 2, saturationModifier: 0.1 } });
add({ id: 'blockbound:honeycomb', displayName: 'Honeycomb' });
add({ id: 'blockbound:glass_bottle', displayName: 'Glass Bottle', use: 'bottle' });
add({ id: 'blockbound:honey_bottle', displayName: 'Honey Bottle', maxStack: 16, craftRemainder: 'blockbound:glass_bottle', food: { nutrition: 6, saturationModifier: 0.1, remainder: 'blockbound:glass_bottle', alwaysEdible: true, cures: 'poison', ticks: 40 } });
add({ id: 'blockbound:axolotl_bucket', displayName: 'Bucket of Axolotl', maxStack: 1, use: 'bucket', fluid: 'water', holds: 'axolotl' });
add({ id: 'blockbound:sulfur_cube_bucket', displayName: 'Bucket of Sulfur Cube', maxStack: 1, use: 'bucket', holds: 'sulfur_cube' });
add({ id: 'blockbound:tadpole_bucket', displayName: 'Bucket of Tadpole', maxStack: 1, use: 'bucket', fluid: 'water', holds: 'tadpole' });
// Stage 5 L: what witches drink, throw and leave behind.
add({ id: 'blockbound:gunpowder', displayName: 'Gunpowder' });
add({ id: 'blockbound:glowstone_dust', displayName: 'Glowstone Dust' });
for (const id of POTION_IDS) {
  add({ id: potionItem(id), displayName: potionName(id, 'drink'), maxStack: 1, use: 'drink', potion: id, icon: `${POTIONS[id].look}_potion` });
  add({ id: arrowItem(id), displayName: arrowName(id), tip: id, icon: `tipped_arrow_${POTIONS[id].look}` });
  add({ id: potionItem(id, 'splash'), displayName: potionName(id, 'splash'), maxStack: 1, use: 'throw', potion: id, splash: true, icon: `splash_${POTIONS[id].look}_potion` });
  add({ id: potionItem(id, 'lingering'), displayName: potionName(id, 'lingering'), maxStack: 1, use: 'throw', potion: id, splash: true, lingers: true, icon: `lingering_${POTIONS[id].look}_potion` });
}
// Farmers sell these. (There are no pumpkins or cocoa beans to bake them from yet.)
add({ id: 'blockbound:cookie', displayName: 'Cookie', food: { nutrition: 2, saturationModifier: 0.1 } });
add({ id: 'blockbound:pumpkin_pie', displayName: 'Pumpkin Pie', food: { nutrition: 8, saturationModifier: 0.3 } });
// What is in it only shows once it is eaten (vanilla: the flower stewed in it decides).
add({ id: 'blockbound:suspicious_stew', displayName: 'Suspicious Stew', maxStack: 1, food: {
  nutrition: 6, saturationModifier: 0.6, remainder: 'blockbound:bowl', alwaysEdible: true, oneEffect: true,
  // (The stews farmers sell: vanilla farmer/4/emerald_suspicious_stew.)
  effects: ([['night_vision', 100], ['jump_boost', 160], ['weakness', 140], ['blindness', 120], ['poison', 280], ['saturation', 7]] as const).map(([id, duration]) => ({ id, duration, amplifier: 0, chance: 1 })),
} });
// Milk (vanilla MilkBucketItem): drunk over 32 ticks, clears status effects, leaves the bucket.
add({ id: 'blockbound:milk_bucket', displayName: 'Milk Bucket', maxStack: 1, use: 'drink', craftRemainder: 'blockbound:bucket' });
// Stage 12.
add({ id: 'blockbound:dried_kelp', displayName: 'Dried Kelp', food: { nutrition: 1, saturationModifier: 0.3, ticks: 16 } });
add({ id: 'blockbound:resin_brick', displayName: 'Resin Brick' });
add({ id: 'blockbound:ice_ball', displayName: 'Ice Ball', maxStack: 16, use: 'throw' });
add({ id: 'blockbound:powder_snow_bucket', displayName: 'Powder Snow Bucket', maxStack: 1, block: POWDER_SNOW, icon: 'powder_snow_bucket' });
add({ id: 'blockbound:lava_bucket', displayName: 'Lava Bucket', maxStack: 1, use: 'bucket', fluid: 'lava', craftRemainder: 'blockbound:bucket' });
// What a llama spits: never held, only drawn in flight.
add({ id: 'blockbound:llama_spit', displayName: 'Llama Spit', creative: false });
add({ id: 'blockbound:shears', displayName: 'Shears', maxStack: 1, maxDamage: 238, tool: { kind: 'shears', tier: null, attackDamage: 1, attackSpeed: BASE_ATTACK_SPEED } });

// Stage 7: books, bottled experience, and what goes into a brewing stand.
add({ id: 'blockbound:book', displayName: 'Book' });
add({ id: 'blockbound:enchanted_book', displayName: 'Enchanted Book', maxStack: 1, rarity: 'rare', glint: true, creative: false });
add({ id: 'blockbound:experience_bottle', displayName: "Bottle o' Enchanting", use: 'throw', rarity: 'uncommon', glint: true });
add({ id: 'blockbound:melon_slice', displayName: 'Melon Slice', food: { nutrition: 2, saturationModifier: 0.3 } });
add({ id: 'blockbound:nether_wart', displayName: 'Nether Wart', block: NETHER_WART[0], icon: 'nether_wart' });
for (const [id, name] of [['glistering_melon_slice', 'Glistering Melon Slice'], ['blaze_rod', 'Blaze Rod'], ['blaze_powder', 'Blaze Powder'], ['ghast_tear', 'Ghast Tear'], ['magma_cream', 'Magma Cream'],
  ['fermented_spider_eye', 'Fermented Spider Eye'], ['phantom_membrane', 'Phantom Membrane']]) add({ id: `blockbound:${id}`, displayName: name });
add({ id: 'blockbound:dragon_breath', displayName: "Dragon's Breath", rarity: 'uncommon', craftRemainder: 'blockbound:glass_bottle' });

// Stage 8: what the Nether is mined, melted and hunted for.
for (const [id, name] of [['quartz', 'Nether Quartz'], ['nether_brick', 'Nether Brick']]) add({ id: `blockbound:${id}`, displayName: name });
for (const [id, name] of [['netherite_scrap', 'Netherite Scrap'], ['netherite_ingot', 'Netherite Ingot']]) add({ id: `blockbound:${id}`, displayName: name, fireproof: true });
for (const id of ['ancient_debris', 'netherite_block']) ITEMS.get(`blockbound:${id}`)!.fireproof = true;
add({ id: 'blockbound:netherite_upgrade_smithing_template', displayName: 'Netherite Upgrade', rarity: 'uncommon' });
ITEMS.get('blockbound:wither_skeleton_skull')!.rarity = 'rare';
for (const id of ['wither_skeleton_skull', 'carved_pumpkin']) ITEMS.get(`blockbound:${id}`)!.hat = true;
/** Where an item is worn, if anywhere. */
export function wornOn(item: string): ArmorSlot | null { const d = ITEMS.get(item); return d?.armor?.slot ?? (d?.hat ? 'head' : null); }
/** Vanilla FireChargeItem: lights what it is put to, and is used up. */
add({ id: 'blockbound:fire_charge', displayName: 'Fire Charge', use: 'ignite' });
add({ id: 'blockbound:ender_pearl', displayName: 'Ender Pearl', maxStack: 16, use: 'throw' });
add({ id: 'blockbound:warped_fungus_on_a_stick', displayName: 'Warped Fungus on a Stick', maxStack: 1, maxDamage: 100, use: 'lure' });

// Stage 8.5: what grows pumpkins and melons.
for (const plant of ['pumpkin', 'melon'] as const) add({ id: `blockbound:${plant}_seeds`, displayName: `${plant === 'melon' ? 'Melon' : 'Pumpkin'} Seeds`, block: (plant === 'melon' ? MELON_STEMS : PUMPKIN_STEMS).ages[0], icon: `${plant}_seeds` });

// Stage 8.5: what points the way and tells the time, discs, templates, patterns, fishing, and things for a happy ghast.
add({ id: 'blockbound:compass', displayName: 'Compass', icon: 'compass_16' });
add({ id: 'blockbound:clock', displayName: 'Clock', icon: 'clock_0' });
for (const d of DISCS) add({ id: d.item, displayName: 'Music Disc', maxStack: 1, rarity: /(pigstep|lava_chicken|otherside|creator)$/.test(d.item) ? 'rare' : 'uncommon' });
for (const id of Object.keys(TRIM_PATTERNS)) add({ id: trimTemplate(id), displayName: `${TRIM_PATTERNS[id].name} Armor Trim`, rarity: 'uncommon' });
for (const [id, name, rarity] of [['flower', 'Flower Charge', undefined], ['skull', 'Skull Charge', 'rare'], ['field_masoned', 'Field Masoned', undefined], ['bordure_indented', 'Bordure Indented', undefined], ['piglin', 'Snout', 'uncommon'], ['flow', 'Flow Charge', 'rare'], ['guster', 'Guster', 'rare'], ['creeper', 'Creeper Charge', 'uncommon'], ['globe', 'Globe', undefined], ['mojang', 'Thing', 'rare']] as const) add({ id: `blockbound:${id}_banner_pattern`, displayName: `${name} Banner Pattern`, maxStack: 1, rarity });
add({ id: 'blockbound:fishing_rod', displayName: 'Fishing Rod', maxStack: 1, maxDamage: 64, use: 'fish', fuel: 300 });
for (const c of DYE_COLOURS) add({ id: `blockbound:${c}_harness`, displayName: `${c.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')} Harness`, maxStack: 1 });

// Stage 10: what lies in the structures.
for (const f of FOUND_ITEMS) add({ id: `blockbound:${f.id}`, displayName: f.name, maxStack: f.stack ?? 64, maxDamage: f.damage ?? 0, rarity: f.rarity, use: f.use ?? null, fireproof: f.fireproof, creative: f.id !== 'filled_map' });
for (const h of HAND_ITEMS) add({ id: `blockbound:${h.id}`, displayName: h.name, maxStack: h.stack ?? 64, maxDamage: h.damage ?? 0, rarity: h.rarity, use: h.use ?? null, icon: h.icon ?? h.id, glint: h.foil });
// Stage 11: what the End gives. Wings are worn on the chest, and never wear out quite (vanilla ElytraItem).
for (const f of END_ITEMS) add({ id: `blockbound:${f.id}`, displayName: f.name, maxStack: f.stack ?? 64, maxDamage: f.damage ?? 0, rarity: f.rarity, glint: f.foil });
Object.assign(ITEMS.get('blockbound:elytra')!, { use: 'equip', armor: { slot: 'chest', material: 'elytra', defense: 0, toughness: 0 } });
// Stage 12: what a wither leaves behind, and what it shoots.
add({ id: 'blockbound:nether_star', displayName: 'Nether Star', rarity: 'rare', glint: true });
for (const id of ['wither_skull', 'blue_wither_skull']) add({ id: `blockbound:${id}`, displayName: 'Wither Skull', creative: false });
add({ id: 'blockbound:chorus_fruit', displayName: 'Chorus Fruit', food: { nutrition: 4, saturationModifier: 0.3, alwaysEdible: true, moves: true } });
Object.assign(ITEMS.get('blockbound:dragon_egg')!, { rarity: 'epic' });
Object.assign(ITEMS.get('blockbound:dragon_head')!, { rarity: 'epic', hat: true });
for (const h of ['zombie_head', 'creeper_head', 'piglin_head', 'player_head']) Object.assign(ITEMS.get(`blockbound:${h}`)!, { rarity: 'uncommon', hat: true });
for (const c of BOX_COLOURS) ITEMS.get(`blockbound:${boxName(c)}`)!.maxStack = 1;
// vanilla MaceItem: 5 on top of a bare hand, and very slow.
ITEMS.get('blockbound:mace')!.tool = { kind: 'mace', tier: null, attackDamage: 6, attackSpeed: 0.6 };
// vanilla TridentItem: 8 on top of a bare hand; held back for half a second, it is thrown.
Object.assign(ITEMS.get('blockbound:trident')!, { use: 'hurl', tool: { kind: 'trident', tier: null, attackDamage: 9, attackSpeed: 1.1 } });
ITEMS.get('blockbound:skeleton_skull')!.hat = true;
Object.assign(ITEMS.get('blockbound:heavy_core')!, { rarity: 'epic' });
ITEMS.get('blockbound:conduit')!.rarity = 'uncommon';
Object.assign(ITEMS.get('blockbound:sniffer_egg')!, { rarity: 'uncommon', icon: 'sniffer_egg' });

/** Block shapes whose items show a flat sprite rather than a little cube. */
const FLAT_RENDER = new Set(['cross', 'flat', 'vine', 'torch', 'bed', 'crop', 'door', 'bamboo', 'seagrass', 'turtle_egg', 'model', 'wire', 'string', 'pane']);

/**
 * The texture tile an item shows as a flat sprite (in slots, in the hand,
 * dropped, and in eating crumbs), or null when it shows as a cube.
 */
export function flatIcon(item: ItemDef): string | null {
  if (item.block === null) return item.icon;
  const def = BLOCKS[item.block];
  if (!FLAT_RENDER.has(def.renderType) && item.icon !== 'brewing_stand' && !FLAT_ITEMS.has(item.id)) return null;
  if (item.icon) return item.icon;
  // Two-tall plants show their upper half, like vanilla.
  const partner = def.partner ? blockByName(def.partner) : undefined;
  return partner && def.survive === 'double_lower' ? partner.textures.top : def.textures.top;
}

/** A flat item sprite takes the block's biome tint only when it is the block's own texture (vines, grass), not an item icon (seeds, carrots). */
export function iconTinted(item: ItemDef, tile: string): boolean {
  if (item.block === null) return false;
  return Object.values(BLOCKS[item.block].textures).includes(tile);
}

/** Stage 8.5: signs, lanterns, campfires and banners show a drawing of themselves. */
const FLAT_ITEMS = new Set<string>();
for (const plant of ['pumpkin', 'melon']) FLAT_ITEMS.add(`blockbound:${plant}_seeds`);
const drawn = (id: string, icon = id): ItemDef => { const d = ITEMS.get(`blockbound:${id}`)!; d.icon = icon; FLAT_ITEMS.add(d.id); return d; };
for (const w of ALL_WOODS) for (const id of [`${w}_sign`, `${w}_hanging_sign`]) drawn(id).maxStack = 16;
for (const id of ['lantern', 'soul_lantern', 'iron_chain', 'campfire', 'soul_campfire']) drawn(id, `${id}_item`);
for (const c of DYE_COLOURS) drawn(`${c}_banner`).maxStack = 16;

for (const w of ['', 'waxed_']) for (const a of COPPER_AGES) drawn(`${w}${a}copper_golem_statue`, `${a}copper_golem_statue`);
drawn('dragon_head', 'dragon_head_item');
for (const id of ['big_dripleaf', 'small_dripleaf', 'calibrated_sculk_sensor', 'azalea', 'flowering_azalea']) drawn(id, `${id}_item`);
for (const id of ['pointed_dripstone', 'sulfur_spike', 'icicle']) drawn(id, `${id}_up_tip`);
for (const id of ['pink_petals', 'wildflowers', 'leaf_litter', 'shelf_mushroom', 'pale_moss_carpet', 'sea_pickle', 'kelp']) drawn(id, `${id}_item`);
drawn('pale_hanging_moss', 'pale_hanging_moss_tip'); drawn('mangrove_propagule'); drawn('sunflower', 'sunflower_front'); drawn('resin_clump');
ITEMS.get('blockbound:ladder')!.icon = 'ladder'; ITEMS.get('blockbound:bell')!.icon = 'bell';
for (const id of ['flower_pot', 'candle', ...PAINTS.map((c) => `${c}_candle`)]) ITEMS.get(`blockbound:${id}`)!.icon = `${id}_item`;
// Stage 13: what Java has and this had not yet.
for (const a of COPPER_AGES) for (const w of ['', 'waxed_']) {
  for (const id of ['copper_lantern', 'copper_chain', 'lightning_rod']) drawn(`${w}${a}${id}`, `${a}${id}_item`);
  ITEMS.get(`blockbound:${w}${a}copper_bars`)!.icon = `${a}copper_bars`;
}
for (const c of PAINTS) ITEMS.get(`blockbound:${c}_stained_glass_pane`)!.icon = `${c}_stained_glass`;
drawn('cake', 'cake_item').maxStack = 1; drawn('scaffolding', 'scaffolding_item'); drawn('light', 'light_item').rarity = 'epic'; drawn('structure_void', 'structure_void_item').rarity = 'epic'; FLAT_ITEMS.add('blockbound:barrier');
for (const id of ['jigsaw', 'structure_block', 'test_block', 'test_instance_block']) ITEMS.get(`blockbound:${id}`)!.rarity = 'epic';
ITEMS.get('blockbound:beacon')!.rarity = 'rare';
for (const p of ['', 'exposed_', 'weathered_', 'oxidized_']) for (const w of ['', 'waxed_']) ITEMS.get(`blockbound:${w}${p}copper_door`)!.icon = `${p}copper_door`;
for (const id of ['lever', 'repeater', 'comparator', 'hopper']) ITEMS.get(`blockbound:${id}`)!.icon = `${id}_item`;
ITEMS.get('blockbound:iron_door')!.icon = 'iron_door';
ITEMS.get('blockbound:bamboo')!.icon = 'bamboo';
ITEMS.get('blockbound:brewing_stand')!.icon = 'brewing_stand';
ITEMS.get('blockbound:turtle_egg')!.icon = 'turtle_egg_item';
// Doors show a flat icon in the inventory and hand, and stack to 64 (vanilla since 1.8).
for (const kind of [...WOOD_KINDS, ...NETHER_WOODS, 'bamboo']) ITEMS.get(`blockbound:${kind}_door`)!.icon = `${kind}_door`;
// Spawn eggs (vanilla SpawnEggItem), one per mob: creative only, spawn the mob where used.
// The three watercraft of Stage 8.6.
for (const t of CART_TYPES) if (t !== 'spawner_minecart') add({ id: `blockbound:${t}`, displayName: MOBS[t].displayName, maxStack: 1, use: 'cart', cart: t, icon: t });
for (const t of [...CRAFT_TYPES, ...BOAT_TYPES]) add({ id: `blockbound:${t}`, displayName: MOBS[t].displayName, maxStack: 1, use: 'craft', craft: t, icon: t });
for (const [t, n] of [['painting', 64], ['item_frame', 64], ['glow_item_frame', 64], ['armor_stand', 16]] as const) add({ id: `blockbound:${t}`, displayName: MOBS[t].displayName, maxStack: n, use: 'hang', hangs: t, icon: t });
for (const c of DYE_COLOURS) add({ id: `blockbound:${c}_cushion`, displayName: `${c.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')} Cushion`, maxStack: 16, use: 'hang', hangs: 'cushion', icon: `${c}_cushion` });
for (const t of EGG_TYPES) add({ id: `blockbound:${t}_spawn_egg`, displayName: `${MOBS[t].displayName} Spawn Egg`, use: 'spawn', spawns: t, icon: `${t}_spawn_egg` });

// Furnace fuels (vanilla AbstractFurnaceBlockEntity burn times).
const FUELS: [string, number][] = [
  ['blockbound:coal', 1600], ['blockbound:charcoal', 1600], ['blockbound:stick', 100], ['blockbound:bamboo', 50], ['blockbound:azalea', 100], ['blockbound:flowering_azalea', 100], ['blockbound:bowl', 100],
  ['blockbound:crafting_table', 300], ['blockbound:chest', 300], ['blockbound:bookshelf', 300], ['blockbound:blaze_rod', 2400], ['blockbound:barrel', 300], ['blockbound:composter', 300], ['blockbound:chiseled_bookshelf', 300], ['blockbound:scaffolding', 50], ['blockbound:straw_bed', 300], ['blockbound:loom', 300], ['blockbound:fletching_table', 300], ['blockbound:smithing_table', 300], ['blockbound:lava_bucket', 20000],
];
for (const [id, t] of FUELS) ITEMS.get(id)!.fuel = t;
for (const t of BOAT_TYPES) ITEMS.get(`blockbound:${t}`)!.fuel = 1200;
for (const kind of [...WOOD_KINDS, 'bamboo']) { ITEMS.get(`blockbound:${kind}_door`)!.fuel = 200; ITEMS.get(`blockbound:${kind}_fence`)!.fuel = 300; }
const WOOD_FUEL: [string, number][] = [['_hanging_sign', 800], ['_sign', 200], ['_slab', 150], ['_button', 100], ['_log', 300], ['_wood', 300], ['_planks', 300], ['_stairs', 300], ['_fence_gate', 300], ['_trapdoor', 300], ['_pressure_plate', 300], ['_shelf', 300]];
for (const item of ITEMS.values()) {
  // (The Nether's woods do not burn.)
  if (/crimson|warped/.test(item.id) || item.block === null) continue;
  const wooden = [...WOOD_KINDS, 'bamboo'].some((w) => item.id.startsWith(`blockbound:${w}_`) || item.id.startsWith(`blockbound:stripped_${w}_`)), ticks = wooden && WOOD_FUEL.find(([end]) => item.id.endsWith(end));
  if (ticks) item.fuel = ticks[1];
}
ITEMS.get('blockbound:jukebox')!.fuel = 300;
for (const [id, t] of [['dried_kelp_block', 4001], ['bamboo_block', 300], ['stripped_bamboo_block', 300], ['bamboo_mosaic', 300], ['mangrove_roots', 300], ['mangrove_propagule', 100], ['leaf_litter', 100]] as const) ITEMS.get(`blockbound:${id}`)!.fuel = t;
for (const c of DYE_COLOURS) ITEMS.get(`blockbound:${c}_banner`)!.fuel = 300;

export function getItem(id: string): ItemDef | undefined {
  return ITEMS.get(id);
}

/** Item that represents a block (for pick block); variants map to their shared item. */
export function itemForBlock(blockId: number): ItemDef | undefined {
  const item = getBlock(blockId).item;
  return item ? ITEMS.get(item) : undefined;
}

export function creativeItems(): ItemDef[] {
  // (The grass of each landscape stands beside the plain one, whenever it was added.)
  const all = [...ITEMS.values()].filter((i) => i.creative), own = (i: ItemDef) => i.id !== 'blockbound:grass_block' && i.id.endsWith('_grass_block');
  return all.filter((i) => !own(i)).flatMap((i) => (i.id === 'blockbound:grass_block' ? [i, ...all.filter(own)] : [i]));
}

/** Item tags used by recipes (like vanilla's #planks, #logs). */
export const TAGS: Record<string, string[]> = {
  decorated_pot_ingredients: ['brick', ...SHERDS.map((s) => `${s}_pottery_sherd`)].map((i) => `blockbound:${i}`),
  planks: [...ITEMS.keys()].filter((id) => id.endsWith('_planks')),
  mushrooms: ['brown_mushroom', 'red_mushroom', 'shelf_mushroom'].map((i) => `blockbound:${i}`),
  copper_blocks: ['copper_block', 'waxed_copper_block'].map((i) => `blockbound:${i}`),
  quartz_for_slabs: ['quartz_block', 'chiseled_quartz_block', 'quartz_pillar'].map((i) => `blockbound:${i}`),
  sandstone_for_slabs: ['sandstone', 'chiseled_sandstone'].map((i) => `blockbound:${i}`),
  red_sandstone_for_slabs: ['red_sandstone', 'chiseled_red_sandstone'].map((i) => `blockbound:${i}`),
  grass_blocks: [...ITEMS.keys()].filter((id) => /:(\w+_)?grass_block$/.test(id)),
  logs: [...ITEMS.keys()].filter((id) => id.endsWith('_log') || (id.endsWith('_wood') && BLOCKS[ITEMS.get(id)!.block ?? 0].tool === 'axe')),
  wooden_slabs: ALL_WOODS.map((w) => `blockbound:${w}_slab`),
  ...Object.fromEntries(WOOD_KINDS.map((w) => [`${w}_logs`, [`${w}_log`, `${w}_wood`, `stripped_${w}_log`, `stripped_${w}_wood`].map((id) => `blockbound:${id}`)])),
  bamboo_blocks: ['blockbound:bamboo_block', 'blockbound:stripped_bamboo_block'],
  leaves: [...ITEMS.keys()].filter((id) => id.endsWith('_leaves')),
  crimson_stems: ['crimson_stem', 'crimson_hyphae', 'stripped_crimson_stem', 'stripped_crimson_hyphae'].map((id) => `blockbound:${id}`),
  warped_stems: ['warped_stem', 'warped_hyphae', 'stripped_warped_stem', 'stripped_warped_hyphae'].map((id) => `blockbound:${id}`),
  /** Anything with the grain of a trunk (vanilla #logs); `logs` are those that burn. */
  harnesses: [...ITEMS.keys()].filter((id) => id.endsWith('_harness')),
  any_logs: [...ITEMS.keys()].filter((id) => /_(log|stem|hyphae)$/.test(id) || (id.endsWith('_wood') && BLOCKS[ITEMS.get(id)!.block ?? 0].tool === 'axe')),
  tnt_sand: ['blockbound:sand', 'blockbound:red_sand'],
  purpur: ['blockbound:purpur_block', 'blockbound:purpur_pillar'],
  shulker_boxes: BOX_COLOURS.map((c) => `blockbound:${boxName(c)}`),
  soul_fire_base: ['blockbound:soul_sand', 'blockbound:soul_soil'],
  stone_tool_materials: ['blockbound:cobblestone', 'blockbound:blackstone', 'blockbound:cobbled_deepslate'],
  coals: ['blockbound:coal', 'blockbound:charcoal'],
  wool: [...ITEMS.keys()].filter((id) => id.endsWith('_wool')),
  eggs: ['blockbound:egg', 'blockbound:brown_egg', 'blockbound:blue_egg'],
  bundles: BUNDLE_COLOURS.map((c) => `blockbound:${bundleName(c)}`),
  beds: [...ITEMS.keys()].filter((id) => id.endsWith('_bed') && id !== 'blockbound:straw_bed'),
  cushions: [...ITEMS.keys()].filter((id) => id.endsWith('_cushion')),
  wool_slabs: [...ITEMS.keys()].filter((id) => id.endsWith('_wool_slab')),
  wool_stairs: [...ITEMS.keys()].filter((id) => id.endsWith('_wool_stairs')),
  carpets: [...ITEMS.keys()].filter((id) => id.endsWith('_carpet')),
  metal_nuggets: ['blockbound:copper_nugget', 'blockbound:iron_nugget', 'blockbound:gold_nugget'],
};

/** Tool type of a block as used by tools (mineable/pickaxe etc.). */
/**
 * Ticks for the attack strength to recharge after a swing with this item in
 * hand (vanilla Player.getCurrentItemAttackStrengthDelay: 20 / attack speed).
 */
export function attackStrengthDelay(itemId: string | null | undefined, haste = 0, fatigue = 0): number {
  const speed = (itemId ? ITEMS.get(itemId)?.tool?.attackSpeed : undefined) ?? BASE_ATTACK_SPEED;
  return 20 / (speed * Math.max(0.1, 1 + 0.1 * haste - 0.1 * fatigue)); // vanilla Haste: attack speed +10% a level, Mining Fatigue: -10%
}

export function toolMatches(kind: ToolKind, blockTool: ToolType): boolean {
  return kind === blockTool;
}

// How rare some of them are (vanilla's own colours of their names).
for (const id of ['command_block', 'repeating_command_block', 'chain_command_block', 'command_block_minecart', trimTemplate('silence').slice(11)]) ITEMS.get(`blockbound:${id}`)!.rarity = 'epic';
for (const id of ['ward', 'eye', 'vex', 'spire']) ITEMS.get(trimTemplate(id))!.rarity = 'rare';
for (const id of ['skeleton_skull', 'nautilus_shell', 'chainmail_helmet', 'chainmail_chestplate', 'chainmail_leggings', 'chainmail_boots']) ITEMS.get(`blockbound:${id}`)!.rarity = 'uncommon';
