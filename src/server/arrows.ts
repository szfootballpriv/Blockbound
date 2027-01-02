import type { DragonPart } from '../mobs/dragon';
import { MIN_Y } from '../world/constants';
import { tipOf, type EffectId } from '../inventory/items';
import { enchantLevel } from '../inventory/enchantments';
import { copyStack, sanitize, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { POTIONS, arrowItem, type PotionId } from '../inventory/potions';
import { EFFECT_COLOURS, EFFECT_IDS, potionColour } from '../mobs/effects';
import type { World } from '../world/World';
import { BEDROCK, FLUID_KIND, FLUID_WATER } from '../world/blocks';
import { HOLLOW, collectCollisions, onlyBlocks, type Box } from '../player/physics';
import { rayBox } from '../interaction/raycast';
import type { EntityState } from '../game/protocol';

/**
 * Arrows (vanilla AbstractArrow / Arrow): a 0.5 x 0.5 projectile that flies
 * with drag and gravity, hits the first entity or block along each tick's
 * movement, sticks in blocks and despawns a minute after landing.
 */

export const SPECTRAL = 'blockbound:spectral_arrow';
/** Ticks a spectral arrow leaves its mark (vanilla SpectralArrow.duration). */
export const SPECTRAL_TICKS = 200;
export const ARROW_HALF = 0.25;
/** Vanilla AbstractArrow: despawns 1200 ticks after sticking in the ground. */
export const ARROW_GROUND_LIFE = 1200;
/** What an arrow was dipped in is gone when it has lain this long (vanilla Arrow.EXPOSED_POTION_DECAY_TIME). */
export const TIP_GROUND_LIFE = 600;
/** What a thrown trident does, however fast it flies (vanilla ThrownTrident). */
export const TRIDENT_DAMAGE = 8;

/** Who may pick a landed arrow up (vanilla AbstractArrow.Pickup). */
export type ArrowPickup = 'disallowed' | 'allowed' | 'creativeOnly';

export interface SavedArrow {
  kind: 'arrow';
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number; pitch: number;
  inGround: boolean;
  life: number;
  damage: number;
  crit: boolean;
  pickup: ArrowPickup;
  /** A tipped arrow's effect (a stray's slowness). */
  effect?: { id: EffectId; duration: number };
  /** From the enchantments of the weapon: Punch and Piercing levels, and ticks left alight. */
  punch?: number; pierce?: number; fire?: number;
  spectral?: true;
  /** The potion it was dipped in. */
  tip?: PotionId;
  /** A thrown trident: which one, and whether it has struck already. */
  trident?: ItemStack; spent?: true;
}

/** Something an arrow can hit: a mob or a player. */
export interface ArrowTarget {
  kind: 'mob' | 'player';
  id: number | string;
  /** Feet position and size of the target's box. */
  x: number; y: number; z: number;
  halfWidth: number; height: number;
  /** Half of it from north to south, where that is not the same. */
  halfDepth?: number;
  /** Which part of a dragon it is. */
  part?: DragonPart;
}

export interface ArrowHost {
  /** Mobs and players whose box (grown by 0.3, like vanilla) the segment passes through. */
  targets(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, owner?: number | string | null): Iterable<ArrowTarget>;
  /** Apply the hit; false when the target shrugged it off (hurt immunity), so the arrow bounces; 'back' when it is sent back as it came. */
  hit(a: Arrow, t: ArrowTarget, damage: number): boolean | 'back';
  /** Where whoever threw a trident has their eyes: 'gone' when they are dead or only watch, null while they are not here. */
  thrower?(a: Arrow): { x: number; y: number; z: number; /** One that is no player takes it back from this near. */ near?: number } | 'gone' | null;
  /** A loyal trident sets off for home; or finds nobody there, and falls down where it is. */
  recalled?(a: Arrow): void;
  dropped?(a: Arrow): void;
  /** The arrow struck a block (sound). */
  /** `x, y, z`: exactly where it struck. */
  landed(a: Arrow, x: number, y: number, z: number): void;
  /** Is it raining on this spot? */
  rainingAt?(x: number, y: number, z: number): boolean;
  rand(): number;
}

export class Arrow {
  /** Ticks until a portal takes it (again). */
  portalWait = 0;
  gripped = 0;
  readonly kind = 'arrow' as const;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  /** Facing, radians, in our mob convention (yaw 0 faces -Z); pitch up is positive. */
  yaw = 0; pitch = 0;
  inGround = false;
  /** The block it is stuck in (it falls again if that block goes). */
  groundX = 0; groundY = 0; groundZ = 0; groundBlock = 0;
  /** Ticks since it stuck (vanilla `life`), for despawning. */
  life = 0;
  /** Ticks since it was fired; the shooter cannot be hit until it has flown clear. */
  age = 0;
  /** Vanilla shakeTime: wobbles for 7 ticks after sticking; cannot be picked up meanwhile. */
  shake = 0;
  /** Vanilla baseDamage (2 for a plain arrow). */
  damage = 2;
  crit = false;
  pickup: ArrowPickup = 'disallowed';
  /** Applied to whatever it hits (vanilla Arrow effects; a stray's arrows carry slowness). */
  effect: { id: EffectId; duration: number } | null = null;
  /** Punch and Piercing levels of the weapon that shot it, and ticks left alight (Flame). */
  punch = 0; pierce = 0; fire = 0;
  /** Whom it has gone through already. */
  readonly pierced = new Set<number | string>();
  removed = false;
  /** A spectral one: whom it hits glows for ten seconds. */
  spectral = false;
  /** The potion it was dipped in, until it has lain about for half a minute (vanilla Arrow.tick). */
  tip: PotionId | null = null;
  /** Out of a crossbow: it lands with another sound. */
  crossbow = false;
  /** A thrown trident: the thing itself, as it was in the hand (vanilla ThrownTrident). */
  trident: ItemStack | null = null;
  /** It has struck, or stuck for a while: nobody is hurt by it any more (vanilla dealtDamage). */
  spent = false;
  /** For how long it has been on its way back to its owner, through everything. */
  homing = 0;
  get loyal(): number { return enchantLevel(this.trident, 'loyalty'); }
  get item(): string { return this.trident ? this.trident.item : this.spectral ? SPECTRAL : this.tip ? arrowItem(this.tip) : 'blockbound:arrow'; }
  /** It is one of these arrows. */
  as(item: string | null | undefined): void { this.spectral = item === SPECTRAL; this.tip = tipOf(item) ?? null; }
  /** The shooter (mob id or player id), never hit by its own arrow while leaving the bow. */
  owner: number | string | null = null;
  ownerName = '';
  /** Whom it last glanced off, and when: it flies away from them, not into them again. */
  private glanced: number | string | null = null;
  private glancedAt = 0;
  /** Position last sent to clients. */
  sentX = NaN; sentY = NaN; sentZ = NaN;
  /** Stuck or freed this tick: clients get the full state again. */
  stackChanged = false;

  constructor(readonly id: number, x: number, y: number, z: number) {
    this.x = x; this.y = y; this.z = z;
  }

  /**
   * Launch along (dx, dy, dz) at `speed` blocks a tick with vanilla's
   * triangle-distributed inaccuracy (Projectile.shoot).
   */
  shoot(dx: number, dy: number, dz: number, speed: number, inaccuracy: number, rand: () => number): void {
    const l = Math.hypot(dx, dy, dz) || 1;
    const tri = () => (rand() - rand()) * 0.0172275 * inaccuracy;
    const x = dx / l + tri(), y = dy / l + tri(), z = dz / l + tri();
    const m = Math.hypot(x, y, z) || 1;
    this.vx = x / m * speed; this.vy = y / m * speed; this.vz = z / m * speed;
    this.face();
  }

  glance(id: number | string): void { this.glanced = id; this.glancedAt = this.age; }
  offOf(id: number | string): boolean { return this.glanced === id && this.age - this.glancedAt < 5; }

  /** Point along the velocity. */
  face(): void {
    const h = Math.hypot(this.vx, this.vz);
    this.yaw = Math.atan2(-this.vx, -this.vz);
    this.pitch = Math.atan2(this.vy, h);
  }

  state(): EntityState {
    return {
      id: this.id, kind: 'arrow', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz,
      stack: { item: this.item, count: 1, ...(this.trident?.ench ? { ench: this.trident.ench } : {}) }, bob: 0, yaw: this.yaw, pitch: this.pitch, inGround: this.inGround,
      ...(this.effect ? { colour: EFFECT_COLOURS[this.effect.id] } : this.tip ? { colour: potionColour(this.tip) } : {}), ...(this.fire > 0 ? { burning: true } : {}), ...(this.homing ? { back: true } : {}),
    };
  }

  save(): SavedArrow {
    return {
      kind: 'arrow', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz,
      yaw: this.yaw, pitch: this.pitch, inGround: this.inGround, life: this.life, damage: this.damage, crit: this.crit, pickup: this.pickup,
      ...(this.effect ? { effect: { ...this.effect } } : {}), ...(this.spectral ? { spectral: true } : {}), ...(this.tip ? { tip: this.tip } : {}),
      ...(this.punch ? { punch: this.punch } : {}), ...(this.pierce ? { pierce: this.pierce } : {}), ...(this.fire > 0 ? { fire: this.fire } : {}),
      ...(this.trident ? { trident: copyStack(this.trident), ...(this.spent ? { spent: true } : {}) } : {}),
    };
  }

  static load(id: number, s: SavedArrow): Arrow | null {
    if (![s.x, s.y, s.z, s.vx, s.vy, s.vz].every(Number.isFinite)) return null;
    const a = new Arrow(id, s.x, s.y, s.z);
    a.vx = s.vx; a.vy = s.vy; a.vz = s.vz;
    a.yaw = Number.isFinite(s.yaw) ? s.yaw : 0;
    a.pitch = Number.isFinite(s.pitch) ? s.pitch : 0;
    a.inGround = !!s.inGround;
    a.life = Math.max(0, s.life | 0);
    a.damage = Number.isFinite(s.damage) ? s.damage : 2;
    a.crit = !!s.crit;
    a.spectral = s.spectral === true;
    if (typeof s.tip === 'string' && Object.hasOwn(POTIONS, s.tip)) a.tip = s.tip;
    a.pickup = s.pickup === 'allowed' || s.pickup === 'creativeOnly' ? s.pickup : 'disallowed';
    if (s.effect && EFFECT_IDS.includes(s.effect.id) && s.effect.duration > 0) a.effect = { id: s.effect.id, duration: Math.min(1e6, Math.floor(s.effect.duration)) };
    const level = (v: unknown, max: number) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v as number))) : 0);
    a.punch = level(s.punch, 2); a.pierce = level(s.pierce, 4); a.fire = level(s.fire, 2000);
    if (s.trident && typeof s.trident === 'object' && getItem(s.trident.item)?.use === 'hurl') { a.trident = { ...sanitize(s.trident), count: 1 }; a.spent = s.spent === true; }
    a.age = 100; // long clear of whoever shot it
    return a;
  }
}

