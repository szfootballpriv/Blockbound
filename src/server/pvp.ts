import type { DamageCause } from '../game/protocol';
import type { ItemDef } from '../inventory/items';
import type { ItemStack } from '../inventory/Inventory';
import { AXE_DISABLE_TICKS, SHIELD_DELAY_TICKS, getItem } from '../inventory/items';
import { PLAYER_WIDTH, eyeHeight, poseHeight } from '../player/physics';
import type { World } from '../world/World';
import { clipBlocks } from './arrows';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Mob } from './mobs/Mob';
import { afterHit, targetKind } from './enchantHits';
import { enchantLevel } from '../inventory/enchantments';
import { smashed } from './wind';

/**
 * Players fighting players: what a hit did, what a shield covers, and a
 * player striking another. Damage, armor, immunity and knockback are the
 * server's own (GameServer.strike, blow and knock), shared by everyone.
 */

/** What became of a hit: health taken, whether it was a hit of its own, and whether a shield took it. */
export interface Hit { dealt: number; fresh: boolean; blocked: boolean }
/** How hard an attack lands. */
export interface Blow {
  item: ItemDef | undefined; weapon: ItemStack | null; strong: boolean; sprintHit: boolean; crit: boolean; sweep: boolean;
  /** Damage in all, what of it is the blow without its enchantments, and how much of its strength it had. */
  damage: number; plain: number; strength: number;
  /** Blocks fallen, when it is a smash with a mace; else 0. */
  fell: number;
  /** Extra push along the look: a sprint, and Knockback. */
  push: number;
}

/** What a match decides about its world. */
export interface WorldRules {
  /** Can this player be hurt right now (not before the round starts)? */
  hurts(p: ServerPlayer): boolean;
  /** The dead keep their things and wait: the next round hands out new ones. */
  keepInventory: boolean;
  mayRespawn: boolean;
  /** Whoever only looks on is seen by nobody, not even by others who do. */
  hidesWatchers?: boolean;
  died(p: ServerPlayer, message: string): void;
  mayBreak(x: number, y: number, z: number): boolean;
  mayPlace(x: number, y: number, z: number): boolean;
  /** Everyone stands still and keeps their hands to themselves (the count before a round). */
  frozen: boolean;
  /** Two on the same side: neither can hurt the other (vanilla teams without friendly fire). By id. */
  allied?(a: string, b: string): boolean;
  /** The same of one player only, where several matches share a world. */
  frozenFor?(p: ServerPlayer): boolean;
  /** False: they keep their hands to themselves (they are in no match, or out of it). */
  mayAct?(p: ServerPlayer, what: string): boolean;
  /** They clicked on a block that is a button of the match. True: that is all it does. */
  clicked?(p: ServerPlayer, x: number, y: number, z: number): boolean;
  /** They used what they hold, by its name. True: here it is something of the match, and does nothing else. */
  used?(p: ServerPlayer, item: string): boolean;
  /** What a blast may break, where that is not what hands may; and whether what it breaks leaves anything lying there. */
  mayBlast?(x: number, y: number, z: number): boolean;
  spills?(x: number, y: number, z: number): boolean;
  /** How much of a push gets to them, 0 to 1. */
  sway?(p: ServerPlayer): number;
  /** They hit a mob that is within reach. True: that is all that happens. */
  struckMob?(p: ServerPlayer, m: Mob): boolean;
  /** They put a block down, or hatched something from an egg. */
  placed?(p: ServerPlayer, x: number, y: number, z: number, id: number): void;
  hatched?(p: ServerPlayer, m: Mob): void;
  /** They broke a block with their hands. */
  broke?(p: ServerPlayer, x: number, y: number, z: number, id: number): void;
  /** Something another player did or shot is about to hit them. */
  touched?(p: ServerPlayer, by: string): void;
  /** A player hurt another; `fell`: blocks fallen, when it was a smash with a mace. */
  struck?(by: ServerPlayer, dealt: number, at?: ServerPlayer, fell?: number): void;
  /** A blow that would kill them does not. */
  spares?(p: ServerPlayer): boolean;
  /** A player hit another, with an axe or not, and a shield took it or not. */
  swung?(by: ServerPlayer, at: ServerPlayer, axe: boolean, blocked: boolean): void;
}

