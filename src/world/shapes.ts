import { BLOCK_COUNT, BLOCKS, CHORUS_FLOWERS, CHORUS_PLANT, END_STONE, CLOCKWISE, COUNTER_CLOCKWISE, FACING_STEP, IS_FENCE, IS_OPAQUE, PART_BOXES, SHAPE_STATE, getBlock, type Box6, type Horizontal } from './blocks';

/**
 * Blocks that take their shape from what stands beside them: fences, walls,
 * stairs (at corners) and shut gates. One place for collision, aiming, the
 * outline, lines of sight and drawing, so they can never disagree.
 */

/** The block next to the one asked about. */
export type Beside = (dx: number, dy: number, dz: number) => number;

/** 1 for every block whose boxes come from `shapeBoxes`; collision and aiming take their single box for all others. */
export const IS_SHAPED = new Uint8Array(BLOCK_COUNT);
/** What joins with what: 1 wooden fences, 2 nether brick fences, 3 walls, 4 panes and bars, 5 chorus stems; 0 for anything else. */
const GROUP = new Uint8Array(BLOCK_COUNT);
/** Has full sides all round, which fences and walls run up to (not leaves, pumpkins and melons). */
const FULL_SIDES = new Uint8Array(BLOCK_COUNT);
/** What a body does not get over in one jump: fences, walls and shut gates. */
export const IS_TALL = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) {
  const c = b.collisionBox, s = SHAPE_STATE[b.id];
  GROUP[b.id] = IS_FENCE[b.id] ? (b.name === 'blockbound:nether_brick_fence' ? 2 : 1) : b.renderType === 'wall' ? 3 : b.renderType === 'pane' ? 4 : b.id === CHORUS_PLANT ? 5 : 0;
  const shutGate = s?.kind === 'gate' && !s.open;
  IS_SHAPED[b.id] = GROUP[b.id] || b.renderType === 'stairs' || s?.kind === 'gate' || PART_BOXES[b.id] ? 1 : 0;
  IS_TALL[b.id] = (GROUP[b.id] && GROUP[b.id] < 4) || shutGate ? 1 : 0;
  FULL_SIDES[b.id] = b.solid && b.renderType !== 'stairs' && c && c[0] <= 0 && c[1] <= 0 && c[2] <= 0 && c[3] >= 1 && c[4] >= 1 && c[5] >= 1 && !b.name.endsWith('_leaves') && !/pumpkin|melon/.test(b.name) ? 1 : 0;
}

/** The four sides in the order of the mesher's faces. */
const SIDES: readonly Horizontal[] = ['east', 'west', 'south', 'north'];
const OPPOSITE: Record<Horizontal, Horizontal> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const alongX = (f: Horizontal) => f === 'east' || f === 'west';

/** Does a fence or wall reach out to the block `n` on this side of it (vanilla FenceBlock.connectsTo, WallBlock.connectsTo)? */
export function joins(self: number, n: number, side: Horizontal): boolean {
  if (GROUP[self] === 4) return GROUP[n] >= 3 || FULL_SIDES[n] === 1; // (vanilla IronBarsBlock.attachsTo: panes, bars and walls)
  if (GROUP[n]) return GROUP[n] === GROUP[self] || (GROUP[self] === 3 && GROUP[n] === 4);
  const s = SHAPE_STATE[n];
  if (s?.kind === 'gate') return alongX(s.facing) !== alongX(side);
  if (s?.kind === 'stairs') return s.facing === OPPOSITE[side]; // the high back of them
  return FULL_SIDES[n] === 1;
}
/** The sides it reaches out to: bits 1 east, 2 west, 4 south, 8 north. */
export function joinMask(self: number, at: Beside): number {
  return (joins(self, at(1, 0, 0), 'east') ? 1 : 0) | (joins(self, at(-1, 0, 0), 'west') ? 2 : 0) | (joins(self, at(0, 0, 1), 'south') ? 4 : 0) | (joins(self, at(0, 0, -1), 'north') ? 8 : 0);
}

const px = (...b: Box6): Box6 => b.map((v) => v / 16) as Box6;
/** Runs through the middle of a cell for a mask of sides: one west to east, one north to south. `a` and `b` are its edges. */
function runs(mask: number, a: number, b: number, high: number): Box6[] {
  const out: Box6[] = [];
  if (mask & 3 || !(mask & 12)) out.push(px(mask & 2 ? 0 : a, 0, a, mask & 1 ? 16 : b, high, b));
  if (mask & 12) out.push(px(a, 0, mask & 8 ? 0 : a, b, high, mask & 4 ? 16 : b));
  return out;
}
const FENCE_OUTLINE = Array.from({ length: 16 }, (_, m) => runs(m, 6, 10, 16)), FENCE_BODY = Array.from({ length: 16 }, (_, m) => runs(m, 6, 10, 24));
const PANES = Array.from({ length: 16 }, (_, m) => (m ? runs(m, 7, 9, 16) : [px(7, 0, 7, 9, 16, 9)]));

