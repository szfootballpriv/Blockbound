/**
 * Block registry.
 *
 * Every block has a stable string identifier (`blockbound:stone`). Save files
 * and the network protocol store only this string. Each block also gets a small
 * numeric runtime id, used in chunk arrays. Numeric ids are assigned in
 * registration order and must never be persisted directly.
 *
 * There is no general block-state system yet. Variants that need a state
 * (fluid levels, vine facing, the halves of two-tall plants) are registered
 * as separate block ids that share one item (`item`). A block-state system can
 * replace this later without changing save files: names stay stable.
 *
 * Properties here are shared by world generation, meshing (in web workers),
 * physics, light, interaction and the server, so this module must stay free of
 * DOM and three.js imports.
 */

import { registerNether, SHAPE_STATE as SHAPES, type NetherWood } from './netherBlocks';
import { registerDeep } from './deepBlocks';
import { registerBuilding, type BuildingTables } from './buildingBlocks';
import { registerAncient } from './ancientPlants';
import { registerCopper } from './copperBlocks';
import { MODEL_QUADS, PART_BOXES, SHORT_QUADS as SHORT, registerRedstone } from './redstoneBlocks';
import { sharer } from './sharing';
import { putShape } from './netherBlocks';
import { COPPER_BEFORE, COPPER_NEXT, ST_STATE, UNWAXED, WAXED, putSt, registerStructures } from './structureBlocks';
import { TURNS, quadsOf, type Part } from './models';
import { registerEnd } from './endBlocks';
import { registerCaves } from './caveBlocks';
import { registerHeads } from './headBlocks';
import { NEW_TREES, registerGroves } from './groveBlocks';
import { registerColours } from './colourBlocks';
import { registerRest } from './restBlocks';

export type RenderType =
  | 'none' | 'cube' | 'cutout' | 'cross' | 'liquid' | 'translucent'
  | 'cactus' | 'layer' | 'flat' | 'vine' | 'fire' | 'torch' | 'bed' | 'farmland' | 'crop' | 'door' | 'bamboo' | 'chest' | 'carpet' | 'fence' | 'seagrass' | 'turtle_egg' | 'boxes' | 'stairs' | 'wall' | 'portal' | 'wet_boxes'
  /** Redstone dust and tripwire lie the way their neighbours ask for; 'model' is a shape of its own (redstoneBlocks.ts); 'jelly' a clear cube with something in it. */
  | 'wire' | 'string' | 'model' | 'jelly'
  /** Glass panes and iron bars: two pixels thick, joined with what is beside them. */
  | 'pane'
  /** Chorus stems, with arms to whatever they hold on to; and the stars in the End's portals. */
  | 'chorus' | 'stars'
  /** A shape of its own that stands in water. */
  | 'wet_model';
export type TintType = 'none' | 'grass' | 'foliage' | 'birch' | 'spruce' | 'water';
export type ToolType = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'shears';
/** Special survival rules checked when a neighbour changes (see world/rules.ts). */
export type SurviveRule =
  | 'none' | 'soil' | 'double_lower' | 'double_upper' | 'vine' | 'cactus' | 'sugar_cane'
  | 'lily_pad' | 'frogspawn' | 'snow_layer' | 'mushroom' | 'dead_bush' | 'fire' | 'torch' | 'bed' | 'farmland' | 'crop' | 'door' | 'bamboo' | 'carpet' | 'seagrass' | 'wart'
  | 'hanging' | 'standing' | 'soul_fire' | 'portal' | 'attached' | 'plate' | 'sign' | 'lantern' | 'hung' | 'bubbles'
  | 'wire' | 'diode' | 'hook' | 'rail'
  | 'chorus' | 'chorus_flower'
  | 'crystal' | 'spike' | 'growth' | 'cave_vines' | 'azalea' | 'dripleaf' | 'small_dripleaf'
  | 'propagule' | 'pale_carpet' | 'hanging_moss' | 'litter' | 'kelp' | 'pickle' | 'coral' | 'cactus_flower' | 'shelf_mushroom'
  | 'cake' | 'cocoa';

export type Box6 = [number, number, number, number, number, number];

export interface FaceTextures {
  top: string;
  bottom: string;
  north: string;
  south: string;
  east: string;
  west: string;
}

export interface FluidInfo {
  kind: 'water' | 'lava';
  /** 0 = source, 1..7 = flowing (higher = further from a source), 8 = falling. */
  level: number;
}

export interface BlockDef {
  id: number;
  name: string; // namespaced identifier
  displayName: string;
  renderType: RenderType;
  /** Has a collision box (players cannot pass through). */
  solid: boolean;
  /** Fully opaque cube: hides neighbour faces, casts AO. */
  opaque: boolean;
  /** Contributes to ambient occlusion (opaque cubes and leaves). */
  ao: boolean;
  /** Can be targeted by the crosshair raycast. */
  selectable: boolean;
  /** Placing a block into this one replaces it (air, water, grass...). */
  replaceable: boolean;
  /** Java hardness value; -1 = unbreakable. */
  hardness: number;
  /** How well it stands up to explosions (vanilla explosionResistance; as its hardness unless said otherwise). */
  resistance: number;
  /** Tool type that speeds up breaking (tools arrive in a later stage). */
  tool: ToolType;
  /** True when the block only drops something if mined with the correct tool. */
  requiresTool: boolean;
  /**
   * Minimum tool tier that harvests the block when `requiresTool` is set
   * (0 wood/gold, 1 stone, 2 iron, 3 diamond), like vanilla's mineable tags.
   */
  harvestLevel: number;
  /** Item dropped when broken (string id) or null for nothing. */
  drops: string | null;
  /** Item that represents this block (pick block, creative). null = none. */
  item: string | null;
  /** Needs a supporting block below. Lists valid support blocks (rule 'soil'). */
  supportedBy: string[] | null;
  survive: SurviveRule;
  /** Same-type neighbours hide shared faces even though not opaque (glass, ice). */
  cullsSelf: boolean;
  tint: TintType;
  /** Its colour wherever it stands, in place of the biome's (0xRRGGBB). */
  dye: number | null;
  textures: FaceTextures;
  /** Selection / ray box in block units [minX,minY,minZ,maxX,maxY,maxZ]. */
  selectionBox: Box6;
  /** Collision box in block units, or null for none. */
  collisionBox: Box6 | null;
  /** How much sky/block light is lost passing through (0 = clear, 15 = blocks light). */
  lightOpacity: number;
  /** Light emitted (0-15). Rendered full-bright until block light lands. */
  lightEmission: number;
  /** Ground friction (vanilla 0.6; ice 0.98). */
  slipperiness: number;
  fluid: FluidInfo | null;
  /** For two-tall plants: the other half's block name. */
  partner: string | null;
  /** For vines and wall torches: the side of the cell the block is attached to. */
  attach: 'north' | 'south' | 'east' | 'west' | null;
  /** Appears in the creative inventory. */
  creative: boolean;
  /** Horizontal facing for blocks placed facing the player (furnace; bed: foot to head). */
  facing: 'north' | 'south' | 'east' | 'west' | null;
  /** Beds: which half this block is (the partner is the other half). */
  bedPart: 'head' | 'foot' | null;
  /** Interactive block opened with "use" (right click). */
  menu: 'crafting' | 'furnace' | 'chest' | 'barrel' | 'stonecutter' | 'grindstone' | 'enchanting' | 'anvil' | 'brewing' | 'smithing' | 'loom' | 'dispenser' | 'hopper' | 'command' | 'cartography' | 'shulker' | 'ender_chest' | 'crafter' | 'beacon' | null;
  /** Furnace variants: the block name of the lit / unlit twin. */
  litTwin: string | null;
  /**
   * Fire spread (vanilla FireBlock.setFlammable): how readily fire next to
   * this block spreads into the air around it ("encouragement") and how
   * readily the block itself burns away ("flammability"). 0 = not flammable.
   */
  igniteOdds: number;
  burnOdds: number;
  /**
   * Faces whose texture is turned a quarter (bit per face in mesher order:
   * east, west, top, bottom, south, north), for logs lying on their side.
   */
  rotatedFaces: number;
  /** Quarter turns counter-clockwise per face, for blocks that turn every way (`rotatedFaces` for all others). */
  faceTurns: readonly number[] | null;
}

/** How many block states there is room for in the tables that are filled while blocks are registered. */
export const ROOM = 16384;

export type BlockInit = Partial<Omit<BlockDef, 'id' | 'textures'>> & {
  name: string;
  displayName: string;
  textures?: Partial<FaceTextures> & { all?: string; side?: string; top?: string; bottom?: string };
};

const FULL_BOX: Box6 = [0, 0, 0, 1, 1, 1];
const PLANT_BOX: Box6 = [0.2, 0, 0.2, 0.8, 0.8, 0.8];
const TALL_PLANT_BOX: Box6 = [0.125, 0, 0.125, 0.875, 1, 0.875];

export const BLOCKS: BlockDef[] = [];
const byName = new Map<string, BlockDef>();

function register(init: BlockInit): BlockDef {
  const t = init.textures ?? {};
  const all = t.all ?? init.name.replace('blockbound:', '');
  const side = t.side ?? all;
  const textures: FaceTextures = {
    top: t.top ?? all,
    bottom: t.bottom ?? t.top ?? all,
    north: t.north ?? side,
    south: t.south ?? side,
    east: t.east ?? side,
    west: t.west ?? side,
  };
  const renderType = init.renderType ?? 'cube';
  const solidDefault = renderType === 'cube' || renderType === 'cutout' || renderType === 'translucent' || renderType === 'cactus' || renderType === 'flat';
  const solid = init.solid ?? solidDefault;
  const opaque = init.opaque ?? renderType === 'cube';
  const def: BlockDef = {
    id: BLOCKS.length,
    name: init.name,
    displayName: init.displayName,
    renderType,
    solid,
    opaque,
    ao: init.ao ?? (renderType === 'cube' || renderType === 'cutout'),
    selectable: init.selectable ?? (renderType !== 'none' && renderType !== 'liquid'),
    replaceable: init.replaceable ?? false,
    hardness: init.hardness ?? 1,
    resistance: init.resistance ?? ((init.hardness ?? 1) < 0 ? 3_600_000 : init.hardness ?? 1),
    tool: init.tool ?? 'none',
    requiresTool: init.requiresTool ?? false,
    harvestLevel: init.harvestLevel ?? 0,
    drops: init.drops === undefined ? init.name : init.drops,
    item: init.item === undefined ? (renderType === 'none' || renderType === 'liquid' ? null : init.name) : init.item,
    supportedBy: init.supportedBy ?? null,
    survive: init.survive ?? (init.supportedBy ? 'soil' : 'none'),
    cullsSelf: init.cullsSelf ?? false,
    tint: init.tint ?? 'none',
    dye: init.dye ?? null,
    textures,
    selectionBox: init.selectionBox ?? (renderType === 'cross' ? PLANT_BOX : FULL_BOX),
    collisionBox: init.collisionBox !== undefined ? init.collisionBox : solid ? FULL_BOX : null,
    lightOpacity: init.lightOpacity ?? (opaque ? 15 : 0),
    lightEmission: init.lightEmission ?? 0,
    slipperiness: init.slipperiness ?? 0.6,
    fluid: init.fluid ?? null,
    partner: init.partner ?? null,
    attach: init.attach ?? null,
    creative: init.creative ?? true,
    facing: init.facing ?? null,
    bedPart: init.bedPart ?? null,
    menu: init.menu ?? null,
    litTwin: init.litTwin ?? null,
    igniteOdds: init.igniteOdds ?? 0,
    burnOdds: init.burnOdds ?? 0,
    rotatedFaces: init.rotatedFaces ?? 0,
    faceTurns: init.faceTurns ?? null,
  };
  BLOCKS.push(def);
  byName.set(def.name, def);
  return def;
}

const SOIL = ['grass_block', 'dirt', 'coarse_dirt', 'podzol', 'mycelium', 'rooted_dirt', 'moss_block', 'pale_moss_block', 'mud', 'muddy_mangrove_roots'].map((n) => `blockbound:${n}`);

function plant(name: string, displayName: string, opts: Partial<BlockInit> = {}): number {
  return register({
    name, displayName, renderType: 'cross', solid: false, opaque: false, hardness: 0,
    supportedBy: SOIL, ...opts,
  }).id;
}

/** Two-tall plant: registers the lower and upper halves; returns the lower id. */
function tallPlant(base: string, displayName: string, opts: Partial<BlockInit> & { drops?: string | null; replaceable?: boolean }): [number, number] {
  const lowerName = `blockbound:${base}`, upperName = `blockbound:${base}_upper`;
  const common = { renderType: 'cross' as const, solid: false, opaque: false, hardness: 0, selectionBox: TALL_PLANT_BOX, tint: opts.tint, replaceable: opts.replaceable ?? false };
  const lower = register({
    ...common, name: lowerName, displayName, survive: 'double_lower', supportedBy: SOIL, partner: upperName,
    drops: opts.drops === undefined ? lowerName : opts.drops, item: lowerName,
    textures: { all: `${base}_bottom` },
  });
  const upper = register({
    ...common, name: upperName, displayName, survive: 'double_upper', partner: lowerName,
    // Breaking either half drops the plant once (the other half just disappears).
    drops: opts.drops === undefined ? lowerName : opts.drops, item: lowerName, creative: false, textures: { all: `${base}_top` },
  });
  return [lower.id, upper.id];
}

// NOTE: registration order defines runtime ids. Air must stay first (id 0).
export const AIR = register({
  name: 'blockbound:air', displayName: 'Air', renderType: 'none', solid: false,
  replaceable: true, hardness: 0, drops: null, creative: false,
}).id;
export const STONE = register({ name: 'blockbound:stone', displayName: 'Stone', hardness: 1.5, tool: 'pickaxe', requiresTool: true, drops: 'blockbound:cobblestone' }).id;
export const GRASS_BLOCK = register({
  name: 'blockbound:grass_block', displayName: 'Grass Block', hardness: 0.6, tool: 'shovel',
  drops: 'blockbound:dirt', textures: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' }, tint: 'grass',
}).id;
export const DIRT = register({ name: 'blockbound:dirt', displayName: 'Dirt', hardness: 0.5, tool: 'shovel' }).id;
export const COBBLESTONE = register({ name: 'blockbound:cobblestone', displayName: 'Cobblestone', hardness: 2, tool: 'pickaxe', requiresTool: true }).id;
export const BEDROCK = register({ name: 'blockbound:bedrock', displayName: 'Bedrock', hardness: -1, drops: null }).id;
export const SAND = register({ name: 'blockbound:sand', displayName: 'Sand', hardness: 0.5, tool: 'shovel' }).id;
export const GRAVEL = register({ name: 'blockbound:gravel', displayName: 'Gravel', hardness: 0.6, tool: 'shovel' }).id;

