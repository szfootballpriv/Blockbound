import type { BlockDef, BlockInit, Box6, FaceTextures, Horizontal, ModelBox, TorchCommon } from './blocks';

/**
 * The blocks of the Nether, and the shapes that came with them: slabs, stairs,
 * walls, gates, trapdoors, buttons and pressure plates. Called once by
 * blocks.ts while it fills the registry; everything here is plain data.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;

/** What a block with a shape of its own is, state by state. */
export type ShapeState =
  | { kind: 'slab'; base: string; half: 'bottom' | 'top' | 'double' }
  | { kind: 'stairs'; base: string; facing: Horizontal; half: 'bottom' | 'top' }
  | { kind: 'wall'; base: string }
  /** `powered`: a signal reaches it (as for doors, blocks.ts). */
  | { kind: 'gate'; base: string; facing: Horizontal; open: boolean; powered?: boolean }
  | { kind: 'trapdoor'; base: string; facing: Horizontal; half: 'bottom' | 'top'; open: boolean; powered?: boolean }
  | { kind: 'button'; base: string; face: 'floor' | 'wall' | 'ceiling'; facing: Horizontal; pressed: boolean }
  /** `power`: how much is on a weighted one that is down, 1 to 15 (1 when it is not said). */
  | { kind: 'plate'; base: string; pressed: boolean; power?: number };

/** Block id to its state, and back. */
export const SHAPE_STATE: (ShapeState | undefined)[] = [];
const byState = new Map<string, number>();
const key = (s: ShapeState): string => {
  let k = '';
  for (const f in s) if (f !== 'powered' && f !== 'power') k += `${s[f as keyof ShapeState]}|`;
  if ('powered' in s && s.powered) k += 'P';
  if (s.kind === 'plate' && s.pressed && (s.power ?? 1) > 1) k += s.power;
  return k;
};
/** Say what state a block is (while it is being registered). */
export function putShape(s: ShapeState, id: number): number { SHAPE_STATE[id] = s; byState.set(key(s), id); return id; }
/** The block with this state (which has to be registered). */
export function shapeBlock(s: ShapeState): number { return byState.get(key(s))!; }

/** A box made for something facing south, turned to face another way about the middle of the cell. In pixels. */
export function turnBox(b: Box6, facing: Horizontal): Box6 {
  const [x0, y0, z0, x1, y1, z1] = b;
  switch (facing) {
    case 'south': return [x0, y0, z0, x1, y1, z1];
    case 'north': return [16 - x1, y0, 16 - z1, 16 - x0, y1, 16 - z0];
    case 'east': return [z0, y0, 16 - x1, z1, y1, 16 - x0];
    default: return [16 - z1, y0, x0, 16 - z0, y1, x1];
  }
}
const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const six = (t: string): string[] => [t, t, t, t, t, t];
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** What a family of building blocks is cut from. */
interface Material { base: string; display: string; hardness: number; tool: 'pickaxe' | 'axe' | 'shears'; side: string; top?: string; bottom?: string }
export type Family = Material & { wall?: true; slabHardness?: number; resistance?: number; /** There are no stairs of it. */ slabOnly?: boolean; };
const FAMILIES: Family[] = [
  { base: 'nether_brick', display: 'Nether Brick', hardness: 2, tool: 'pickaxe', side: 'nether_bricks', wall: true },
  { base: 'red_nether_brick', display: 'Red Nether Brick', hardness: 2, tool: 'pickaxe', side: 'red_nether_bricks', wall: true },
  { base: 'blackstone', display: 'Blackstone', hardness: 1.5, slabHardness: 2, tool: 'pickaxe', side: 'blackstone', top: 'blackstone_top', wall: true },
  { base: 'polished_blackstone', display: 'Polished Blackstone', hardness: 2, tool: 'pickaxe', side: 'polished_blackstone', wall: true },
  { base: 'polished_blackstone_brick', display: 'Polished Blackstone Brick', hardness: 1.5, slabHardness: 2, tool: 'pickaxe', side: 'polished_blackstone_bricks', wall: true },
  { base: 'quartz', display: 'Quartz', hardness: 0.8, slabHardness: 2, tool: 'pickaxe', side: 'quartz_block_side', top: 'quartz_block_top', bottom: 'quartz_block_top' },
  { base: 'smooth_quartz', display: 'Smooth Quartz', hardness: 2, tool: 'pickaxe', side: 'quartz_block_bottom' },
  { base: 'crimson', display: 'Crimson', hardness: 2, tool: 'axe', side: 'crimson_planks' },
  { base: 'warped', display: 'Warped', hardness: 2, tool: 'axe', side: 'warped_planks' },
];
/** The two woods of the Nether. They do not burn. */
export const NETHER_WOODS = ['crimson', 'warped'] as const;
export type NetherWood = (typeof NETHER_WOODS)[number];