/** Where a chorus stem has arms (vanilla ChorusPlantBlock.getStateWithConnections): bits as the mesher's faces, east, west, up, down, south, north. */
export function chorusMask(at: Beside): number {
  const holds = (n: number) => n === CHORUS_PLANT || CHORUS_FLOWERS.includes(n), below = at(0, -1, 0);
  return (holds(at(1, 0, 0)) ? 1 : 0) | (holds(at(-1, 0, 0)) ? 2 : 0) | (holds(at(0, 1, 0)) ? 4 : 0) | (holds(below) || below === END_STONE ? 8 : 0) | (holds(at(0, 0, 1)) ? 16 : 0) | (holds(at(0, 0, -1)) ? 32 : 0);
}
/** A stem and its arms, `lo` to `hi` pixels thick. */
export function chorusBoxes(mask: number, lo: number, hi: number): Box6[] {
  const out: Box6[] = [[lo, lo, lo, hi, hi, hi]];
  if (mask & 1) out.push([hi, lo, lo, 16, hi, hi]); if (mask & 2) out.push([0, lo, lo, lo, hi, hi]);
  if (mask & 4) out.push([lo, hi, lo, hi, 16, hi]); if (mask & 8) out.push([lo, 0, lo, hi, lo, hi]);
  if (mask & 16) out.push([lo, lo, hi, hi, hi, 16]); if (mask & 32) out.push([lo, lo, 0, hi, hi, lo]);
  return out;
}
const CHORUS = Array.from({ length: 64 }, (_, m) => chorusBoxes(m, 3, 13).map((b) => px(...b)));

// --- Walls ------------------------------------------------------------------------

/** Is there something right on top that a wall runs up to? */
const covers = (above: number): boolean => { const s = SHAPE_STATE[above]; return IS_OPAQUE[above] === 1 || ((s?.kind === 'slab' || s?.kind === 'stairs') && s.half === 'bottom'); };
/** Runs straight through, or crosses: no post (unless what is above asks for one). */
const straight = (mask: number) => mask === 3 || mask === 12 || mask === 15;
/**
 * How a wall stands (vanilla WallBlock.updateShape): the sides it reaches out
 * to, which of those go right up to the wall or block above, and whether it
 * has a post. Bits: 0-3 sides, 4-7 tall sides, 8 the post.
 */
export function wallShape(self: number, at: Beside): number {
  const mask = joinMask(self, at), above = at(0, 1, 0);
  const wallAbove = GROUP[above] === 3, up = wallAbove ? joinMask(above, (dx, dy, dz) => at(dx, dy + 1, dz)) : 0;
  const tall = covers(above) ? mask : mask & up;
  const post = !straight(mask) || (wallAbove && !straight(up)) || (!wallAbove && !covers(above) && above !== 0 && getBlock(above).selectionBox[0] > 0 && getBlock(above).renderType !== 'cross');
  return mask | (tall << 4) | (post ? 256 : 0);
}
const wallOutlines = new Map<number, Box6[]>(), wallBodies = new Map<number, Box6[]>();
function wallBoxes(shape: number, body: boolean): Box6[] {
  const memo = body ? wallBodies : wallOutlines;
  let out = memo.get(shape);
  if (!out) {
    out = [];
    const high = (bits: number) => (body ? 24 : (shape >> 4) & bits ? 16 : 14);
    if (shape & 3) out.push(px(shape & 2 ? 0 : 5, 0, 5, shape & 1 ? 16 : 11, high(3), 11));
    if (shape & 12) out.push(px(5, 0, shape & 8 ? 0 : 5, 11, high(12), shape & 4 ? 16 : 11));
    if (shape & 256) out.push(px(4, 0, 4, 12, body ? 24 : 16, 12));
    memo.set(shape, out);
  }
  return out;
}

// --- Stairs -------------------------------------------------------------------------