// --- Fluids: source, flowing levels 1-7 and falling, as separate ids. --------
function fluidBlocks(kind: 'water' | 'lava'): number[] {
  const ids: number[] = [];
  const water = kind === 'water';
  const common = {
    renderType: 'liquid' as const, solid: false, opaque: false, replaceable: true, hardness: 100, drops: null,
    creative: false, lightOpacity: water ? 1 : 15, lightEmission: water ? 0 : 15, tint: (water ? 'water' : 'none') as TintType,
    textures: { all: water ? 'water' : 'lava_0' },
  };
  ids.push(register({ ...common, name: `blockbound:${kind}`, displayName: water ? 'Water' : 'Lava', fluid: { kind, level: 0 } }).id);
  for (let l = 1; l <= 7; l++) {
    ids.push(register({ ...common, name: `blockbound:flowing_${kind}_${l}`, displayName: water ? 'Flowing Water' : 'Flowing Lava', fluid: { kind, level: l } }).id);
  }
  ids.push(register({ ...common, name: `blockbound:falling_${kind}`, displayName: water ? 'Falling Water' : 'Falling Lava', fluid: { kind, level: 8 } }).id);
  return ids;
}
/** WATER_LEVELS[l] = block id of water at level l (0 source .. 7, 8 falling). */
export const WATER_LEVELS = fluidBlocks('water');
export const WATER = WATER_LEVELS[0];

export const OAK_LOG = register({ name: 'blockbound:oak_log', displayName: 'Oak Log', hardness: 2, tool: 'axe', textures: { side: 'oak_log', top: 'oak_log_top' } }).id;
const LEAVES = { renderType: 'cutout' as const, hardness: 0.2, tool: 'hoe' as const, drops: null, lightOpacity: 1 };
export const OAK_LEAVES = register({ ...LEAVES, name: 'blockbound:oak_leaves', displayName: 'Oak Leaves', tint: 'foliage' }).id;
export const OAK_PLANKS = register({ name: 'blockbound:oak_planks', displayName: 'Oak Planks', hardness: 2, tool: 'axe' }).id;
export const BIRCH_LOG = register({ name: 'blockbound:birch_log', displayName: 'Birch Log', hardness: 2, tool: 'axe', textures: { side: 'birch_log', top: 'birch_log_top' } }).id;
export const BIRCH_LEAVES = register({ ...LEAVES, name: 'blockbound:birch_leaves', displayName: 'Birch Leaves', tint: 'birch', textures: { all: 'oak_leaves' } }).id;
export const BIRCH_PLANKS = register({ name: 'blockbound:birch_planks', displayName: 'Birch Planks', hardness: 2, tool: 'axe' }).id;
export const SPRUCE_LOG = register({ name: 'blockbound:spruce_log', displayName: 'Spruce Log', hardness: 2, tool: 'axe', textures: { side: 'spruce_log', top: 'spruce_log_top' } }).id;
export const SPRUCE_LEAVES = register({ ...LEAVES, name: 'blockbound:spruce_leaves', displayName: 'Spruce Leaves', tint: 'spruce' }).id;
export const SPRUCE_PLANKS = register({ name: 'blockbound:spruce_planks', displayName: 'Spruce Planks', hardness: 2, tool: 'axe' }).id;
export const JUNGLE_LOG = register({ name: 'blockbound:jungle_log', displayName: 'Jungle Log', hardness: 2, tool: 'axe', textures: { side: 'jungle_log', top: 'jungle_log_top' } }).id;
export const JUNGLE_LEAVES = register({ ...LEAVES, name: 'blockbound:jungle_leaves', displayName: 'Jungle Leaves', tint: 'foliage' }).id;
export const JUNGLE_PLANKS = register({ name: 'blockbound:jungle_planks', displayName: 'Jungle Planks', hardness: 2, tool: 'axe' }).id;
export const ACACIA_LOG = register({ name: 'blockbound:acacia_log', displayName: 'Acacia Log', hardness: 2, tool: 'axe', textures: { side: 'acacia_log', top: 'acacia_log_top' } }).id;
export const ACACIA_LEAVES = register({ ...LEAVES, name: 'blockbound:acacia_leaves', displayName: 'Acacia Leaves', tint: 'foliage' }).id;
export const ACACIA_PLANKS = register({ name: 'blockbound:acacia_planks', displayName: 'Acacia Planks', hardness: 2, tool: 'axe' }).id;
export const DARK_OAK_LOG = register({ name: 'blockbound:dark_oak_log', displayName: 'Dark Oak Log', hardness: 2, tool: 'axe', textures: { side: 'dark_oak_log', top: 'dark_oak_log_top' } }).id;
export const DARK_OAK_LEAVES = register({ ...LEAVES, name: 'blockbound:dark_oak_leaves', displayName: 'Dark Oak Leaves', tint: 'foliage', textures: { all: 'dark_oak_leaves' } }).id;
export const DARK_OAK_PLANKS = register({ name: 'blockbound:dark_oak_planks', displayName: 'Dark Oak Planks', hardness: 2, tool: 'axe' }).id;

export const SHORT_GRASS = plant('blockbound:short_grass', 'Short Grass', { replaceable: true, drops: null, tint: 'grass' });
export const FERN = plant('blockbound:fern', 'Fern', { replaceable: true, drops: null, tint: 'grass' });
export const DANDELION = plant('blockbound:dandelion', 'Dandelion');
export const POPPY = plant('blockbound:poppy', 'Poppy');
export const DEAD_BUSH = plant('blockbound:dead_bush', 'Dead Bush', {
  replaceable: true, drops: null, survive: 'dead_bush',
  supportedBy: ['blockbound:sand', 'blockbound:red_sand', 'blockbound:dirt', 'blockbound:coarse_dirt', 'blockbound:podzol', 'blockbound:grass_block', 'blockbound:terracotta'],
});
export const SANDSTONE = register({
  name: 'blockbound:sandstone', displayName: 'Sandstone', hardness: 0.8, tool: 'pickaxe', requiresTool: true,
  textures: { side: 'sandstone', top: 'sandstone_top', bottom: 'sandstone_bottom' },
}).id;
export const SNOW_BLOCK = register({ name: 'blockbound:snow_block', displayName: 'Snow Block', hardness: 0.2, tool: 'shovel', requiresTool: true, textures: { all: 'snow' } }).id;
export const CLAY = register({ name: 'blockbound:clay', displayName: 'Clay', hardness: 0.6, tool: 'shovel' }).id;
export const GLASS = register({
  name: 'blockbound:glass', displayName: 'Glass', renderType: 'cutout', hardness: 0.3, drops: null, cullsSelf: true, ao: false,
}).id;
export const BRICKS = register({ name: 'blockbound:bricks', displayName: 'Bricks', hardness: 2, tool: 'pickaxe', requiresTool: true }).id;
export const STONE_BRICKS = register({ name: 'blockbound:stone_bricks', displayName: 'Stone Bricks', hardness: 1.5, tool: 'pickaxe', requiresTool: true }).id;
export const MOSSY_COBBLESTONE = register({ name: 'blockbound:mossy_cobblestone', displayName: 'Mossy Cobblestone', hardness: 2, tool: 'pickaxe', requiresTool: true }).id;
export const WHITE_WOOL = register({ name: 'blockbound:white_wool', displayName: 'White Wool', hardness: 0.8, tool: 'shears' }).id;

// --- Stage 2: terrain materials --------------------------------------------
export const RED_SAND = register({ name: 'blockbound:red_sand', displayName: 'Red Sand', hardness: 0.5, tool: 'shovel' }).id;
export const RED_SANDSTONE = register({
  name: 'blockbound:red_sandstone', displayName: 'Red Sandstone', hardness: 0.8, tool: 'pickaxe', requiresTool: true,
  textures: { side: 'red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_bottom' },
}).id;
const TERRACOTTA = { hardness: 1.25, tool: 'pickaxe' as const, requiresTool: true };
export const TERRACOTTA_BLOCK = register({ ...TERRACOTTA, name: 'blockbound:terracotta', displayName: 'Terracotta' }).id;
export const WHITE_TERRACOTTA = register({ ...TERRACOTTA, name: 'blockbound:white_terracotta', displayName: 'White Terracotta' }).id;
export const ORANGE_TERRACOTTA = register({ ...TERRACOTTA, name: 'blockbound:orange_terracotta', displayName: 'Orange Terracotta' }).id;
export const YELLOW_TERRACOTTA = register({ ...TERRACOTTA, name: 'blockbound:yellow_terracotta', displayName: 'Yellow Terracotta' }).id;
export const LIGHT_GRAY_TERRACOTTA = register({ ...TERRACOTTA, name: 'blockbound:light_gray_terracotta', displayName: 'Light Gray Terracotta' }).id;
export const BROWN_TERRACOTTA = register({ ...TERRACOTTA, name: 'blockbound:brown_terracotta', displayName: 'Brown Terracotta' }).id;
export const RED_TERRACOTTA = register({ ...TERRACOTTA, name: 'blockbound:red_terracotta', displayName: 'Red Terracotta' }).id;
export const COARSE_DIRT = register({ name: 'blockbound:coarse_dirt', displayName: 'Coarse Dirt', hardness: 0.5, tool: 'shovel' }).id;
export const PODZOL = register({
  name: 'blockbound:podzol', displayName: 'Podzol', hardness: 0.5, tool: 'shovel', drops: 'blockbound:dirt',
  textures: { top: 'podzol_top', bottom: 'dirt', side: 'podzol_side' },
}).id;
const NATURAL_STONE = { hardness: 1.5, tool: 'pickaxe' as const, requiresTool: true };
export const GRANITE = register({ ...NATURAL_STONE, name: 'blockbound:granite', displayName: 'Granite' }).id;
export const DIORITE = register({ ...NATURAL_STONE, name: 'blockbound:diorite', displayName: 'Diorite' }).id;
export const ANDESITE = register({ ...NATURAL_STONE, name: 'blockbound:andesite', displayName: 'Andesite' }).id;
export const OBSIDIAN = register({ name: 'blockbound:obsidian', displayName: 'Obsidian', hardness: 50, tool: 'pickaxe', requiresTool: true, harvestLevel: 3, resistance: 1200 }).id;
export const ICE = register({
  name: 'blockbound:ice', displayName: 'Ice', renderType: 'translucent', hardness: 0.5, tool: 'pickaxe', drops: null,
  cullsSelf: true, ao: false, lightOpacity: 1, slipperiness: 0.98,
}).id;
export const SNOW = register({
  name: 'blockbound:snow', displayName: 'Snow', renderType: 'layer', solid: false, opaque: false, replaceable: true,
  hardness: 0.1, tool: 'shovel', requiresTool: true, survive: 'snow_layer', textures: { all: 'snow' },
  selectionBox: [0, 0, 0, 1, 0.125, 1], collisionBox: null,
}).id;

// --- Ores -------------------------------------------------------------------
const ORE = { hardness: 3, tool: 'pickaxe' as const, requiresTool: true };
export const COAL_ORE = register({ ...ORE, name: 'blockbound:coal_ore', displayName: 'Coal Ore', drops: 'blockbound:coal' }).id;
export const IRON_ORE = register({ ...ORE, harvestLevel: 1, name: 'blockbound:iron_ore', displayName: 'Iron Ore', drops: 'blockbound:raw_iron' }).id;
export const COPPER_ORE = register({ ...ORE, harvestLevel: 1, name: 'blockbound:copper_ore', displayName: 'Copper Ore', drops: 'blockbound:raw_copper' }).id;
export const GOLD_ORE = register({ ...ORE, harvestLevel: 2, name: 'blockbound:gold_ore', displayName: 'Gold Ore', drops: 'blockbound:raw_gold' }).id;
export const REDSTONE_ORE = register({ ...ORE, harvestLevel: 2, name: 'blockbound:redstone_ore', displayName: 'Redstone Ore', drops: 'blockbound:redstone' }).id;
export const LAPIS_ORE = register({ ...ORE, harvestLevel: 1, name: 'blockbound:lapis_ore', displayName: 'Lapis Lazuli Ore', drops: 'blockbound:lapis_lazuli' }).id;
export const DIAMOND_ORE = register({ ...ORE, harvestLevel: 2, name: 'blockbound:diamond_ore', displayName: 'Diamond Ore', drops: 'blockbound:diamond' }).id;
export const EMERALD_ORE = register({ ...ORE, harvestLevel: 2, name: 'blockbound:emerald_ore', displayName: 'Emerald Ore', drops: 'blockbound:emerald' }).id;

// --- Plants -------------------------------------------------------------------
export const [TALL_GRASS, TALL_GRASS_UPPER] = tallPlant('tall_grass', 'Tall Grass', { tint: 'grass', drops: null, replaceable: true });
export const [LARGE_FERN, LARGE_FERN_UPPER] = tallPlant('large_fern', 'Large Fern', { tint: 'grass', drops: null, replaceable: true });
export const [LILAC, LILAC_UPPER] = tallPlant('lilac', 'Lilac', {});
export const [ROSE_BUSH, ROSE_BUSH_UPPER] = tallPlant('rose_bush', 'Rose Bush', {});
export const [PEONY, PEONY_UPPER] = tallPlant('peony', 'Peony', {});
export const BLUE_ORCHID = plant('blockbound:blue_orchid', 'Blue Orchid');
export const ALLIUM = plant('blockbound:allium', 'Allium');
export const AZURE_BLUET = plant('blockbound:azure_bluet', 'Azure Bluet');
export const RED_TULIP = plant('blockbound:red_tulip', 'Red Tulip');
export const ORANGE_TULIP = plant('blockbound:orange_tulip', 'Orange Tulip');
export const WHITE_TULIP = plant('blockbound:white_tulip', 'White Tulip');
export const PINK_TULIP = plant('blockbound:pink_tulip', 'Pink Tulip');
export const OXEYE_DAISY = plant('blockbound:oxeye_daisy', 'Oxeye Daisy');
export const CORNFLOWER = plant('blockbound:cornflower', 'Cornflower');
export const LILY_OF_THE_VALLEY = plant('blockbound:lily_of_the_valley', 'Lily of the Valley');
export const BROWN_MUSHROOM = plant('blockbound:brown_mushroom', 'Brown Mushroom', { survive: 'mushroom', supportedBy: null, selectionBox: [0.3125, 0, 0.3125, 0.6875, 0.375, 0.6875], lightEmission: 0 });
export const RED_MUSHROOM = plant('blockbound:red_mushroom', 'Red Mushroom', { survive: 'mushroom', supportedBy: null, selectionBox: [0.3125, 0, 0.3125, 0.6875, 0.375, 0.6875] });
export const SUGAR_CANE = plant('blockbound:sugar_cane', 'Sugar Cane', {
  survive: 'sugar_cane', tint: 'grass', selectionBox: [0.125, 0, 0.125, 0.875, 1, 0.875],
  supportedBy: ['blockbound:grass_block', 'blockbound:dirt', 'blockbound:coarse_dirt', 'blockbound:podzol', 'blockbound:sand', 'blockbound:red_sand', 'blockbound:sugar_cane'],
});
export const CACTUS = register({
  name: 'blockbound:cactus', displayName: 'Cactus', renderType: 'cactus', opaque: false, hardness: 0.4, survive: 'cactus',
  textures: { side: 'cactus_side', top: 'cactus_top', bottom: 'cactus_bottom' }, ao: false,
  selectionBox: [0.0625, 0, 0.0625, 0.9375, 1, 0.9375], collisionBox: [0.0625, 0, 0.0625, 0.9375, 0.9375, 0.9375],
}).id;
export const LILY_PAD = register({
  name: 'blockbound:lily_pad', displayName: 'Lily Pad', renderType: 'flat', opaque: false, hardness: 0, survive: 'lily_pad',
  tint: 'foliage', ao: false, selectionBox: [0, 0, 0, 1, 0.09375, 1], collisionBox: [0, 0, 0, 1, 0.09375, 1],
}).id;
function vine(attach: 'north' | 'south' | 'east' | 'west'): number {
  const box: Record<typeof attach, Box6> = {
    north: [0, 0, 0, 1, 1, 0.0625], south: [0, 0, 0.9375, 1, 1, 1],
    west: [0, 0, 0, 0.0625, 1, 1], east: [0.9375, 0, 0, 1, 1, 1],
  };
  return register({
    name: `blockbound:vine_${attach}`, displayName: 'Vines', renderType: 'vine', solid: false, opaque: false,
    replaceable: true, hardness: 0.2, tool: 'shears', drops: null, item: 'blockbound:vine', survive: 'vine', attach,
    tint: 'foliage', textures: { all: 'vine' }, selectionBox: box[attach], collisionBox: null, creative: attach === 'north',
  }).id;
}
export const VINE_NORTH = vine('north');
export const VINE_SOUTH = vine('south');
export const VINE_EAST = vine('east');
export const VINE_WEST = vine('west');
const MUSHROOM_BLOCK = { hardness: 0.2, tool: 'axe' as const };
export const MUSHROOM_STEM = register({ ...MUSHROOM_BLOCK, name: 'blockbound:mushroom_stem', displayName: 'Mushroom Stem', drops: null, textures: { side: 'mushroom_stem', top: 'mushroom_block_inside' } }).id;
export const RED_MUSHROOM_BLOCK = register({ ...MUSHROOM_BLOCK, name: 'blockbound:red_mushroom_block', displayName: 'Red Mushroom Block', drops: 'blockbound:red_mushroom' }).id;
export const BROWN_MUSHROOM_BLOCK = register({ ...MUSHROOM_BLOCK, name: 'blockbound:brown_mushroom_block', displayName: 'Brown Mushroom Block', drops: 'blockbound:brown_mushroom' }).id;

