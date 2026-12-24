import type { ItemStack } from '../../inventory/Inventory';
import { CRAFTS, craftItem, hullSpots, type CraftDef, type CraftType } from '../../mobs/crafts';
import { collectCollisions, fluidSurface, groundSlipperiness, isInLava, moveBox, type BlockSource, type MovingBody } from '../../player/physics';
import { AIR, FLUID_KIND, FLUID_WATER, ICE, LILY_PAD, WATER } from '../../world/blocks';
import type { World } from '../../world/World';
import type { Mob, SavedMob } from './Mob';

/** What a craft is besides a body in the world. */
export interface CraftState {
  /** Damage so far: ten for each point, mending by one a tick (vanilla VehicleEntity). */
  hull: number;
  /** What lies in its hold; `version` counts changes for an open menu. */
  hold: { items: (ItemStack | null)[]; version: number; removed: boolean } | null;
  /** How fast it turns, in radians a tick. */
  spin: number;
  /** The keel is in water, and all of it is under. */
  afloat: boolean;
  under: boolean;
  /** Ticks until the next knock against something is heard. */
  bumpWait: number;
  /** The last player's hand on it was in creative mode: nothing is left of it. */
  gone: boolean;
}

/** What a craft needs of the world it is in. */
export interface CraftEnv {
  world: World;
  sound(m: Mob, name: 'entity.vehicle.crash' | 'entity.vehicle.scrape' | 'entity.vehicle.break', volume?: number, pitch?: number): void;
  /** A block it ran down breaks, with what it leaves. */
  runDown(x: number, y: number, z: number, into: number, drop: ItemStack | null): void;
}

export const newCraft = (type: CraftType): CraftState => ({
  hull: 0, hold: CRAFTS[type].hold ? { items: Array.from({ length: CRAFTS[type].hold }, () => null), version: 0, removed: false } : null,
  spin: 0, afloat: false, under: false, bumpWait: 0, gone: false,
});

export type SavedCraft = { hull?: number; hold?: (ItemStack | null)[] };
export function saveCraft(c: CraftState): SavedCraft {
  return { ...(c.hull > 0 ? { hull: Math.round(c.hull) } : {}), ...(c.hold?.items.some(Boolean) ? { hold: c.hold.items.map((s) => (s ? { ...s } : null)) } : {}) };
}
export function loadCraft(type: CraftType, s: SavedMob['craft'], stack: (v: unknown) => ItemStack | null): CraftState {
  const c = newCraft(type);
  if (!s || typeof s !== 'object') return c;
  if (typeof s.hull === 'number' && Number.isFinite(s.hull)) c.hull = Math.max(0, Math.min(CRAFTS[type].hull, s.hull));
  if (c.hold && Array.isArray(s.hold)) c.hold.items = c.hold.items.map((_, i) => stack(s.hold![i]));
  return c;
}

/** How high the water stands over (x, z), looking up from just below `y`: null where there is none. */
export function waterLevel(w: BlockSource, x: number, y: number, z: number): number | null {
  const bx = Math.floor(x), bz = Math.floor(z);
  let by = Math.floor(y + 1e-6);
  const wet = (yy: number) => FLUID_KIND[w.getBlockOr(bx, yy, bz, AIR)] === FLUID_WATER;
  if (!wet(by)) return null;
  for (let i = 0; i < 8 && wet(by + 1); i++) by++;
  return by + (wet(by + 1) ? 1 : fluidSurface(w.getBlockOr(bx, by, bz, AIR)));
}

const at = (m: { x: number; z: number }, yaw: number, ahead: number): [number, number] => [m.x - Math.sin(yaw) * ahead, m.z - Math.cos(yaw) * ahead];

/** Is there room for its whole hull there? */
export function hullFits(w: BlockSource, d: CraftDef, x: number, y: number, z: number, yaw: number): boolean {
  const h = d.beam / 2 - 1e-4;
  for (const s of hullSpots(d)) {
    const [px, pz] = at({ x, z }, yaw, s);
    if (collectCollisions(w, { minX: px - h, minY: y + 1e-4, minZ: pz - h, maxX: px + h, maxY: y + d.height - 1e-4, maxZ: pz + h }, []).length) return false;
  }
  return true;
}

