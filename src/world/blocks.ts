/**
 * Block registry.
 *
 * Every block has a stable string identifier (`blockbound:stone`) which is what
 * save files store, and a small numeric runtime id used in chunk arrays. Numeric
 * ids are assigned by registration order and must never be persisted directly.
 *
 * Properties here are shared by world generation, meshing (which runs in web
 * workers), physics, interaction and a future network server, so this module
 * must stay free of DOM / three.js imports.
 */

export type RenderType = 'none' | 'cube' | 'cutout' | 'cross' | 'liquid';
export type TintType = 'none' | 'grass' | 'foliage' | 'birch' | 'spruce';
export type ToolType = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'shears';

export interface FaceTextures {
  top: string;
  bottom: string;
  north: string;
  south: string;
  east: string;
  west: string;
}

export interface BlockDef {
  id: number;
  name: string; // namespaced identifier
  displayName: string;
  renderType: RenderType;
  /** Has a collision box (players cannot pass through). */
  solid: boolean;
  /** Fully opaque cube: hides neighbour faces, blocks sky light, casts AO. */
  opaque: boolean;
  /** Contributes to ambient occlusion (opaque cubes and leaves). */
  ao: boolean;
  /** Can be targeted by the crosshair raycast. */
  selectable: boolean;
  /** Placing a block into this one replaces it (air, water, grass...). */
  replaceable: boolean;
  /** Seconds-ish Java hardness value; -1 = unbreakable. */
  hardness: number;
  /** Tool type that speeds up breaking (tools arrive in a later stage). */
  tool: ToolType;
  /** True when the block only drops itself if mined with the correct tool. */
  requiresTool: boolean;
  /** Item dropped when broken (string id) or null for nothing. */
  drops: string | null;
  /** Needs a supporting block below (plants). Lists valid support blocks. */
  supportedBy: string[] | null;
  /** Same-type neighbours hide shared faces even though not opaque (glass). */
  cullsSelf: boolean;
  tint: TintType;
  textures: FaceTextures;
  /** Selection / ray box in block units [minX,minY,minZ,maxX,maxY,maxZ]. */
  selectionBox: [number, number, number, number, number, number];
  /** Appears in the creative inventory. */
  creative: boolean;
}

type BlockInit = Partial<Omit<BlockDef, 'id' | 'textures'>> & {
  name: string;
  displayName: string;
  textures?: Partial<FaceTextures> & { all?: string; side?: string; top?: string; bottom?: string };
};

const FULL_BOX: BlockDef['selectionBox'] = [0, 0, 0, 1, 1, 1];
const PLANT_BOX: BlockDef['selectionBox'] = [0.2, 0, 0.2, 0.8, 0.8, 0.8];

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
  const def: BlockDef = {
    id: BLOCKS.length,
    name: init.name,
    displayName: init.displayName,
    renderType,
    solid: init.solid ?? (renderType === 'cube' || renderType === 'cutout'),
    opaque: init.opaque ?? renderType === 'cube',
    ao: init.ao ?? (renderType === 'cube' || renderType === 'cutout'),
    selectable: init.selectable ?? (renderType !== 'none' && renderType !== 'liquid'),
    replaceable: init.replaceable ?? false,
    hardness: init.hardness ?? 1,
    tool: init.tool ?? 'none',
    requiresTool: init.requiresTool ?? false,
    drops: init.drops === undefined ? init.name : init.drops,
    supportedBy: init.supportedBy ?? null,
    cullsSelf: init.cullsSelf ?? false,
    tint: init.tint ?? 'none',
    textures,
    selectionBox: init.selectionBox ?? (renderType === 'cross' ? PLANT_BOX : FULL_BOX),
    creative: init.creative ?? true,
  };
  BLOCKS.push(def);
  byName.set(def.name, def);
  return def;
}

