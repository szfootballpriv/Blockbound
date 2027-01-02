import { fallBy, gravityOf } from '../mobs/effects';
import { PRONE_EYE, PRONE_HEIGHT, boost, glide } from './glide';
import { POWDER_SNOW, ST_STATE, isHay, BAMBOO_STATE, COBWEB, BEDROCK, BLOCKS, bambooShiftX, bambooShiftZ, BLOCK_COUNT, COLLISION, FLUID_KIND, FLUID_LAVA, FLUID_LEVEL, FLUID_WATER, HONEY_BLOCK, SLIME_BLOCK, SLIPPERINESS, SOUL_SAND, SOUL_SOIL } from '../world/blocks';
import { carryInBubbles } from '../world/bubbles';
import { carry } from '../world/fluids';
import { IS_SHAPED, shapeAt } from '../world/shapes';

/** Blocks the player can climb (vanilla #climbable: vines, ladders). */
export const CLIMBABLE = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) CLIMBABLE[b.id] = b.survive === 'vine' || b.survive === 'cave_vines' || ST_STATE[b.id]?.kind === 'ladder' || ST_STATE[b.id]?.kind === 'scaffolding' ? 1 : 0;
/** Scaffolding: 1, with a floor under it as well: 2. */
const SCAFFOLD = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) { const s = ST_STATE[b.id]; if (s?.kind === 'scaffolding') SCAFFOLD[b.id] = s.distance > 0 && s.bottom ? 2 : 1; }

/**
 * Blocks that catch whoever is inside them (vanilla Entity.makeStuckInBlock):
 * the next move is scaled by this (x, y, z) and the velocity is dropped, so a
 * body wades slowly through and falls gently. Sweet berry bushes: 0.8, 0.75;
 * cobwebs: 0.25, 0.05.
 */
export const STUCK = new Float32Array(BLOCK_COUNT * 3);
for (const b of BLOCKS) if (/:sweet_berry_bush_\d$/.test(b.name)) STUCK.set([0.8, 0.75, 0.8], b.id * 3);
STUCK.set([0.25, 0.05, 0.25], COBWEB * 3); // vanilla WebBlock.entityInside
/** A web, to those with Weaving. */
export const WOVEN: readonly number[] = [0.5, 0.25, 0.5];
STUCK.set([0.9, 1.5, 0.9], POWDER_SNOW * 3); // vanilla PowderSnowBlock.entityInside

/** Feet height of a body powder snow carries just now (leather boots, light feet); null: it sinks in. */
let treads: number | null = null;
/** Do something while powder snow under these feet is solid (vanilla PowderSnowBlock.canEntityWalkOnPowderSnow). */
export function onSnow<T>(feet: number | null, fn: () => T): T {
  const before = treads;
  treads = feet;
  try { return fn(); } finally { treads = before; }
}
/** Feet height of the body that moves just now, for what holds only those who are over it (scaffolding); null: nobody's. */
let soles: number | null = null;
/** They want to go down through it: they sneak. */
let sinks = false;
/** Ask for what is solid to a body with its feet here (vanilla CollisionContext.isAbove). */
export function onSoles<T>(feet: number | null, fn: () => T): T {
  const before = soles;
  soles = feet;
  try { return fn(); } finally { soles = before; }
}
const sinking = <T>(on: boolean, fn: () => T): T => { const before = sinks; sinks = on; try { return fn(); } finally { sinks = before; } };
/** Boots that carry over powder snow. */
export const snowBoots = (item: string | null | undefined): boolean => item === 'blockbound:leather_boots';
/** Are the feet in powder snow? */
export const inPowder = (world: BlockSource, s: { x: number; y: number; z: number }): boolean => world.getBlockOr(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z), 0) === POWDER_SNOW;

/**
 * The block a box of half width `hw` and height `h` is caught in, or -1
 * (vanilla checkInsideBlocks: every cell the box, shrunk by 1e-5, touches).
 * `only` one kind of block: spiders mind no webs, foxes no berry bushes, and
 * what is not alive only webs.
 */
export function stuckIn(world: BlockSource, x: number, y: number, z: number, hw: number, h: number, only: 'web' | 'bush' | null = null): number {
  const e = 1e-5;
  for (let by = Math.floor(y + e); by <= Math.floor(y + h - e); by++) {
    for (let bz = Math.floor(z - hw + e); bz <= Math.floor(z + hw - e); bz++) {
      for (let bx = Math.floor(x - hw + e); bx <= Math.floor(x + hw - e); bx++) {
        const id = world.getBlockOr(bx, by, bz, 0);
        if (STUCK[id * 3] > 0 && (id !== POWDER_SNOW || inPowder(world, { x, y, z })) && (only === null || (only === 'web') === (id === COBWEB))) return id;
      }
    }
  }
  return -1;
}

/**
 * Player physics, simulated at a fixed 20 ticks per second with the classic
 * Java Edition movement constants (units: blocks and ticks).
 *
 * Pure and deterministic: the same code can run on a future authoritative
 * server for movement validation / reconciliation.
 */
export const TICKS_PER_SECOND = 20;
export const TICK_SECONDS = 1 / TICKS_PER_SECOND;
/** A rider's feet hang this far below the seat (vanilla Player vehicle attachment). */
export const RIDER_SINK = 0.6;
export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;
export const STEP_HEIGHT = 0.6;
/** Crouching pose (vanilla 1.14+): a lower box and eyes. */
export const SNEAK_HEIGHT = 1.5;
export const SNEAK_EYE_HEIGHT = 1.27;
/** Movement multiplier while sneaking (vanilla sneaking speed 0.3). */
const SNEAK_SPEED = 0.3;

/** Box height and eye height for a pose. */
export function poseHeight(crouching: boolean, prone = false): number { return prone ? PRONE_HEIGHT : crouching ? SNEAK_HEIGHT : PLAYER_HEIGHT; }
export function eyeHeight(crouching: boolean, prone = false): number { return prone ? PRONE_EYE : crouching ? SNEAK_EYE_HEIGHT : EYE_HEIGHT; }