/** First block collision box along the segment (vanilla ClipContext.Block.COLLIDER). */
export function clipBlocks(world: World, x0: number, y0: number, z0: number, dx: number, dy: number, dz: number): { t: number; bx: number; by: number; bz: number; block: number } | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-9) return null;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  let x = Math.floor(x0), y = Math.floor(y0), z = Math.floor(z0);
  const sx = ux > 0 ? 1 : -1, sy = uy > 0 ? 1 : -1, sz = uz > 0 ? 1 : -1;
  const tdx = ux !== 0 ? Math.abs(1 / ux) : Infinity;
  const tdy = uy !== 0 ? Math.abs(1 / uy) : Infinity;
  const tdz = uz !== 0 ? Math.abs(1 / uz) : Infinity;
  let tx = ux !== 0 ? (ux > 0 ? x + 1 - x0 : x0 - x) * tdx : Infinity;
  let ty = uy !== 0 ? (uy > 0 ? y + 1 - y0 : y0 - y) * tdy : Infinity;
  let tz = uz !== 0 ? (uz > 0 ? z + 1 - z0 : z0 - z) * tdz : Infinity;
  const boxes: Box[] = [];
  const cell: Box = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
  // (Most of what lies between two places is air: that needs no closer look.)
  const quick = onlyBlocks(world);
  for (let guard = 0; guard < 64; guard++) {
    if (quick && HOLLOW[world.getBlockOr(x, y, z, BEDROCK)]) {
      const next = Math.min(tx, ty, tz);
      if (next > len) return null;
      if (tx === next) { x += sx; tx += tdx; } else if (ty === next) { y += sy; ty += tdy; } else { z += sz; tz += tdz; }
      continue;
    }
    cell.minX = x; cell.minY = y; cell.minZ = z; cell.maxX = x + 1; cell.maxY = y + 1; cell.maxZ = z + 1;
    collectCollisions(world, cell, boxes);
    let best = Infinity;
    for (const b of boxes) {
      if (b.minY < y) continue; // the unseen top half of a fence below: arrows fly over it
      const h = rayBox(x0, y0, z0, ux, uy, uz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ);
      if (h && h.t < best) best = h.t;
    }
    if (best <= len) return { t: best / len, bx: x, by: y, bz: z, block: world.getBlockOr(x, y, z, 0) };
    const next = Math.min(tx, ty, tz);
    if (next > len) return null;
    if (tx === next) { x += sx; tx += tdx; }
    else if (ty === next) { y += sy; ty += tdy; }
    else { z += sz; tz += tdz; }
  }
  return null;
}