export interface Registrar {
  register(init: BlockInit): BlockDef;
  boxed(init: BlockInit, boxes: ModelBox[]): number;
  door(kind: NetherWood | 'iron', display: string): void;
  fence(name: string, display: string, tile: string, over?: Partial<BlockInit>): number;
  torch: TorchCommon;
  wallTorchBox: Record<Horizontal, Box6>;
  logAxes: Map<number, [number, number, number]>;
  boxes: (ModelBox[] | undefined)[];
  idOf(name: string): number; defOf(id: number): BlockDef;
}

export function registerNether({ register, boxed, door, fence, torch, wallTorchBox, logAxes, boxes: BLOCK_BOXES }: Registrar) {
  const id = (init: BlockInit) => register(init).id;
  const B = (n: string) => `blockbound:${n}`;
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  const cube = (name: string, displayName: string, hardness: number, over: Partial<BlockInit> = {}) => id({ name: B(name), displayName, hardness, ...pick, ...over });

  // --- Ground and stone ---------------------------------------------------------
  const NETHERRACK = cube('netherrack', 'Netherrack', 0.4);
  const NETHER_BRICKS = cube('nether_bricks', 'Nether Bricks', 2, { resistance: 6 });
  const RED_NETHER_BRICKS = cube('red_nether_bricks', 'Red Nether Bricks', 2, { resistance: 6 });
  cube('cracked_nether_bricks', 'Cracked Nether Bricks', 2, { resistance: 6 });
  cube('chiseled_nether_bricks', 'Chiseled Nether Bricks', 2, { resistance: 6 });
  const BLACKSTONE = cube('blackstone', 'Blackstone', 1.5, { resistance: 6, textures: { side: 'blackstone', top: 'blackstone_top' } });
  const GILDED_BLACKSTONE = cube('gilded_blackstone', 'Gilded Blackstone', 1.5, { resistance: 6 });
  const POLISHED_BLACKSTONE = cube('polished_blackstone', 'Polished Blackstone', 2, { resistance: 6 });
  const POLISHED_BLACKSTONE_BRICKS = cube('polished_blackstone_bricks', 'Polished Blackstone Bricks', 1.5, { resistance: 6 });
  const CRACKED_POLISHED_BLACKSTONE_BRICKS = cube('cracked_polished_blackstone_bricks', 'Cracked Polished Blackstone Bricks', 1.5, { resistance: 6 });
  const CHISELED_POLISHED_BLACKSTONE = cube('chiseled_polished_blackstone', 'Chiseled Polished Blackstone', 1.5, { resistance: 6 });

  /** Pillars lie along whichever axis they are put down on, like logs: [y, x, z]. */
  const pillar = (name: string, displayName: string, side: string, end: string, common: Partial<BlockInit>): [number, number, number] => {
    const base = { displayName, item: B(name), drops: B(name), ...common };
    const y = id({ ...base, name: B(name), textures: { side, top: end, bottom: end } });
    const x = id({ ...base, name: B(`${name}_x`), creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 });
    const z = id({ ...base, name: B(`${name}_z`), creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 });
    const all: [number, number, number] = [y, x, z];
    for (const i of all) logAxes.set(i, all);
    return all;
  };
  const BASALT = pillar('basalt', 'Basalt', 'basalt_side', 'basalt_top', { ...pick, hardness: 1.25, resistance: 4.2 })[0];
  const POLISHED_BASALT = pillar('polished_basalt', 'Polished Basalt', 'polished_basalt_side', 'polished_basalt_top', { ...pick, hardness: 1.25, resistance: 4.2 })[0];
  const SMOOTH_BASALT = cube('smooth_basalt', 'Smooth Basalt', 1.25, { resistance: 4.2 });
  const BONE_BLOCK = pillar('bone_block', 'Bone Block', 'bone_block_side', 'bone_block_top', { ...pick, hardness: 2 });
  const SOUL_SOIL = id({ name: B('soul_soil'), displayName: 'Soul Soil', hardness: 0.5, tool: 'shovel' });
  /** Vanilla MagmaBlock: hot to stand on (server), glowing in the dark. */
  const MAGMA_BLOCK = cube('magma_block', 'Magma Block', 0.5, { lightEmission: 3, textures: { all: 'magma_block_0' } });
  const CRYING_OBSIDIAN = cube('crying_obsidian', 'Crying Obsidian', 50, { resistance: 1200, harvestLevel: 3, lightEmission: 10 });

  // --- Ores and what is made of them ----------------------------------------------
  const NETHER_QUARTZ_ORE = cube('nether_quartz_ore', 'Nether Quartz Ore', 3, { drops: B('quartz') });
  const NETHER_GOLD_ORE = cube('nether_gold_ore', 'Nether Gold Ore', 3, { drops: B('gold_nugget') });
  const ANCIENT_DEBRIS = cube('ancient_debris', 'Ancient Debris', 30, { resistance: 1200, harvestLevel: 3, textures: { side: 'ancient_debris_side', top: 'ancient_debris_top' } });
  const NETHERITE_BLOCK = cube('netherite_block', 'Block of Netherite', 50, { resistance: 1200, harvestLevel: 3 });
  const GOLD_BLOCK = cube('gold_block', 'Block of Gold', 3, { resistance: 6, harvestLevel: 2 });
  cube('quartz_block', 'Block of Quartz', 0.8, { textures: { side: 'quartz_block_side', top: 'quartz_block_top', bottom: 'quartz_block_top' } });
  cube('smooth_quartz', 'Smooth Quartz Block', 2, { resistance: 6, textures: { all: 'quartz_block_bottom' } });
  cube('quartz_bricks', 'Quartz Bricks', 0.8);
  cube('chiseled_quartz_block', 'Chiseled Quartz Block', 0.8, { textures: { side: 'chiseled_quartz_block', top: 'chiseled_quartz_block_top' } });
  pillar('quartz_pillar', 'Quartz Pillar', 'quartz_pillar', 'quartz_pillar_top', { ...pick, hardness: 0.8 });

  // --- The two forests -------------------------------------------------------------
  const SOIL = ['crimson_nylium', 'warped_nylium', 'soul_soil', 'grass_block', 'dirt', 'coarse_dirt', 'podzol', 'farmland', ...[1, 2, 3, 4, 5, 6, 7].map((m) => `farmland_${m}`)].map(B);
  const growing = (name: string, displayName: string, over: Partial<BlockInit> = {}) => id({ name: B(name), displayName, renderType: 'cross', solid: false, opaque: false, hardness: 0, supportedBy: SOIL, ...over });
  const forest = (wood: NetherWood) => {
    const display = title(wood), wart = wood === 'crimson' ? 'nether_wart_block' : 'warped_wart_block';
    const nylium = cube(`${wood}_nylium`, `${display} Nylium`, 0.4, { drops: B('netherrack'), textures: { top: `${wood}_nylium`, bottom: 'netherrack', side: `${wood}_nylium_side` } });
    const stem = pillar(`${wood}_stem`, `${display} Stem`, `${wood}_stem_0`, `${wood}_stem_top`, { hardness: 2, tool: 'axe' });
    const hyphae = pillar(`${wood}_hyphae`, `${display} Hyphae`, `${wood}_stem_0`, `${wood}_stem_0`, { hardness: 2, tool: 'axe' });
    const planks = id({ name: B(`${wood}_planks`), displayName: `${display} Planks`, hardness: 2, resistance: 3, tool: 'axe' });
    const wartBlock = id({ name: B(wart), displayName: wood === 'crimson' ? 'Nether Wart Block' : 'Warped Wart Block', hardness: 1, tool: 'hoe' });
    const fungus = growing(`${wood}_fungus`, `${display} Fungus`, { selectionBox: [4 / 16, 0, 4 / 16, 12 / 16, 9 / 16, 12 / 16] });
    const roots = growing(`${wood}_roots`, `${display} Roots`, { replaceable: true, selectionBox: [2 / 16, 0, 2 / 16, 14 / 16, 13 / 16, 14 / 16] });
    door(wood, `${display} Door`);
    const fenceId = fence(`${wood}_fence`, `${display} Fence`, `${wood}_planks`);
    return { nylium, stem, hyphae, planks, wartBlock, fungus, roots, fence: fenceId };
  };
  const CRIMSON = forest('crimson'), WARPED = forest('warped');
  const NETHER_SPROUTS = growing('nether_sprouts', 'Nether Sprouts', { replaceable: true, tool: 'shears', drops: null, selectionBox: [2 / 16, 0, 2 / 16, 14 / 16, 3 / 16, 14 / 16] });
  const SHROOMLIGHT = id({ name: B('shroomlight'), displayName: 'Shroomlight', hardness: 1, tool: 'hoe', lightEmission: 15 });
  const NETHER_BRICK_FENCE = fence('nether_brick_fence', 'Nether Brick Fence', 'nether_bricks', { ...pick, resistance: 6 });

  /**
   * Vines that grow from their tip (vanilla GrowingPlantHeadBlock): weeping
   * ones down from a ceiling, twisting ones up from the ground. A tip that has
   * reached its length stays as it is; all that is not the tip is the plant.
   */
  const vines = (name: string, displayName: string, survive: 'hanging' | 'standing') => {
    const common = { displayName, renderType: 'cross' as const, solid: false, opaque: false, hardness: 0, survive, item: B(name), drops: B(name) };
    const box: Box6 = survive === 'hanging' ? [4 / 16, 9 / 16, 4 / 16, 12 / 16, 1, 12 / 16] : [4 / 16, 0, 4 / 16, 12 / 16, 15 / 16, 12 / 16];
    const stalk: Box6 = survive === 'hanging' ? [1 / 16, 0, 1 / 16, 15 / 16, 1, 15 / 16] : [4 / 16, 0, 4 / 16, 12 / 16, 1, 12 / 16];
    const tip = id({ ...common, name: B(name), selectionBox: box });
    const still = id({ ...common, name: B(`${name}_still`), creative: false, selectionBox: box, textures: { all: name } });
    const plant = id({ ...common, name: B(`${name}_plant`), creative: false, selectionBox: stalk });
    return { tip, still, plant };
  };
  const WEEPING_VINES = vines('weeping_vines', 'Weeping Vines', 'hanging');
  const TWISTING_VINES = vines('twisting_vines', 'Twisting Vines', 'standing');

  // --- Fire and light that souls feed --------------------------------------------------
  const SOUL_FIRE = id({
    name: B('soul_fire'), displayName: 'Soul Fire', renderType: 'fire', solid: false, opaque: false, replaceable: true, hardness: 0, drops: null, item: null, creative: false,
    survive: 'soul_fire', lightEmission: 10, selectable: false, textures: { all: 'soul_fire_0' },
  });
  const soul = { ...torch, displayName: 'Soul Torch', lightEmission: 10, textures: { all: 'soul_torch' }, item: B('soul_torch'), drops: B('soul_torch') };
  const SOUL_TORCH = id({ ...soul, name: B('soul_torch'), selectionBox: [6 / 16, 0, 6 / 16, 10 / 16, 10 / 16, 10 / 16] });
  const SOUL_WALL_TORCHES = {} as Record<Horizontal, number>;
  for (const attach of ['north', 'south', 'east', 'west'] as const)
    SOUL_WALL_TORCHES[attach] = id({ ...soul, name: B(`soul_wall_torch_${attach}`), attach, creative: false, selectionBox: wallTorchBox[attach] });

  // --- Portals, anchors and spawners ------------------------------------------------------
  /** The sheet of a portal (vanilla NetherPortalBlock) by the way its frame runs: along x, or along z. */
  const portal = (axis: 'x' | 'z') => id({
    name: B(axis === 'x' ? 'nether_portal' : 'nether_portal_z'), displayName: 'Nether Portal', renderType: 'portal', solid: false, opaque: false, hardness: -1, resistance: 0,
    drops: null, item: null, creative: false, survive: 'portal', lightEmission: 11, textures: { all: 'nether_portal_0' },
    selectionBox: axis === 'x' ? [0, 0, 6 / 16, 1, 1, 10 / 16] : [6 / 16, 0, 0, 10 / 16, 1, 1],
  });
  const NETHER_PORTAL_X = portal('x'), NETHER_PORTAL_Z = portal('z');
  /** Respawn anchors by how many glowstones are in them, 0 to 4. */
  const RESPAWN_ANCHORS = [0, 1, 2, 3, 4].map((charge) => cube(charge ? `respawn_anchor_${charge}` : 'respawn_anchor', 'Respawn Anchor', 50, {
    resistance: 1200, harvestLevel: 3, lightEmission: [0, 3, 7, 11, 15][charge], creative: !charge, item: B('respawn_anchor'), drops: B('respawn_anchor'),
    textures: { side: `respawn_anchor_side${charge}`, top: charge ? 'respawn_anchor_top_0' : 'respawn_anchor_top_off', bottom: 'respawn_anchor_bottom' },
  }));
  const SPAWNER = id({ name: B('spawner'), displayName: 'Monster Spawner', renderType: 'cutout', ...pick, hardness: 5, drops: null, cullsSelf: true, ao: false, lightOpacity: 1 });

  /** The skull of a wither skeleton, on the ground or on a wall (then facing away from it). */
  const SKULLS = { floor: {}, wall: {} } as Record<'floor' | 'wall', Record<Horizontal, number>>;
  for (const on of ['floor', 'wall'] as const) for (const facing of FACINGS) {
    const box = turnBox(on === 'floor' ? [4, 0, 4, 12, 8, 12] : [4, 4, 0, 12, 12, 8], facing), front = 'wither_skeleton_skull_front', side = 'wither_skeleton_skull_side', top = 'wither_skeleton_skull_top';
    const first = on === 'floor' && facing === 'south';
    SKULLS[on][facing] = boxed({
      name: B(first ? 'wither_skeleton_skull' : `wither_skeleton_skull_${on}_${facing}`), displayName: 'Wither Skeleton Skull', hardness: 1, facing, creative: first,
      item: B('wither_skeleton_skull'), drops: B('wither_skeleton_skull'), textures: { all: side }, selectionBox: cell(box), collisionBox: cell(box),
    }, [{ box, tiles: [facing === 'east' ? front : side, facing === 'west' ? front : side, top, top, facing === 'south' ? front : side, facing === 'north' ? front : side], uv: [4, 0, 4, 12, 8, 12] }]);
  }

  registerShapes({ register, boxed, boxes: BLOCK_BOXES }, FAMILIES, NETHER_WOODS, [['crimson', 'crimson_planks'], ['warped', 'warped_planks'], ['polished_blackstone', 'polished_blackstone']]);

  return {
    NETHERRACK, NETHER_BRICKS, RED_NETHER_BRICKS, BLACKSTONE, GILDED_BLACKSTONE, POLISHED_BLACKSTONE, POLISHED_BLACKSTONE_BRICKS, CRACKED_POLISHED_BLACKSTONE_BRICKS, CHISELED_POLISHED_BLACKSTONE,
    BASALT, POLISHED_BASALT, SMOOTH_BASALT, BONE_BLOCK, SOUL_SOIL, MAGMA_BLOCK, CRYING_OBSIDIAN, NETHER_QUARTZ_ORE, NETHER_GOLD_ORE, ANCIENT_DEBRIS, NETHERITE_BLOCK, GOLD_BLOCK,
    CRIMSON, WARPED, NETHER_SPROUTS, SHROOMLIGHT, NETHER_BRICK_FENCE, WEEPING_VINES, TWISTING_VINES, SOUL_FIRE, SOUL_TORCH, SOUL_WALL_TORCHES,
    NETHER_PORTAL_X, NETHER_PORTAL_Z, RESPAWN_ANCHORS, SPAWNER, SKULLS,
  };
}