const GRAVITY = 0.08;
const DRAG = 0.98;
export const JUMP_VELOCITY = 0.42;
/** Blocks a level of Jump Boost is worth where a jump is foreseen (vanilla LocalPlayer.updateAutoJump). */
export const JUMP_BOOST_RISE = 0.75;
/** With the key held, so many ticks lie between two jumps (vanilla noJumpDelay). */
export const JUMP_REST = 10;
const SPRINT_JUMP_BOOST = 0.2;
const WALK_SPEED = 0.1;
const SPRINT_MULTIPLIER = 1.3;
const AIR_ACCEL = 0.02;
const AIR_ACCEL_SPRINT = 0.026;
const FLY_SPEED = 0.05;
const WATER_ACCEL = 0.02;
const LAVA_ACCEL = 0.02;

export interface BlockSource {
  /** Block at a position; unloaded chunks must return `fallback`. */
  getBlockOr(x: number, y: number, z: number, fallback: number): number;
  /** How far from the middle the world goes on, for all that moves. */
  readonly border?: number;
  /** Blocks that pistons have on their way, which stop a body too. */
  readonly moving?: { readonly size: number; collide(box: Box, out: Box[]): void };
  /** Walls that glide through the world (see world/gliding.ts). */
  readonly gliders?: { readonly size: number; off?: boolean; collide(box: Box, out: Box[]): void };
}

/** The border's four walls, as solid as blocks for whoever is not beyond them already. */
function addBorder(limit: number, box: Box, out: Box[]): void {
  const far = { minX: -Infinity, minY: -Infinity, minZ: -Infinity, maxX: Infinity, maxY: Infinity, maxZ: Infinity };
  if (box.maxX > limit) out.push({ ...far, minX: limit });
  if (box.minX < -limit) out.push({ ...far, maxX: -limit });
  if (box.maxZ > limit) out.push({ ...far, minZ: limit });
  if (box.minZ < -limit) out.push({ ...far, maxZ: -limit });
}

export interface PhysicsState {
  x: number; // feet centre
  y: number;
  z: number;
  vx: number; // blocks per tick
  vy: number;
  vz: number;
  onGround: boolean;
  inWater: boolean;
  inLava: boolean;
  horizontalCollision: boolean;
  flying: boolean;
  sprinting: boolean;
  /** Jumped off the ground this tick (the server charges hunger for it). */
  jumped: boolean;
  /** Ticks until a held jump key makes it jump again; letting go of the key ends that. */
  rest?: number;
  /** Inside a climbable block (vines) this tick. */
  climbing: boolean;
  /** Crouching pose (sneak held, or no room to stand up). */
  crouching: boolean;
  /** Flying on elytra. */
  gliding?: boolean;
  /** The last tick was spent on them, if only to land. */
  glided?: boolean;
  /** Lies flat: on its wings, swimming, or where there is no room to stand up. */
  prone?: boolean;
  /** Sprints through the water, stretched out. */
  swimming?: boolean;
  /** Ticks it still spins along behind a trident with Riptide (vanilla autoSpinAttackTicks). */
  spin?: number;
  /** Ran against something at so small an angle that it does not stop a sprint. */
  grazes?: boolean;
  /** Spectator: always flying, passing through blocks and fluids (vanilla Entity.noPhysics). */
  noClip?: boolean;
  /** Flying speed (vanilla Abilities.flyingSpeed, 0.05; a spectator's scroll wheel sets it, 0 to 0.2). */
  flySpeed?: number;
  /** The block it was caught in last tick (a sweet berry bush), or -1/undefined (vanilla stuckSpeedMultiplier). */
  stuck?: number;
  /** Webs hold it less. */
  weaves?: boolean;
  /** Sneaks: slime does not throw it. */
  careful?: boolean;
  /** Slid down along honey in this tick. */
  sliding?: boolean;
}

export interface MoveInput {
  forward: number; // -1..1 (W/S)
  strafe: number; // -1..1 (A/D, positive = left like vanilla)
  jump: boolean;
  descend: boolean;
  sprint: boolean;
  /** A sprint there already is goes on while walking forwards, whatever else is done (vanilla: eating, drawing a bow or sneaking only keep one from starting). */
  sprintOn?: boolean;
  /** Under water a sprint becomes swimming. */
  swims?: boolean;
  /** Sneak held: slow, crouched, and no walking off edges. */
  sneak?: boolean;
  /** Yaw in radians; 0 looks toward -Z (north). */
  yaw: number;
  /** Depth Strider level of the boots, 0 to 3. */
  strider?: number;
  /** Boots that carry over powder snow, and help out of it. */
  snowshoes?: boolean;
  /** Level of Soul Speed on the boots. */
  soul?: number;
  /** Level of Swift Sneak on the leggings: each gives back 15% of the speed crouching takes. */
  creep?: number;
  /** Has dolphin's grace. */
  grace?: boolean;
  /** At home in webs (Weaving). */
  weaves?: boolean;
  /** Ground speed factor from effects (speed, slowness); 1 when omitted. */
  speed?: number;
  /** Levels of Jump Boost, and falling like a feather. */
  leap?: number;
  /** Levels of Levitation. */
  lift?: number;
  /** Radians above the horizon it looks. */
  pitch?: number;
  /** Wears elytra that carry it; the jump key went down just now, which opens them in the air; and so many rockets push it. */
  wings?: boolean;
  pressed?: boolean;
  rockets?: number;
  slowFalling?: boolean;
}

export function createPhysicsState(x: number, y: number, z: number): PhysicsState {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false, inWater: false, inLava: false, horizontalCollision: false, flying: false, sprinting: false, jumped: false, climbing: false, crouching: false };
}

export interface Box {
  minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number;
}

export function playerBox(s: { x: number; y: number; z: number; crouching?: boolean; prone?: boolean }): Box {
  const h = PLAYER_WIDTH / 2;
  return { minX: s.x - h, minY: s.y, minZ: s.z - h, maxX: s.x + h, maxY: s.y + poseHeight(!!s.crouching, s.prone), maxZ: s.z + h };
}

/** Would the player box fit at its position with the given pose? */
export function fitsPose(world: BlockSource, s: { x: number; y: number; z: number }, crouching: boolean, prone = false): boolean {
  const b = playerBox({ x: s.x, y: s.y, z: s.z, crouching, prone });
  return collectCollisions(world, { minX: b.minX + 1e-7, minY: b.minY + 1e-7, minZ: b.minZ + 1e-7, maxX: b.maxX - 1e-7, maxY: b.maxY - 1e-7, maxZ: b.maxZ - 1e-7 }, []).length === 0;
}

