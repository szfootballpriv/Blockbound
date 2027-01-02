import { CommandCell, type SavedCommandCell } from '../commands/cell';
import type { ItemStack } from '../../inventory/Inventory';
import { CARTS, CART_HEIGHT, CART_WIDTH, cartItem, type CartType } from '../../mobs/carts';
import { moveBox } from '../../player/physics';
import { AIR, FACING_STEP, type Horizontal } from '../../world/blocks';
import { ENDS, climbs, onTrack, railCell, railOf } from '../../world/rails';
import { CONDUCTS } from '../../world/signals';
import type { World } from '../../world/World';
import { MobSpawner, type SavedSpawner } from '../mobSpawner';
import type { Mob, SavedMob } from './Mob';

/** What a minecart is besides a body in the world. */
export interface CartState {
  /** Damage so far: ten for each point, mending by one a tick (vanilla VehicleEntity). */
  hull: number;
  /** What lies in it; `version` counts changes for an open menu. */
  hold: { items: (ItemStack | null)[]; version: number; removed: boolean } | null;
  /** Whoever breaks it by hand in creative mode leaves nothing of it. */
  gone: boolean;
  onRails: boolean;
  /** One with a furnace: how long it burns yet, and which way it drives. */
  fuel: number;
  px: number;
  pz: number;
  /** One with TNT: ticks until it goes off, or -1. */
  fuse: number;
  /** One with a hopper: it takes things in (an activator rail with a signal stops it). */
  open: boolean;
  /** One with a command block: when it last ran, in its own ticks. */
  ran: number;
  /** And what came of it (a comparator reads it off a detector rail). */
  out: number;
  /** What it is told to do, and how that went. */
  cell: CommandCell | null;
  /** What comes out of one with a spawner. */
  cage: MobSpawner | null;
}
export const newCart = (type: CartType): CartState => ({
  hull: 0, hold: CARTS[type].hold ? { items: Array.from({ length: CARTS[type].hold }, () => null), version: 0, removed: false } : null,
  gone: false, onRails: false, fuel: 0, px: 0, pz: 0, fuse: -1, open: true, ran: -100, out: 0, cell: type === 'command_block_minecart' ? new CommandCell(0, 0, 0) : null, cage: type === 'spawner_minecart' ? new MobSpawner(0, 0, 0) : null,
});

export type SavedCart = { hull?: number; hold?: (ItemStack | null)[]; fuel?: number; push?: [number, number]; fuse?: number; shut?: true; cell?: Partial<SavedCommandCell>; cage?: Partial<SavedSpawner> };
export function saveCart(c: CartState): SavedCart {
  return {
    ...(c.hull > 0 ? { hull: Math.round(c.hull) } : {}), ...(c.hold?.items.some(Boolean) ? { hold: c.hold.items.map((s) => (s ? { ...s } : null)) } : {}),
    ...(c.fuel > 0 ? { fuel: c.fuel, push: [c.px, c.pz] } : {}), ...(c.fuse >= 0 ? { fuse: c.fuse } : {}), ...(c.open ? {} : { shut: true }),
    ...(c.cell ? { cell: c.cell.save() } : {}), ...(c.cage ? { cage: c.cage.save() } : {}),
  };
}
export function loadCart(type: CartType, s: SavedMob['cart'], stack: (v: unknown) => ItemStack | null): CartState {
  const c = newCart(type);
  if (!s || typeof s !== 'object') return c;
  const num = (v: unknown, most: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(most, v)) : or);
  c.hull = Math.max(0, num(s.hull, 40, 0));
  if (c.hold && Array.isArray(s.hold)) c.hold.items = c.hold.items.map((_, i) => stack(s.hold![i]));
  if (type === 'furnace_minecart' && num(s.fuel, FUEL_MOST, 0) > 0) { c.fuel = Math.floor(num(s.fuel, FUEL_MOST, 0)); if (Array.isArray(s.push)) { c.px = clamp(Number(s.push[0]) || 0, 8); c.pz = clamp(Number(s.push[1]) || 0, 8); } }
  if (type === 'tnt_minecart') c.fuse = Math.floor(num(s.fuse, 80, -1));
  c.open = s.shut !== true;
  if (c.cell && s.cell && typeof s.cell === 'object') { c.cell = CommandCell.load({ command: '', ...s.cell, type: 'command', x: 0, y: 0, z: 0 }); c.out = c.cell.wins; }
  if (c.cage && s.cage && typeof s.cage === 'object') c.cage = MobSpawner.load({ ...s.cage, x: 0, y: 0, z: 0 });
  return c;
}

/** A piece of coal drives it for three minutes; it holds what lasts for half an hour. */
export const FUEL_EACH = 3600, FUEL_MOST = 32000;
/** The fuse of one set off by a rail. */
const FUSE = 80;
const RAIL_PUSH = 0.06;

