import * as B from '../world/blocks';
import { AIR, BLOCKS, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, LILY_PAD, furnaceFacing, getBlock } from '../world/blocks';
import { WORLD_HEIGHT } from '../world/constants';
import type { World } from '../world/World';
import { PLAYER_WIDTH, boxesIntersect, poseHeight } from '../player/physics';
import { IS_SHAPED, shapeBoxes } from '../world/shapes';
import { ATTACH_STEP, canSurvive, partnerOf, vineForSide } from '../world/rules';

/**
 * Where a block would go and which one it would be, for whoever places it.
 * The server does what it says; a client on a server elsewhere shows it
 * already while its message is still on the way.
 */
export interface Placer { x: number; y: number; z: number; yaw: number; pitch: number; sneaking: boolean }
export interface Placement {
  x: number; y: number; z: number;
  def: B.BlockDef;
  existing: number;
  /** The upper half of a two-tall plant, or -1. */
  upper: number;
  /** A chest beside it that becomes the other half of a double one: x, z, block. */
  joins: [number, number, number] | null;
  bedHead: [number, number, number, number] | null;
  /** What it keeps bodies out of, within its cell. */
  boxes: readonly B.Box6[];
}
/** Doors go their own way. */
export interface DoorPlacement { door: number; x: number; y: number; z: number; existing: number }