/**
 * Vanilla Player.maybeBackOffFromEdge: while sneaking on the ground, shrink
 * the horizontal move until the box would still have ground within step
 * height below it, so the player cannot walk off a ledge.
 */
function backOffFromEdge(s: PhysicsState, world: BlockSource, dx: number, dz: number): [number, number] {
  const box = playerBox(s);
  const step = 0.05;
  const hasGround = (mx: number, mz: number) => onSoles(s.y, () => collectCollisions(world, offset(box, mx, -STEP_HEIGHT, mz), [])).length > 0;
  while (dx !== 0 && !hasGround(dx, 0)) dx = Math.abs(dx) < step ? 0 : dx - Math.sign(dx) * step;
  while (dz !== 0 && !hasGround(0, dz)) dz = Math.abs(dz) < step ? 0 : dz - Math.sign(dz) * step;
  while (dx !== 0 && dz !== 0 && !hasGround(dx, dz)) {
    dx = Math.abs(dx) < step ? 0 : dx - Math.sign(dx) * step;
    dz = Math.abs(dz) < step ? 0 : dz - Math.sign(dz) * step;
  }
  return [dx, dz];
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

let bodies: Box[] = [];
/** Do something in a world where these bodies are solid as well (the back of a happy ghast). */
export function among<T>(boxes: Box[], fn: () => T): T {
  const before = bodies;
  bodies = boxes;
  try { return fn(); } finally { bodies = before; }
}
/** Nothing but blocks to run into in this world just now: no backs, no border, nothing on the move. */
export const onlyBlocks = (world: BlockSource): boolean => !bodies.length && !world.moving?.size && !world.gliders?.size && (world.border === undefined || world.border === Infinity);
/** Blocks with nothing in them one could run into, by id. */
export const HOLLOW = new Uint8Array(BLOCK_COUNT);
for (let id = 0; id < BLOCK_COUNT; id++) HOLLOW[id] = !IS_SHAPED[id] && id !== POWDER_SNOW && Number.isNaN(COLLISION[id * 6]) ? 1 : 0;
/** The back of a mob for a player above it (vanilla HappyGhast.canBeCollidedWith): a thin floor. */
export const backOf = (x: number, top: number, z: number, halfWidth: number): Box => ({ minX: x - halfWidth, maxX: x + halfWidth, minZ: z - halfWidth, maxZ: z + halfWidth, minY: top - 0.25, maxY: top });

/**
 * Collision boxes of blocks that intersect `box`, using each block's own shape
 * (cactus, lily pads...). Unloaded chunks count as solid.
 */
export function collectCollisions(world: BlockSource, box: Box, out: Box[] = []): Box[] {
  out.length = 0;
  for (const b of bodies) if (boxesIntersect(b, box)) out.push(b);
  if (world.border !== undefined && world.border !== Infinity) addBorder(world.border, box, out);
  if (world.moving?.size) world.moving.collide(box, out);
  if (world.gliders?.size) world.gliders.collide(box, out);
  const x0 = Math.floor(box.minX), x1 = Math.floor(box.maxX - 1e-9);
  // One row further down: fences and walls reach half a block into the cell above them.
  const y0 = Math.floor(box.minY) - 1, y1 = Math.floor(box.maxY - 1e-9);
  const z0 = Math.floor(box.minZ), z1 = Math.floor(box.maxZ - 1e-9);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const id = world.getBlockOr(x, y, z, BEDROCK), o = id * 6;
    if (treads !== null && id === POWDER_SNOW && y + 1 <= treads + 1e-4) {
      const c = { minX: x, minY: y, minZ: z, maxX: x + 1, maxY: y + 1, maxZ: z + 1 };
      if (boxesIntersect(c, box)) out.push(c);
      continue;
    }
    if (SCAFFOLD[id]) {
      // vanilla ScaffoldingBlock.getCollisionShape: a floor to whoever is over it and does not sneak; one that hangs out has another at its bottom.
      if (soles === null) continue;
      const top = y + 1 <= soles + 1e-4, lo = top && !sinks ? 0.875 : SCAFFOLD[id] === 2 && y <= soles + 1e-4 ? 0 : -1;
      if (lo < 0) continue;
      const c = { minX: x, minY: y + lo, minZ: z, maxX: x + 1, maxY: y + lo + 0.125, maxZ: z + 1 };
      if (boxesIntersect(c, box)) out.push(c);
      continue;
    }
    if (IS_SHAPED[id]) {
      for (const f of shapeAt(world, id, x, y, z, true)) {
        const c = { minX: x + f[0], minY: y + f[1], minZ: z + f[2], maxX: x + f[3], maxY: y + f[4], maxZ: z + f[5] };
        if (boxesIntersect(c, box)) out.push(c);
      }
      continue;
    }
    if (y === y0 || Number.isNaN(COLLISION[o])) continue;
    const c = { minX: x + COLLISION[o], minY: y + COLLISION[o + 1], minZ: z + COLLISION[o + 2], maxX: x + COLLISION[o + 3], maxY: y + COLLISION[o + 4], maxZ: z + COLLISION[o + 5] };
    if (BAMBOO_STATE[o / 6]) { const sx = bambooShiftX(x, z), sz = bambooShiftZ(x, z); c.minX += sx; c.maxX += sx; c.minZ += sz; c.maxZ += sz; }
    if (boxesIntersect(c, box)) out.push(c);
  }
  return out;
}

/**
 * How far a body may be inside a block and still be held by it (vanilla
 * Shapes.EPSILON). A position is stored as the body's centre, so its edges
 * come back a rounding error off: without this a body resting against a wall
 * could count as past it and walk in.
 */
const EPS = 1e-7;