/** What a cart needs of the world it is in. */
export interface CartEnv {
  world: World;
  rand(): number;
  /** It rattles. */
  shake(m: Mob): void;
  sound(m: Mob, name: 'entity.tnt.primed', volume?: number, pitch?: number): void;
  /** TNT does not go off here (the rule tnt_explodes). */
  damp?(): boolean;
  /** It goes up in the air: `power` as strong as a blast is. */
  blow(m: Mob, power: number): void;
  /** Out with whoever sits in it. */
  eject(m: Mob): void;
  /** A signal reaches one with a command block. */
  command(m: Mob): void;
  /** A spawner goes along with it. */
  cage(c: MobSpawner): void;
  /** One with a hopper looks for something to take in. */
  gather(m: Mob): void;
}

const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

function topSpeed(m: Mob): number {
  const top = m.inWater ? 0.2 : 0.4;
  return m.type === 'furnace_minecart' ? top * (m.inWater ? 0.75 : 0.5) : top;
}

/** Friction of a tick on the rails (vanilla applyNaturalSlowdown). */
function slow(m: Mob, fill: number): void {
  const c = m.cart!;
  let k = c.hold ? 0.98 + (15 - fill) * 0.001 : m.isVehicle ? 0.997 : 0.96;
  if (m.type === 'furnace_minecart') {
    const p = Math.hypot(c.px, c.pz);
    if (p * p > 1e-7) {
      // The push goes along with the track (vanilla calculateNewPushAlong).
      const v2 = m.vx * m.vx + m.vz * m.vz;
      if (p * p > 1e-4 && v2 > 0.001) {
        const along = (c.px * m.vx + c.pz * m.vz) / v2, qx = m.vx * along, qz = m.vz * along, q = Math.hypot(qx, qz);
        if (q > 1e-9) { c.px = qx / q * p; c.pz = qz / q * p; }
      }
      const wet = m.inWater ? 0.1 : 1;
      m.vx = (m.vx * 0.8 + c.px) * wet; m.vz = (m.vz * 0.8 + c.pz) * wet;
    } else { m.vx *= 0.98; m.vz *= 0.98; }
  }
  if (m.inWater) k *= 0.95;
  m.vx *= k; m.vz *= k; m.vy = 0;
}

/** Move along the rail it is on (vanilla OldMinecartBehavior.moveAlongTrack). True: blocks stopped it. */
function alongRail(m: Mob, w: World, cell: [number, number, number], id: number, fill: number): boolean {
  const [bx, by, bz] = cell, r = railOf(id)!, before = onTrack(w, m.x, m.y, m.z);
  m.fallDistance = 0;
  const powered = r.rail === 'powered_rail' && r.powered;
  let halt = r.rail === 'powered_rail' && !r.powered;
  // It rolls downhill.
  const g = 0.0078125 * (m.inWater ? 0.2 : 1);
  if (r.shape === 'ascending_east') m.vx -= g; else if (r.shape === 'ascending_west') m.vx += g; else if (r.shape === 'ascending_north') m.vz += g; else if (r.shape === 'ascending_south') m.vz -= g;
  const [a, b] = ENDS[r.shape];
  let dx = b[0] - a[0], dz = b[2] - a[2];
  const len = Math.hypot(dx, dz);
  if (m.vx * dx + m.vz * dz < 0) { dx = -dx; dz = -dz; }
  const speed = Math.min(2, Math.hypot(m.vx, m.vz));
  m.vx = speed * dx / len; m.vz = speed * dz / len;
  // Whoever sits in it can get it going a little.
  const i = m.riders.length ? m.rideInput : null;
  if (i && (i.forward || i.strafe) && m.vx * m.vx + m.vz * m.vz < 0.01) {
    const n = Math.max(1, Math.hypot(i.forward, i.strafe)), f = i.forward / n * 0.001, s = i.strafe / n * 0.001;
    m.vx += -Math.sin(i.yaw) * f - Math.cos(i.yaw) * s;
    m.vz += -Math.cos(i.yaw) * f + Math.sin(i.yaw) * s;
    halt = false;
  }
  if (halt) { if (Math.hypot(m.vx, m.vz) < 0.03) m.vx = m.vz = 0; else { m.vx *= 0.5; m.vz *= 0.5; } m.vy = 0; }
  // Onto the middle of the track.
  const x0 = bx + 0.5 + a[0] * 0.5, z0 = bz + 0.5 + a[2] * 0.5, ex = (b[0] - a[0]) * 0.5, ez = (b[2] - a[2]) * 0.5;
  const t = ex === 0 ? m.z - bz : ez === 0 ? m.x - bx : ((m.x - x0) * ex + (m.z - z0) * ez) * 2;
  m.x = x0 + ex * t; m.z = z0 + ez * t; m.y = by + (climbs(r.shape) ? 1 : 0);
  const k = m.isVehicle ? 0.75 : 1, top = topSpeed(m);
  moveBox(m, CART_WIDTH / 2, CART_HEIGHT, w, clamp(k * m.vx, top), 0, clamp(k * m.vz, top), false);
  const hit = m.horizontalCollision, fx = Math.floor(m.x), fz = Math.floor(m.z);
  if (a[1] && fx - bx === a[0] && fz - bz === a[2]) m.y += a[1];
  else if (b[1] && fx - bx === b[0] && fz - bz === b[2]) m.y += b[1];
  slow(m, fill);
  const after = onTrack(w, m.x, m.y, m.z);
  if (after) {
    if (before) {
      // What it loses in height it gains in speed.
      const h = Math.hypot(m.vx, m.vz), more = (before.y - after.y) * 0.05;
      if (h > 0) { m.vx *= (h + more) / h; m.vz *= (h + more) / h; }
    }
    m.y = after.y;
  }
  if (fx !== bx || fz !== bz) { const h = Math.hypot(m.vx, m.vz); m.vx = h * (fx - bx); m.vz = h * (fz - bz); }
  if (powered) {
    const h = Math.hypot(m.vx, m.vz);
    if (h > 0.01) { m.vx += m.vx / h * RAIL_PUSH; m.vz += m.vz / h * RAIL_PUSH; }
    else {
      // From a standstill it sets off away from a block at the end of the rail.
      const solid = (way: Horizontal) => CONDUCTS[w.getBlockOr(bx + FACING_STEP[way][0], by, bz + FACING_STEP[way][1], AIR)];
      if (r.shape === 'east_west') { if (solid('west')) m.vx = 0.02; else if (solid('east')) m.vx = -0.02; }
      else if (r.shape === 'north_south') { if (solid('north')) m.vz = 0.02; else if (solid('south')) m.vz = -0.02; }
    }
  }
  m.onGround = false;
  return hit;
}