export const LAVA_LEVELS = fluidBlocks('lava');
export const LAVA = LAVA_LEVELS[0];

// --- Stage 3: crafting and smelting ---------------------------------------------
export const CRAFTING_TABLE = register({
  name: 'blockbound:crafting_table', displayName: 'Crafting Table', hardness: 2.5, tool: 'axe', menu: 'crafting',
  textures: { top: 'crafting_table_top', bottom: 'oak_planks', north: 'crafting_table_front', south: 'crafting_table_front', east: 'crafting_table_side', west: 'crafting_table_side' },
}).id;
/**
 * Furnaces face the player who placed them (front texture on that side) and
 * have an unlit and a lit variant per facing (lit ones glow, light 13). The
 * south-facing unlit block is the item form, so its icon shows the front.
 */
const FACINGS = ['south', 'north', 'east', 'west'] as const;
/** The furnace, and the two that cook twice as fast: food in a smoker, ores and metal in a blast furnace. */
export type FurnaceKind = 'furnace' | 'smoker' | 'blast_furnace';
function furnaceName(facing: (typeof FACINGS)[number], lit: boolean, kind: FurnaceKind = 'furnace'): string {
  return `blockbound:${lit ? 'lit_' : ''}${kind}${facing === 'south' ? '' : `_${facing}`}`;
}
export const FURNACES: Record<string, number> = {};
for (const lit of [false, true]) {
  for (const facing of FACINGS) {
    const front = lit ? 'furnace_front_on' : 'furnace_front';
    const textures = { top: 'furnace_top', bottom: 'furnace_top', north: 'furnace_side', south: 'furnace_side', east: 'furnace_side', west: 'furnace_side', [facing]: front };
    const name = furnaceName(facing, lit);
    FURNACES[name] = register({
      name, displayName: 'Furnace', hardness: 3.5, tool: 'pickaxe', requiresTool: true, menu: 'furnace',
      drops: 'blockbound:furnace', item: 'blockbound:furnace', creative: !lit && facing === 'south',
      facing, lightEmission: lit ? 13 : 0, litTwin: furnaceName(facing, !lit), textures,
    }).id;
  }
}
export const FURNACE = FURNACES['blockbound:furnace'];
/** The furnace block facing `facing`. */
export function furnaceFacing(facing: 'north' | 'south' | 'east' | 'west', lit = false): number {
  return FURNACES[furnaceName(facing, lit)];
}

// --- Fire ------------------------------------------------------------------------
/**
 * Fire, one block per age (vanilla FireBlock AGE 0-15): ages as it burns and
 * goes out sooner when old. No collision, replaceable, light 15; it never
 * drops anything and has no item (flint and steel or lava start it).
 */
export const FIRE_AGES: number[] = [];
for (let age = 0; age <= 15; age++) {
  FIRE_AGES.push(register({
    name: age === 0 ? 'blockbound:fire' : `blockbound:fire_age${age}`, displayName: 'Fire', renderType: 'fire',
    solid: false, opaque: false, replaceable: true, hardness: 0, drops: null, item: null, creative: false,
    survive: 'fire', lightEmission: 15, selectable: false, textures: { all: 'fire_0' },
  }).id);
}
export const FIRE = FIRE_AGES[0];

// --- Torches and beds -----------------------------------------------------------
/**
 * Torches: a standing torch on top of a block and a wall torch per side
 * (`attach` = the side of the cell its support is on; it leans away from it).
 * Light 14, no collision, broken instantly and washed away by water.
 */
export type TorchCommon = typeof TORCH_COMMON;
const TORCH_COMMON = {
  displayName: 'Torch', renderType: 'torch' as const, solid: false, opaque: false, hardness: 0, lightEmission: 14,
  survive: 'torch' as const, collisionBox: null, textures: { all: 'torch' }, item: 'blockbound:torch', drops: 'blockbound:torch',
};
export const TORCH = register({ ...TORCH_COMMON, name: 'blockbound:torch', selectionBox: [6 / 16, 0, 6 / 16, 10 / 16, 10 / 16, 10 / 16] }).id;
/** Vanilla WallTorchBlock shapes, by the side the wall is on. */
const WALL_TORCH_BOX: Record<'north' | 'south' | 'east' | 'west', Box6> = {
  north: [5.5 / 16, 3 / 16, 0, 10.5 / 16, 13 / 16, 5 / 16],
  south: [5.5 / 16, 3 / 16, 11 / 16, 10.5 / 16, 13 / 16, 1],
  west: [0, 3 / 16, 5.5 / 16, 5 / 16, 13 / 16, 10.5 / 16],
  east: [11 / 16, 3 / 16, 5.5 / 16, 1, 13 / 16, 10.5 / 16],
};
export const WALL_TORCHES: Record<'north' | 'south' | 'east' | 'west', number> = { north: 0, south: 0, east: 0, west: 0 };
for (const attach of ['north', 'south', 'east', 'west'] as const) {
  WALL_TORCHES[attach] = register({
    ...TORCH_COMMON, name: `blockbound:wall_torch_${attach}`, attach, creative: false, selectionBox: WALL_TORCH_BOX[attach],
  }).id;
}

/**
 * Beds (white, from white wool): a foot and a head half per facing, where
 * `facing` points from the foot to the head (the way the player looked when
 * placing it). 9/16 tall; sleeping in one at night skips to morning and sets
 * the sleeper's respawn point.
 */
export const BEDS: Record<string, Record<string, number>> = { white: {} };
for (const facing of ['south', 'north', 'east', 'west'] as const) {
  for (const part of ['foot', 'head'] as const) {
    const other = part === 'foot' ? 'head' : 'foot';
    BEDS.white[`${part}_${facing}`] = register({
      name: `blockbound:white_bed_${part}_${facing}`, displayName: 'White Bed', renderType: 'bed', solid: true, opaque: false, ao: false,
      hardness: 0.2, survive: 'bed', facing, bedPart: part, partner: `blockbound:white_bed_${other}_${facing}`,
      item: 'blockbound:white_bed', drops: 'blockbound:white_bed', creative: false, lightOpacity: 0,
      // (Drawn lying to the north, its head end and its foot end are its north and its south.)
      textures: { all: `bed_${part}_side`, top: `bed_${part}_top`, bottom: 'bed_bottom', south: 'bed_foot_end', north: 'bed_head_end' },
      selectionBox: [0, 0, 0, 1, 9 / 16, 1], collisionBox: [0, 0, 0, 1, 9 / 16, 1],
    }).id;
  }
}
/** The bed half `part` facing `facing`, in a colour or of straw. */
export function bedBlock(part: 'foot' | 'head', facing: 'north' | 'south' | 'east' | 'west', colour = 'white'): number {
  return BEDS[colour][`${part}_${facing}`];
}
/** Horizontal step for a facing. */
export const FACING_STEP: Record<'north' | 'south' | 'east' | 'west', [number, number]> = {
  north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0],
};

// --- Saplings and placed leaves -------------------------------------------------
export type WoodKind = 'oak' | 'birch' | 'spruce' | 'jungle' | 'acacia' | 'dark_oak' | (typeof NEW_TREES)[number];
/** The first woods; the others (groveBlocks.ts) are registered after everything older. */
const FIRST_WOODS = ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak'] as const;
/** Every wood with trees and saplings of its own. */
export const WOOD_KINDS: readonly WoodKind[] = [...FIRST_WOODS, ...NEW_TREES];
/**
 * Saplings (vanilla stage 0 and 1): with light, a random tick advances the
 * stage, then grows the tree. Stage 1 looks and drops the same.
 */
export const SAPLINGS = {} as Record<WoodKind, [number, number]>;
/** Wood kind index + 1 of a sapling id (0 = not a sapling), and its stage. */
export const SAPLING_KIND = new Uint8Array(ROOM);
for (const kind of FIRST_WOODS) {
  const name = `blockbound:${kind}_sapling`;
  const common = {
    renderType: 'cross' as const, solid: false, opaque: false, hardness: 0, supportedBy: SOIL,
    displayName: `${kind === 'dark_oak' ? 'Dark Oak' : kind[0].toUpperCase() + kind.slice(1)} Sapling`,
    selectionBox: [0.1, 0, 0.1, 0.9, 0.8, 0.9] as Box6, textures: { all: `${kind}_sapling` }, item: name, drops: name,
  };
  const s0 = register({ ...common, name }).id;
  const s1 = register({ ...common, name: `${name}_stage1`, creative: false }).id;
  SAPLINGS[kind] = [s0, s1];
  SAPLING_KIND[s0] = SAPLING_KIND[s1] = WOOD_KINDS.indexOf(kind) + 1;
}
/**
 * Leaves a player placed (vanilla persistent=true): they never decay. They
 * look, burn and drop like the natural leaves they were placed as.
 */
export const PERSISTENT_LEAVES = {} as Record<WoodKind, number>;
export const NATURAL_LEAVES = {
  oak: OAK_LEAVES, birch: BIRCH_LEAVES, spruce: SPRUCE_LEAVES, jungle: JUNGLE_LEAVES, acacia: ACACIA_LEAVES, dark_oak: DARK_OAK_LEAVES,
} as Record<WoodKind, number>;
/** Logs of every kind (vanilla tag minecraft:logs, as far as this game has them). */
export const IS_LOG = new Uint8Array(ROOM);
/** Natural (decaying) leaves of every kind, and their wood kind index + 1. */
export const LEAF_KIND = new Uint8Array(ROOM);
/** Natural or placed leaves: wood kind index + 1 (0 = not leaves). */
export const ANY_LEAF_KIND = new Uint8Array(ROOM);
/** The kinds of leaves by that number; those after the woods came later. */
export const LEAF_NAMES: string[] = [...FIRST_WOODS];
/** Leaves that grew, to those a player puts down. */
export const PLACED_LEAVES = new Map<number, number>();
for (const kind of FIRST_WOODS) {
  const base = BLOCKS[NATURAL_LEAVES[kind]];
  PERSISTENT_LEAVES[kind] = register({
    ...LEAVES, name: `blockbound:persistent_${kind}_leaves`, displayName: base.displayName, tint: base.tint,
    textures: { all: base.textures.top }, item: base.name, creative: false,
  }).id;
  PLACED_LEAVES.set(NATURAL_LEAVES[kind], PERSISTENT_LEAVES[kind]);
  LEAF_KIND[NATURAL_LEAVES[kind]] = WOOD_KINDS.indexOf(kind) + 1;
  ANY_LEAF_KIND[NATURAL_LEAVES[kind]] = ANY_LEAF_KIND[PERSISTENT_LEAVES[kind]] = WOOD_KINDS.indexOf(kind) + 1;
  IS_LOG[blockByName(`blockbound:${kind}_log`)!.id] = 1;
}

/**
 * Logs lying along X or Z (vanilla RotatedPillarBlock axis): the rings on the
 * ends, the bark turned so its grain runs along the log. They drop and pick
 * as the ordinary log. LOG_AXES maps any log to its [y, x, z] variants.
 */
export const LOG_AXES = new Map<number, [number, number, number]>();
for (const kind of FIRST_WOODS) {
  const base = blockByName(`blockbound:${kind}_log`)!;
  const ring = base.textures.top, bark = base.textures.north;
  // Bits: east 1, west 2, top 4, bottom 8, south 16, north 32.
  const x = register({
    name: `blockbound:${kind}_log_x`, displayName: base.displayName, hardness: 2, tool: 'axe', drops: base.name, item: base.name, creative: false,
    textures: { east: ring, west: ring, top: bark, bottom: bark, north: bark, south: bark }, rotatedFaces: 4 | 8 | 16 | 32,
  }).id;
  const z = register({
    name: `blockbound:${kind}_log_z`, displayName: base.displayName, hardness: 2, tool: 'axe', drops: base.name, item: base.name, creative: false,
    textures: { north: ring, south: ring, top: bark, bottom: bark, east: bark, west: bark }, rotatedFaces: 1 | 2,
  }).id;
  IS_LOG[x] = IS_LOG[z] = 1;
  for (const id of [base.id, x, z]) LOG_AXES.set(id, [base.id, x, z]);
}

// --- Farming --------------------------------------------------------------------
/**
 * Farmland made with a hoe, by moisture 0-7 (7 = watered: the dark top).
 * 15/16 tall; it dries out without water within 4 blocks, and turns back
 * to dirt when dry and bare, trampled, or covered by a solid block.
 */
export const FARMLAND: number[] = [];
for (let m = 0; m <= 7; m++) {
  FARMLAND.push(register({
    name: m === 0 ? 'blockbound:farmland' : `blockbound:farmland_${m}`, displayName: 'Farmland', renderType: 'farmland',
    solid: true, opaque: false, ao: false, hardness: 0.6, tool: 'shovel', survive: 'farmland', drops: 'blockbound:dirt', item: 'blockbound:farmland',
    creative: m === 0, lightOpacity: 0, textures: { top: m === 7 ? 'farmland_moist' : 'farmland', side: 'dirt', bottom: 'dirt' },
    selectionBox: [0, 0, 0, 1, 15 / 16, 1], collisionBox: [0, 0, 0, 1, 15 / 16, 1],
  }).id);
}
/** Moisture of a farmland id (-1 = not farmland). */
export const FARMLAND_MOISTURE = new Int8Array(ROOM).fill(-1);
FARMLAND.forEach((id, m) => { FARMLAND_MOISTURE[id] = m; });
/** Wheat by age 0-7 (vanilla CropBlock): planted from seeds on farmland, ripe at 7. */
export const WHEAT: number[] = [];
for (let age = 0; age <= 7; age++) {
  WHEAT.push(register({
    name: `blockbound:wheat_${age}`, displayName: 'Wheat Crops', renderType: 'crop', solid: false, opaque: false, hardness: 0,
    survive: 'crop', drops: null, item: 'blockbound:wheat_seeds', creative: false, textures: { all: `wheat_stage${age}` },
    selectionBox: [0, 0, 0, 1, (age + 1) * 2 / 16, 1], collisionBox: null,
  }).id);
}
/**
 * The 16 dye colours in vanilla DyeColor order. Sheep, wool and dyes use
 * these names; the first six are the colours sheep are born with.
 */