function clipY(boxes: Box[], b: Box, dy: number): number {
  for (const c of boxes) {
    if (b.maxX - EPS <= c.minX || b.minX + EPS >= c.maxX || b.maxZ - EPS <= c.minZ || b.minZ + EPS >= c.maxZ) continue;
    if (dy > 0 && b.maxY <= c.minY + EPS) dy = Math.min(dy, c.minY - b.maxY);
    else if (dy < 0 && b.minY >= c.maxY - EPS) dy = Math.max(dy, c.maxY - b.minY);
  }
  return dy;
}
function clipX(boxes: Box[], b: Box, dx: number): number {
  for (const c of boxes) {
    if (b.maxY - EPS <= c.minY || b.minY + EPS >= c.maxY || b.maxZ - EPS <= c.minZ || b.minZ + EPS >= c.maxZ) continue;
    if (dx > 0 && b.maxX <= c.minX + EPS) dx = Math.min(dx, c.minX - b.maxX);
    else if (dx < 0 && b.minX >= c.maxX - EPS) dx = Math.max(dx, c.maxX - b.minX);
  }
  return dx;
}
function clipZ(boxes: Box[], b: Box, dz: number): number {
  for (const c of boxes) {
    if (b.maxY - EPS <= c.minY || b.minY + EPS >= c.maxY || b.maxX - EPS <= c.minX || b.minX + EPS >= c.maxX) continue;
    if (dz > 0 && b.maxZ <= c.minZ + EPS) dz = Math.min(dz, c.minZ - b.maxZ);
    else if (dz < 0 && b.minZ >= c.maxZ - EPS) dz = Math.max(dz, c.maxZ - b.minZ);
  }
  return dz;
}
function offset(b: Box, dx: number, dy: number, dz: number): Box {
  return { minX: b.minX + dx, minY: b.minY + dy, minZ: b.minZ + dz, maxX: b.maxX + dx, maxY: b.maxY + dy, maxZ: b.maxZ + dz };
}
function expandTowards(b: Box, dx: number, dy: number, dz: number): Box {
  return {
    minX: Math.min(b.minX, b.minX + dx), minY: Math.min(b.minY, b.minY + dy), minZ: Math.min(b.minZ, b.minZ + dz),
    maxX: Math.max(b.maxX, b.maxX + dx), maxY: Math.max(b.maxY, b.maxY + dy), maxZ: Math.max(b.maxZ, b.maxZ + dz),
  };
}

/** Clip a movement against the boxes: y first, then the larger horizontal axis. */
export { collide as slideAlong };
function collide(boxes: Box[], box: Box, dx: number, dy: number, dz: number): [number, number, number] {
  dy = clipY(boxes, box, dy);
  let b = offset(box, 0, dy, 0);
  if (Math.abs(dx) < Math.abs(dz)) {
    dz = clipZ(boxes, b, dz); b = offset(b, 0, 0, dz);
    dx = clipX(boxes, b, dx);
  } else {
    dx = clipX(boxes, b, dx); b = offset(b, dx, 0, 0);
    dz = clipZ(boxes, b, dz);
  }
  return [dx, dy, dz];
}

const scratch: Box[] = [];

/** Move the entity with collision, updating position, contacts and velocity. */
export function moveWithCollision(s: PhysicsState, world: BlockSource, dx: number, dy: number, dz: number): void {
  if (s.stuck !== undefined && s.stuck >= 0) {
    // vanilla Entity.move: the move is slowed by the block caught in, and the motion is lost.
    const k = s.stuck * 3;
    if (s.weaves && s.stuck === COBWEB) { dx *= WOVEN[0]; dy *= WOVEN[1]; dz *= WOVEN[2]; } else { dx *= STUCK[k]; dy *= STUCK[k + 1]; dz *= STUCK[k + 2]; }
    s.vx = s.vy = s.vz = 0;
    s.stuck = -1;
  }
  moveBox(s, PLAYER_WIDTH / 2, poseHeight(s.crouching, s.prone), world, dx, dy, dz, !s.flying);
}

/** What moveBox needs of a moving body (players and mobs). */
export interface MovingBody {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  onGround: boolean;
  horizontalCollision: boolean;
  /** Treads carefully (sneaks): slime does not throw it. */
  careful?: boolean;
}

/**
 * Vanilla Entity.move for a box of half width `hw` and height `h` with its
 * feet at y: clips the motion against block shapes, steps up ledges of up
 * to STEP_HEIGHT when `step` is set and the body is on (or lands on) the
 * ground, and zeroes the velocity on blocked axes.
 */
export function moveBox(s: MovingBody, hw: number, h: number, world: BlockSource, dx: number, dy: number, dz: number, step: boolean, stepHeight = STEP_HEIGHT): void {
  const before = soles;
  soles = s.y;
  try { moveOver(s, hw, h, world, dx, dy, dz, step, stepHeight); } finally { soles = before; }
}
function moveOver(s: MovingBody, hw: number, h: number, world: BlockSource, dx: number, dy: number, dz: number, step: boolean, stepHeight: number): void {
  const box: Box = { minX: s.x - hw, minY: s.y, minZ: s.z - hw, maxX: s.x + hw, maxY: s.y + h, maxZ: s.z + hw };
  const boxes = collectCollisions(world, expandTowards(box, dx, dy, dz), scratch);
  let [mx, my, mz] = collide(boxes, box, dx, dy, dz);
  const collidedX = mx !== dx, collidedZ = mz !== dz;
  const landing = my !== dy && dy < 0;
  // Step up small ledges (slabs, paths) when walking into them on the ground.
  if ((s.onGround || landing) && (collidedX || collidedZ) && step) {
    // (What lies just under the feet counts too: coming down again must end on it, not in it.)
    const around = expandTowards(box, dx, stepHeight, dz);
    around.minY += Math.min(0, dy);
    const stepBoxes = collectCollisions(world, around, []);
    let [sx, sy, sz] = collide(stepBoxes, box, dx, stepHeight, dz);
    const raised = offset(box, sx, sy, sz);
    const down = clipY(stepBoxes, raised, -sy + (dy < 0 ? dy : 0));
    sy += down;
    if (sx * sx + sz * sz > mx * mx + mz * mz + 1e-7) {
      mx = sx; my = sy; mz = sz;
    } else {
      // Under a low lintel the whole step is too high, but a smaller one may do: from a path up to the floor of a house
      // (vanilla Entity.collectCandidateStepUpHeights: every edge within reach, the lowest first).
      const feet = box.minY, rises = new Set<number>();
      for (const b of stepBoxes) for (const y of [b.minY, b.maxY]) if (y - feet > 1e-7 && y - feet < stepHeight) rises.add(y - feet);
      for (const rise of [...rises].sort((a, b) => a - b)) {
        const [ux, uy, uz] = collide(stepBoxes, box, dx, rise, dz);
        if (ux * ux + uz * uz <= mx * mx + mz * mz + 1e-7) continue;
        mx = ux; mz = uz;
        my = uy + clipY(stepBoxes, offset(box, ux, uy, uz), -uy + (dy < 0 ? dy : 0));
        break;
      }
    }
  }
  s.x += mx; s.y += my; s.z += mz;
  s.horizontalCollision = mx !== dx || mz !== dz;
  s.onGround = my !== dy && dy < 0;
  if (mx !== dx) s.vx = 0;
  if (mz !== dz) s.vz = 0;
  // vanilla SlimeBlock.bounceUp: it throws back whoever lands on it, unless they tread carefully.
  if (my !== dy) s.vy = s.onGround && s.vy < 0 && !s.careful && onto(world, s) === SLIME_BLOCK ? -s.vy : 0;
}