/** Off the rails it slides to a stop, or falls (vanilla comeOffTrack). How far it fell when it lands. */
function offRail(m: Mob, w: World): { hit: boolean; fell: number } {
  const top = topSpeed(m);
  m.vx = clamp(m.vx, top); m.vz = clamp(m.vz, top);
  if (m.onGround) { m.vx *= 0.5; m.vy *= 0.5; m.vz *= 0.5; }
  const y = m.y;
  moveBox(m, CART_WIDTH / 2, CART_HEIGHT, w, m.vx, m.vy, m.vz, false);
  const hit = m.horizontalCollision, dy = m.y - y;
  let fell = 0;
  if (m.inWater) m.fallDistance = 0;
  else if (dy < 0) m.fallDistance -= dy;
  if (m.onGround) { fell = m.fallDistance; m.fallDistance = 0; }
  if (!m.onGround) { m.vx *= 0.95; m.vy *= 0.95; m.vz *= 0.95; }
  return { hit, fell };
}

/** One tick of a cart; `fill` is how full it is (0 to 15). Returns how far it fell when it came down. */
export function tickCart(m: Mob, env: CartEnv, fill: number): number {
  const w = env.world, c = m.cart!, ox = m.x, oz = m.z;
  if (c.hull > 0) c.hull--;
  m.vy -= m.inWater ? 0.005 : 0.04;
  const cell = railCell(w, m.x, m.y, m.z), id = w.getBlockOr(...cell, AIR), r = railOf(id);
  let hit: boolean, fell = 0;
  c.onRails = !!r;
  if (r) {
    hit = alongRail(m, w, cell, id, fill);
    if (r.rail === 'activator_rail') activate(m, env, r.powered);
    if (m.removed) return 0;
  } else ({ hit, fell } = offRail(m, w));
  // It faces along its way, whichever end goes first (vanilla's flipped).
  const dx = m.x - ox, dz = m.z - oz;
  if (dx * dx + dz * dz > 0.001) {
    const to = Math.atan2(-dx, -dz);
    m.yaw = wrap(Math.abs(wrap(to - m.yaw)) > Math.PI / 2 ? to + Math.PI : to);
  }
  m.headYaw = m.yaw;

  if (m.type === 'furnace_minecart') {
    if (c.fuel > 0) { if (!--c.fuel) { c.px = c.pz = 0; m.extraVersion++; } }
  } else if (m.type === 'tnt_minecart') {
    const v2 = m.vx * m.vx + m.vz * m.vz, was = dx * dx + dz * dz;
    if (c.fuse > 0) c.fuse--;
    if (c.fuse === 0) blowUp(m, env, v2);
    else if (hit && Math.max(v2, was) >= 0.01) blowUp(m, env, Math.max(v2, was));
    else if (fell >= 3) blowUp(m, env, (fell / 10) ** 2);
  } else if (m.type === 'hopper_minecart' && c.open) env.gather(m);
  else if (c.cage) { c.cage.x = Math.floor(m.x); c.cage.y = Math.floor(m.y); c.cage.z = Math.floor(m.z); env.cage(c.cage); }
  return fell;
}