export const DYE_COLOURS = [
  'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black',
] as const;
export type DyeColour = (typeof DYE_COLOURS)[number];
export const COLOUR_NAMES: Record<DyeColour, string> = {
  white: 'White', orange: 'Orange', magenta: 'Magenta', light_blue: 'Light Blue', yellow: 'Yellow', lime: 'Lime', pink: 'Pink', gray: 'Gray',
  light_gray: 'Light Gray', cyan: 'Cyan', purple: 'Purple', blue: 'Blue', brown: 'Brown', green: 'Green', red: 'Red', black: 'Black',
};
/** Sheep wool colours: any dye colour (sheep can be dyed). Synced as an index into this list. */
export const SHEEP_WOOL_COLOURS = DYE_COLOURS;
export type SheepColour = DyeColour;
// Wool: white came first (Stage 1); the natural sheep colours next (Stage 4), then the rest (Stage 5).
for (const c of ['black', 'gray', 'light_gray', 'brown', 'pink'] as const) {
  register({ name: `blockbound:${c}_wool`, displayName: `${COLOUR_NAMES[c]} Wool`, hardness: 0.8, tool: 'shears' });
}
/** Age of a wheat id (-1 = not wheat). */
export const WHEAT_AGE = new Int8Array(ROOM).fill(-1);
WHEAT.forEach((id, a) => { WHEAT_AGE[id] = a; });

// --- Stage 5: more wool colours, carrots and potatoes, doors ---------------------
for (const c of DYE_COLOURS) {
  if (!byName.has(`blockbound:${c}_wool`)) register({ name: `blockbound:${c}_wool`, displayName: `${COLOUR_NAMES[c]} Wool`, hardness: 0.8, tool: 'shears' });
}
/** Wool block id by colour. */
export const WOOL = {} as Record<DyeColour, number>;
for (const c of DYE_COLOURS) WOOL[c] = byName.get(`blockbound:${c}_wool`)!.id;

/**
 * Carrots and potatoes by age 0-7 (vanilla CarrotBlock / PotatoBlock): they
 * grow like wheat but show four stages (ages 0-1, 2-3, 4-5, 6-7) and are
 * planted from the crop itself.
 */
export const CARROTS: number[] = [];
export const POTATOES: number[] = [];
const ROOT_HEIGHTS = [2, 3, 4, 5, 6, 7, 8, 9];
for (const [list, kind, display] of [[CARROTS, 'carrots', 'Carrots'], [POTATOES, 'potatoes', 'Potatoes']] as const) {
  for (let age = 0; age <= 7; age++) {
    list.push(register({
      name: `blockbound:${kind}_${age}`, displayName: display, renderType: 'crop', solid: false, opaque: false, hardness: 0,
      survive: 'crop', drops: null, item: kind === 'carrots' ? 'blockbound:carrot' : 'blockbound:potato', creative: false,
      textures: { all: `${kind}_stage${age >> 1}` }, selectionBox: [0, 0, 0, 1, ROOT_HEIGHTS[age] / 16, 1], collisionBox: null,
    }).id);
  }
}
/** Crops: kind (1 wheat, 2 carrots, 3 potatoes, 4 beetroots, 5 torchflowers, 6 pitcher plants; 0 = not a crop) and age of every crop block. */
export const CROP_KIND = new Uint8Array(ROOM);
export const CROP_AGE = new Int8Array(ROOM).fill(-1);
/** Crop block ids by kind, by age: the last one is what they come to. */
export const CROPS: Record<number, number[]> = { 1: WHEAT, 2: CARROTS, 3: POTATOES };
for (const [kind, list] of Object.entries(CROPS)) list.forEach((id, age) => { CROP_KIND[id] = Number(kind); CROP_AGE[id] = age; });

/**
 * Wooden doors (vanilla DoorBlock), one block per state: the lower and
 * upper half, the facing (the side the door sits against when closed is the
 * opposite one), the hinge side and open or closed. Both halves drop one
 * door. Players open and close them; on Hard, zombies break them.
 */
export type DoorKind = WoodKind | NetherWood | 'bamboo' | 'iron';
/** `powered`: a signal reaches it (vanilla POWERED). It keeps a hand from being overruled: only a signal that comes or goes moves the door. */
export interface DoorState { kind: DoorKind; half: 'lower' | 'upper'; facing: 'north' | 'south' | 'east' | 'west'; hinge: 'left' | 'right'; open: boolean; powered?: boolean }
export const DOOR_STATE: (DoorState | undefined)[] = [];
const doorIds = new Map<string, number>();
const doorKey = (s: DoorState) => `${s.kind}|${s.half}|${s.facing}|${s.hinge}|${s.open ? 1 : 0}${s.powered ? 'P' : ''}`;
/**
 * The thin box a door fills (vanilla DoorBlock shapes): 3/16 thick, against
 * the side it faces away from when closed; open, it swings to the hinge side.
 */
export function doorBox(facing: DoorState['facing'], hinge: DoorState['hinge'], open: boolean): Box6 {
  const t = 3 / 16;
  // The direction the door's thin box sits against (vanilla: facing when closed, rotated by the hinge when open).
  let side: 'north' | 'south' | 'east' | 'west' = facing;
  if (open) {
    const cw = { north: 'east', east: 'south', south: 'west', west: 'north' } as const;
    const ccw = { north: 'west', west: 'south', south: 'east', east: 'north' } as const;
    side = hinge === 'right' ? ccw[facing] : cw[facing];
  }
  switch (side) {
    case 'north': return [0, 0, 1 - t, 1, 1, 1];
    case 'south': return [0, 0, 0, 1, 1, t];
    case 'west': return [1 - t, 0, 0, 1, 1, 1];
    default: return [0, 0, 0, t, 1, 1];
  }
}
function registerDoor(kind: DoorKind, display: string, tile: string = kind): void {
  for (const half of ['lower', 'upper'] as const) for (const facing of ['north', 'south', 'east', 'west'] as const)
    for (const hinge of ['left', 'right'] as const) for (const open of [false, true]) {
      const st: DoorState = { kind, half, facing, hinge, open };
      const box = doorBox(facing, hinge, open);
      const first = half === 'lower' && facing === 'north' && hinge === 'left' && !open;
      const id = register({
        name: first ? `blockbound:${kind}_door` : `blockbound:${kind}_door_${half}_${facing}_${hinge}${open ? '_open' : ''}`,
        displayName: display, renderType: 'door', solid: true, opaque: false, ao: false, ...(kind === 'iron' ? { hardness: 5, tool: 'pickaxe', requiresTool: true } as const : kind.endsWith('copper') ? { hardness: 3, tool: 'pickaxe', requiresTool: true, harvestLevel: 1 } as const : { hardness: 3, tool: 'axe' } as const),
        survive: 'door', facing, drops: half === 'lower' ? `blockbound:${kind}_door` : null, item: `blockbound:${kind}_door`,
        creative: first, lightOpacity: 0, igniteOdds: 0, burnOdds: 0,
        textures: { all: `${tile}_door_${half === 'lower' ? 'bottom' : 'top'}` }, selectionBox: box, collisionBox: box,
      }).id;
      DOOR_STATE[id] = st;
      doorIds.set(doorKey(st), id);
    }
}
for (const kind of FIRST_WOODS) registerDoor(kind, `${kind === 'dark_oak' ? 'Dark Oak' : kind[0].toUpperCase() + kind.slice(1)} Door`);
/** The door block for a state. */
export function doorBlock(s: DoorState): number {
  return doorIds.get(doorKey(s))!;
}

/**
 * Hay bales (vanilla HayBlock): placed along the clicked face like logs, soft
 * to land on (a fifth of the fall damage).
 */
{
  const common = { displayName: 'Hay Bale', hardness: 0.5, tool: 'hoe' as const, drops: 'blockbound:hay_block', item: 'blockbound:hay_block' };
  const end = 'hay_block_top', side = 'hay_block_side';
  const y = register({ ...common, name: 'blockbound:hay_block', textures: { side, top: end, bottom: end } }).id;
  const x = register({ ...common, name: 'blockbound:hay_block_x', creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 }).id;
  const z = register({ ...common, name: 'blockbound:hay_block_z', creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 }).id;
  for (const id of [y, x, z]) LOG_AXES.set(id, [y, x, z]);
}
export const HAY_BLOCK = blockByName('blockbound:hay_block')!.id;
export const isHay = (id: number): boolean => LOG_AXES.get(id)?.[0] === HAY_BLOCK;

/**
 * Chests (vanilla ChestBlock) by facing and half: a single chest, or the left
 * or right half of a double one. The left half's partner is clockwise of the
 * way it faces. The south-facing single chest is the item form.
 */
export type ChestType = 'single' | 'left' | 'right';
export type Horizontal = 'north' | 'south' | 'east' | 'west';
/** `trapped`: gives a signal while someone looks inside. `base`: its name; `age`: how old the copper of a copper chest is. */
export interface ChestState { facing: Horizontal; type: ChestType; base: string; trapped?: boolean; age?: number }
/** May these two make a double chest (vanilla chestCanConnectTo)? Plain ones, trapped ones and copper ones each among themselves. */
export const chestsMatch = (a: ChestState, b: ChestState): boolean => a.base === b.base || (a.age !== undefined && b.age !== undefined);
export const CHEST_STATE: (ChestState | undefined)[] = [];
export const CLOCKWISE: Record<Horizontal, Horizontal> = { north: 'east', east: 'south', south: 'west', west: 'north' };
export const COUNTER_CLOCKWISE: Record<Horizontal, Horizontal> = { north: 'west', west: 'south', south: 'east', east: 'north' };
const chestIds = new Map<string, number>();
function chestBox(facing: Horizontal, type: ChestType): Box6 {
  const a = 1 / 16, e = 15 / 16, box: Box6 = [a, 0, a, e, 14 / 16, e];
  // A half reaches the edge of its cell on its partner's side.
  if (type !== 'single') {
    const side = (type === 'left' ? CLOCKWISE : COUNTER_CLOCKWISE)[facing];
    if (side === 'east') box[3] = 1; else if (side === 'west') box[0] = 0; else if (side === 'south') box[5] = 1; else box[2] = 0;
  }
  return box;
}
function registerChests(trapped: boolean): void {
  const base = trapped ? 'trapped_chest' : 'chest';
  for (const type of ['single', 'left', 'right'] as const) for (const facing of FACINGS) {
    const first = type === 'single' && facing === 'south';
    const box = chestBox(facing, type);
    const id = register({
      name: first ? `blockbound:${base}` : `blockbound:${base}_${type}_${facing}`, displayName: trapped ? 'Trapped Chest' : 'Chest', renderType: 'chest', solid: true, opaque: false, ao: false,
      hardness: 2.5, tool: 'axe', menu: 'chest', facing, creative: first, drops: `blockbound:${base}`, item: `blockbound:${base}`, lightOpacity: 0,
      textures: { all: 'chest_side', top: 'chest_top', bottom: 'chest_top' }, selectionBox: box, collisionBox: box,
    }).id;
    CHEST_STATE[id] = trapped ? { facing, type, base, trapped } : { facing, type, base };
    chestIds.set(`${type}|${facing}|${base}`, id);
  }
}
registerChests(false);
/** The chest block for a facing and half; `base`: which chest. */
export function chestBlock(facing: Horizontal, type: ChestType, base = 'chest'): number {
  return chestIds.get(`${type}|${facing}|${base}`)!;
}
/** The step from one half of a double chest to the other, or null for a single chest. */
export function chestPartnerStep(s: ChestState): [number, number] | null {
  if (s.type === 'single') return null;
  return FACING_STEP[(s.type === 'left' ? CLOCKWISE : COUNTER_CLOCKWISE)[s.facing]];
}

/** Where the chest at a place has its things: itself, and the other half when it has one; the right half, whose rows come first, first. */
export function chestCells(w: { getBlock(x: number, y: number, z: number): number }, x: number, y: number, z: number): [number, number][] {
  const st = CHEST_STATE[w.getBlock(x, y, z)]!, step = chestPartnerStep(st), cells: [number, number][] = [[x, z]];
  if (!step) return cells;
  const other = CHEST_STATE[w.getBlock(x + step[0], y, z + step[1])];
  if (other && chestsMatch(other, st) && other.facing === st.facing && other.type !== 'single' && other.type !== st.type) cells.push([x + step[0], z + step[1]]);
  if (st.type === 'left') cells.reverse();
  return cells;
}

/**
 * Sweet berry bushes by age 0-3 (vanilla SweetBerryBushBlock): planted from
 * berries on dirt-like soil or farmland, grown by random ticks and bone meal,
 * picked by hand from age 2. Walking through one slows any animal but a fox
 * (or a bee), and a grown one scratches whoever moves in it.
 */
export const SWEET_BERRY_BUSH: number[] = [];
for (let age = 0; age <= 3; age++) {
  SWEET_BERRY_BUSH.push(register({
    name: `blockbound:sweet_berry_bush_${age}`, displayName: 'Sweet Berry Bush', renderType: 'cross', solid: false, opaque: false, hardness: 0,
    supportedBy: [...SOIL, 'blockbound:farmland', ...[1, 2, 3, 4, 5, 6, 7].map((m) => `blockbound:farmland_${m}`)], drops: null, item: 'blockbound:sweet_berries', creative: false,
    textures: { all: `sweet_berry_bush_stage${age}` },
    // vanilla SAPLING_SHAPE (3..13, 0..8) while young, MID_GROWTH_SHAPE (1..15, 0..16) after.
    selectionBox: age === 0 ? [3 / 16, 0, 3 / 16, 13 / 16, 0.5, 13 / 16] : [1 / 16, 0, 1 / 16, 15 / 16, 1, 15 / 16], collisionBox: null,
  }).id);
}
/** Age of a sweet berry bush id (-1 = not a bush). */
export const BERRY_AGE = new Int8Array(ROOM).fill(-1);
SWEET_BERRY_BUSH.forEach((id, a) => { BERRY_AGE[id] = a; });

// Flammability (vanilla FireBlock.bootStrap: encouragement, flammability).
{
  const set = (pattern: RegExp, ignite: number, burn: number) => {
    for (const b of BLOCKS) if (pattern.test(b.name)) { b.igniteOdds = ignite; b.burnOdds = burn; }
  };
  set(/_planks$/, 5, 20);
  set(/_fence$/, 5, 20);
  set(/_log(_x|_z)?$/, 5, 5);
  set(/_leaves$/, 30, 60);
  set(/_wool(_slab|_stairs)?(_|$)/, 30, 60);
  set(/_carpet$/, 60, 20);
  set(/:vine_/, 15, 100);
  set(/:(short_grass|fern|dead_bush|tall_grass|tall_grass_upper|large_fern|large_fern_upper)$/, 60, 100);
  set(/:(dandelion|poppy|blue_orchid|allium|azure_bluet|red_tulip|orange_tulip|white_tulip|pink_tulip|oxeye_daisy|cornflower|lily_of_the_valley)$/, 60, 100);
  set(/:(lilac|rose_bush|peony)(_upper)?$/, 60, 100);
  set(/:sweet_berry_bush_\d$/, 60, 100);
  set(/:hay_block(_x|_z)?$/, 60, 20);
}