/**
 * Slabs, stairs, walls, gates, trapdoors, buttons and pressure plates.
 * `burns` for the woods of the overworld, which catch fire (vanilla
 * FireBlock.bootStrap: 5 to light, 20 to burn away).
 */
export function registerShapes({ register, boxed, boxes: BLOCK_BOXES }: Pick<Registrar, 'register' | 'boxed' | 'boxes'>, families: readonly Family[], woods: readonly string[], pressed: readonly (readonly [string, string])[], burns = false): void {
  const B = (n: string) => `blockbound:${n}`;
  const id = (init: BlockInit) => register(init).id;
  const flammable = burns ? { igniteOdds: 5, burnOdds: 20 } : {};
  // --- Shapes cut from the building blocks ---------------------------------------------------
  const put = putShape;
  const faces = (m: Material): Partial<FaceTextures> & { all: string } => ({ all: m.side, ...(m.top ? { top: m.top, bottom: m.bottom ?? m.top } : {}) });
  const tiles = (m: Material): string[] => [m.side, m.side, m.top ?? m.side, m.bottom ?? m.top ?? m.side, m.side, m.side];

  for (const m of families) {
    const needs = m.tool === 'pickaxe', common = { ...(needs ? {} : flammable), tool: m.tool, requiresTool: needs, resistance: m.resistance ?? 6, textures: faces(m) };
    // Slabs: the lower half, the upper half, and both in one block.
    const slab = `${m.base}_slab`, slabs = { ...common, displayName: `${m.display} Slab`, hardness: m.slabHardness ?? m.hardness, item: B(slab), drops: B(slab) };
    for (const half of ['bottom', 'top'] as const) {
      const box: Box6 = half === 'bottom' ? [0, 0, 0, 16, 8, 16] : [0, 8, 0, 16, 16, 16];
      put({ kind: 'slab', base: m.base, half }, boxed({ ...slabs, name: B(half === 'bottom' ? slab : `${slab}_top`), creative: half === 'bottom', selectionBox: cell(box), collisionBox: cell(box) }, [{ box, tiles: tiles(m) }]));
    }
    put({ kind: 'slab', base: m.base, half: 'double' }, id({ ...slabs, name: B(`${slab}_double`), creative: false }));
    if (m.slabOnly) continue;
    // Stairs by the side their step is on and which way up. The shape at a corner comes from the neighbours (shapes.ts).
    const stairs = `${m.base}_stairs`;
    for (const half of ['bottom', 'top'] as const) for (const facing of ['north', 'south', 'east', 'west'] as const) {
      const first = half === 'bottom' && facing === 'north';
      const i = put({ kind: 'stairs', base: m.base, facing, half }, id({
        ...common, name: B(first ? stairs : `${stairs}_${facing}${half === 'top' ? '_top' : ''}`), displayName: `${m.display} Stairs`, hardness: m.hardness, renderType: 'stairs', solid: true, opaque: false, ao: false,
        creative: first, item: B(stairs), drops: B(stairs),
      }));
      // As an item: a plain flight with its step at the back.
      BLOCK_BOXES[i] = [{ box: [0, 0, 0, 16, 8, 16], tiles: tiles(m) }, { box: [0, 8, 0, 16, 16, 8], tiles: tiles(m) }];
    }
    if (m.wall) {
      const wall = `${m.base}_wall`;
      const i = put({ kind: 'wall', base: m.base }, id({
        ...common, name: B(wall), displayName: `${m.display} Wall`, hardness: m.hardness, renderType: 'wall', solid: true, opaque: false, ao: false,
        selectionBox: [4 / 16, 0, 4 / 16, 12 / 16, 1, 12 / 16], collisionBox: [4 / 16, 0, 4 / 16, 12 / 16, 1.5, 12 / 16],
      }));
      BLOCK_BOXES[i] = [{ box: [5, 0, 0, 11, 14, 16], tiles: tiles(m) }, { box: [4, 0, 4, 12, 16, 12], tiles: tiles(m) }];
    }
  }

  for (const wood of woods) {
    const display = title(wood), plank = `${wood}_planks`, t = six(plank);
    const common = { tool: 'axe' as const, resistance: 3, textures: { all: plank } }; // (gates burn; trapdoors, buttons and plates do not)
    // Gates (vanilla FenceGateBlock): shut they are as high as a fence to a body, open they are nothing.
    const post: Box6[] = [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9]];
    const shut: Box6[] = [[6, 6, 7, 8, 15, 9], [8, 6, 7, 10, 15, 9], [2, 6, 7, 6, 9, 9], [2, 12, 7, 6, 15, 9], [10, 6, 7, 14, 9, 9], [10, 12, 7, 14, 15, 9]];
    const ajar: Box6[] = [[0, 6, 13, 2, 15, 15], [14, 6, 13, 16, 15, 15], [0, 6, 9, 2, 9, 13], [0, 12, 9, 2, 15, 13], [14, 6, 9, 16, 9, 13], [14, 12, 9, 16, 15, 13]];
    for (const open of [false, true]) for (const facing of FACINGS) {
      const first = !open && facing === 'south';
      put({ kind: 'gate', base: wood, facing, open }, boxed({
        ...common, ...flammable, name: B(first ? `${wood}_fence_gate` : `${wood}_fence_gate_${facing}${open ? '_open' : ''}`), displayName: `${display} Fence Gate`, hardness: 2, creative: first,
        item: B(`${wood}_fence_gate`), drops: B(`${wood}_fence_gate`), facing, solid: !open,
        selectionBox: cell(turnBox([0, 0, 6, 16, 16, 10], facing)), collisionBox: open ? null : cell(turnBox([0, 0, 6, 16, 24, 10], facing)),
      }, [...post, ...(open ? ajar : shut)].map((box) => ({ box: turnBox(box, facing), tiles: t }))));
    }
    trapdoors({ boxed }, wood, `${display} Trapdoor`, common);
  }

  // Buttons and pressure plates (vanilla ButtonBlock, PressurePlateBlock): what they touch opens while they are down.
  for (const [base, tile] of pressed) {
    const hard = 0.5, stone = !tile.endsWith('_planks'), display = title(base);
    const common = { tool: stone ? 'pickaxe' as const : 'axe' as const, hardness: hard, textures: { all: tile }, resistance: 0.5 };
    // The weighted ones of gold and iron have no button to go with them.
    if (!base.endsWith('_weighted')) for (const pressed of [false, true]) for (const face of ['floor', 'wall', 'ceiling'] as const) for (const facing of FACINGS) {
      const h = pressed ? 1 : 2;
      const box = turnBox(face === 'wall' ? [5, 6, 0, 11, 10, h] : face === 'floor' ? [5, 0, 6, 11, h, 10] : [5, 16 - h, 6, 11, 16, 10], facing);
      const first = !pressed && face === 'floor' && facing === 'south', name = `${base}_button`;
      put({ kind: 'button', base, face, facing, pressed }, boxed({
        ...common, name: B(first ? name : `${name}_${face}_${facing}${pressed ? '_pressed' : ''}`), displayName: `${display} Button`, creative: first, item: B(name), drops: B(name), facing,
        survive: 'attached', solid: false, collisionBox: null, selectionBox: cell(box),
      }, [{ box, tiles: six(tile) }]));
    }
    for (const pressed of [false, true]) {
      const box: Box6 = [1, 0, 1, 15, pressed ? 0.5 : 1, 15], name = `${base}_pressure_plate`;
      put({ kind: 'plate', base, pressed }, boxed({
        ...common, name: B(pressed ? `${name}_pressed` : name), displayName: `${display} Pressure Plate`, creative: !pressed, item: B(name), drops: B(name),
        survive: 'plate', solid: false, collisionBox: null, selectionBox: cell(box), requiresTool: stone,
      }, [{ box, tiles: six(tile) }]));
    }
  }
}

/** Trapdoors (vanilla TrapDoorBlock): three pixels thick, low or high in the cell; open, they stand against the side they do not face. */
export function trapdoors({ boxed }: Pick<Registrar, 'boxed'>, base: string, displayName: string, common: Partial<BlockInit>, tile = `${base}_trapdoor`): void {
  const B = (n: string) => `blockbound:${n}`, name = `${base}_trapdoor`;
  for (const open of [false, true]) for (const half of ['bottom', 'top'] as const) for (const facing of FACINGS) {
    const first = !open && half === 'bottom' && facing === 'south';
    const box: Box6 = open ? turnBox([0, 0, 0, 16, 16, 3], facing) : half === 'bottom' ? [0, 0, 0, 16, 3, 16] : [0, 13, 0, 16, 16, 16];
    putShape({ kind: 'trapdoor', base, facing, half, open }, boxed({
      hardness: 3, ...common, name: B(first ? name : `${name}_${half}_${facing}${open ? '_open' : ''}`), displayName, creative: first, item: B(name), drops: B(name), facing,
      textures: { all: tile }, selectionBox: cell(box), collisionBox: cell(box),
    }, [{ box, tiles: six(tile) }]));
  }
}