/** The block a body comes down on (vanilla getOnPosLegacy). */
export const onto = (w: BlockSource, s: { x: number; y: number; z: number }): number => w.getBlockOr(Math.floor(s.x), Math.floor(s.y - 0.2), Math.floor(s.z), 0);
/** How much of its pace a body keeps that walks on slime (vanilla SlimeBlock.stepOn). */
export const onSlime = (w: BlockSource, s: { x: number; y: number; z: number; vy: number; onGround: boolean; careful?: boolean }): number =>
  (s.onGround && !s.careful && Math.abs(s.vy) < 0.1 && onto(w, s) === SLIME_BLOCK ? 0.4 + Math.abs(s.vy) * 0.2 : 1);
/** How much of a fall is felt on what one lands on (vanilla fallOn of slime, honey and hay). */
export const softness = (id: number, careful: boolean): number => (id === SLIME_BLOCK && !careful ? 0 : id === HONEY_BLOCK || isHay(id) ? 0.2 : 1);
/** How much of its jump a body keeps on the block it is in or on (vanilla getBlockJumpFactor: honey holds on to it). */
export const jumpFactor = (w: BlockSource, s: { x: number; y: number; z: number }): number => {
  const x = Math.floor(s.x), z = Math.floor(s.z);
  return w.getBlockOr(x, Math.floor(s.y), z, 0) === HONEY_BLOCK || w.getBlockOr(x, Math.floor(s.y - 0.500001), z, 0) === HONEY_BLOCK ? 0.5 : 1;
};
/** Does a body go down along the side of a block of honey (vanilla HoneyBlock.isSlidingDown)? */
export function byHoney(w: BlockSource, s: { x: number; y: number; z: number }, hw: number, h: number): boolean {
  const e = 1e-5;
  for (let y = Math.floor(s.y + e); y <= Math.floor(s.y + h - e); y++) for (let z = Math.floor(s.z - hw + e); z <= Math.floor(s.z + hw - e); z++) for (let x = Math.floor(s.x - hw + e); x <= Math.floor(s.x + hw - e); x++) {
    if (w.getBlockOr(x, y, z, 0) !== HONEY_BLOCK || s.y > y + 0.9375 - 1e-7) continue;
    if (Math.abs(x + 0.5 - s.x) + 1e-7 > 0.4375 + hw || Math.abs(z + 0.5 - s.z) + 1e-7 > 0.4375 + hw) return true;
  }
  return false;
}
/** It holds on to whoever slides down along it (vanilla HoneyBlock.doSlideMovement). True: it did. */
export function slideDown(w: BlockSource, s: { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround: boolean }, hw: number, h: number): boolean {
  const was = s.vy / DRAG + GRAVITY;
  if (s.onGround || was >= -0.08 || !byHoney(w, s, hw, h)) return false;
  if (was < -0.13) { const k = -0.05 / was; s.vx *= k; s.vz *= k; }
  s.vy = (-0.05 - GRAVITY) * DRAG;
  return true;
}

/** Minimal moving body for non-player entities (dropped items). */
export interface Body {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  onGround: boolean;
  /** In a cobweb since the last move. */
  webbed?: boolean;
}

/**
 * Move a box of half width `hw` and height `h` (feet at y) with collision,
 * no step-up. Velocity components that hit something are zeroed, except
 * vy, which the caller may want to bounce.
 */
export function moveBody(b: Body, hw: number, h: number, world: BlockSource, dx: number, dy: number, dz: number): { hitY: boolean } {
  if (b.webbed) {
    // vanilla Entity.move, for things too: slowed by the web they are in, and their motion lost.
    const k = COBWEB * 3;
    dx *= STUCK[k]; dy *= STUCK[k + 1]; dz *= STUCK[k + 2];
    b.vx = b.vy = b.vz = 0;
  }
  const box: Box = { minX: b.x - hw, minY: b.y, minZ: b.z - hw, maxX: b.x + hw, maxY: b.y + h, maxZ: b.z + hw };
  const boxes = onSoles(b.y, () => collectCollisions(world, expandTowards(box, dx, dy, dz), scratch));
  const [mx, my, mz] = collide(boxes, box, dx, dy, dz);
  b.x += mx; b.y += my; b.z += mz;
  b.onGround = my !== dy && dy < 0;
  if (mx !== dx) b.vx = 0;
  if (mz !== dz) b.vz = 0;
  // (Things are thrown back a little less than what lives.)
  if (b.onGround && b.vy < 0 && onto(world, b) === SLIME_BLOCK) b.vy *= -0.8;
  b.webbed = stuckIn(world, b.x, b.y, b.z, hw, h, 'web') >= 0;
  return { hitY: my !== dy };
}

/** Is the box overlapping any collision box (stuck inside a block)? */
export function bodyInsideBlock(b: { x: number; y: number; z: number }, hw: number, h: number, world: BlockSource): boolean {
  const box: Box = { minX: b.x - hw + 1e-4, minY: b.y + 1e-4, minZ: b.z - hw + 1e-4, maxX: b.x + hw - 1e-4, maxY: b.y + h - 1e-4, maxZ: b.z + hw - 1e-4 };
  return collectCollisions(world, box, []).length > 0;
}

/** Surface height of a fluid block within its cell (sources and falling fluid 8/9). */
export function fluidSurface(id: number): number {
  const l = FLUID_LEVEL[id];
  return l === 0 || l >= 8 ? 8 / 9 : (8 - l) / 9;
}