/**
 * Bamboo (vanilla BambooStalkBlock): thin (age 0) or thick (1) stalks with no,
 * small or large leaves; `done` marks a top that will not grow any more
 * (vanilla STAGE 1). A shoot planted on the ground is its own block. All of
 * them are the one bamboo item.
 */
export type BambooLeaves = 'none' | 'small' | 'large';
export interface BambooState { thick: boolean; leaves: BambooLeaves; done: boolean }
const BAMBOO_GROUND = ['grass_block', 'dirt', 'coarse_dirt', 'podzol', 'sand', 'red_sand', 'gravel'].map((n) => `blockbound:${n}`);
const BAMBOO_STATES: BambooState[] = [];
for (const thick of [false, true]) for (const leaves of ['none', 'small', 'large'] as const) for (const done of [false, true]) BAMBOO_STATES.push({ thick, leaves, done });
const bambooName = (s: BambooState) => `blockbound:bamboo${s.thick || s.leaves !== 'none' || s.done ? `_${s.thick ? 'thick' : 'thin'}_${s.leaves}${s.done ? '_done' : ''}` : ''}`;
const BAMBOO_IDS = BAMBOO_STATES.map((s) => {
  // vanilla: the outline is 6 pixels wide, 10 with large leaves; what stops you is the stalk alone, 3 pixels wide.
  const e = s.leaves === 'large' ? 3 / 16 : 5 / 16;
  return register({
    name: bambooName(s), displayName: 'Bamboo', renderType: 'bamboo', solid: true, opaque: false, ao: false, hardness: 1, tool: 'axe',
    survive: 'bamboo', supportedBy: BAMBOO_GROUND, drops: 'blockbound:bamboo', item: 'blockbound:bamboo', creative: false,
    igniteOdds: 60, burnOdds: 60, textures: { all: 'bamboo_stalk', top: 'bamboo_stalk_top' },
    selectionBox: [e, 0, e, 1 - e, 1, 1 - e], collisionBox: [6.5 / 16, 0, 6.5 / 16, 9.5 / 16, 1, 9.5 / 16],
  }).id;
});
export const BAMBOO_SAPLING = register({
  name: 'blockbound:bamboo_sapling', displayName: 'Bamboo Shoot', renderType: 'cross', solid: false, opaque: false, ao: false, hardness: 1, tool: 'axe',
  survive: 'bamboo', supportedBy: BAMBOO_GROUND, drops: 'blockbound:bamboo', item: 'blockbound:bamboo', creative: false,
  selectionBox: [0.25, 0, 0.25, 0.75, 0.75, 0.75],
}).id;
BLOCKS[BAMBOO_IDS[0]].creative = true;
/** The stalk with this state. */
export function bamboo(thick: boolean, leaves: BambooLeaves = 'none', done = false): number {
  return BAMBOO_IDS[(thick ? 6 : 0) + (leaves === 'none' ? 0 : leaves === 'small' ? 2 : 4) + (done ? 1 : 0)];
}
/** State of a bamboo stalk by block id, or undefined for anything else. */
export const BAMBOO_STATE: (BambooState | undefined)[] = [];
BAMBOO_IDS.forEach((id, i) => { BAMBOO_STATE[id] = BAMBOO_STATES[i]; });
/**
 * Bamboo stands up to a fifth of a block off the middle of its cell, the same
 * all the way up (vanilla OffsetType.XZ). Drawing, collision and aiming use it.
 */