/**
 * A trident with Loyalty, once it has struck or stuck, flies back to whoever
 * threw it, through everything, tail first (vanilla ThrownTrident.tick). True
 * while it does.
 */
function comesBack(a: Arrow, host: ArrowHost): boolean {
  if (a.inGround && a.life > 4) a.spent = true;
  const loyal = a.spent ? a.loyal : 0, to = loyal ? host.thrower?.(a) ?? null : null;
  if (!to) { if (a.homing) { a.homing = 0; a.stackChanged = true; } return false; }
  if (to === 'gone') { if (a.pickup === 'allowed') host.dropped?.(a); a.removed = true; return true; }
  const dx = to.x - a.x, dy = to.y - a.y, dz = to.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
  if (to.near !== undefined && d < to.near) { a.removed = true; return true; }
  if (!a.homing++) { a.inGround = false; a.shake = 0; a.life = 0; a.stackChanged = true; host.recalled?.(a); }
  a.y += dy * 0.015 * loyal;
  a.vx = a.vx * 0.95 + dx / d * 0.05 * loyal; a.vy = a.vy * 0.95 + dy / d * 0.05 * loyal; a.vz = a.vz * 0.95 + dz / d * 0.05 * loyal;
  a.x += a.vx; a.y += a.vy; a.z += a.vz;
  a.yaw = Math.atan2(a.vx, a.vz); a.pitch = Math.atan2(-a.vy, Math.hypot(a.vx, a.vz));
  a.vx *= 0.99; a.vy *= 0.99; a.vz *= 0.99;
  return true;
}

