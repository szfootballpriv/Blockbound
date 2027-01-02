import { getItem } from '../inventory/items';
import type { FxKind } from '../game/protocol';
import type { Pushed } from './playback';
import { collectCollisions, onSoles, moveBox, type BlockSource } from '../player/physics';

/** Whoever strikes, as they are in that moment. */
export interface Striker {
  x: number; y: number; z: number; yaw: number;
  height: number; eye: number;
  onGround: boolean; falling: boolean; sprinting: boolean;
  /** How far the weapon has recovered (0 to 1). */
  strength: number;
  /** The levels of Knockback on it. */
  knockback: number;
  weapon: string | undefined;
}
/** Whoever is struck, as they are seen. */
export interface Struck { mob: boolean; x: number; y: number; z: number; halfWidth: number; height: number; onGround: boolean; /** How much of a push it shrugs off (0 to 1). */ steady: number }

/** What a blow will do, as far as one can tell before the server has said so. */
export interface Blow { mob: boolean; crit: boolean; fx: { kind: FxKind; x: number; y: number; z: number }[]; /** Where it throws them, tick by tick, from where they stood. */ path: number[][]; who: Pushed }

const GRAVITY = 0.08, AIR = 0.91, GROUND = 0.546, RESTING = -0.0784;
/** So long is a body on its way at most (ticks). */
const FLIGHT = 24;

/** Is there something right under these feet? */
export const stands = (world: BlockSource, x: number, y: number, z: number, h: number): boolean => onSoles(y, () => collectCollisions(world, { minX: x - h, minY: y - 0.06, minZ: z - h, maxX: x + h, maxY: y + 0.01, maxZ: z + h }, [])).length > 0;

/** (See GameServer.blow, pvp.attackPlayer and GameServer.knock: this side of the same rules.) */
export function foresee(world: BlockSource, by: Striker, at: Struck): Blow {
  const strong = by.strength > 0.9, sprint = by.sprinting && strong, crit = strong && by.falling && !by.onGround && !by.sprinting;
  const sweep = strong && !crit && !sprint && by.onGround && (by.weapon ? getItem(by.weapon)?.tool?.kind : undefined) === 'sword';
  const lx = Math.sin(by.yaw), lz = Math.cos(by.yaw), eye = { x: by.x, y: by.y + by.eye, z: by.z };
  const fx: Blow['fx'] = [];
  if (sprint) fx.push({ kind: 'attackKnockback', ...eye });
  if (sweep) fx.push({ kind: 'attackSweep', x: by.x - lx, y: by.y + by.height * 0.5, z: by.z - lz });
  else fx.push({ kind: crit ? 'attackCrit' : strong ? 'attackStrong' : 'attackWeak', ...eye });
  return { mob: at.mob, crit, fx, who: { size: [at.halfWidth, at.height], air: !at.onGround }, path: thrown(world, at, [[by.x - at.x, by.z - at.z, 0.4], [lx, lz, (sprint ? 0.5 : 0) + 0.5 * by.knockback]]) };
}

/** Where pushes carry a body that does nothing against it. Each push: away from (x, z), so hard. */
export function thrown(world: BlockSource, at: Struck, pushes: readonly (readonly [x: number, z: number, strength: number])[]): number[][] {
  let vx = 0, vz = 0, vy = at.onGround ? RESTING : 0;
  for (const [x, z, strength] of pushes) {
    const d = Math.hypot(x, z), by = strength * (1 - at.steady);
    if (d < 1e-5 || by <= 0) continue;
    vx = vx / 2 - x / d * by;
    vz = vz / 2 - z / d * by;
    if (at.onGround) vy = Math.min(0.4, vy / 2 + by);
  }
  const b = { x: at.x, y: at.y, z: at.z, vx, vy, vz, onGround: at.onGround, horizontalCollision: false }, path: number[][] = [];
  if (!vx && !vz) return path;
  for (let i = 0; i < FLIGHT; i++) {
    const drag = b.onGround ? GROUND : AIR; // (friction goes by the ground the tick began on)
    moveBox(b, at.halfWidth, at.height, world, b.vx, b.vy, b.vz, false);
    path.push([b.x - at.x, b.y - at.y, b.z - at.z]);
    b.vx *= drag; b.vz *= drag;
    b.vy = (b.vy - GRAVITY) * 0.98;
    if (b.onGround && Math.hypot(b.vx, b.vz) < 0.01) break;
  }
  return path;
}