/** Vertical motion the server gives a player standing on the ground (one tick of gravity and drag). */
export const GROUND_VY = -0.0784;
/** For this long after a hit, another death still counts as part of the fight (vanilla CombatTracker: 100). */
export const FOE_TICKS = 100;
/** Damage a shield can take: it has to come from somewhere (vanilla: all but #bypasses_shield). */
export const SHIELDED: ReadonlySet<DamageCause> = new Set(['mob', 'arrow', 'trident', 'player', 'thrown', 'thorns', 'explosion', 'badRespawn', 'fireball', 'witherSkull']);

/** Is a shield up, and in front of where a hit comes from (vanilla BlocksAttacks: a 90 degree angle to either side)? */
export function shieldFaces(p: ServerPlayer, from: { x: number; z: number }): boolean {
  if (!p.using || p.using.ticks < SHIELD_DELAY_TICKS || getItem(p.using.item)?.use !== 'block') return false;
  const dx = from.x - p.x, dz = from.z - p.z;
  return -Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz >= -1e-9;
}

const MIDST = [[0, 0]] as const;
/**
 * Can a point see any part of a box? Rays to its corners, edges and middle,
 * a little inside it, stopped by whatever has a collision box. The client
 * aims at one point of what it sees; this only has to refuse hits through walls.
 * `slim`: only down its middle, for bots and what is far from them.
 */
export function canSeeBox(world: World, ex: number, ey: number, ez: number, x: number, y: number, z: number, half: number, height: number, slim = false, deep = half): boolean {
  for (const fy of [0.75, 0.5, 0.97, 0.25, 0.03]) for (const [fx, fz] of slim ? MIDST : [[0, 0], [-0.94, -0.94], [0.94, -0.94], [-0.94, 0.94], [0.94, 0.94]]) {
    if (!clipBlocks(world, ex, ey, ez, x + fx * half - ex, y + fy * height - ey, z + fz * deep - ez)) return true;
  }
  return false;
}

/** A player attacks another (vanilla Player.attack on a ServerPlayer). */
export function attackPlayer(server: GameServer, p: ServerPlayer, t: ServerPlayer | undefined): boolean {
  if (!t || t === p || t.stats.dead || t.gameMode === 'spectator' || !server.pvp) return false;
  const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z;
  const h = PLAYER_WIDTH / 2, height = poseHeight(t.sneaking, t.prone);
  const no = server.outOfReach(p, ex, ey, ez, t.entityId, t, h, height);
  if (no) { server.reject(p, 'attack', no); return false; }
  if (server.rules?.allied?.(p.id, t.id)) { server.fxAt('attackNoDamage', ex, ey, ez); return false; }
  const { item, weapon, strong, sprintHit, crit, sweep, damage, push, fell } = server.blow(p, targetKind(t));
  t.stats.lastAttacker = p.name;
  const axe = item?.tool?.kind === 'axe', { dealt, fresh, blocked } = server.strike(t, damage, 'player', p, axe ? AXE_DISABLE_TICKS : 0, false, enchantLevel(weapon, 'breach'));
  server.rules?.swung?.(p, t, axe, blocked);
  // Immune for now, or a shield took it: neither costs the attacker their sprint.
  if (dealt <= 0) { server.fxAt('attackNoDamage', ex, ey, ez); return false; }
  server.fought(t, p);
  server.rules?.struck?.(p, dealt, t, fell);
  const lx = Math.sin(p.yaw), lz = Math.cos(p.yaw);
  if (fresh) {
    const base = { strength: 0.4, x: p.x - t.x, z: p.z - t.z };
    // vanilla: a sprint hit and Knockback add a second push along the look.
    if (push) server.knock(t, base, { strength: push, x: lx, z: lz }); else server.knock(t, base);
  } else if (push) server.knock(t, { strength: push, x: lx, z: lz });
  if (push) {
    p.sprinting = false;
    p.sprintSpent = true;
    if (sprintHit) server.fxAt('attackKnockback', ex, ey, ez);
  }
  if (sweep) server.fxAt('attackSweep', p.x - lx, p.y + poseHeight(p.sneaking, p.prone) * 0.5, p.z - lz);
  if (crit) { server.fxAt('attackCrit', ex, ey, ez); server.playerSync.event(t, 'crit'); }
  else if (!sweep) server.fxAt(strong ? 'attackStrong' : 'attackWeak', ex, ey, ez);
  if (dealt > 2) server.fxAt('damageIndicator', t.x, t.y + height * 0.5, t.z, Math.floor(dealt * 0.5));
  afterHit(server, p, t, weapon, true);
  if (fell) smashed(server, p, t, fell, enchantLevel(weapon, 'wind_burst'), (f) => f === t);
  server.hitCosts(p, item);
  return true;
}