/** Vanilla AbstractArrow.tick. */
export function tickArrow(a: Arrow, world: World, host: ArrowHost, gate = Infinity): void {
  a.age++;
  if (a.fire > 0) {
    // Water and rain put it out (vanilla isInWaterOrRain).
    const bx = Math.floor(a.x), by = Math.floor(a.y), bz = Math.floor(a.z);
    if (--a.fire === 0 || FLUID_KIND[world.getBlockOr(bx, by, bz, 0)] === FLUID_WATER || host.rainingAt?.(bx, by, bz)) { a.fire = 0; a.stackChanged = true; }
  }
  if (a.trident && comesBack(a, host)) return;
  if (a.inGround) {
    if (world.getBlockOr(a.groundX, a.groundY, a.groundZ, a.groundBlock) !== a.groundBlock) {
      // The block went: drop out of it (vanilla startFalling).
      a.inGround = false;
      const r = () => host.rand() * 0.2;
      a.vx *= r(); a.vy *= r(); a.vz *= r();
      a.life = 0;
      a.stackChanged = true;
    } else {
      if (a.shake > 0) a.shake--;
      // (A loyal trident its owner may pick up waits for them for good.)
      if (++a.life >= ARROW_GROUND_LIFE && !(a.trident && a.loyal && a.pickup === 'allowed')) a.removed = true;
      if (a.tip && a.life >= TIP_GROUND_LIFE) { a.tip = null; a.stackChanged = true; }
      return;
    }
  }
  let dx = a.vx, dy = a.vy, dz = a.vz;
  let block = clipBlocks(world, a.x, a.y, a.z, dx, dy, dz);
  // A portal is before it: that far and no further (vanilla stepMoveAndHit goes through before it looks at what it hit).
  const through = gate <= (block ? block.t : 1);
  if (through) block = null;
  const reach = through ? gate : block ? block.t : 1;
  // Entities along the way, up to the block hit (vanilla ProjectileUtil.getEntityHitResult, boxes grown by 0.3).
  const ex = a.x + dx * reach, ey = a.y + dy * reach, ez = a.z + dz * reach;
  const sx = a.x, sy = a.y, sz = a.z, near = a.spent ? [] : [...host.targets(Math.min(a.x, ex) - 1, Math.min(a.y, ey) - 1, Math.min(a.z, ez) - 1, Math.max(a.x, ex) + 1, Math.max(a.y, ey) + 1, Math.max(a.z, ez) + 1, a.owner)];
  // One that pierces goes on to the next, and the next (vanilla stepMoveAndHit).
  for (;;) {
    let hitT = Infinity, hit: { t: ArrowTarget } | null = null;
    for (const t of near) {
      if ((t.id === a.owner && a.age < 5) || a.offOf(t.id) || a.pierced.has(t.id)) continue;
      const g = t.halfWidth + 0.3, gz = (t.halfDepth ?? t.halfWidth) + 0.3;
      const r = rayBox(sx, sy, sz, dx, dy, dz, t.x - g, t.y - 0.3, t.z - gz, t.x + g, t.y + t.height + 0.3, t.z + gz);
      if (r && r.t <= reach && r.t < hitT) { hitT = r.t; hit = { t }; }
    }
    if (!hit) break;
    if (a.pierce > 0) {
      if (a.pierced.size > a.pierce) { a.removed = true; return; } // spent
      a.pierced.add(hit.t.id);
    }
    const speed = Math.hypot(dx, dy, dz);
    let dmg = Math.ceil(Math.max(0, speed * a.damage));
    if (a.crit) dmg = Math.min(dmg + Math.floor(host.rand() * (Math.floor(dmg / 2) + 2)), 0x7fffffff);
    // It strikes from where it met them (vanilla stepMoveAndHit): that place decides whether a shield is in the way.
    a.x = sx + dx * hitT; a.y = sy + dy * hitT; a.z = sz + dz * hitT;
    if (a.trident) {
      // vanilla ThrownTrident.onHitEntity: it strikes once, and falls down beside them.
      const on = host.hit(a, hit.t, TRIDENT_DAMAGE);
      if (on === 'back') { a.vx *= -0.5; a.vy *= -0.5; a.vz *= -0.5; a.glance(hit.t.id); a.yaw += Math.PI; a.stackChanged = true; return; }
      a.spent = true;
      if (on) break; // (an enderman is no longer there: it flies on, and hurts nobody)
      a.vx *= -0.01; a.vy *= -0.1; a.vz *= -0.01;
      return;
    }
    if (host.hit(a, hit.t, dmg)) { if (a.pierce > 0) continue; a.removed = true; return; }
    // Shrugged off: bounce back (vanilla deflect on a failed hurt).
    a.vx *= -0.1; a.vy *= -0.1; a.vz *= -0.1;
    a.glance(hit.t.id);
    a.yaw += Math.PI;
    if (a.vx * a.vx + a.vy * a.vy + a.vz * a.vz < 1e-7) { a.removed = true; }
    return;
  }
  a.x = sx; a.y = sy; a.z = sz;
  if (through) { a.x += dx * gate; a.y += dy * gate; a.z += dz * gate; return; }
  if (block) {
    // Stick: stop just short of the surface along the flight (vanilla onHitBlock).
    a.x += dx * block.t; a.y += dy * block.t; a.z += dz * block.t;
    const hx = a.x, hy = a.y, hz = a.z;
    const l = Math.hypot(dx, dy, dz);
    a.x -= dx / l * 0.05; a.y -= dy / l * 0.05; a.z -= dz / l * 0.05;
    a.face();
    a.vx = a.vy = a.vz = 0;
    a.inGround = true;
    a.groundX = block.bx; a.groundY = block.by; a.groundZ = block.bz; a.groundBlock = block.block;
    a.shake = 7;
    a.crit = false;
    a.stackChanged = true;
    host.landed(a, hx, hy, hz);
    return;
  }
  a.x += dx; a.y += dy; a.z += dz;
  // Turn smoothly towards the flight direction (vanilla lerpRotation 0.2).
  const h = Math.hypot(dx, dz);
  const ty = Math.atan2(-dx, -dz), tp = Math.atan2(dy, h);
  let d = ty - a.yaw;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  a.yaw += d * 0.2;
  a.pitch += (tp - a.pitch) * 0.2;
  const inWater = FLUID_KIND[world.getBlockOr(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z), 0)] === FLUID_WATER;
  const drag = inWater && !a.trident ? 0.6 : 0.99;
  dx *= drag; dy *= drag; dz *= drag;
  dy -= 0.05;
  a.vx = dx; a.vy = dy; a.vz = dz;
  if (a.y < MIN_Y - 64) a.removed = true;
}