/** Move the hull, every part of it against the blocks: none goes further than all can. */
function moveHull(m: Mob, w: World, d: CraftDef): { hit: boolean; ground: boolean } {
  let [mx, my, mz] = [m.vx, m.vy, m.vz], ground = false;
  const was = hullFits(w, d, m.x, m.y, m.z, m.yaw);
  const least = (a: number, b: number) => (Math.abs(b) < Math.abs(a) ? b : a);
  for (const s of hullSpots(d)) {
    const [px, pz] = at(m, m.yaw, s), b: MovingBody = { x: px, y: m.y, z: pz, vx: m.vx, vy: m.vy, vz: m.vz, onGround: false, horizontalCollision: false };
    moveBox(b, d.beam / 2, d.height, w, m.vx, m.vy, m.vz, false);
    mx = least(mx, b.x - px); my = least(my, b.y - m.y); mz = least(mz, b.z - pz);
    ground ||= b.onGround;
  }
  // Each part had its way in its own order of axes: together they may still cut a corner.
  if (was && !hullFits(w, d, m.x + mx, m.y + my, m.z + mz, m.yaw)) {
    if (hullFits(w, d, m.x + mx, m.y + my, m.z, m.yaw)) mz = 0;
    else if (hullFits(w, d, m.x, m.y + my, m.z + mz, m.yaw)) mx = 0;
    else { mx = mz = 0; if (!hullFits(w, d, m.x, m.y + my, m.z, m.yaw)) my = 0; }
  }
  const hit = Math.abs(mx - m.vx) > 1e-9 || Math.abs(mz - m.vz) > 1e-9;
  m.x += mx; m.y += my; m.z += mz;
  m.onGround = ground;
  m.horizontalCollision = hit;
  return { hit, ground };
}

/** Put the helm over: the bow swings only where there is room for it, or where the hull can give way a little. */
function turnHull(m: Mob, w: World, d: CraftDef, by: number): boolean {
  const yaw = wrap(m.yaw + by);
  if (hullFits(w, d, m.x, m.y, m.z, yaw) || !hullFits(w, d, m.x, m.y, m.z, m.yaw)) { m.yaw = yaw; return true; }
  for (const r of [0.06, 0.15]) for (let i = 0; i < 8; i++) {
    const x = m.x + Math.cos(i * Math.PI / 4) * r, z = m.z + Math.sin(i * Math.PI / 4) * r;
    if (hullFits(w, d, x, m.y, z, yaw)) { m.x = x; m.z = z; m.yaw = yaw; return true; }
  }
  return false;
}

/** Lily pads give way to any hull (vanilla WaterlilyBlock.entityInside), thin ice to one built for it. */
function clearWay(m: Mob, env: CraftEnv, d: CraftDef, pace: number): void {
  const w = env.world, h = d.beam / 2 + 0.05, cut = d.ice && pace > 0.1;
  for (const s of hullSpots(d)) {
    const [px, pz] = at(m, m.yaw, s), x = px + m.vx * 1.5, z = pz + m.vz * 1.5;
    for (let by = Math.floor(m.y - 0.1); by <= Math.floor(m.y + d.height); by++) for (let bz = Math.floor(z - h); bz <= Math.floor(z + h); bz++) for (let bx = Math.floor(x - h); bx <= Math.floor(x + h); bx++) {
      const id = w.getBlockOr(bx, by, bz, AIR);
      if (id === LILY_PAD) env.runDown(bx, by, bz, AIR, { item: 'blockbound:lily_pad', count: 1 });
      else if (cut && id === ICE) env.runDown(bx, by, bz, WATER, null);
    }
  }
}

