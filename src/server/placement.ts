import * as B from '../world/blocks';
import { AIR, BLOCKS, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, LILY_PAD, furnaceFacing, getBlock } from '../world/blocks';
import type { World } from '../world/World';
import { PLAYER_WIDTH, boxesIntersect, poseHeight } from '../player/physics';
import { IS_SHAPED, shapeBoxes } from '../world/shapes';
import { DX, DY, DZ, wayOf } from '../world/signals';
import { backs, heartState, paleCarpet, smallLeafStands, soaked, spikePart, wetSource, withFace } from '../world/growths';
import { TOO_FAR, scaffoldDistance, scaffoldHere } from '../world/scaffolds';
import { ORIENTATIONS, type Orientation } from '../world/restBlocks';
import { ATTACH_STEP, canSurvive, fullCube, partnerOf, sturdyBottom, vineForSide } from '../world/rules';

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
  /** How many candles stand here, if one more can join them (vanilla CandleBlock.canBeReplaced). */
  const candles = (id: number) => { const c = B.stOf(id, 'candle'); return c && c.count < 4 && B.stOf(def.id, 'candle')?.colour === c.colour ? c : null; };
  /** What more of the same can join, up to four in a cell: petals, wildflowers, fallen leaves, sea pickles. */
  const more = (id: number): number | null => {
    const a = B.ST_STATE[def.id], b = B.ST_STATE[id];
    if (a?.kind === 'petals' && b?.kind === 'petals' && a.of === b.of && b.amount < 4) return B.stBlock({ ...b, amount: b.amount + 1 });
    // vanilla LightBlock.useWithoutItem: with light in hand it is a step brighter each time, and after the brightest dark.
    if (a?.kind === 'light' && b?.kind === 'light') return B.stBlock({ ...b, level: (b.level + 1) % 16 });
    if (a?.kind === 'pickle' && b?.kind === 'pickle' && b.count < 4) return B.stBlock({ ...b, count: b.count + 1 });
    return null;
  };
  const onWater = (def.id === LILY_PAD || def.id === B.FROGSPAWN) && FLUID_KIND[clicked] === FLUID_WATER && FLUID_LEVEL[clicked] === 0;
  const light = def.item === 'blockbound:light' && B.stOf(clicked, 'light');
  if (!onWater && !light && (clicked === AIR || !getBlock(clicked).selectable)) return 'no target';
  if (!inReach()) return 'out of reach';
  // Another turtle egg joins the ones already there, up to four (vanilla TurtleEggBlock.canBeReplaced).
  const laying = def.id === B.TURTLE_EGG;
  const roomy = (id: number) => (B.EGG_STATE[id]?.eggs ?? 4) < 4;
  // A slab fills up the other half of one like it: clicked on its open side, or put into its cell from beside it (vanilla SlabBlock.canBeReplaced).
  const slab = B.SHAPE_STATE[def.id], cut = slab?.kind === 'slab' ? slab : null;
  const halfOf = (id: number) => { const s = B.SHAPE_STATE[id]; return cut && s?.kind === 'slab' && s.base === cut.base && s.half !== 'double' ? s.half : null; };
  const open = halfOf(clicked), upperClick = height > 0.5, side = face !== 2 && face !== 3;
  const fills = open === 'bottom' ? face === 2 || (side && upperClick) : open === 'top' ? face === 3 || (side && !upperClick) : false;
  const poles = B.stOf(def.id, 'scaffolding') ? scaffoldSpot(world, p, x, y, z, face) : undefined;
  if (poles === null) return 'needs support';
  const [tx, ty, tz] = poles ?? (fills ? [x, y, z] : onWater ? [x, y + 1, z] : !p.sneaking && ((laying && roomy(clicked)) || candles(clicked) || more(clicked) !== null) ? [x, y, z] : placementTarget(world, x, y, z, face));
  if (ty < world.minY || ty >= world.maxY || !world.isLoadedAt(tx, tz) || (may && !may(tx, ty, tz))) return null;
  const existing = world.getBlock(tx, ty, tz);
  const existingDef = getBlock(existing);
  const joined = laying && roomy(existing) ? B.EGG_STATE[existing]! : null;
  if (joined) def = BLOCKS[B.TURTLE_EGGS[joined.eggs + 1][joined.hatch]];
  else if (candles(existing)) def = BLOCKS[B.stBlock({ ...candles(existing)!, count: candles(existing)!.count + 1 })];
  else if (more(existing) !== null) def = BLOCKS[more(existing)!];
  else if (cut && halfOf(existing)) def = BLOCKS[B.shapeBlock({ ...cut, half: 'double' })];
  // Lichen goes on to another side of the cell it is in (vanilla MultifaceBlock.canBeReplaced).
  else if (!existingDef.replaceable) return 'occupied';
  if (B.RS_STATE[def.id]) {
    const id = wired(world, p, def.id, tx, ty, tz, face);
    if (id < 0) return 'needs support';
    def = BLOCKS[id];
  }
  if (!joined && B.SHAPE_STATE[def.id]) def = shaped(def, p, face, height) ?? def;
  // A skull looks at whoever puts it down, or away from its wall (vanilla SkullBlock and WallSkullBlock).
  if (def.id === B.SKULLS.floor.south) def = BLOCKS[face === 2 || face === 3 ? B.SKULL_TURNS[turnTo(p.yaw)] : B.SKULLS.wall[FACE_SIDE[face]!]];
  const st = B.ST_STATE[def.id];
  if (st && more(existing) === null) {
    const id = structural(world, p, st, tx, ty, tz, face);
    if (id === null) return 'needs support';
    if (id >= 0) def = BLOCKS[id];
  }
  // vanilla ShulkerBoxBlock: its lid is on the side away from what was clicked.
  if (B.IS_SHULKER_BOX[def.id]) def = BLOCKS[B.FACING_OF[def.id]![FACE_WAY[face]]!];
  const sign = B.SIGN_STATE[def.id], banner = B.BANNER_STATE[def.id];
  if (sign || banner) {
    const at = sign?.hanging ? hangingSign(world, tx, ty, tz, face, p, sign.wood) : upright(world, tx, ty, tz, face, p, sign ? (on, turn, side) => B.blockIdByName(`blockbound:${sign.wood}_${on === 'wall' ? `wall_sign_${side}` : turn ? `sign_${turn}` : 'sign'}`) : (on, turn) => B.bannerBlock({ colour: banner!.colour, on, turn }));
    if (at < 0) return 'needs support';
    def = BLOCKS[at];
  }
  // A lantern stands or hangs, whichever is nearer to what was clicked (vanilla LanternBlock.getStateForPlacement).
  if (def.survive === 'lantern') {
    const swung = B.LANTERN_HANGS.get(def.id), kind = swung !== undefined ? { floor: def.id, hanging: swung } : def.id === B.SOUL_LANTERN.floor ? B.SOUL_LANTERN : B.LANTERN, hang = face === 3 || (face !== 2 && p.pitch > 0);
    const order = hang ? [kind.hanging, kind.floor] : [kind.floor, kind.hanging], fits = order.find((id) => canSurvive(world, tx, ty, tz, id));
    if (fits === undefined) return 'needs support';
    def = BLOCKS[fits];
  }
  // Vines take the variant that hangs on the clicked block's face.
  if (def.survive === 'vine') {
    const v = vineForSide(face ^ 1);
    if (v < 0) return 'needs support';
    def = BLOCKS[v];
  }
  // Torches: on the clicked side of a wall, or standing on the floor (vanilla StandingAndWallBlockItem).
  if (def.survive === 'torch' && !B.RS_STATE[def.id]) {
    const t = torchFor(world, tx, ty, tz, face, p.yaw, def.id === B.SOUL_TORCH ? { floor: B.SOUL_TORCH, wall: B.SOUL_WALL_TORCHES } : def.id === B.COPPER_TORCH ? { floor: B.COPPER_TORCH, wall: B.COPPER_WALL_TORCHES } : undefined);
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
    const colour = def.item!.slice(11, -4);
    def = BLOCKS[B.bedBlock('foot', facing, colour)];
    bedHead = [hx, ty, hz, B.bedBlock('head', facing, colour)];
  }
  // Logs lie along the axis of the clicked face (vanilla RotatedPillarBlock.getStateForPlacement).
  const axes = B.LOG_AXES.get(def.id);
  if (axes) def = BLOCKS[axes[face === 0 || face === 1 ? 1 : face === 4 || face === 5 ? 2 : 0]];
  // Furnaces face the player (vanilla: the opposite of the horizontal look direction).
  if (def.menu === 'furnace') {
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
    const facing = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south');
    def = BLOCKS[B.FACING_OF[def.id]?.[facing] ?? furnaceFacing(facing)];
  } else if (B.FACING_OF[def.id] && !B.IS_SHULKER_BOX[def.id] && (!st || /^(frame|vault|decorated_pot|glazed|ender_chest|books)$/.test(st.kind))) {
    // So do looms, stonecutters, grindstones and barrels; a barrel put down looking down stands up (vanilla getNearestLookingDirection).
    const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw), way = B.FACING_OF[def.id]!;
    const steep = way.up !== undefined && Math.abs(Math.sin(p.pitch)) > Math.cos(p.pitch) * Math.max(Math.abs(lx), Math.abs(lz));
    def = BLOCKS[way[steep ? 'up' : Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south')]];
  }
  // A campfire put into water does not burn; a dried ghast there soaks it up.
  if (FLUID_KIND[existing] === FLUID_WATER) {
    const fire = B.CAMPFIRE_STATE[def.id], ghast = B.GHAST_STATE[def.id];
    if (fire?.lit) def = BLOCKS[B.campfireBlock({ ...fire, lit: false })];
    if (ghast && FLUID_LEVEL[existing] === 0) def = BLOCKS[B.ghastBlock({ ...ghast, wet: true })];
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
    const mine = B.CHEST_STATE[def.id]!, st = chestPlacement(world, tx, ty, tz, face, Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south'), p.sneaking, mine.base);
    let { base } = mine;
    const step = B.chestPartnerStep(st);
    if (step) {
      // Two copper chests become alike: as young as the younger, and waxed if it was (vanilla getLeastOxidizedChestOfConnectedBlocks).
      const other = B.CHEST_STATE[world.getBlock(tx + step[0], ty, tz + step[1])]!;
      if (other.age !== undefined && other.age < mine.age!) base = other.base;
      joins = [tx + step[0], tz + step[1], B.chestBlock(st.facing, st.type === 'left' ? 'right' : 'left', base)];
    }
    def = BLOCKS[B.chestBlock(st.facing, st.type, base)];
  }
  if (def.survive === 'seagrass' || def.survive === 'kelp') {
    // vanilla SeagrassBlock.getStateForPlacement: only where there is a full block of water.
    if (FLUID_KIND[existing] !== FLUID_WATER || (FLUID_LEVEL[existing] !== 0 && FLUID_LEVEL[existing] !== 8)) return 'needs water';
  } else if (B.WET_OF.has(def.id) || B.DRY_OF.has(def.id)) def = BLOCKS[soaked(def.id, wetSource(existing))];
  else if (def.survive !== 'none' && existingDef.fluid) return 'needs dry ground';
  const small = B.stOf(def.id, 'small_dripleaf');
  if (small) {
    const over = world.getBlockOr(tx, ty + 1, tz, B.STONE);
    if (!smallLeafStands(world, tx, ty, tz, small.wet)) return 'needs support';
    if (ty + 1 >= world.maxY || (over !== AIR && !(getBlock(over).replaceable && (!getBlock(over).fluid || wetSource(over))))) return 'occupied';
  }
  if (!canSurvive(world, tx, ty, tz, def.id) && def.survive !== 'double_lower' && def.survive !== 'bed' && !small) return 'needs support';
  // Two-tall plants need room for the upper half.
  let upper = small ? B.stBlock({ ...small, upper: true, wet: wetSource(world.getBlock(tx, ty + 1, tz)) }) : -1;
  if (def.survive === 'double_lower') {
    const below = world.getBlock(tx, ty - 1, tz);
    const sup = def.supportedBy?.includes(getBlock(below).name);
    const above = getBlock(world.getBlock(tx, ty + 1, tz));
    if (!sup) return 'needs support';
    if (ty + 1 >= world.maxY || !above.replaceable || above.fluid) return 'occupied';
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
export const OPPOSITE: Record<B.Horizontal, B.Horizontal> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** The side a face of a block is on (null: its top or bottom). */
const FACE_SIDE = ['east', 'west', null, null, 'south', 'north'] as const;

/** The way out of a face. */
const FACE_WAY: readonly B.Way[] = ['east', 'west', 'up', 'down', 'south', 'north'];

/** The sixteenth of a turn in which something looks at whoever puts it down (vanilla RotationSegment). */
export const turnTo = (yaw: number): number => Math.round(-yaw * 8 / Math.PI) & 15;
/** The four sides, the way someone looks first. */
const byLook = (yaw: number): B.Horizontal[] => (['east', 'west', 'south', 'north'] as const).map((a) => ({ a, d: -B.FACING_STEP[a][0] * Math.sin(yaw) - B.FACING_STEP[a][1] * Math.cos(yaw) })).sort((p, q) => q.d - p.d).map((e) => e.a);
/** A sign or a banner: standing, or against the wall that was clicked, or that one looks at (vanilla StandingAndWallBlockItem). */
function upright(world: World, x: number, y: number, z: number, face: number, p: Placer, make: (on: 'floor' | 'wall', turn: number, side: B.Horizontal) => number): number {
  const side = FACE_SIDE[face], floor = make('floor', turnTo(p.yaw), 'south'), walls = byLook(p.yaw).map((a) => make('wall', B.TURN_OF[OPPOSITE[a]], OPPOSITE[a]));
  const order = side ? [make('wall', B.TURN_OF[side], side), floor, ...walls] : face === 2 ? [floor, ...walls] : [...walls, floor];
  return order.find((id) => canSurvive(world, x, y, z, id)) ?? -1;
}
/** A hanging sign: under what was clicked, or out from the side of a wall (vanilla HangingSignItem, CeilingHangingSignBlock, WallHangingSignBlock). */
function hangingSign(world: World, x: number, y: number, z: number, face: number, p: Placer, wood: string): number {
  const above = world.getBlockOr(x, y + 1, z, AIR), up = B.SIGN_STATE[above], clicked = FACE_SIDE[face];
  const ceiling = (): number => {
    const turn = turnTo(p.yaw), over = up?.hanging ? up : null;
    // The chains meet in one point under what is narrow, or when one sneaks; under a sign that hangs the same way they stay apart.
    const apart = !p.sneaking && (over ? !over.attached && over.turn % 8 === (Math.round(turn / 4) * 4) % 8 : sturdyBottom(above));
    const q = (Math.round(turn / 4) * 4) & 15;
    return B.blockIdByName(apart ? `blockbound:${wood}_hanging_sign${q ? `_${q}` : ''}` : `blockbound:${wood}_hanging_sign_attached_${turn}`);
  };
  const wall = (): number => {
    for (const look of byLook(p.yaw)) {
      const [fx, fz] = B.FACING_STEP[look];
      if (clicked && (B.FACING_STEP[clicked][0] !== 0) === (fx !== 0)) continue; // it sticks out from the wall, not along it
      /** Does the block to that side hold the bar? */
      const holds = (s: number) => { const id = world.getBlockOr(x - fz * s, y, z + fx * s, AIR), o = B.SIGN_STATE[id]; return fullCube(id) || (o?.hanging === true && o.on === 'wall' && o.turn % 8 === B.TURN_OF[look] % 8); };
      if (holds(1) || holds(-1)) return B.blockIdByName(`blockbound:${wood}_wall_hanging_sign_${OPPOSITE[look]}`);
    }
    return -1;
  };
  for (const id of face === 3 ? [ceiling(), wall()] : [wall(), ceiling()]) if (id >= 0 && canSurvive(world, x, y, z, id)) return id;
  return -1;
}

/** Ladders, bells, skulls and sculk veins, by what they are put against. -1: as it is; null: nothing holds it. */
function structural(world: World, p: Placer, st: B.StState, x: number, y: number, z: number, face: number): number | null {
  const side = FACE_SIDE[face];
  /** Off which walls: the one that was clicked, then those one looks at. */
  const walls = [...(side ? [side] : []), ...byLook(p.yaw).map((a) => OPPOSITE[a])];
  switch (st.kind) {
    case 'ladder': { const at = walls.map((facing) => B.stBlock({ kind: 'ladder', facing })).find((id) => canSurvive(world, x, y, z, id)); return at ?? null; }
    case 'bell': return B.stBlock({ kind: 'bell', on: face === 2 ? 'floor' : face === 3 ? 'ceiling' : 'wall', facing: side ?? lookOf(p.yaw) });
    case 'skull': return B.stBlock(side ? { ...st, on: 'wall', turn: B.TURN_OF[side] } : { ...st, on: 'floor', turn: turnTo(p.yaw) });
    case 'sculk_vein': return B.stBlock({ kind: 'sculk_vein', side: side ? OPPOSITE[side] : face === 2 ? 'down' : 'up' });
    // vanilla EndRodBlock: it points out of the face; on the tip of another it turns round, so that the two meet.
    case 'end_rod': {
      const facing = FACE_WAY[face], d = wayOf(facing), on = B.stOf(world.getBlock(x - DX[d], y - DY[d], z - DZ[d]), 'end_rod');
      return B.stBlock({ kind: 'end_rod', facing: on?.facing === facing ? TURNED[facing] : facing });
    }
    case 'crystal': return B.stBlock({ ...st, facing: FACE_WAY[face], wet: false });
    case 'petals': return B.stBlock({ ...st, facing: OPPOSITE[lookOf(p.yaw)], amount: 1 });
    case 'pale_carpet': return paleCarpet(world, x, y, z, true, true);
    case 'heart': { const axis = face === 0 || face === 1 ? 'x' : face === 4 || face === 5 ? 'z' : 'y'; return B.stBlock({ kind: 'heart', axis, state: heartState(world, x, y, z, axis, false), grown: false }); }
    // vanilla StandingAndWallBlockItem: a fan lies on the ground or sticks out of a wall.
    case 'coral': {
      if (st.shape === 'plant') return -1;
      const lying = B.stBlock({ ...st, wet: false }), at = walls.map((facing) => B.stBlock({ kind: 'wall_coral', of: st.of, facing, dead: st.dead, wet: false })), order = side ? [at[0], lying, ...at] : face === 2 ? [lying, ...at] : [...at, lying];
      return order.find((id) => canSurvive(world, x, y, z, id)) ?? null;
    }
    case 'shelf_mushroom': { const at = walls.map((facing) => B.stBlock({ kind: 'shelf_mushroom', facing, age: 0 })).find((id) => canSurvive(world, x, y, z, id)); return at ?? null; }
    case 'spike': {
      // vanilla SpeleothemBlock.getStateForPlacement: down when one looks up, or whichever way it holds; tips that meet grow together unless one sneaks.
      const first = p.pitch > 0 ? 'down' : 'up' as const;
      for (const way of [first, first === 'down' ? 'up' : 'down'] as const) {
        const id = B.stBlock({ ...st, way, part: spikePart(world, x, y, z, st.of, way, !p.sneaking), wet: false });
        if (canSurvive(world, x, y, z, id)) return id;
      }
      return null;
    }
    case 'growth': {
      // On the side that was clicked, else on whichever side one looks at that has no lichen yet.
      const here = world.getBlock(x, y, z), has = B.stOf(here, 'growth'), taken = has?.of === st.of ? has.faces : 0;
      for (const s of [face ^ 1, ...looking(p).map(wayOf)]) if (!(taken >> s & 1) && backs(world, x, y, z, s)) return withFace(here, s, st.of);
      return null;
    }
    case 'dripleaf': { const b = B.ST_STATE[world.getBlock(x, y - 1, z)]; return B.stBlock({ ...st, facing: b?.kind === 'dripleaf' || b?.kind === 'dripleaf_stem' ? b.facing : OPPOSITE[lookOf(p.yaw)], tilt: 'none', wet: false }); }
    case 'small_dripleaf': return B.stBlock({ ...st, facing: OPPOSITE[lookOf(p.yaw)], upper: false, wet: false });
    // (The pose is that of the one it was: see GameServer.)
    case 'statue': return B.stBlock({ ...st, facing: OPPOSITE[lookOf(p.yaw)], wet: false });
    case 'calibrated': return B.stBlock({ ...st, facing: lookOf(p.yaw), power: 0 });
    case 'rod': return B.stBlock({ ...st, facing: FACE_WAY[face], powered: false });
    case 'scaffolding': return scaffoldHere(world, x, y, z);
    case 'cocoa': { const at = walls.map((w) => B.stBlock({ kind: 'cocoa', age: 0, facing: OPPOSITE[w] })).find((id) => canSurvive(world, x, y, z, id)); return at ?? null; }
    // vanilla CrafterBlock: its front looks at whoever puts it down; JigsawBlock: away from what was clicked.
    case 'crafter': { const front = TURNED[looking(p)[0]], look = lookOf(p.yaw); return B.stBlock({ kind: 'crafter', front: frontTop(front, front === 'down' ? OPPOSITE[look] : front === 'up' ? look : 'up'), triggered: false, crafting: false }); }
    case 'jigsaw': { const front = FACE_WAY[face]; return B.stBlock({ kind: 'jigsaw', front: frontTop(front, front === 'down' || front === 'up' ? OPPOSITE[lookOf(p.yaw)] : 'up') }); }
    default: return -1;
  }
}

const frontTop = (front: B.Way, top: B.Way): Orientation => { const o = `${front}_${top}`; return (o in ORIENTATIONS ? o : 'north_up') as Orientation; };
/**
 * Where scaffolding goes that is put against other scaffolding: to its top
 * when its side was clicked, out ahead when its top was; sneaking, where one
 * clicked (vanilla ScaffoldingBlockItem). Undefined: like any block; null: nowhere.
 */
function scaffoldSpot(world: World, p: Placer, x: number, y: number, z: number, face: number): [number, number, number] | null | undefined {
  const is = (a: number, b: number, c: number) => B.stOf(world.getBlockOr(a, b, c, AIR), 'scaffolding') !== undefined;
  if (!is(x, y, z)) { const [a, b, c] = placementTarget(world, x, y, z, face); return is(a, b, c) ? null : scaffoldDistance(world, a, b, c) >= TOO_FAR ? null : undefined; }
  const way = p.sneaking ? FACE_WAY[face] : face === 2 ? lookOf(p.yaw) : 'up', d = wayOf(way), level = way !== 'up' && way !== 'down';
  for (let i = 1; level ? i <= TOO_FAR : i < 400; i++) {
    const a = x + DX[d] * i, b = y + DY[d] * i, c = z + DZ[d] * i;
    if (b < world.minY || b >= world.maxY || !world.isLoadedAt(a, c)) return null;
    if (is(a, b, c)) continue;
    return getBlock(world.getBlock(a, b, c)).replaceable && scaffoldDistance(world, a, b, c) < TOO_FAR ? [a, b, c] : null;
  }
  return null;
}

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

/** The six ways, the one someone looks most first (vanilla getNearestLookingDirections). */
export function looking(p: { yaw: number; pitch: number }): B.Way[] {
  const c = Math.cos(p.pitch), x = -Math.sin(p.yaw) * c, y = Math.sin(p.pitch), z = -Math.cos(p.yaw) * c;
  return (['east', 'west', 'up', 'down', 'south', 'north'] as const).map((a, i) => ({ a, d: [x, -x, y, -y, z, -z][i] })).sort((a, b) => b.d - a.d).map((e) => e.a);
}
const TURNED: Record<B.Way, B.Way> = { ...OPPOSITE, up: 'down', down: 'up' };

/** Which way round the blocks of redstone go in (each one's vanilla getStateForPlacement), or -1 where one finds no hold. */
function wired(world: World, p: Placer, id: number, x: number, y: number, z: number, face: number): number {
  const s = B.RS_STATE[id]!, look = lookOf(p.yaw), ways = looking(p), at = (n: B.RsState): number => B.rsBlock(n);
  switch (s.kind) {
    case 'torch': return torchFor(world, x, y, z, face, p.yaw, { floor: B.REDSTONE_TORCH.floor[1], wall: { north: B.REDSTONE_TORCH.wall.north[1], south: B.REDSTONE_TORCH.wall.south[1], west: B.REDSTONE_TORCH.wall.west[1], east: B.REDSTONE_TORCH.wall.east[1] } });
    // The signal goes in where one stands, and out ahead.
    case 'repeater': return at({ ...s, facing: OPPOSITE[look] });
    case 'comparator': return at({ ...s, facing: OPPOSITE[look] });
    // It watches what is ahead; everything else that has a front turns it to whoever puts it down.
    case 'observer': return at({ ...s, facing: ways[0] });
    case 'piston': return at({ ...s, facing: TURNED[ways[0]] });
    case 'dispenser': case 'dropper': return at({ ...s, facing: TURNED[ways[0]] });
    case 'command': return at({ ...s, facing: TURNED[ways[0]] });
    case 'hopper': return at({ ...s, facing: (['west', 'east', 'down', 'down', 'north', 'south'] as const)[face] });
    case 'rail': return at({ ...s, shape: look === 'east' || look === 'west' ? 'east_west' : 'north_south' });
    case 'lever': case 'hook': {
      // What was clicked first, and then whichever side one looks at that holds it.
      const clicked = (['west', 'east', 'down', 'up', 'north', 'south'] as const)[face], order = [clicked, ...ways.filter((w) => w !== clicked)];
      for (const w of order) {
        const level = w !== 'up' && w !== 'down';
        if (s.kind === 'hook' && !level) continue;
        const n = s.kind === 'hook' ? at({ ...s, facing: OPPOSITE[w as B.Horizontal] }) : at({ ...s, face: level ? 'wall' : w === 'down' ? 'floor' : 'ceiling', facing: level ? OPPOSITE[w] : look });
        if (canSurvive(world, x, y, z, n)) return n;
      }
      return -1;
    }
    default: return id;
  }
}

/** Would it stand in someone? */
export function blockedBy(pl: Placement, o: { x: number; y: number; z: number; sneaking: boolean; prone?: boolean }): boolean {
  const { bedHead, boxes } = pl;
  if (!boxes.length) return false;
  const h = PLAYER_WIDTH / 2, body = { minX: o.x - h, minY: o.y, minZ: o.z - h, maxX: o.x + h, maxY: o.y + poseHeight(o.sneaking, o.prone), maxZ: o.z + h };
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
export function chestPlacement(world: World, x: number, y: number, z: number, face: number, facing: B.Horizontal, sneaking: boolean, base = 'chest'): B.ChestState {
  const like = B.CHEST_STATE[B.chestBlock(facing, 'single', base)]!;
  /** The way a single chest on that side faces, or null. */
  const single = (side: B.Horizontal) => {
    const [dx, dz] = B.FACING_STEP[side], st = B.CHEST_STATE[world.getBlock(x + dx, y, z + dz)];
    return st?.type === 'single' && B.chestsMatch(st, like) ? st.facing : null;
  };
  if (sneaking) {
    const towards = (['west', 'east', null, null, 'north', 'south'] as const)[face];
    const f = towards && single(towards);
    if (f && (B.FACING_STEP[f][0] !== 0) !== (B.FACING_STEP[towards][0] !== 0)) return { facing: f, type: B.COUNTER_CLOCKWISE[f] === towards ? 'right' : 'left', base };
    return { facing, type: 'single', base };
  }
  if (single(B.CLOCKWISE[facing]) === facing) return { facing, type: 'left', base };
  if (single(B.COUNTER_CLOCKWISE[facing]) === facing) return { facing, type: 'right', base };
  return { facing, type: 'single', base };
}

/**
 * The torch block for placing at (x, y, z) after clicking `face`: against
 * the clicked wall, else standing, else against another wall, preferring the
 * one the player faces (vanilla getNearestLookingDirections). -1: nowhere.
 */
export function torchFor(world: World, x: number, y: number, z: number, face: number, yaw: number, of: { floor: number; wall: Record<B.Horizontal, number> } = { floor: B.TORCH, wall: B.WALL_TORCHES }): number {
  const FLOOR = of.floor, WALL = of.wall;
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