const BAMBOO_SHIFT = new Float32Array(512);
for (let i = 0; i < 256; i++) {
  let h = Math.imul(i + 1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  BAMBOO_SHIFT[i * 2] = ((h & 15) / 15 - 0.5) * 0.4;
  BAMBOO_SHIFT[i * 2 + 1] = (((h >>> 8) & 15) / 15 - 0.5) * 0.4;
}
export const bambooShiftX = (x: number, z: number): number => BAMBOO_SHIFT[((z & 15) * 16 + (x & 15)) * 2];
export const bambooShiftZ = (x: number, z: number): number => BAMBOO_SHIFT[((z & 15) * 16 + (x & 15)) * 2 + 1];

/** Frogspawn (vanilla FrogspawnBlock): a raft of eggs on still water that hatches into tadpoles; breaking it leaves nothing. */
export const FROGSPAWN = register({
  name: 'blockbound:frogspawn', displayName: 'Frogspawn', renderType: 'flat', opaque: false, solid: false, hardness: 0, survive: 'frogspawn', drops: null,
  ao: false, selectionBox: [0, 0, 0, 1, 0.09375, 1],
}).id;

// --- Stage 5 I: carpets, for floors and for llamas -------------------------------
for (const c of DYE_COLOURS) {
  register({
    name: `blockbound:${c}_carpet`, displayName: `${COLOUR_NAMES[c]} Carpet`, renderType: 'carpet', solid: true, opaque: false, ao: false, hardness: 0.1, survive: 'carpet',
    textures: { all: `${c}_wool` }, selectionBox: [0, 0, 0, 1, 1 / 16, 1], collisionBox: [0, 0, 0, 1, 1 / 16, 1],
  });
}

/** Wooden fences: a post, with rails to every fence and solid face beside it (see fenceJoins). One and a half blocks high to a body. */
function registerFence(name: string, displayName: string, tile: string, over: Partial<BlockInit> = {}): number {
  return register({
    name: `blockbound:${name}`, displayName, renderType: 'fence', solid: true, opaque: false, ao: false,
    hardness: 2, tool: 'axe', textures: { all: tile }, selectionBox: [6 / 16, 0, 6 / 16, 10 / 16, 1, 10 / 16], collisionBox: [6 / 16, 0, 6 / 16, 10 / 16, 1.5, 10 / 16], ...over,
  }).id;
}
for (const kind of FIRST_WOODS) registerFence(`${kind}_fence`, `${kind === 'dark_oak' ? 'Dark Oak' : kind[0].toUpperCase() + kind.slice(1)} Fence`, `${kind}_planks`);

// --- Stage 5 J: seagrass and turtle eggs -----------------------------------------
/** Seagrass stands in a water source of its own (vanilla SeagrassBlock, TallSeagrassBlock): the cell is water with a plant in it. */
const SEAGRASS_BASE = {
  renderType: 'seagrass' as const, solid: false, opaque: false, ao: false, selectable: true, replaceable: true, hardness: 0, drops: null, lightOpacity: 1,
  survive: 'seagrass' as const, fluid: { kind: 'water' as const, level: 0 },
};
export const SEAGRASS = register({
  ...SEAGRASS_BASE, name: 'blockbound:seagrass', displayName: 'Seagrass', textures: { all: 'seagrass_0' }, selectionBox: [2 / 16, 0, 2 / 16, 14 / 16, 12 / 16, 14 / 16],
}).id;
export const TALL_SEAGRASS = register({
  ...SEAGRASS_BASE, name: 'blockbound:tall_seagrass', displayName: 'Tall Seagrass', textures: { all: 'tall_seagrass_bottom_0' }, item: 'blockbound:seagrass', creative: false,
  partner: 'blockbound:tall_seagrass_upper', selectionBox: [2 / 16, 0, 2 / 16, 14 / 16, 1, 14 / 16],
}).id;
export const TALL_SEAGRASS_UPPER = register({
  ...SEAGRASS_BASE, name: 'blockbound:tall_seagrass_upper', displayName: 'Tall Seagrass', textures: { all: 'tall_seagrass_top_0' }, item: 'blockbound:seagrass', creative: false,
  partner: 'blockbound:tall_seagrass', selectionBox: [2 / 16, 0, 2 / 16, 14 / 16, 15 / 16, 14 / 16],
}).id;
/** What is left of a cell when its block goes: the water a plant stood in, else air. */
/** Blocks that may stand in water: from dry to wet, and back (vanilla waterlogged). */
export const WET_OF = new Map<number, number>(), DRY_OF = new Map<number, number>();
const KELP = new Set<number>();
export const remnant = (id: number): number => (DRY_OF.has(id) || KELP.has(id) || id === SEAGRASS || id === TALL_SEAGRASS || id === TALL_SEAGRASS_UPPER || GHAST_STATE[id]?.wet || id === BUBBLES_UP || id === BUBBLES_DOWN ? WATER : AIR);

/** Turtle eggs (vanilla TurtleEggBlock): one to four to a block, cracking twice before they hatch. */
export const TURTLE_EGGS: number[][] = [];
/** Eggs (1-4) and cracks (0-2) of a turtle egg block. */
export const EGG_STATE: ({ eggs: number; hatch: number } | undefined)[] = [];
for (let eggs = 1; eggs <= 4; eggs++) {
  TURTLE_EGGS[eggs] = [];
  const box: Box6 = eggs === 1 ? [3 / 16, 0, 3 / 16, 12 / 16, 7 / 16, 12 / 16] : [1 / 16, 0, 1 / 16, 15 / 16, 7 / 16, 15 / 16];
  for (let hatch = 0; hatch < 3; hatch++) {
    const first = eggs === 1 && hatch === 0;
    const id = register({
      name: first ? 'blockbound:turtle_egg' : `blockbound:turtle_egg_${eggs}_${hatch}`, displayName: 'Turtle Egg', renderType: 'turtle_egg', solid: true, opaque: false, ao: false,
      hardness: 0.5, drops: null, item: 'blockbound:turtle_egg', creative: first, textures: { all: ['turtle_egg', 'turtle_egg_slightly_cracked', 'turtle_egg_very_cracked'][hatch] },
      selectionBox: box, collisionBox: box,
    }).id;
    TURTLE_EGGS[eggs][hatch] = id;
    EGG_STATE[id] = { eggs, hatch };
  }
}
export const TURTLE_EGG = TURTLE_EGGS[1][0];

/**
 * Bee nests and beehives (vanilla BeehiveBlock): the hole faces `facing`, and
 * honey builds up from 0 to 5, when it shows and can be taken.
 */
export const MAX_HONEY = 5;
export type HiveKind = 'bee_nest' | 'beehive';
export interface HiveState { kind: HiveKind; facing: Horizontal; honey: number }
export const HIVE_STATE: (HiveState | undefined)[] = [];
const HIVE_IDS = new Map<string, number>();
for (const kind of ['bee_nest', 'beehive'] as const) for (const facing of ['south', 'west', 'north', 'east'] as const) for (let honey = 0; honey <= MAX_HONEY; honey++) {
  const first = facing === 'south' && honey === 0, nest = kind === 'bee_nest';
  const id = register({
    name: first ? `blockbound:${kind}` : `blockbound:${kind}_${facing}_${honey}`, displayName: nest ? 'Bee Nest' : 'Beehive',
    hardness: nest ? 0.3 : 0.6, tool: 'axe', facing, creative: first, item: `blockbound:${kind}`,
    // A nest falls to pieces; only silk touch would keep it whole.
    drops: nest ? null : 'blockbound:beehive', igniteOdds: nest ? 30 : 5, burnOdds: 20,
    textures: { side: `${kind}_side`, top: nest ? 'bee_nest_top' : 'beehive_end', bottom: nest ? 'bee_nest_bottom' : 'beehive_end', [facing]: `${kind}_front${honey === MAX_HONEY ? '_honey' : ''}` },
  }).id;
  HIVE_STATE[id] = { kind, facing, honey };
  HIVE_IDS.set(`${kind}:${facing}:${honey}`, id);
}
export const hiveBlock = (s: HiveState): number => HIVE_IDS.get(`${s.kind}:${s.facing}:${s.honey}`)!;
export const BEE_NEST = hiveBlock({ kind: 'bee_nest', facing: 'south', honey: 0 });
export const BEEHIVE = hiveBlock({ kind: 'beehive', facing: 'south', honey: 0 });
export const HONEYCOMB_BLOCK = register({ name: 'blockbound:honeycomb_block', displayName: 'Honeycomb Block', hardness: 0.6 }).id;

/** Small flowers (vanilla #small_flowers), and all the flowers bees feed at and are fed (vanilla #flowers). */
export const SMALL_FLOWERS = [DANDELION, POPPY, BLUE_ORCHID, ALLIUM, AZURE_BLUET, RED_TULIP, ORANGE_TULIP, WHITE_TULIP, PINK_TULIP, OXEYE_DAISY, CORNFLOWER, LILY_OF_THE_VALLEY];
export const IS_FLOWER = new Uint8Array(ROOM);
for (const id of [...SMALL_FLOWERS, LILAC, LILAC_UPPER, ROSE_BUSH, ROSE_BUSH_UPPER, PEONY, PEONY_UPPER]) IS_FLOWER[id] = 1;

/**
 * Infested blocks (vanilla InfestedBlock): stone that looks like any other
 * but breaks in half the time, drops nothing and lets out a silverfish.
 */
export const INFESTED_HOST: Record<number, number> = {};
export const HOST_INFESTED: Record<number, number> = {};
for (const [host, name] of [[STONE, 'stone'], [COBBLESTONE, 'cobblestone'], [STONE_BRICKS, 'stone_bricks']] as const) {
  const h = BLOCKS[host];
  const id = register({ name: `blockbound:infested_${name}`, displayName: `Infested ${h.displayName}`, hardness: h.hardness / 2, tool: 'pickaxe', drops: null, textures: { all: name } }).id;
  INFESTED_HOST[id] = host;
  HOST_INFESTED[host] = id;
}
export const INFESTED_STONE = HOST_INFESTED[STONE];

// --- Stage 5 L: villagers' work blocks ---------------------------------------------

/**
 * Shapes made of boxes (render type 'boxes'), in pixels from the cell's
 * corner. Each face shows the part of its tile it covers; null leaves a face
 * out. Order of the tiles: east, west, top, bottom, south, north.
 */
export interface ModelBox { box: Box6; tiles: (string | null)[]; water?: boolean; /** Where in the cell its texture is drawn for, when it is not where the box is. */ uv?: Box6 }
export const BLOCK_BOXES: (ModelBox[] | undefined)[] = [];
export type SideFacing = (typeof FACINGS)[number];
const named = (base: string, facing: string, first: string) => `blockbound:${base}${facing === first ? '' : `_${facing}`}`;
const six = (all: string): string[] => [all, all, all, all, all, all];

/** Turning blocks: the variant of a block that faces a way (`up` for barrels too). */
export const FACING_OF: (Record<string, number> | undefined)[] = [];
function turning(ids: Record<string, number>): Record<string, number> {
  for (const id of Object.values(ids)) FACING_OF[id] = ids;
  return ids;
}

const FURNACE_KIND = new Map<number, FurnaceKind>();
for (const [kind, displayName] of [['smoker', 'Smoker'], ['blast_furnace', 'Blast Furnace']] as const) for (const lit of [false, true]) {
  const ids: Record<string, number> = {};
  for (const facing of FACINGS) {
    const side = `${kind}_side`;
    ids[facing] = register({
      name: furnaceName(facing, lit, kind), displayName, hardness: 3.5, tool: 'pickaxe', requiresTool: true, menu: 'furnace',
      drops: `blockbound:${kind}`, item: `blockbound:${kind}`, creative: !lit && facing === 'south', facing, lightEmission: lit ? 13 : 0, litTwin: furnaceName(facing, !lit, kind),
      textures: { top: `${kind}_top`, bottom: kind === 'smoker' ? 'smoker_bottom' : 'blast_furnace_top', north: side, south: side, east: side, west: side, [facing]: `${kind}_front${lit ? '_on' : ''}` },
    }).id;
    FURNACE_KIND.set(ids[facing], kind);
  }
  turning(ids);
}
export const furnaceKind = (id: number): FurnaceKind => FURNACE_KIND.get(id) ?? 'furnace';
export const SMOKER = blockIdByName('blockbound:smoker'), BLAST_FURNACE = blockIdByName('blockbound:blast_furnace');

/** Barrels (vanilla BarrelBlock) hold what a chest does, and lie or stand the way they are put down. */
export const IS_BARREL = new Uint8Array(ROOM);
{
  const ids: Record<string, number> = {};
  // East and west, top and bottom, south and north, each with the bits that turn the staves along the barrel.
  for (const [facing, end, turn] of [['up', 'bottom', 0], ['south', 'north', 3], ['north', 'south', 3], ['east', 'west', 60], ['west', 'east', 60]] as const) {
    ids[facing] = register({
      name: named('barrel', facing, 'up'), displayName: 'Barrel', hardness: 2.5, tool: 'axe', menu: 'barrel', drops: 'blockbound:barrel', item: 'blockbound:barrel', creative: facing === 'up',
      facing: facing === 'up' ? null : facing, igniteOdds: 5, burnOdds: 5, rotatedFaces: turn,
      textures: { all: 'barrel_side', [facing === 'up' ? 'top' : facing]: 'barrel_top', [end]: 'barrel_bottom' },
    }).id;
    IS_BARREL[ids[facing]] = 1;
  }
  turning(ids);
}
export const BARREL = blockIdByName('blockbound:barrel');

export const LOOM = register({
  name: 'blockbound:loom', displayName: 'Loom', menu: 'loom', hardness: 2.5, tool: 'axe', facing: 'south', igniteOdds: 5, burnOdds: 5,
  textures: { top: 'loom_top', bottom: 'loom_bottom', side: 'loom_side', south: 'loom_front' },
}).id;
turning({ south: LOOM, ...Object.fromEntries(FACINGS.slice(1).map((facing) => [facing, register({
  name: `blockbound:loom_${facing}`, displayName: 'Loom', menu: 'loom', hardness: 2.5, tool: 'axe', facing, igniteOdds: 5, burnOdds: 5, creative: false, item: 'blockbound:loom', drops: 'blockbound:loom',
  textures: { top: 'loom_top', bottom: 'loom_bottom', side: 'loom_side', [facing]: 'loom_front' },
}).id])) });
export const FLETCHING_TABLE = register({
  name: 'blockbound:fletching_table', displayName: 'Fletching Table', hardness: 2.5, tool: 'axe', igniteOdds: 5, burnOdds: 5,
  textures: { top: 'fletching_table_top', bottom: 'birch_planks', side: 'fletching_table_side', north: 'fletching_table_front', south: 'fletching_table_front' },
}).id;
export const SMITHING_TABLE = register({
  name: 'blockbound:smithing_table', displayName: 'Smithing Table', menu: 'smithing', hardness: 2.5, tool: 'axe', igniteOdds: 5, burnOdds: 5,
  textures: { top: 'smithing_table_top', bottom: 'smithing_table_bottom', side: 'smithing_table_side', north: 'smithing_table_front', south: 'smithing_table_front' },
}).id;

/** A block made of boxes: registers it and keeps its shape. Its `textures` are what breaking it throws up. */
function boxed(init: BlockInit, boxes: ModelBox[]): number {
  const id = register({ renderType: 'boxes', solid: true, opaque: false, ao: false, ...init }).id;
  BLOCK_BOXES[id] = boxes;
  return id;
}

/** An open tub: a floor and four walls two pixels thick, from `y0` up. */
function tub(y0: number, side: string, top: string, bottom: string, inner: string, floor: string): ModelBox[] {
  return [
    { box: [0, y0, 0, 2, 16, 16], tiles: [inner, side, top, bottom, side, side] },
    { box: [14, y0, 0, 16, 16, 16], tiles: [side, inner, top, bottom, side, side] },
    { box: [2, y0, 0, 14, 16, 2], tiles: [null, null, top, bottom, inner, side] },
    { box: [2, y0, 14, 14, 16, 16], tiles: [null, null, top, bottom, side, inner] },
    { box: [2, y0, 2, 14, y0 + (y0 ? 1 : 2), 14], tiles: [null, null, floor, bottom, null, null] },
  ];
}

/** Composters (vanilla ComposterBlock) by how full they are: 7 is full, 8 has bone meal ready. */
export const COMPOSTERS: number[] = [];
export const COMPOST_LEVEL = new Int8Array(ROOM).fill(-1);
for (let level = 0; level <= 8; level++) {
  const boxes = tub(0, 'composter_side', 'composter_top', 'composter_bottom', 'composter_side', 'composter_bottom');
  if (level > 0) boxes.push({ box: [2, 2, 2, 14, Math.min(15, 1 + level * 2), 14], tiles: [null, null, level === 8 ? 'composter_ready' : 'composter_compost', null, null, null] });
  COMPOSTERS[level] = boxed({
    name: level ? `blockbound:composter_${level}` : 'blockbound:composter', displayName: 'Composter', hardness: 0.6, tool: 'axe', igniteOdds: 5, burnOdds: 20,
    creative: level === 0, item: 'blockbound:composter', drops: 'blockbound:composter', textures: { side: 'composter_side', top: 'composter_top', bottom: 'composter_bottom' },
  }, boxes);
  COMPOST_LEVEL[COMPOSTERS[level]] = level;
}
export const COMPOSTER = COMPOSTERS[0];

/** Cauldrons (vanilla CauldronBlock, LayeredCauldronBlock) by how much water is in them, 0 to 3. */
export const CAULDRONS: number[] = [];
export const CAULDRON_LEVEL = new Int8Array(ROOM).fill(-1);
/** One with something in it. */
export const IS_CAULDRON = new Uint8Array(ROOM);
for (let level = 0; level <= 3; level++) {
  const leg = 'cauldron_side', boxes = tub(3, 'cauldron_side', 'cauldron_top', 'cauldron_inner', 'cauldron_inner', 'cauldron_inner');
  for (const [x, z] of [[0, 0], [12, 0], [0, 12], [12, 12]]) {
    const cx = x ? 14 : 0, cz = z ? 14 : 0;
    boxes.push({ box: [x, 0, cz, x + 4, 3, cz + 2], tiles: [leg, leg, null, leg, leg, leg] }, { box: [cx, 0, z ? 12 : 2, cx + 2, 3, z ? 14 : 4], tiles: [leg, leg, null, leg, leg, leg] });
  }
  if (level) boxes.push({ box: [2, 4, 2, 14, 6 + level * 3, 14], tiles: [null, null, 'water', null, null, null], water: true });
  CAULDRONS[level] = boxed({
    name: level ? `blockbound:water_cauldron_${level}` : 'blockbound:cauldron', displayName: 'Cauldron', hardness: 2, tool: 'pickaxe', requiresTool: true, creative: level === 0,
    tint: level ? 'water' : 'none', item: 'blockbound:cauldron', drops: 'blockbound:cauldron', textures: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_inner' },
  }, boxes);
  CAULDRON_LEVEL[CAULDRONS[level]] = level;
}
export const CAULDRON = CAULDRONS[0];
for (const id of CAULDRONS.slice(1)) IS_CAULDRON[id] = 1;

/** A box turned a quarter with its block, for shapes that face east or west: x and z change places. */
const quarter = (b: ModelBox): ModelBox => ({ box: [b.box[2], b.box[1], b.box[0], b.box[5], b.box[4], b.box[3]], tiles: [b.tiles[4], b.tiles[5], b.tiles[2], b.tiles[3], b.tiles[0], b.tiles[1]] });
const across = (facing: SideFacing) => facing === 'east' || facing === 'west';

/** The stonecutter's spinning saw stands across its top (vanilla StonecutterBlock). */
{
  const ids: Record<string, number> = {}, side = 'stonecutter_side', saw = 'stonecutter_saw_0';
  const shape: ModelBox[] = [
    { box: [0, 0, 0, 16, 9, 16], tiles: [side, side, 'stonecutter_top', 'stonecutter_bottom', side, side] },
    { box: [1, 9, 8, 15, 16, 8], tiles: [null, null, null, null, saw, saw] },
  ];
  for (const facing of FACINGS) ids[facing] = boxed({
    name: named('stonecutter', facing, 'south'), displayName: 'Stonecutter', hardness: 3.5, tool: 'pickaxe', requiresTool: true, facing, menu: 'stonecutter', creative: facing === 'south',
    item: 'blockbound:stonecutter', drops: 'blockbound:stonecutter', selectionBox: [0, 0, 0, 1, 9 / 16, 1], collisionBox: [0, 0, 0, 1, 9 / 16, 1],
    textures: { side, top: 'stonecutter_top', bottom: 'stonecutter_bottom' },
  }, across(facing) ? shape.map(quarter) : shape);
  turning(ids);
}
export const STONECUTTER = blockIdByName('blockbound:stonecutter');

/** The grindstone's wheel hangs between two posts (vanilla GrindstoneBlock on the floor). */
{
  const ids: Record<string, number> = {}, round = 'grindstone_round', leg = six('dark_oak_log'), pivot = six('grindstone_pivot');
  const shape: ModelBox[] = [
    { box: [4, 4, 2, 12, 16, 14], tiles: ['grindstone_side', 'grindstone_side', round, round, round, round] },
    { box: [2, 0, 6, 4, 7, 10], tiles: leg }, { box: [12, 0, 6, 14, 7, 10], tiles: leg },
    { box: [2, 7, 5, 4, 13, 11], tiles: pivot }, { box: [12, 7, 5, 14, 13, 11], tiles: pivot },
  ];
  for (const facing of FACINGS) {
    const box: Box6 = [2 / 16, 0, 2 / 16, 14 / 16, 1, 14 / 16];
    ids[facing] = boxed({
      name: named('grindstone', facing, 'south'), displayName: 'Grindstone', hardness: 2, tool: 'pickaxe', requiresTool: true, facing, menu: 'grindstone', creative: facing === 'south',
      item: 'blockbound:grindstone', drops: 'blockbound:grindstone', selectionBox: box, collisionBox: box, textures: { side: 'grindstone_side', top: 'grindstone_round' },
    }, across(facing) ? shape.map(quarter) : shape);
  }
  turning(ids);
}
export const GRINDSTONE = blockIdByName('blockbound:grindstone');

/** The brewing stand: a glowing rod over three stone feet, and whatever bottles stand on them (bit 0 east, 1 north-west, 2 south-west). */
const STAND = {
  displayName: 'Brewing Stand', hardness: 0.5, tool: 'pickaxe', requiresTool: true, lightEmission: 1, menu: 'brewing',
  selectionBox: [1 / 16, 0, 1 / 16, 15 / 16, 14 / 16, 15 / 16], collisionBox: [1 / 16, 0, 1 / 16, 15 / 16, 2 / 16, 15 / 16], textures: { all: 'brewing_stand_base', top: 'brewing_stand_rod' },
} satisfies Partial<BlockInit>;
const STAND_FEET = [[9, 5], [1, 1], [1, 9]] as const;
const STAND_BOXES: ModelBox[] = [
  { box: [7, 0, 7, 9, 14, 9], tiles: six('brewing_stand_rod') },
  ...STAND_FEET.map(([x, z]): ModelBox => ({ box: [x, 0, z, x + 6, 2, z + 6], tiles: six('brewing_stand_base') })),
];
export const BREWING_STAND = boxed({ name: 'blockbound:brewing_stand', ...STAND }, STAND_BOXES);

// Stone a mason sells and a stonecutter cuts, and the light clerics deal in.
for (const [name, displayName] of [['chiseled_stone_bricks', 'Chiseled Stone Bricks'], ['polished_granite', 'Polished Granite'], ['polished_diorite', 'Polished Diorite'], ['polished_andesite', 'Polished Andesite']] as const)
  register({ name: `blockbound:${name}`, displayName, hardness: 1.5, tool: 'pickaxe', requiresTool: true });
export const GLOWSTONE = register({ name: 'blockbound:glowstone', displayName: 'Glowstone', hardness: 0.3, lightEmission: 15, drops: 'blockbound:glowstone_dust' }).id;

/** Cobwebs (vanilla WebBlock): whoever is in one barely moves; quick to cut with a sword or shears. */
export const COBWEB = register({
  name: 'blockbound:cobweb', displayName: 'Cobweb', renderType: 'cross', solid: false, opaque: false, hardness: 4, requiresTool: true, lightOpacity: 1,
  drops: 'blockbound:string', selectionBox: [0, 0, 0, 1, 1, 1], collisionBox: null,
}).id;
/** Barriers (vanilla BarrierBlock): unseen and unbreakable, they keep fighters inside an arena. */
export const BARRIER = register({ name: 'blockbound:barrier', displayName: 'Barrier', renderType: 'none', solid: true, opaque: false, ao: false, hardness: -1, drops: null, item: null, creative: false, collisionBox: [0, 0, 0, 1, 1, 1] }).id;

/** What Frost Walker makes of water (vanilla FrostedIceBlock): four stages of cracking, then it is water again. */
export const FROSTED_ICE: readonly number[] = [0, 1, 2, 3].map((age) => register({
  name: `blockbound:frosted_ice${age ? `_${age}` : ''}`, displayName: 'Frosted Ice', renderType: 'translucent', hardness: 0.5, tool: 'pickaxe', drops: null, item: null, creative: false,
  cullsSelf: true, ao: false, lightOpacity: 1, slipperiness: 0.98, textures: { all: `frosted_ice_${age}` },
}).id);

// --- Stage 7: enchanting, anvils and brewing -------------------------------------
/** Iron, nine ingots to the block: what anvils are made of. */
export const IRON_BLOCK = register({ name: 'blockbound:iron_block', displayName: 'Block of Iron', hardness: 5, tool: 'pickaxe', requiresTool: true, harvestLevel: 1 }).id;
export const BOOKSHELF = register({ name: 'blockbound:bookshelf', displayName: 'Bookshelf', hardness: 1.5, tool: 'axe', igniteOdds: 30, burnOdds: 20, textures: { all: 'bookshelf', top: 'oak_planks', bottom: 'oak_planks' } }).id;
export const ENCHANTING_TABLE = boxed({
  name: 'blockbound:enchanting_table', displayName: 'Enchanting Table', hardness: 5, tool: 'pickaxe', requiresTool: true, lightEmission: 7, menu: 'enchanting',
  selectionBox: [0, 0, 0, 1, 12 / 16, 1], collisionBox: [0, 0, 0, 1, 12 / 16, 1], textures: { side: 'enchanting_table_side', top: 'enchanting_table_top', bottom: 'obsidian' },
}, [{ box: [0, 0, 0, 16, 12, 16], tiles: ['enchanting_table_side', 'enchanting_table_side', 'enchanting_table_top', 'obsidian', 'enchanting_table_side', 'enchanting_table_side'] }]);

/** Anvils (vanilla AnvilBlock) by how worn they are, 0 to 2: they stand across the way of whoever puts them down, and they fall. */
export const ANVILS: Record<SideFacing, number>[] = [];
/** How worn an anvil block is, or -1 for anything else. */
export const ANVIL_WEAR = new Int8Array(ROOM).fill(-1);
(['anvil', 'chipped_anvil', 'damaged_anvil'] as const).forEach((base, wear) => {
  const ids = {} as Record<SideFacing, number>, shape = (top: string): ModelBox[] => [
    { box: [2, 0, 2, 14, 4, 14], tiles: six('anvil') }, { box: [4, 4, 3, 12, 5, 13], tiles: six('anvil') }, { box: [6, 5, 4, 10, 10, 12], tiles: six('anvil') },
    { box: [3, 10, 0, 13, 16, 16], tiles: ['anvil', 'anvil', top, 'anvil', 'anvil', 'anvil'] },
  ];
  for (const facing of FACINGS) {
    // Facing north or south it lies from west to east.
    const wide = !across(facing), box: Box6 = wide ? [0, 0, 3 / 16, 1, 1, 13 / 16] : [3 / 16, 0, 0, 13 / 16, 1, 1];
    ids[facing] = boxed({
      name: named(base, facing, 'south'), displayName: ['Anvil', 'Chipped Anvil', 'Damaged Anvil'][wear], hardness: 5, tool: 'pickaxe', requiresTool: true, facing, menu: 'anvil', creative: facing === 'south',
      item: `blockbound:${base}`, drops: `blockbound:${base}`, selectionBox: box, collisionBox: box, textures: { all: 'anvil', top: `${base}_top` },
    }, wide ? shape(`${base}_top_x`).map(quarter) : shape(`${base}_top`));
    ANVIL_WEAR[ids[facing]] = wear;
  }
  ANVILS.push(ids);
  turning(ids);
});

export const MELON = register({ name: 'blockbound:melon', displayName: 'Melon', hardness: 1, tool: 'axe', textures: { all: 'melon_side', top: 'melon_top', bottom: 'melon_top' } }).id;
/** Soul sand (vanilla SoulSandBlock): two pixels sunk in, slow to cross, and the only ground nether wart takes to. */
export const SOUL_SAND = register({ name: 'blockbound:soul_sand', displayName: 'Soul Sand', hardness: 0.5, tool: 'shovel', collisionBox: [0, 0, 0, 1, 14 / 16, 1] }).id;
/** Nether wart (vanilla NetherWartBlock), ages 0 to 3. */
export const NETHER_WART: readonly number[] = [5, 8, 11, 14].map((high, age) => register({
  name: `blockbound:nether_wart_${age}`, displayName: 'Nether Wart', renderType: 'crop', solid: false, opaque: false, hardness: 0, survive: 'wart',
  drops: null, item: 'blockbound:nether_wart', creative: false, textures: { all: `nether_wart_stage${age === 3 ? 2 : age ? 1 : 0}` }, selectionBox: [0, 0, 0, 1, high / 16, 1], collisionBox: null,
}).id);
export const WART_AGE = new Int8Array(ROOM).fill(-1);
NETHER_WART.forEach((id, age) => { WART_AGE[id] = age; });

/** Brewing stands by the bottles on them, a bit for each place. */
export const BREWING_STANDS: number[] = [BREWING_STAND];
/** The bottles on a brewing stand block, or -1 for anything else. */
export const STAND_BOTTLES = new Int8Array(ROOM).fill(-1);
for (let bits = 1; bits < 8; bits++) {
  const glass = six('brewing_stand_bottle');
  BREWING_STANDS[bits] = boxed({ name: `blockbound:brewing_stand_${bits}`, ...STAND, creative: false, item: 'blockbound:brewing_stand', drops: 'blockbound:brewing_stand' }, [
    ...STAND_BOXES,
    ...STAND_FEET.flatMap(([x, z], i): ModelBox[] => (bits & (1 << i) ? [
      { box: [x + 1, 2, z + 1, x + 5, 6, z + 5], tiles: glass }, { box: [x + 2, 6, z + 2, x + 4, 8, z + 4], tiles: glass }, { box: [x + 2, 8, z + 2, x + 4, 9, z + 4], tiles: glass },
    ] : [])),
  ]);
}
BREWING_STANDS.forEach((id, bits) => { STAND_BOTTLES[id] = bits; });

/** Lecterns, where librarians work: a slanted top over a post, its low edge towards whoever put it down. Its item is drawn from these boxes. */
const lecterns = (suffix: string): Record<string, number> => {
  const ids: Record<string, number> = {};
  for (const facing of FACINGS) {
    // Boxes as for one that faces south (its low edge in front), turned about the middle.
    const turned = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top = 'lectern_wood'): ModelBox => {
      const [a, b, c, d] = facing === 'south' ? [x0, z0, x1, z1] : facing === 'north' ? [16 - x1, 16 - z1, 16 - x0, 16 - z0] : facing === 'east' ? [z0, 16 - x1, z1, 16 - x0] : [16 - z1, x0, 16 - z0, x1];
      return { box: [a, y0, b, c, y1, d], tiles: ['lectern_wood', 'lectern_wood', top, 'lectern_wood', 'lectern_wood', 'lectern_wood'] };
    };
    ids[facing] = boxed({
      name: suffix ? `blockbound:lectern_${facing}${suffix}` : named('lectern', facing, 'south'), displayName: 'Lectern', hardness: 2.5, tool: 'axe', facing, igniteOdds: 30, burnOdds: 20,
      drops: 'blockbound:lectern', item: 'blockbound:lectern', creative: facing === 'south' && !suffix, textures: { all: 'lectern_wood', top: 'lectern_top' }, selectionBox: [0, 0, 0, 1, 1, 1], collisionBox: [0, 0, 0, 1, 14 / 16, 1],
    }, [
      turned(0, 0, 0, 16, 2, 16), turned(4, 2, 4, 12, 13, 12), turned(0, 12, 11, 16, 14, 16, 'lectern_top'), turned(0, 13, 6, 16, 16, 11, 'lectern_top'), turned(0, 15, 1, 16, 18, 6, 'lectern_top'),
    ]);
  }
  turning(ids);
  return ids;
};
const LECTERNS = lecterns('');
export const LECTERN = blockIdByName('blockbound:lectern');