/** Is the lower body (feet to 0.8 up) inside fluid of `kind` (any level)? */
export function isInFluid(world: BlockSource, s: { x: number; y: number; z: number }, kind: number, hw = PLAYER_WIDTH / 2, ht = 0.8): boolean {
  const b = { minX: s.x - hw, minY: s.y, minZ: s.z - hw, maxX: s.x + hw, maxZ: s.z + hw };
  const top = b.minY + Math.min(0.8, ht);
  const x0 = Math.floor(b.minX + 0.001), x1 = Math.floor(b.maxX - 0.001);
  const y0 = Math.floor(b.minY + 0.001), y1 = Math.floor(top);
  const z0 = Math.floor(b.minZ + 0.001), z1 = Math.floor(b.maxZ - 0.001);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const id = world.getBlockOr(x, y, z, 0);
    if (FLUID_KIND[id] !== kind) continue;
    // Shallow flowing fluid only counts where its surface reaches the body.
    if (b.minY < y + fluidSurface(id)) return true;
  }
  return false;
}

export function isInWater(world: BlockSource, s: { x: number; y: number; z: number }, hw?: number, ht?: number): boolean {
  return isInFluid(world, s, FLUID_WATER, hw, ht);
}

export function isInLava(world: BlockSource, s: { x: number; y: number; z: number }, hw?: number): boolean {
  return isInFluid(world, s, FLUID_LAVA, hw);
}

/** How high the water or lava about a body stands above its feet (vanilla getFluidHeight). */
function fluidDepth(world: BlockSource, s: { x: number; y: number; z: number }, kind: number, ht: number): number {
  const h = PLAYER_WIDTH / 2 - 0.001;
  let deep = 0;
  for (let y = Math.floor(s.y + 0.001); y <= Math.floor(s.y + ht - 0.001); y++) for (let z = Math.floor(s.z - h); z <= Math.floor(s.z + h); z++) for (let x = Math.floor(s.x - h); x <= Math.floor(s.x + h); x++) {
    const id = world.getBlockOr(x, y, z, 0);
    if (FLUID_KIND[id] === kind) deep = Math.max(deep, y + (FLUID_KIND[world.getBlockOr(x, y + 1, z, 0)] === kind ? 1 : fluidSurface(id)) - s.y);
  }
  return deep;
}

/** Are the eyes of this pose under water (vanilla isUnderWater)? */
export function eyesUnder(world: BlockSource, s: { x: number; y: number; z: number; crouching?: boolean; prone?: boolean }): boolean {
  const eye = s.y + eyeHeight(!!s.crouching, s.prone), x = Math.floor(s.x), y = Math.floor(eye), z = Math.floor(s.z), id = world.getBlockOr(x, y, z, 0);
  return FLUID_KIND[id] === FLUID_WATER && eye < y + (FLUID_KIND[world.getBlockOr(x, y + 1, z, 0)] === FLUID_WATER ? 1 : fluidSurface(id));
}

/** Could it be there, in the open and out of every fluid (vanilla Entity.isFree)? */
function isFree(world: BlockSource, s: PhysicsState, dx: number, dy: number, dz: number): boolean {
  const b = offset(playerBox(s), dx, dy, dz);
  for (let y = Math.floor(b.minY); y < Math.ceil(b.maxY); y++) for (let z = Math.floor(b.minZ); z < Math.ceil(b.maxZ); z++) for (let x = Math.floor(b.minX); x < Math.ceil(b.maxX); x++) if (FLUID_KIND[world.getBlockOr(x, y, z, 0)]) return false;
  return collectCollisions(world, { minX: b.minX + 1e-7, minY: b.minY + 1e-7, minZ: b.minZ + 1e-7, maxX: b.maxX - 1e-7, maxY: b.maxY - 1e-7, maxZ: b.maxZ - 1e-7 }, []).length === 0;
}

/** What weight does to a body in a fluid: a sixteenth of what it does in air, and a slow sinking at the end (vanilla getFluidFallingAdjustedMovement). */
function sink(s: PhysicsState, falling: boolean, gravity: number): void {
  if (s.sprinting) return;
  s.vy = falling && Math.abs(s.vy - 0.005) >= 0.003 && Math.abs(s.vy - gravity / 16) < 0.003 ? -0.003 : s.vy - gravity / 16;
}

/** Friction of the block under the feet (vanilla samples 0.5 below the feet). */
export function groundSlipperiness(world: BlockSource, s: { x: number; y: number; z: number }): number {
  return SLIPPERINESS[world.getBlockOr(Math.floor(s.x), Math.floor(s.y - 0.5000001), Math.floor(s.z), 0)];
}

/** How much of its speed a body keeps on the block it stands in or on (vanilla getBlockSpeedFactor: soul sand and honey slow). `sure`: Soul Speed on its feet. */
export function groundSpeed(world: BlockSource, s: { x: number; y: number; z: number }, sure = false): number {
  const x = Math.floor(s.x), z = Math.floor(s.z), a = world.getBlockOr(x, Math.floor(s.y), z, 0), b = world.getBlockOr(x, Math.floor(s.y - 0.500001), z, 0);
  return a === HONEY_BLOCK || b === HONEY_BLOCK || (!sure && (a === SOUL_SAND || b === SOUL_SAND)) ? 0.4 : 1;
}

/** Are the feet on soul sand or soul soil (vanilla #soul_speed_blocks)? */
export function onSouls(world: BlockSource, s: { x: number; y: number; z: number }): boolean {
  const id = world.getBlockOr(Math.floor(s.x), Math.floor(s.y - 0.500001), Math.floor(s.z), 0);
  return id === SOUL_SAND || id === SOUL_SOIL;
}
/** How much faster Soul Speed makes a walk there (vanilla: 0.0405 and 0.0105 more a level on top of a speed of 0.1). */
export const soulFactor = (level: number): number => (level > 0 ? 1.405 + 0.105 * (level - 1) : 1);

/** Applies movement intent to velocity in the facing frame (vanilla moveRelative). */
function moveRelative(s: PhysicsState, strafe: number, forward: number, accel: number, yaw: number): void {
  let d = strafe * strafe + forward * forward;
  if (d < 1e-4) return;
  d = Math.sqrt(d);
  if (d < 1) d = 1;
  d = accel / d;
  strafe *= d; forward *= d;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  // Forward is -Z at yaw 0; positive strafe moves left (-X at yaw 0).
  s.vx += -forward * sin - strafe * cos;
  s.vz += -forward * cos + strafe * sin;
}

/** Is the player's feet block climbable (vanilla LivingEntity.onClimbable)? */
export function isClimbing(world: BlockSource, s: { x: number; y: number; z: number }): boolean {
  return CLIMBABLE[world.getBlockOr(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z), 0)] === 1;
}