/** A placement, or why there is none (null: for no reason worth telling). */
export function planPlacement(world: World, p: Placer, block: number, x: number, y: number, z: number, face: number, inReach: () => boolean, may?: (x: number, y: number, z: number) => boolean, height = 0): Placement | DoorPlacement | string | null {
  const clicked = world.getBlock(x, y, z);
  let def = BLOCKS[block];
  // Lily pads and frogspawn are placed on the surface of still water (clients target water for them).
  const onWater = (def.id === LILY_PAD || def.id === B.FROGSPAWN) && FLUID_KIND[clicked] === FLUID_WATER && FLUID_LEVEL[clicked] === 0;
  if (!onWater && (clicked === AIR || !getBlock(clicked).selectable)) return 'no target';
  if (!inReach()) return 'out of reach';
  // Another turtle egg joins the ones already there, up to four (vanilla TurtleEggBlock.canBeReplaced).
  const laying = def.id === B.TURTLE_EGG;
  const roomy = (id: number) => (B.EGG_STATE[id]?.eggs ?? 4) < 4;
  // A slab fills up the other half of one like it: clicked on its open side, or put into its cell from beside it (vanilla SlabBlock.canBeReplaced).
  const slab = B.SHAPE_STATE[def.id], cut = slab?.kind === 'slab' ? slab : null;
  const halfOf = (id: number) => { const s = B.SHAPE_STATE[id]; return cut && s?.kind === 'slab' && s.base === cut.base && s.half !== 'double' ? s.half : null; };
  const open = halfOf(clicked), upperClick = height > 0.5, side = face !== 2 && face !== 3;
  const fills = open === 'bottom' ? face === 2 || (side && upperClick) : open === 'top' ? face === 3 || (side && !upperClick) : false;
  const [tx, ty, tz] = fills ? [x, y, z] : onWater ? [x, y + 1, z] : laying && !p.sneaking && roomy(clicked) ? [x, y, z] : placementTarget(world, x, y, z, face);
  if (ty < 0 || ty >= WORLD_HEIGHT || !world.isLoadedAt(tx, tz) || (may && !may(tx, ty, tz))) return null;
  const existing = world.getBlock(tx, ty, tz);
  const existingDef = getBlock(existing);
  const joined = laying && roomy(existing) ? B.EGG_STATE[existing]! : null;
  if (joined) def = BLOCKS[B.TURTLE_EGGS[joined.eggs + 1][joined.hatch]];
  else if (cut && halfOf(existing)) def = BLOCKS[B.shapeBlock({ ...cut, half: 'double' })];
  else if (!existingDef.replaceable) return 'occupied';
  if (!joined && B.SHAPE_STATE[def.id]) def = shaped(def, p, face, height) ?? def;
  // A skull looks at whoever puts it down, or away from its wall (vanilla SkullBlock and WallSkullBlock).
  if (def.id === B.SKULLS.floor.south) def = BLOCKS[face === 2 || face === 3 ? B.SKULLS.floor[OPPOSITE[lookOf(p.yaw)]] : B.SKULLS.wall[FACE_SIDE[face]!]];
  // Vines take the variant that hangs on the clicked block's face.
  if (def.survive === 'vine') {
    const v = vineForSide(face ^ 1);
    if (v < 0) return 'needs support';
    def = BLOCKS[v];
  }
  // Torches: on the clicked side of a wall, or standing on the floor (vanilla StandingAndWallBlockItem).
  if (def.survive === 'torch') {
    const t = torchFor(world, tx, ty, tz, face, p.yaw, def.id === B.SOUL_TORCH);
    if (t < 0) return 'needs support';
    def = BLOCKS[t];
  }
  // Bamboo (vanilla BambooStalkBlock.getStateForPlacement): a shoot on the ground, on a cane another block as thick as it.
  if (def.survive === 'bamboo') {
    const below = world.getBlock(tx, ty - 1, tz), cane = B.BAMBOO_STATE[below], over = B.BAMBOO_STATE[world.getBlock(tx, ty + 1, tz)];
    def = BLOCKS[cane ? B.bamboo(cane.thick) : below === B.BAMBOO_SAPLING ? B.bamboo(false) : over ? B.bamboo(over.thick) : B.BAMBOO_SAPLING];
  }
  // Doors: the lower half here, the upper above, facing the way the player looks (vanilla DoorBlock.getStateForPlacement).
  if (def.survive === 'door') return { door: def.id, x: tx, y: ty, z: tz, existing };
  // Beds: the foot here, the head one block further in the look direction.
  let bedHead: [number, number, number, number] | null = null;
  if (def.survive === 'bed') {
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
    const facing = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'east' : 'west') : (lz > 0 ? 'south' : 'north');
    const [fx, fz] = B.FACING_STEP[facing];
    const hx = tx + fx, hz = tz + fz;
    const hd = getBlock(world.getBlock(hx, ty, hz));
    if (!world.isLoadedAt(hx, hz) || !hd.replaceable || hd.fluid) return 'occupied';
    def = BLOCKS[B.bedBlock('foot', facing)];
    bedHead = [hx, ty, hz, B.bedBlock('head', facing)];
  }
  // Logs lie along the axis of the clicked face (vanilla RotatedPillarBlock.getStateForPlacement).
  const axes = B.LOG_AXES.get(def.id);
  if (axes) def = BLOCKS[axes[face === 0 || face === 1 ? 1 : face === 4 || face === 5 ? 2 : 0]];
  // Furnaces face the player (vanilla: the opposite of the horizontal look direction).
  if (def.menu === 'furnace') {
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
    const facing = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south');
    def = BLOCKS[B.FACING_OF[def.id]?.[facing] ?? furnaceFacing(facing)];
  } else if (B.FACING_OF[def.id]) {
    // So do looms, stonecutters, grindstones and barrels; a barrel put down looking down stands up (vanilla getNearestLookingDirection).
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw), way = B.FACING_OF[def.id]!;
    const steep = way.up !== undefined && Math.abs(Math.sin(p.pitch)) > Math.cos(p.pitch) * Math.max(Math.abs(lx), Math.abs(lz));
    def = BLOCKS[way[steep ? 'up' : Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south')]];
  }
  // So do bee nests and hives, with their hole towards whoever puts them down.
  const hive = B.HIVE_STATE[def.id];
  if (hive) {
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
    def = BLOCKS[B.hiveBlock({ ...hive, facing: Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south') })];
  }
  // Chests face the player too, and join a single one beside them that faces the same way.
  let joins: [number, number, number] | null = null;
  if (def.menu === 'chest') {
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
    const st = chestPlacement(world, tx, ty, tz, face, Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south'), p.sneaking);
    def = BLOCKS[B.chestBlock(st.facing, st.type)];
    const step = B.chestPartnerStep(st);
    if (step) joins = [tx + step[0], tz + step[1], B.chestBlock(st.facing, st.type === 'left' ? 'right' : 'left')];
  }
  if (def.survive === 'seagrass') {
    // vanilla SeagrassBlock.getStateForPlacement: only where there is a full block of water.
    if (FLUID_KIND[existing] !== FLUID_WATER || (FLUID_LEVEL[existing] !== 0 && FLUID_LEVEL[existing] !== 8)) return 'needs water';
  } else if (def.survive !== 'none' && existingDef.fluid) return 'needs dry ground';
  if (!canSurvive(world, tx, ty, tz, def.id) && def.survive !== 'double_lower' && def.survive !== 'bed') return 'needs support';
  // Two-tall plants need room for the upper half.
  let upper = -1;
  if (def.survive === 'double_lower') {
    const below = world.getBlock(tx, ty - 1, tz);
    const sup = def.supportedBy?.includes(getBlock(below).name);
    const above = getBlock(world.getBlock(tx, ty + 1, tz));
    if (!sup) return 'needs support';
    if (ty + 1 >= WORLD_HEIGHT || !above.replaceable || above.fluid) return 'occupied';
    upper = partnerOf(def.id);
  }
  const boxes = !def.solid || !def.collisionBox ? [] : IS_SHAPED[def.id] ? shapeBoxes(def.id, (dx, dy, dz) => world.getBlockOr(tx + dx, ty + dy, tz + dz, AIR), true) : [def.collisionBox];
  return { x: tx, y: ty, z: tz, def, existing, upper, joins, bedHead, boxes };
}

/** The way someone looks, along the ground. */
export function lookOf(yaw: number): B.Horizontal {
  const lx = -Math.sin(yaw), lz = -Math.cos(yaw);
  return Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'east' : 'west') : lz > 0 ? 'south' : 'north';
}
const OPPOSITE: Record<B.Horizontal, B.Horizontal> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** The side a face of a block is on (null: its top or bottom). */
const FACE_SIDE = ['east', 'west', null, null, 'south', 'north'] as const;

/** Which way round slabs, stairs, gates, trapdoors and buttons go in (each one's vanilla getStateForPlacement). */
function shaped(def: B.BlockDef, p: Placer, face: number, height: number): B.BlockDef | null {
  const s = B.SHAPE_STATE[def.id]!, look = lookOf(p.yaw), wall = FACE_SIDE[face];
  /** The half that was clicked: over something the lower, under something the upper. */
  const half = face === 2 || (wall && height <= 0.5) ? 'bottom' : 'top';
  switch (s.kind) {
    case 'slab': return s.half === 'double' ? def : BLOCKS[B.shapeBlock({ ...s, half })];
    case 'stairs': return BLOCKS[B.shapeBlock({ ...s, facing: look, half })];
    case 'gate': return BLOCKS[B.shapeBlock({ ...s, facing: look })];
    case 'trapdoor': return BLOCKS[B.shapeBlock({ ...s, facing: wall ?? OPPOSITE[look], half })];
    case 'button': return BLOCKS[B.shapeBlock({ ...s, face: wall ? 'wall' : face === 2 ? 'floor' : 'ceiling', facing: wall ?? look })];
    default: return def;
  }
}

/** Would it stand in someone? */
export function blockedBy(pl: Placement, o: { x: number; y: number; z: number; sneaking: boolean }): boolean {
  const { bedHead, boxes } = pl;
  if (!boxes.length) return false;
  const h = PLAYER_WIDTH / 2, body = { minX: o.x - h, minY: o.y, minZ: o.z - h, maxX: o.x + h, maxY: o.y + poseHeight(o.sneaking), maxZ: o.z + h };
  return [[pl.x, pl.y, pl.z], ...(bedHead ? [bedHead] : [])].some(([bx, by, bz]) => boxes.some((c) => boxesIntersect({ minX: bx + c[0], minY: by + c[1], minZ: bz + c[2], maxX: bx + c[3], maxY: by + c[4], maxZ: bz + c[5] }, body)));
}

/** Where a block would go when using the item on (x,y,z) face `face`. */
export function placementTarget(world: World, x: number, y: number, z: number, face: number): [number, number, number] {
  if (getBlock(world.getBlock(x, y, z)).replaceable) return [x, y, z];
  const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
  return [x + n[0], y + n[1], z + n[2]];
}

/**
 * Which way a new chest faces and whether it makes a double one (vanilla
 * ChestBlock.getStateForPlacement). Sneaking keeps it single, except when
 * clicking the side of another chest, which it then joins.
 */
export function chestPlacement(world: World, x: number, y: number, z: number, face: number, facing: B.Horizontal, sneaking: boolean): B.ChestState {
  /** The way a single chest on that side faces, or null. */
  const single = (side: B.Horizontal) => {
    const [dx, dz] = B.FACING_STEP[side], st = B.CHEST_STATE[world.getBlock(x + dx, y, z + dz)];
    return st?.type === 'single' ? st.facing : null;
  };
  if (sneaking) {
    const towards = (['west', 'east', null, null, 'north', 'south'] as const)[face];
    const f = towards && single(towards);
    if (f && (B.FACING_STEP[f][0] !== 0) !== (B.FACING_STEP[towards][0] !== 0)) return { facing: f, type: B.COUNTER_CLOCKWISE[f] === towards ? 'right' : 'left' };
    return { facing, type: 'single' };
  }
  if (single(B.CLOCKWISE[facing]) === facing) return { facing, type: 'left' };
  if (single(B.COUNTER_CLOCKWISE[facing]) === facing) return { facing, type: 'right' };
  return { facing, type: 'single' };
}

/**
 * The torch block for placing at (x, y, z) after clicking `face`: against
 * the clicked wall, else standing, else against another wall, preferring the
 * one the player faces (vanilla getNearestLookingDirections). -1: nowhere.
 */
export function torchFor(world: World, x: number, y: number, z: number, face: number, yaw: number, soul = false): number {
  const FLOOR = soul ? B.SOUL_TORCH : B.TORCH, WALL = soul ? B.SOUL_WALL_TORCHES : B.WALL_TORCHES;
  const lx = -Math.sin(yaw), lz = -Math.cos(yaw);
  const byLook = (['east', 'west', 'south', 'north'] as const)
    .map((a) => ({ a, d: ATTACH_STEP[a][0] * lx + ATTACH_STEP[a][1] * lz }))
    .sort((p, q) => q.d - p.d).map((e) => e.a);
  // Clicked side face: the support is behind the new torch (face index: east, west, up, down, south, north).
  const clickedWall = (['west', 'east', null, null, 'north', 'south'] as const)[face] ?? null;
  const order: number[] = [];
  if (clickedWall) order.push(WALL[clickedWall], FLOOR);
  else if (face === 2) order.push(FLOOR, ...byLook.map((a) => WALL[a]));
  else order.push(...byLook.map((a) => WALL[a]), FLOOR);
  for (const id of order) if (canSurvive(world, x, y, z, id)) return id;
  return -1;
}