// --- Stage 8: the Nether -------------------------------------------------------------
const REGISTRAR = { register, boxed, door: registerDoor, fence: registerFence, torch: TORCH_COMMON, wallTorchBox: WALL_TORCH_BOX, logAxes: LOG_AXES, boxes: BLOCK_BOXES, idOf: blockIdByName, defOf: (id: number) => BLOCKS[id] };
export const {
  NETHERRACK, NETHER_BRICKS, RED_NETHER_BRICKS, BLACKSTONE, GILDED_BLACKSTONE, POLISHED_BLACKSTONE, POLISHED_BLACKSTONE_BRICKS, CRACKED_POLISHED_BLACKSTONE_BRICKS, CHISELED_POLISHED_BLACKSTONE,
  BASALT, POLISHED_BASALT, SMOOTH_BASALT, BONE_BLOCK, SOUL_SOIL, MAGMA_BLOCK, CRYING_OBSIDIAN, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE, ANCIENT_DEBRIS, NETHERITE_BLOCK, GOLD_BLOCK,
  CRIMSON, WARPED, NETHER_SPROUTS, SHROOMLIGHT, NETHER_BRICK_FENCE, WEEPING_VINES, TWISTING_VINES, SOUL_FIRE, SOUL_TORCH, SOUL_WALL_TORCHES,
  NETHER_PORTAL_X, NETHER_PORTAL_Z, RESPAWN_ANCHORS, SPAWNER, SKULLS,
} = registerNether(REGISTRAR);

// --- Stage 8.5: wood, signs, lanterns, campfires, pumpkins, banners... ----------------------
const TABLES: BuildingTables = { signs: [], banners: [], campfires: [], ghasts: [], stems: [], stripped: new Map(), planes: [], turns: [] };
export const { signs: SIGN_STATE, banners: BANNER_STATE, campfires: CAMPFIRE_STATE, ghasts: GHAST_STATE, stems: STEM_STATE, stripped: STRIPPED, planes: BLOCK_PLANES, turns: BLOCK_TURN } = TABLES;
export const {
  LANTERN, SOUL_LANTERN, IRON_CHAIN, campfireBlock, LODESTONE, RAW_GOLD_BLOCK, JUKEBOX, PUMPKIN, CARVED_PUMPKINS, JACK_O_LANTERNS, PUMPKIN_STEMS, MELON_STEMS, SKULL_TURNS, bannerBlock, ghastBlock, BUBBLES_UP, BUBBLES_DOWN, MOSSY_STONE_BRICKS, CRACKED_STONE_BRICKS,
} = registerBuilding({ ...REGISTRAR, turning, tables: TABLES, skulls: SKULLS.floor, isLog: IS_LOG });
export { ALL_WOODS, TURN_OF, type AnyWood, type SignState, type BannerState, type CampfireState, type GhastState } from './buildingBlocks';
/** Shelves by whether they are one. */
export const IS_SHELF = new Uint8Array(ROOM);
for (const b of BLOCKS) if (/_shelf(_\w+)?$/.test(b.name)) IS_SHELF[b.id] = 1;

// --- Stage 8.6: the deep ----------------------------------------------------------------------
export const {
  DEEPSLATE, INFESTED_DEEPSLATE, COBBLED_DEEPSLATE, POLISHED_DEEPSLATE, DEEPSLATE_BRICKS, CRACKED_DEEPSLATE_BRICKS, DEEPSLATE_TILES, CRACKED_DEEPSLATE_TILES, CHISELED_DEEPSLATE,
  TUFF, POLISHED_TUFF, TUFF_BRICKS, CHISELED_TUFF, CHISELED_TUFF_BRICKS, CALCITE, RAW_IRON_BLOCK, RAW_COPPER_BLOCK, DEEP_ORE, IN_DEEPSLATE,
} = registerDeep(REGISTRAR);
for (const [i, id] of LOG_AXES.get(INFESTED_DEEPSLATE)!.entries()) INFESTED_HOST[id] = LOG_AXES.get(DEEPSLATE)![i];
HOST_INFESTED[DEEPSLATE] = INFESTED_DEEPSLATE;

// --- Stage 9: what carries, makes and answers a redstone signal -------------------------------------
/** A door, trapdoor or gate that a signal reaches: the same block, which knows that it does. */
function poweredTwins(from = 0): void {
  const twin = (id: number, name = `${BLOCKS[id].name}_powered`): number => {
    const { id: _, ...same } = BLOCKS[id], i = register({ ...same, name, creative: false }).id;
    void _;
    BLOCK_BOXES[i] = BLOCK_BOXES[id];
    return i;
  };
  const last = BLOCKS.length;
  for (let id = from; id < last; id++) {
    const door = DOOR_STATE[id], s = SHAPES[id];
    if (door) { const st = { ...door, powered: true }, i = twin(id); DOOR_STATE[i] = st; doorIds.set(doorKey(st), i); }
    else if (s?.kind === 'gate' || s?.kind === 'trapdoor') putShape({ ...s, powered: true }, twin(id));
    // Weighted plates say how much is on them: what was "down" is 1 of 15.
    else if (s?.kind === 'plate' && s.pressed && s.base.endsWith('_weighted')) for (let power = 2; power < 16; power++) putShape({ ...s, power }, twin(id, `${BLOCKS[id].name}_${power}`));
  }
}
registerDoor('iron', 'Iron Door');
registerChests(true);
export const { WIRE, REDSTONE_TORCH, REDSTONE_BLOCK, TNT, LIT_ORE, UNLIT_ORE, MOVING, SLIME_BLOCK, HONEY_BLOCK } = registerRedstone(REGISTRAR);
poweredTwins();
export { MODEL_QUADS, SHORT_QUADS, PART_BOXES, RS_STATE, rsBlock, type RsState, type RsOf, type RsKind, type Way, type RailShape, type RailKind, type CommandMode } from './redstoneBlocks';
export { SHAPE_STATE, shapeBlock, type ShapeState } from './netherBlocks';

// --- Stage 10: what structures are built of ----------------------------------------------------------------
const OLDER = BLOCKS.length;
export const {
  SMOOTH_STONE, MUD_BRICKS, PRISMARINE, PRISMARINE_BRICKS, DARK_PRISMARINE, SEA_LANTERN, SPONGE, WET_SPONGE, PACKED_ICE, BLUE_ICE, GLASS_PANE, IRON_BARS, DIRT_PATH, CARTOGRAPHY_TABLE, SCULK, REINFORCED_DEEPSLATE, HEAVY_CORE, CONDUIT, INFESTED_BRICKS,
} = registerStructures({ ...REGISTRAR, turning, planes: BLOCK_PLANES, turns: BLOCK_TURN, copperDoor: (kind, display, tile) => registerDoor(kind as DoorKind, display, tile) });
for (const [infested, host] of INFESTED_BRICKS) { INFESTED_HOST[infested] = host; HOST_INFESTED[host] = infested; }
poweredTwins(OLDER);
// Doors, trapdoors, slabs and stairs of copper age and are waxed as they stand.
for (const b of BLOCKS) {
  const m = /^blockbound:(exposed_|weathered_|oxidized_)?((?:copper_(?:door|trapdoor)|cut_copper_(?:slab|stairs)).*)$/.exec(b.name);
  if (!m) continue;
  const ages = ['', 'exposed_', 'weathered_', 'oxidized_'], next = ages[ages.indexOf(m[1] ?? '') + 1], at = (n: string) => byName.get(`blockbound:${n}`)!.id;
  WAXED.set(b.id, at(`waxed_${m[1] ?? ''}${m[2]}`)); UNWAXED.set(at(`waxed_${m[1] ?? ''}${m[2]}`), b.id);
  if (next) { COPPER_NEXT.set(b.id, at(next + m[2])); COPPER_BEFORE.set(at(next + m[2]), b.id); }
}
export { ST_STATE, stBlock, stOf, COPPER_NEXT, COPPER_BEFORE, WAXED, UNWAXED, POTTED, type StState, type StKind, type StOf, type SpawnerMode, type VaultMode } from './structureBlocks';

// --- Stage 11: the End --------------------------------------------------------------------------------------
export const { END_PORTAL, END_GATEWAY, END_STONE_BRICKS, PURPUR_BLOCK, PURPUR_PILLAR, CHORUS_PLANT, CHORUS_FLOWERS, DRAGON_EGG } = registerEnd({ ...REGISTRAR, turning, turns: BLOCK_TURN, put: putSt });
export const END_STONE = blockIdByName('blockbound:end_stone');
/** Shulker boxes by whether they are one. */
export const IS_SHULKER_BOX = new Uint8Array(ROOM);
for (const b of BLOCKS) if (b.menu === 'shulker') IS_SHULKER_BOX[b.id] = 1;

const BEFORE_CAVES = BLOCKS.length;
// --- Stage 12: what grows and drips in caves -----------------------------------------------------------------
/** Leaves of a tree that is not of one of the first woods. */
function newLeaves(name: string, displayName: string, tint?: 'foliage'): number {
  const common = { ...LEAVES, displayName, tint: tint ?? 'none' as const, textures: { all: `${name}_leaves` }, item: `blockbound:${name}_leaves` };
  const grown = register({ ...common, name: `blockbound:${name}_leaves` }).id, put = register({ ...common, name: `blockbound:persistent_${name}_leaves`, creative: false }).id;
  LEAF_NAMES.push(name);
  LEAF_KIND[grown] = ANY_LEAF_KIND[grown] = ANY_LEAF_KIND[put] = LEAF_NAMES.length;
  PLACED_LEAVES.set(grown, put);
  return grown;
}
const CAVE_REGISTRAR = { ...REGISTRAR, turning, put: putSt, quads: MODEL_QUADS, wetOf: WET_OF, dryOf: DRY_OF, leaves: newLeaves };
export const {
  SULFUR, CINNABAR, POTENT_SULFUR, BRITTLE_ICE, AMETHYST_BLOCK, BUDDING_AMETHYST, TINTED_GLASS, DRIPSTONE_BLOCK, MOSS_BLOCK, MOSS_CARPET, AZALEA, FLOWERING_AZALEA, CAVE_VINES, SPORE_BLOSSOM, HANGING_ROOTS, ROOTED_DIRT, AZALEA_LEAVES, FLOWERING_AZALEA_LEAVES,
} = registerCaves(CAVE_REGISTRAR);