/** In scaffolding sneaking lets one down instead of holding on (vanilla handleOnClimbable). */
const inScaffold = (world: BlockSource, s: { x: number; y: number; z: number }): boolean => SCAFFOLD[world.getBlockOr(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z), 0)] > 0;

/** Advance one 50 ms tick. */
export function tickPhysics(s: PhysicsState, input: MoveInput, world: BlockSource): void {
  s.careful = !!input.sneak;
  s.weaves = !!input.weaves;
  const { x, z } = s;
  onSnow(input.snowshoes && !input.sneak && !s.noClip ? s.y : null, () => sinking(!!input.sneak, () => tickMovement(s, input, world)));
  // (vanilla LivingEntity.aiStep: a wall ends it.)
  if (s.spin) s.spin = s.horizontalCollision || s.noClip ? 0 : s.spin - 1;
  s.grazes = s.horizontalCollision && grazing(input, s.x - x, s.z - z);
  s.sliding = !s.flying && !s.noClip && !s.inWater && slideDown(world, s, PLAYER_WIDTH / 2, poseHeight(s.crouching, s.prone));
  // What the body is caught in now slows the next tick's move (vanilla checkInsideBlocks after move).
  if (!s.flying && !s.noClip) carryInBubbles(world, s, PLAYER_WIDTH / 2, poseHeight(s.crouching, s.prone));
  // Whoever flies goes through it (vanilla Player.makeStuckInBlock).
  s.stuck = s.noClip || s.flying ? -1 : stuckIn(world, s.x, s.y, s.z, PLAYER_WIDTH / 2, poseHeight(s.crouching, s.prone));
}

/** Along a wall, less than eight degrees off the way it wants to go (vanilla LocalPlayer.isHorizontalCollisionMinor). */
function grazing(input: MoveInput, mx: number, mz: number): boolean {
  const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw), dx = -input.strafe * cos - input.forward * sin, dz = input.strafe * sin - input.forward * cos;
  const a = dx * dx + dz * dz, b = mx * mx + mz * mz;
  return a >= 1e-5 && b >= 1e-5 && Math.acos(Math.min(1, (dx * mx + dz * mz) / Math.sqrt(a * b))) < 0.13962634;
}

/** The same for what stands there for good: a wall that glides by makes nobody duck or lie down. */
export function roomFor(world: BlockSource, s: { x: number; y: number; z: number }, crouching: boolean, prone = false): boolean {
  const g = world.gliders, was = g?.off;
  if (g) g.off = true;
  try { return fitsPose(world, s, crouching, prone); } finally { if (g) g.off = was; }
}

/** Off the ground. */
function leap(s: PhysicsState, input: MoveInput, world: BlockSource): void {
  s.vy = Math.max(s.vy, JUMP_VELOCITY * jumpFactor(world, s) + 0.1 * (input.leap ?? 0));
  s.jumped = true;
  s.rest = JUMP_REST;
  if (!s.sprinting) return;
  s.vx -= Math.sin(input.yaw) * SPRINT_JUMP_BOOST;
  s.vz -= Math.cos(input.yaw) * SPRINT_JUMP_BOOST;
}