const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** One tick of a craft: water under it, engine, helm, and what is in the way. */
export function tickCraft(m: Mob, env: CraftEnv): void {
  const w = env.world, d = CRAFTS[m.type as CraftType], c = m.craft!;
  if (c.hull > 0) c.hull--;
  if (c.bumpWait > 0) c.bumpWait--;
  m.fire = 0; m.fallDistance = 0;
  m.inLava = isInLava(w, m, d.beam / 2);
  // How high the water stands, bow to stern.
  let level = 0, wet = 0;
  const spots = hullSpots(d);
  for (const s of spots) { const [px, pz] = at(m, m.yaw, s), l = waterLevel(w, px, m.y, pz) ?? waterLevel(w, px, m.y - 0.35, pz); if (l !== null && l > m.y - 0.35) { level += l; wet++; } }
  const depth = wet ? level / wet - m.y : 0;
  c.afloat = m.inWater = wet > 0 && depth > 0;
  c.under = m.underWater = c.afloat && depth > d.height;

  const r = m.riders.length ? m.rideInput : null;
  const throttle = r ? r.forward : 0, helm = r ? r.strafe : 0;
  const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
  let ahead = -m.vx * sin - m.vz * cos, aside = m.vx * cos - m.vz * sin;

  if (c.afloat) {
    const push = d.top * (1 - d.glide) / d.glide;
    if (throttle > 0) ahead += push * throttle;
    // Astern: first it takes the way off, harder than it drives backwards.
    else if (throttle < 0) ahead += ahead > 0.02 ? push * 1.6 * throttle : d.astern * (1 - d.glide) / d.glide * throttle;
    ahead *= d.glide; aside *= 0.82;
  } else if (m.onGround) {
    // Aground it can only drag itself along, enough to get back to the water; on ice it slides.
    const slip = groundSlipperiness(w, m), slick = slip > 0.9;
    ahead += ((slick ? 0.16 : 0.05) * throttle - ahead) * (slick ? 0.03 : 0.4);
    aside *= slick ? 0.97 : 0.5;
  } else { ahead *= 0.99; aside *= 0.99; }

  // The helm bites with the way it has; the submarine has thrusters for it.
  const bite = c.afloat ? Math.max(d.pivot, Math.min(1, Math.abs(ahead) / (d.top * 0.35))) : m.onGround ? 0.35 : 0.1;
  c.spin += (helm * d.turn * bite - c.spin) * 0.22;
  if (Math.abs(c.spin) < 1e-4) c.spin = 0;
  if (c.spin && !turnHull(m, w, d, c.spin)) c.spin = 0;
  m.headYaw = m.yaw;

  // Up and down.
  if (c.afloat) {
    const lift = r && d.dives ? (r.jump ? 1 : 0) - (r.down ? 1 : 0) : 0;
    if (d.dives && (c.under || lift < 0)) {
      // Trimmed so that it hangs where it is, once all of it is under; near the top it does not leap out.
      const room = depth - d.draft;
      m.vy += lift * d.dives * 0.12;
      m.vy *= 0.88;
      if (m.vy > 0 && room < m.vy * 3) m.vy = Math.max(0, room / 3);
    } else {
      m.vy += Math.max(-0.05, Math.min(0.06, (depth - d.draft) * 0.14));
      m.vy *= 0.72;
    }
  } else m.vy = (m.vy - 0.04) * 0.98;

  m.vx = -ahead * Math.sin(m.yaw) + aside * Math.cos(m.yaw);
  m.vz = -ahead * Math.cos(m.yaw) - aside * Math.sin(m.yaw);
  const pace = Math.hypot(m.vx, m.vz);
  if (pace < 0.002) m.vx = m.vz = 0;
  clearWay(m, env, d, pace);
  const vx = m.vx, vz = m.vz, vy = m.vy, x = m.x, y = m.y, z = m.z;
  const { hit } = moveHull(m, w, d);
  if (Math.abs(m.y - y - vy) > 1e-9) m.vy = 0;
  if (hit) {
    const lost = Math.hypot(vx - (m.x - x), vz - (m.z - z));
    // It comes to rest against what it hit, thrown back a little if it was fast.
    const back = lost > 0.2 ? -0.18 : 0;
    m.vx = Math.abs(m.x - x - vx) > 1e-9 ? vx * back : vx;
    m.vz = Math.abs(m.z - z - vz) > 1e-9 ? vz * back : vz;
    if (lost > 0.12 && !c.bumpWait) {
      c.bumpWait = 16;
      env.sound(m, lost > 0.28 ? 'entity.vehicle.crash' : 'entity.vehicle.scrape', Math.min(1, 0.35 + lost), 0.95 + Math.random() * 0.1);
    }
  }
  m.pitch = Math.max(-0.5, Math.min(0.5, d.dives && c.afloat ? -Math.atan2(m.vy, Math.max(0.12, Math.abs(ahead))) * 0.6 : 0));
}

/** Pieces a craft leaves: itself, and what lay in its hold. */
export function craftDrops(m: Mob): ItemStack[] {
  const c = m.craft!;
  return [...(c.gone ? [] : [{ item: craftItem(m.type), count: 1, ...(m.customName ? { name: m.customName } : {}) }]), ...(c.hold?.items.filter((s): s is ItemStack => !!s) ?? [])];
}