const GROVES = registerGroves({ ...CAVE_REGISTRAR, isLog: IS_LOG, stripped: STRIPPED, tables: TABLES, soil: SOIL, woodDoor: registerDoor });
for (const b of BLOCKS) if (/^blockbound:kelp/.test(b.name)) KELP.add(b.id);
registerHeads({ boxed, put: putSt, turns: BLOCK_TURN });
registerCopper(CAVE_REGISTRAR, { chestState: CHEST_STATE, chestIds, chestBox, next: COPPER_NEXT, before: COPPER_BEFORE, waxed: WAXED, unwaxed: UNWAXED });
export const { BEETROOTS, TORCHFLOWER_CROP, PITCHER, PITCHER_UPPER, PITCHER_PLANT, PITCHER_PLANT_UPPER, SNIFFER_EGG } = registerAncient({ ...CAVE_REGISTRAR, soil: SOIL });
poweredTwins(BEFORE_CAVES);
// --- Stage 13: concrete ---
export const { CONCRETE, CONCRETE_POWDER, HARDENS } = registerColours(register);
/** Survival Games: what comes down from the sky. Eight seconds to open, whatever one holds. */
export const AIRDROP_CRATE = register({ name: 'blockbound:airdrop_crate', displayName: 'Airdrop Crate', hardness: 16 / 3, resistance: 1200, drops: null, item: null, creative: false, lightEmission: 7, textures: { all: 'airdrop_crate_side', top: 'airdrop_crate_top', bottom: 'airdrop_crate_top' } }).id;
export const {
  CHERRY_LOG, PALE_OAK_LOG, MANGROVE_LOG, POPLAR_LOG, CHERRY_LEAVES, PALE_OAK_LEAVES, MANGROVE_LEAVES, POPLAR_LEAVES, MANGROVE_ROOTS, MUDDY_ROOTS, MUD, HANGING_PROPAGULE, MYCELIUM, PALE_MOSS, BAMBOO_BLOCK, POWDER_SNOW,
  BUSH, FIREFLY_BUSH, SHORT_DRY_GRASS, TALL_DRY_GRASS, CACTUS_FLOWER, RED_SHRUB, CLOSED_EYEBLOSSOM, OPEN_EYEBLOSSOM, GOLDEN_DANDELION, WITHER_ROSE, TORCHFLOWER, SUNFLOWER, SUNFLOWER_UPPER,
} = GROVES;
for (const kind of NEW_TREES) {
  SAPLINGS[kind] = GROVES.SAPLING_PAIRS[kind];
  for (const id of SAPLINGS[kind]) SAPLING_KIND[id] = WOOD_KINDS.indexOf(kind) + 1;
  NATURAL_LEAVES[kind] = { cherry: CHERRY_LEAVES, pale_oak: PALE_OAK_LEAVES, mangrove: MANGROVE_LEAVES, poplar: POPLAR_LEAVES[0] }[kind];
  PERSISTENT_LEAVES[kind] = PLACED_LEAVES.get(NATURAL_LEAVES[kind])!;
}
for (const id of [...SAPLINGS.mangrove]) SAPLING_KIND[WET_OF.get(id)!] = SAPLING_KIND[id];

// Beetroots have four ages, a torchflower crop two before it is a flower, a pitcher crop five (from the fourth of them it is two blocks high).
CROPS[4] = BEETROOTS; CROPS[5] = [...TORCHFLOWER_CROP, TORCHFLOWER]; CROPS[6] = PITCHER;
for (const [kind, list] of [[4, BEETROOTS], [5, TORCHFLOWER_CROP], [6, PITCHER]] as const) list.forEach((id, age) => { CROP_KIND[id] = kind; CROP_AGE[id] = age; });
for (const id of [TORCHFLOWER, PITCHER_PLANT, PITCHER_PLANT_UPPER]) IS_FLOWER[id] = 1;

/**
 * The grass of each landscape as a block of its own, which keeps its colour
 * wherever it is put (the plain grass block takes that of its biome, as in
 * vanilla). What grows on one has its colour too.
 */
export const GRASS_KINDS = [
  ['savanna', 'Savanna', 0xbfb755], ['badlands', 'Badlands', 0x90814d], ['plains', 'Plains', 0x91bd59], ['forest', 'Forest', 0x79c05a], ['birch_forest', 'Birch Forest', 0x88bb67],
  ['dark_forest', 'Dark Forest', 0x507a32], ['dappled_forest', 'Dappled Forest', 0xdf6827], ['pale_garden', 'Pale Garden', 0x778272], ['jungle', 'Jungle', 0x59c93c], ['swamp', 'Swamp', 0x6a7039],
  ['taiga', 'Taiga', 0x86b783], ['snowy', 'Snowy', 0x80b497], ['windswept', 'Windswept', 0x8ab689], ['meadow', 'Meadow', 0x83bb6d], ['stony_peaks', 'Stony Peaks', 0x9abe4b], ['cherry_grove', 'Cherry Grove', 0xb6db61],
  ['river', 'River', 0x8eb971], ['sulfur_caves', 'Sulfur Caves', 0xaba64f],
] as const;
export const GRASSES: readonly number[] = [GRASS_BLOCK, ...GRASS_KINDS.map(([name, title, dye]) => register({
  name: `blockbound:${name}_grass_block`, displayName: `${title} Grass Block`, hardness: 0.6, tool: 'shovel', drops: 'blockbound:dirt', textures: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' }, tint: 'grass', dye,
}).id)];

// --- Stage 13: what Java has and this had not yet ---
export const { CAKES, COPPER_TORCH, COPPER_WALL_TORCHES, LANTERN_HANGS, ENDER_CHEST, BEACON, LAVA_CAULDRON, SNOW_CAULDRONS, STRUCTURE_VOID, TEST_INSTANCE_BLOCK } = registerRest({ ...CAVE_REGISTRAR, planes: BLOCK_PLANES, turns: BLOCK_TURN, beds: BEDS, parts: PART_BOXES },
  { next: COPPER_NEXT, before: COPPER_BEFORE, waxed: WAXED, unwaxed: UNWAXED });
for (const id of [LAVA_CAULDRON, ...SNOW_CAULDRONS]) IS_CAULDRON[id] = 1;
export { ORIENTATIONS, STRUCTURE_MODES, TEST_MODES, POTTED_LATER, candleName, type Orientation } from './restBlocks';

// Lecterns with a book on them, and the moment a page of it is turned. In the world all of them have a top that really slants (vanilla lectern.json, drawn for north).
{
  const wood = 'lectern_wood', top = { t: 'lectern_top', uv: [0, 3, 16, 16] as [number, number, number, number], turn: 2 };
  const look: Part[] = [
    { a: [0, 0, 0], b: [16, 2, 16], f: { n: wood, s: wood, e: wood, w: wood, u: wood, d: wood } },
    { a: [4, 2, 4], b: [12, 15, 12], f: { n: wood, s: wood, e: wood, w: wood } },
    { a: [0.0125, 12, 3], b: [15.9875, 16, 16], f: { n: wood, s: wood, e: wood, w: wood, d: wood, u: top }, rot: { at: [8, 8, 8], axis: 'x', by: -22.5 } },
  ];
  for (const [ids, book, powered] of [[LECTERNS, false, false], [lecterns('_book'), true, false], [lecterns('_book_on'), true, true]] as const) {
    for (const facing of FACINGS) { putSt({ kind: 'lectern', facing, book, powered }, ids[facing]); MODEL_QUADS[ids[facing]] = quadsOf(look, TURNS[facing]); }
  }
}

// What looks alike is kept once.
{
  const alike = sharer();
  for (const table of [MODEL_QUADS, SHORT]) for (const i of table.keys()) if (table[i]) table[i] = alike.quads(table[i]);
  for (const def of BLOCKS) for (const k of ['collisionBox', 'selectionBox'] as const) if (def[k]) def[k] = alike.list(def[k]);
  for (const boxes of BLOCK_BOXES) for (const b of boxes ?? []) { b.box = alike.list(b.box); if (b.uv) b.uv = alike.list(b.uv); }
}

export const BLOCK_COUNT = BLOCKS.length;

export function blockByName(name: string): BlockDef | undefined {
  return byName.get(name);
}

export function blockIdByName(name: string): number {
  const def = byName.get(name);
  if (!def) throw new Error(`Unknown block ${name}`);
  return def.id;
}

export function getBlock(id: number): BlockDef {
  return BLOCKS[id] ?? BLOCKS[AIR];
}

// Flat lookup tables for hot loops (meshing, physics, raycasting, light).
export const IS_SOLID = new Uint8Array(BLOCK_COUNT);
export const IS_OPAQUE = new Uint8Array(BLOCK_COUNT);
export const IS_AO = new Uint8Array(BLOCK_COUNT);
export const RENDER_TYPE = new Uint8Array(BLOCK_COUNT); // index into RENDER_TYPES
export const LIGHT_OPACITY = new Uint8Array(BLOCK_COUNT);
export const LIGHT_EMISSION = new Uint8Array(BLOCK_COUNT);
/** 0 none, 1 water, 2 lava */
export const FLUID_KIND = new Uint8Array(BLOCK_COUNT);
/** 0 source, 1-7 flowing, 8 falling (only meaningful when FLUID_KIND > 0). */
export const FLUID_LEVEL = new Uint8Array(BLOCK_COUNT);
export const IS_REPLACEABLE = new Uint8Array(BLOCK_COUNT);
/** Collision boxes: 6 floats per block; NaN in [0] when the block has none. */
export const COLLISION = new Float32Array(BLOCK_COUNT * 6);
export const SLIPPERINESS = new Float32Array(BLOCK_COUNT);
export const RENDER_TYPES: RenderType[] = ['none', 'cube', 'cutout', 'cross', 'liquid', 'translucent', 'cactus', 'layer', 'flat', 'vine', 'fire', 'torch', 'bed', 'farmland', 'crop', 'door', 'bamboo', 'chest', 'carpet', 'fence', 'seagrass', 'turtle_egg', 'boxes', 'stairs', 'wall', 'portal', 'wet_boxes', 'wire', 'string', 'model', 'jelly', 'pane', 'chorus', 'stars', 'wet_model'];
/** A block of grass, of whatever colour. */
export const IS_GRASS = new Uint8Array(BLOCK_COUNT);
for (const id of GRASSES) IS_GRASS[id] = 1;
/** Fire spread tables (see BlockDef.igniteOdds / burnOdds). */
export const IGNITE_ODDS = new Uint8Array(BLOCK_COUNT);
export const BURN_ODDS = new Uint8Array(BLOCK_COUNT);
/** Fire age of a fire block, or -1. */
export const FIRE_AGE = new Int8Array(BLOCK_COUNT).fill(-1);
for (const b of BLOCKS) {
  IS_SOLID[b.id] = b.solid && b.collisionBox ? 1 : 0;
  IS_OPAQUE[b.id] = b.opaque ? 1 : 0;
  IS_AO[b.id] = b.ao ? 1 : 0;
  // (Lecterns are drawn from their slanting parts; only their items from boxes.)
  RENDER_TYPE[b.id] = RENDER_TYPES.indexOf(ST_STATE[b.id]?.kind === 'lectern' ? 'model' : b.renderType);
  LIGHT_OPACITY[b.id] = b.lightOpacity;
  LIGHT_EMISSION[b.id] = b.lightEmission;
  FLUID_KIND[b.id] = b.fluid ? (b.fluid.kind === 'water' ? 1 : 2) : 0;
  FLUID_LEVEL[b.id] = b.fluid ? b.fluid.level : 0;
  IS_REPLACEABLE[b.id] = b.replaceable ? 1 : 0;
  SLIPPERINESS[b.id] = b.slipperiness;
  IGNITE_ODDS[b.id] = b.igniteOdds;
  BURN_ODDS[b.id] = b.burnOdds;
  const c = b.collisionBox;
  if (c && b.solid) COLLISION.set(c, b.id * 6);
  else COLLISION[b.id * 6] = NaN;
}
/**
 * What each block stands up to (vanilla explosionResistance): masonry is
 * tougher than it is hard to dig, and so are planks and what is made of them.
 */
export const RESISTANCE = new Float32Array(BLOCK_COUNT);
const TOUGH: [number, RegExp][] = [
  [1200, /^(enchanting_table|(chipped_|damaged_)?anvil)/],
  [6, /^(stone(_bricks)?|granite|diorite|andesite|chiseled_stone_bricks|polished_(granite|diorite|andesite)|(mossy_)?cobblestone|bricks|iron_block|grindstone)$/],
  [4.2, /^(\w+_)?terracotta$/],
  [3, /_(planks|fence|fence_gate)(_|$)/],
];
for (const b of BLOCKS) RESISTANCE[b.id] = TOUGH.find(([r, name]) => b.resistance < r && name.test(b.name.slice(11)))?.[0] ?? b.resistance;
/** Charge of a respawn anchor, 0 to 4, or -1. */
export const ANCHOR_CHARGE = new Int8Array(BLOCK_COUNT).fill(-1);
RESPAWN_ANCHORS.forEach((id, charge) => { ANCHOR_CHARGE[id] = charge; });
export const IS_FENCE = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) IS_FENCE[b.id] = b.renderType === 'fence' ? 1 : 0;
export const RT_NONE = 0, RT_CUBE = 1, RT_CUTOUT = 2, RT_CROSS = 3, RT_LIQUID = 4, RT_TRANSLUCENT = 5,
  RT_CACTUS = 6, RT_LAYER = 7, RT_FLAT = 8, RT_VINE = 9, RT_FIRE = 10, RT_TORCH = 11, RT_BED = 12, RT_FARMLAND = 13, RT_CROP = 14, RT_DOOR = 15, RT_BAMBOO = 16, RT_CHEST = 17, RT_CARPET = 18, RT_FENCE = 19, RT_SEAGRASS = 20, RT_TURTLE_EGG = 21, RT_BOXES = 22, RT_WET_BOXES = 26, RT_STAIRS = 23, RT_WALL = 24, RT_PORTAL = 25, RT_WIRE = 27, RT_STRING = 28, RT_MODEL = 29, RT_JELLY = 30, RT_PANE = 31, RT_CHORUS = 32, RT_STARS = 33, RT_WET_MODEL = 34;
FIRE_AGES.forEach((id, age) => { FIRE_AGE[id] = age; });
FIRE_AGE[SOUL_FIRE] = 0; // it neither ages nor spreads (WorldSim leaves it alone)

export function isFire(id: number): boolean {
  return FIRE_AGE[id] >= 0;
}
export const FLUID_WATER = 1, FLUID_LAVA = 2;

export function isWater(id: number): boolean {
  return FLUID_KIND[id] === FLUID_WATER;
}
export function isLava(id: number): boolean {
  return FLUID_KIND[id] === FLUID_LAVA;
}
/** Block id for a fluid of `kind` at `level` (0 source .. 7, 8 falling). */
export function fluidBlock(kind: number, level: number): number {
  return (kind === FLUID_WATER ? WATER_LEVELS : LAVA_LEVELS)[level];
}