function tickMovement(s: PhysicsState, input: MoveInput, world: BlockSource): void {
  // (vanilla LivingEntity.canGlide: not on the ground, nor lifted by Levitation; and wings do not open in water.)
  const mayGlide = !!input.wings && !s.onGround && !s.flying && !s.noClip && !input.lift && !isInWater(world, s) && !isInLava(world, s) && !isClimbing(world, s);
  s.gliding = mayGlide && (s.gliding || !!input.pressed);
  const tall = poseHeight(s.crouching, s.prone);
  s.inWater = !s.flying && isInWater(world, s, undefined, tall);
  s.inLava = !s.flying && !s.inWater && isInLava(world, s);
  // vanilla Entity.updateSwimming: it begins with the eyes under water, and lasts for as long as there is any.
  const under = s.inWater && eyesUnder(world, s);
  s.swimming = !!input.swims && !s.noClip && s.sprinting && (s.swimming ? s.inWater : under && FLUID_KIND[world.getBlockOr(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z), 0)] === FLUID_WATER);
  // vanilla Player.updatePlayerPose: flat on the wings or in the water, crouched while sneaking, else upright; and whatever there is room for.
  if (s.gliding || s.swimming || s.spin) { s.prone = true; s.crouching = false; }
  else {
    const crouch = !!input.sneak && !s.flying;
    if (!crouch && (s.crouching || s.prone ? fitsPose : roomFor)(world, s, false)) s.crouching = s.prone = false;
    else if (roomFor(world, s, true)) { s.crouching = true; s.prone = false; }
    else if (roomFor(world, s, false, true)) { s.prone = true; s.crouching = false; }
  }
  const creeps = s.crouching || (!!s.prone && !s.gliding && !s.inWater && !s.spin);
  const slow = creeps ? Math.min(1, SNEAK_SPEED + 0.15 * (input.creep ?? 0)) : 1;
  const forward = input.forward * 0.98 * slow;
  const strafe = input.strafe * 0.98 * slow;
  // vanilla LocalPlayer.canStartSprinting, shouldStopRunSprinting and shouldStopSwimSprinting: no running through shallow water; under it one may.
  const runs = (input.sprint && input.forward > 0 && (!creeps || under)) || (s.sprinting && !!input.sprintOn);
  s.sprinting = runs && (s.swimming ? s.inWater && (input.forward > 0 || s.onGround || !!input.sneak) : input.forward > 0 && !(s.inWater && !(under && input.swims)) && (!s.horizontalCollision || !!s.grazes || s.flying));
  s.jumped = s.glided = false;
  if (s.rest) s.rest = input.jump ? s.rest - 1 : 0;
  s.climbing = !s.flying && isClimbing(world, s);

  if (s.noClip) {
    s.flying = true;
    s.inWater = s.inLava = s.climbing = s.crouching = s.prone = s.swimming = false;
    s.spin = 0;
  }
  if (s.flying) {
    const speed = (s.flySpeed ?? FLY_SPEED) * (s.sprinting ? 2 : 1);
    if (input.jump) s.vy += speed * 3;
    if (input.descend) s.vy -= speed * 3;
    moveRelative(s, strafe, forward, speed, input.yaw);
    if (s.noClip) {
      s.x += s.vx; s.y += s.vy; s.z += s.vz;
      const end = (world.border ?? Infinity) - PLAYER_WIDTH / 2;
      s.x = Math.max(-end, Math.min(end, s.x)); s.z = Math.max(-end, Math.min(end, s.z));
      s.onGround = false;
      s.horizontalCollision = false;
      s.vy *= 0.6;
      s.vx *= 0.91;
      s.vz *= 0.91;
      return;
    }
    moveWithCollision(s, world, s.vx, s.vy, s.vz);
    s.vy *= 0.6;
    s.vx *= 0.91;
    s.vz *= 0.91;
    if (s.onGround) s.flying = false;
    return;
  }

  // Carried along by the current (vanilla baseTick: before anything else of the tick).
  if (s.inWater || s.inLava) carry(world, s, PLAYER_WIDTH / 2, poseHeight(s.crouching, s.prone), s.inWater ? FLUID_WATER : FLUID_LAVA, true);

  if (s.inWater) {
    // The sneak key goes down in it, and the jump key up; but where it is no deeper than 0.4 one jumps.
    if (input.sneak) s.vy -= 0.04;
    if (input.jump) { if (s.onGround && fluidDepth(world, s, FLUID_WATER, poseHeight(s.crouching, s.prone)) <= 0.4) { if (!s.rest) leap(s, input, world); } else s.vy += 0.04; }
    if (s.swimming) {
      // Up and down where it looks, and not out of the water by looking up (vanilla Player.travel).
      const look = Math.sin(input.pitch ?? 0);
      if (look <= 0 || input.jump || FLUID_KIND[world.getBlockOr(Math.floor(s.x), Math.floor(s.y + 0.9), Math.floor(s.z), 0)]) s.vy += (look - s.vy) * (look < -0.2 ? 0.085 : 0.06);
    }
    // vanilla travelInWater: Depth Strider brings the pace on land back, a third of it a level, and half as much off the bottom.
    const stride = Math.min(3, input.strider ?? 0) / 3 * (s.onGround ? 1 : 0.5), falling = s.vy <= 0, y = s.y;
    moveRelative(s, strafe, forward, WATER_ACCEL + (WALK_SPEED * (s.sprinting ? SPRINT_MULTIPLIER : 1) * (input.speed ?? 1) - WATER_ACCEL) * stride, input.yaw);
    moveWithCollision(s, world, s.vx, s.vy, s.vz);
    if (s.horizontalCollision && s.climbing) s.vy = 0.2;
    // vanilla: dolphin's grace all but takes the drag of the water away.
    const keeps = s.sprinting ? 0.9 : 0.8, drag = input.grace ? 0.96 : keeps + (0.54600006 - keeps) * stride;
    s.vx *= drag; s.vy *= 0.8; s.vz *= drag;
    sink(s, falling, gravityOf(GRAVITY, !!input.slowFalling, s.vy));
    // Climb out onto a ledge when pushing against it.
    if (s.horizontalCollision && isFree(world, s, s.vx, s.vy + 0.6 - s.y + y, s.vz)) s.vy = 0.3;
    return;
  }

  if (s.inLava) {
    // Vanilla lava movement: slow and heavy.
    const shallow = fluidDepth(world, s, FLUID_LAVA, poseHeight(s.crouching, s.prone)) <= 0.4, falling = s.vy <= 0, y = s.y;
    if (input.jump) { if (s.onGround && shallow) { if (!s.rest) leap(s, input, world); } else s.vy += 0.04; }
    moveRelative(s, strafe, forward, LAVA_ACCEL, input.yaw);
    moveWithCollision(s, world, s.vx, s.vy, s.vz);
    s.vx *= 0.5; s.vz *= 0.5;
    if (shallow) { s.vy *= 0.8; sink(s, falling, GRAVITY); } else s.vy *= 0.5;
    s.vy -= 0.02;
    if (s.horizontalCollision && isFree(world, s, s.vx, s.vy + 0.6 - s.y + y, s.vz)) s.vy = 0.3;
    return;
  }

  if (s.gliding) {
    const pitch = input.pitch ?? 0;
    for (let i = input.rockets ?? 0; i > 0; i--) boost(s, input.yaw, pitch);
    glide(s, input.yaw, pitch, gravityOf(GRAVITY, !!input.slowFalling, s.vy));
    moveWithCollision(s, world, s.vx, s.vy, s.vz);
    s.glided = true;
    // (Come down: it rests on the ground from now on.)
    if (s.onGround) { s.gliding = false; s.vy = -GRAVITY * DRAG; }
    return;
  }

  if (input.jump && s.onGround && !s.rest) leap(s, input, world);
  const slip = s.onGround ? groundSlipperiness(world, s) : 1;
  const speed = WALK_SPEED * (s.sprinting ? SPRINT_MULTIPLIER : 1) * (input.speed ?? 1) * (input.soul && s.onGround && onSouls(world, s) ? soulFactor(input.soul) : 1);
  const accel = s.onGround ? speed * (0.21600002 / (slip * slip * slip)) : s.sprinting ? AIR_ACCEL_SPRINT : AIR_ACCEL;
  moveRelative(s, strafe, forward, accel, input.yaw);
  if (input.sneak && s.onGround && !s.flying) [s.vx, s.vz] = backOffFromEdge(s, world, s.vx, s.vz);
  if (s.climbing) {
    // vanilla handleOnClimbable: slow sideways motion, fall at most 0.15 per tick, hold still while sneaking.
    s.vx = Math.max(-0.15, Math.min(0.15, s.vx));
    s.vz = Math.max(-0.15, Math.min(0.15, s.vz));
    s.vy = Math.max(s.vy, (input.descend || input.sneak) && s.vy < 0 && !inScaffold(world, s) ? 0 : -0.15);
  }
  const powder = !!input.snowshoes && inPowder(world, s);
  moveWithCollision(s, world, s.vx, s.vy, s.vz);
  const slowed = groundSpeed(world, s, !!input.soul) * onSlime(world, s);
  s.vx *= slowed; s.vz *= slowed;
  if ((s.climbing || powder) && (s.horizontalCollision || input.jump)) s.vy = 0.2;
  s.vy = fallBy(s.vy, GRAVITY, !!input.slowFalling, input.lift ?? 0) * DRAG;
  const friction = slip * 0.91;
  s.vx *= friction;
  s.vz *= friction;
  if (Math.abs(s.vx) < 0.003) s.vx = 0;
  if (Math.abs(s.vz) < 0.003) s.vz = 0;
}