const PLANT_SOIL = ['blockbound:grass_block', 'blockbound:dirt'];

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
export const WATER = register({
  name: 'blockbound:water', displayName: 'Water', renderType: 'liquid', solid: false, opaque: false,
  replaceable: true, hardness: 100, drops: null, creative: false,
}).id;
export const OAK_LOG = register({ name: 'blockbound:oak_log', displayName: 'Oak Log', hardness: 2, tool: 'axe', textures: { side: 'oak_log', top: 'oak_log_top' } }).id;
export const OAK_LEAVES = register({
  name: 'blockbound:oak_leaves', displayName: 'Oak Leaves', renderType: 'cutout', hardness: 0.2, tool: 'hoe',
  drops: null, tint: 'foliage',
}).id;
export const OAK_PLANKS = register({ name: 'blockbound:oak_planks', displayName: 'Oak Planks', hardness: 2, tool: 'axe' }).id;
export const BIRCH_LOG = register({ name: 'blockbound:birch_log', displayName: 'Birch Log', hardness: 2, tool: 'axe', textures: { side: 'birch_log', top: 'birch_log_top' } }).id;
export const BIRCH_LEAVES = register({
  name: 'blockbound:birch_leaves', displayName: 'Birch Leaves', renderType: 'cutout', hardness: 0.2, tool: 'hoe',
  drops: null, tint: 'birch', textures: { all: 'oak_leaves' },
}).id;
export const BIRCH_PLANKS = register({ name: 'blockbound:birch_planks', displayName: 'Birch Planks', hardness: 2, tool: 'axe' }).id;
export const SPRUCE_LOG = register({ name: 'blockbound:spruce_log', displayName: 'Spruce Log', hardness: 2, tool: 'axe', textures: { side: 'spruce_log', top: 'spruce_log_top' } }).id;
export const SPRUCE_LEAVES = register({
  name: 'blockbound:spruce_leaves', displayName: 'Spruce Leaves', renderType: 'cutout', hardness: 0.2, tool: 'hoe',
  drops: null, tint: 'spruce',
}).id;
export const SPRUCE_PLANKS = register({ name: 'blockbound:spruce_planks', displayName: 'Spruce Planks', hardness: 2, tool: 'axe' }).id;
export const SHORT_GRASS = register({
  name: 'blockbound:short_grass', displayName: 'Short Grass', renderType: 'cross', solid: false, opaque: false,
  replaceable: true, hardness: 0, drops: null, tint: 'grass', supportedBy: PLANT_SOIL,
}).id;
export const FERN = register({
  name: 'blockbound:fern', displayName: 'Fern', renderType: 'cross', solid: false, opaque: false,
  replaceable: true, hardness: 0, drops: null, tint: 'grass', supportedBy: PLANT_SOIL,
}).id;
export const DANDELION = register({
  name: 'blockbound:dandelion', displayName: 'Dandelion', renderType: 'cross', solid: false, opaque: false,
  hardness: 0, supportedBy: PLANT_SOIL,
}).id;
export const POPPY = register({
  name: 'blockbound:poppy', displayName: 'Poppy', renderType: 'cross', solid: false, opaque: false,
  hardness: 0, supportedBy: PLANT_SOIL,
}).id;
export const DEAD_BUSH = register({
  name: 'blockbound:dead_bush', displayName: 'Dead Bush', renderType: 'cross', solid: false, opaque: false,
  replaceable: true, hardness: 0, drops: null, supportedBy: ['blockbound:sand', 'blockbound:dirt', 'blockbound:grass_block'],
}).id;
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

// Flat lookup tables for hot loops (meshing, physics, raycasting).
export const IS_SOLID = new Uint8Array(BLOCK_COUNT);
export const IS_OPAQUE = new Uint8Array(BLOCK_COUNT);
export const IS_AO = new Uint8Array(BLOCK_COUNT);
export const RENDER_TYPE = new Uint8Array(BLOCK_COUNT); // index into RENDER_TYPES
export const RENDER_TYPES: RenderType[] = ['none', 'cube', 'cutout', 'cross', 'liquid'];
for (const b of BLOCKS) {
  IS_SOLID[b.id] = b.solid ? 1 : 0;
  IS_OPAQUE[b.id] = b.opaque ? 1 : 0;
  IS_AO[b.id] = b.ao ? 1 : 0;
  RENDER_TYPE[b.id] = RENDER_TYPES.indexOf(b.renderType);
}
export const RT_NONE = 0, RT_CUBE = 1, RT_CUTOUT = 2, RT_CROSS = 3, RT_LIQUID = 4;