export const STRAIGHT = 0, OUTER_LEFT = 1, OUTER_RIGHT = 2, INNER_LEFT = 3, INNER_RIGHT = 4;
/** How a flight goes round a corner (vanilla StairBlock.getStairsShape). */
export function stairShape(id: number, at: Beside): number {
  const s = SHAPE_STATE[id];
  if (s?.kind !== 'stairs') return STRAIGHT;
  const near = (f: Horizontal) => { const [x, z] = FACING_STEP[f], n = SHAPE_STATE[at(x, 0, z)]; return n?.kind === 'stairs' && n.half === s.half ? n.facing : null; };
  const free = (side: Horizontal) => near(side) !== s.facing;
  const front = near(s.facing);
  if (front && alongX(front) !== alongX(s.facing) && free(OPPOSITE[front])) return front === COUNTER_CLOCKWISE[s.facing] ? OUTER_LEFT : OUTER_RIGHT;
  const back = near(OPPOSITE[s.facing]);
  if (back && alongX(back) !== alongX(s.facing) && free(back)) return back === COUNTER_CLOCKWISE[s.facing] ? INNER_LEFT : INNER_RIGHT;
  return STRAIGHT;
}
/** Half of the cell on one side, a quarter of it in one corner; in pixels, over the full height. */
const halfOf = (f: Horizontal): [number, number, number, number] => (f === 'north' ? [0, 0, 16, 8] : f === 'south' ? [0, 8, 16, 16] : f === 'west' ? [0, 0, 8, 16] : [8, 0, 16, 16]);
const cornerOf = (a: Horizontal, b: Horizontal): [number, number, number, number] => { const p = halfOf(a), q = halfOf(b); return [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.min(p[2], q[2]), Math.min(p[3], q[3])]; };
const stairBoxes = new Map<number, Box6[]>();
/** The boxes of a flight of stairs in this shape: the slab first, then its step in one or two parts. */
export function stairsOf(id: number, shape: number): Box6[] {
  const k = id * 5 + shape;
  let out = stairBoxes.get(k);
  if (!out) {
    const s = SHAPE_STATE[id] as { facing: Horizontal; half: 'bottom' | 'top' }, up = s.half === 'bottom', f = s.facing, ccw = COUNTER_CLOCKWISE[f], cw = CLOCKWISE[f];
    const step = (r: [number, number, number, number]): Box6 => px(r[0], up ? 8 : 0, r[1], r[2], up ? 16 : 8, r[3]);
    out = [px(0, up ? 0 : 8, 0, 16, up ? 8 : 16, 16)];
    if (shape === OUTER_LEFT) out.push(step(cornerOf(f, ccw)));
    else if (shape === OUTER_RIGHT) out.push(step(cornerOf(f, cw)));
    else {
      out.push(step(halfOf(f)));
      if (shape === INNER_LEFT) out.push(step(cornerOf(OPPOSITE[f], ccw)));
      else if (shape === INNER_RIGHT) out.push(step(cornerOf(OPPOSITE[f], cw)));
    }
    stairBoxes.set(k, out);
  }
  return out;
}

// --- All of them -------------------------------------------------------------------------

/** Is this gate beside a wall, and so hung three pixels lower (vanilla FenceGateBlock.IN_WALL)? */
export function gateInWall(id: number, at: Beside): boolean {
  const s = SHAPE_STATE[id];
  if (s?.kind !== 'gate') return false;
  return alongX(s.facing) ? GROUP[at(0, 0, 1)] === 3 || GROUP[at(0, 0, -1)] === 3 : GROUP[at(1, 0, 0)] === 3 || GROUP[at(-1, 0, 0)] === 3;
}
const GATE_BODY: Box6[][] = [];
const GATE_LOW: Box6[][] = [];
/** The boxes of a shaped block in block units: what stops a body, or what is aimed at. Not to be changed. */
export function shapeBoxes(id: number, at: Beside, body: boolean): Box6[] {
  const g = GROUP[id], parts = PART_BOXES[id];
  if (parts) return body ? parts.body : parts.aim;
  if (g === 3) return wallBoxes(wallShape(id, at), body);
  if (g === 4) return PANES[joinMask(id, at)];
  if (g === 5) return CHORUS[chorusMask(at)];
  if (g) return (body ? FENCE_BODY : FENCE_OUTLINE)[joinMask(id, at)];
  if (SHAPE_STATE[id]?.kind === 'stairs') return stairsOf(id, stairShape(id, at));
  const def = getBlock(id);
  if (!body && gateInWall(id, at)) return (GATE_LOW[id] ??= [[...def.selectionBox.slice(0, 4), 13 / 16, def.selectionBox[5]] as Box6]);
  return (GATE_BODY[id * 2 + (body ? 1 : 0)] ??= body ? (def.collisionBox ? [def.collisionBox] : []) : [def.selectionBox]);
}
/** The same for the block at a place in a world. */
export function shapeAt(w: { getBlockOr(x: number, y: number, z: number, fallback: number): number }, id: number, x: number, y: number, z: number, body: boolean): Box6[] {
  return shapeBoxes(id, (dx, dy, dz) => w.getBlockOr(x + dx, y + dy, z + dz, 0), body);
}

/** One box round all the parts of a shape. */
export function boundsOf(boxes: Box6[]): Box6 {
  const out = [...boxes[0]] as Box6;
  for (const b of boxes) for (let i = 0; i < 3; i++) { out[i] = Math.min(out[i], b[i]); out[i + 3] = Math.max(out[i + 3], b[i + 3]); }
  return out;
}
export { SIDES };
export type { Box6 };