/** What an activator rail does to it (vanilla activateMinecart). */
function activate(m: Mob, env: CartEnv, on: boolean): void {
  const c = m.cart!;
  if (m.type === 'minecart') {
    if (!on) return;
    if (m.isVehicle) env.eject(m);
    if (m.hurtTime === 0) { m.hurtTime = 10; c.hull = 40; env.shake(m); }
  } else if (m.type === 'tnt_minecart') { if (on) lightCart(m, env); }
  else if (m.type === 'hopper_minecart') { if (on === c.open) c.open = !on; }
  else if (m.type === 'command_block_minecart' && on && m.age - c.ran >= 4) { c.ran = m.age; env.command(m); }
}

/** Light the fuse of one with TNT. */
export function lightCart(m: Mob, env: Pick<CartEnv, 'sound' | 'damp'>, fuse = FUSE): void {
  const c = m.cart!;
  if (c.fuse >= 0 || env.damp?.()) return;
  c.fuse = fuse;
  m.extraVersion++;
  if (fuse === FUSE) env.sound(m, 'entity.tnt.primed');
}
/** The faster it went, the harder the blast (vanilla MinecartTNT.explode). */
export function blowUp(m: Mob, env: Pick<CartEnv, 'blow' | 'rand'>, speed2: number): void {
  env.blow(m, 4 + env.rand() * 1.5 * Math.min(5, Math.sqrt(speed2)));
}

/** Coal or charcoal into the furnace: off it goes, away from whoever put it in. */
export function stoke(m: Mob, from: { x: number; z: number }, fuel: boolean): boolean {
  const c = m.cart!, used = fuel && c.fuel + FUEL_EACH <= FUEL_MOST;
  if (used) c.fuel += FUEL_EACH;
  if (c.fuel > 0) { c.px = m.x - from.x; c.pz = m.z - from.z; }
  if (used) m.extraVersion++;
  return used;
}

/** Something that carts run into. */
export interface Bumped { x: number; z: number }
/** A body and a cart push each other apart (vanilla AbstractMinecart.push): how much the body gets. */
export function nudge(m: Mob, o: Bumped): [number, number] {
  let dx = o.x - m.x, dz = o.z - m.z;
  const d2 = dx * dx + dz * dz;
  if (d2 < 1e-4) return [0, 0];
  const d = Math.sqrt(d2), k = Math.min(1, 1 / d) / d * 0.05;
  dx *= k; dz *= k;
  m.vx -= dx; m.vz -= dz;
  return [dx / 4, dz / 4];
}
/** Two carts: they share their speed; one that drives itself takes the other along (vanilla pushOtherMinecart). */
export function couple(m: Mob, o: Mob): void {
  let dx = o.x - m.x, dz = o.z - m.z;
  const d2 = dx * dx + dz * dz;
  if (d2 < 1e-4) return;
  const d = Math.sqrt(d2), k = Math.min(1, 1 / d) / d * 0.05;
  // Those that go side by side do not touch.
  if (Math.abs(dx / d * -Math.sin(m.yaw) + dz / d * -Math.cos(m.yaw)) < 0.8) return;
  dx *= k; dz *= k;
  const drives = m.type === 'furnace_minecart', other = o.type === 'furnace_minecart', { vx: ax, vz: az } = m, { vx: bx, vz: bz } = o;
  if (other && !drives) { m.vx = ax * 0.2 + bx - dx; m.vz = az * 0.2 + bz - dz; o.vx = bx * 0.95; o.vz = bz * 0.95; }
  else if (drives && !other) { o.vx = bx * 0.2 + ax + dx; o.vz = bz * 0.2 + az + dz; m.vx = ax * 0.95; m.vz = az * 0.95; }
  else {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    m.vx = ax * 0.2 + mx - dx; m.vz = az * 0.2 + mz - dz;
    o.vx = bx * 0.2 + mx + dx; o.vz = bz * 0.2 + mz + dz;
  }
}

/** Pieces a cart leaves: itself, and what lay in it. */
export function cartDrops(m: Mob): ItemStack[] {
  const c = m.cart!;
  return [...(c.gone ? [] : [{ item: cartItem(m.type), count: 1, ...(m.customName ? { name: m.customName } : {}) }]), ...(c.hold?.items.filter((s): s is ItemStack => !!s) ?? [])];
}
