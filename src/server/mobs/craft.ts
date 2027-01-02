import type { ItemStack } from '../../inventory/Inventory';
import { CRAFTS, craftItem, hullSpots, type CraftDef, type CraftType } from '../../mobs/crafts';
import { collectCollisions, fluidSurface, groundSlipperiness, isInLava, moveBox, type BlockSource, type MovingBody } from '../../player/physics';
import { AIR, BUBBLES_DOWN, BUBBLES_UP, COLLISION, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, ICE, LILY_PAD, SLIPPERINESS, WATER } from '../../world/blocks';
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
  /** Rowed ones: which oars move (1 left, 2 right), whether nothing held it a tick ago, and for how long it has been out of hand under water. */
  oars: number;
  aloft: boolean;
  sunk: number;
  /** Ticks over a bubble column, and which way that goes. */
  bubbles: number;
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
  spin: 0, afloat: false, under: false, bumpWait: 0, gone: false, oars: 0, aloft: false, sunk: 0, bubbles: 0,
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

/** Everything in the layer of cells from `y0` to `y1` under a boat's box. */
function* under(w: World, m: Mob, h: number, y0: number, y1: number): Generator<{ id: number; x: number; y: number; z: number }> {
  for (let y = Math.floor(y0); y < Math.ceil(y1); y++) for (let z = Math.floor(m.z - h); z < Math.ceil(m.z + h); z++) for (let x = Math.floor(m.x - h); x < Math.ceil(m.x + h); x++) yield { id: w.getBlockOr(x, y, z, AIR), x, y, z };
}

/**
 * One tick of a boat that is rowed (vanilla AbstractBoat.tick, floatBoat and
 * controlBoat): on water it keeps nine tenths of its way, on land what the
 * ground leaves it, which on ice is nearly all. An oar on one side turns it.
 */
function row(m: Mob, env: CraftEnv, d: CraftDef): void {
  const w = env.world, c = m.craft!, h = d.beam / 2;
  const surface = (b: { id: number; x: number; y: number; z: number }) => (FLUID_KIND[b.id] === FLUID_WATER ? b.y + (FLUID_KIND[w.getBlockOr(b.x, b.y + 1, b.z, AIR)] === FLUID_WATER ? 1 : fluidSurface(b.id)) : -Infinity);
  let lie: 'under' | 'flowing' | 'water' | 'land' | 'air' = 'air', level = -Infinity, slip = 0;
  const top = m.y + d.height;
  for (const b of under(w, m, h, top, top + 0.001)) if (top + 0.001 < surface(b)) { if (FLUID_LEVEL[b.id] !== 0) { lie = 'flowing'; break; } lie = 'under'; }
  if (lie === 'air') { for (const b of under(w, m, h, m.y, m.y + 0.001)) level = Math.max(level, surface(b)); if (m.y < level) lie = 'water'; }
  if (lie === 'air') {
    // vanilla getGroundFriction: what it lies on, all of it taken together.
    let n = 0;
    for (const b of under(w, m, h, m.y - 0.001, m.y)) {
      const o = b.id * 6;
      if (b.id === LILY_PAD || Number.isNaN(COLLISION[o]) || b.y + COLLISION[o + 4] < m.y - 0.001 || b.y + COLLISION[o + 1] > m.y) continue;
      slip += SLIPPERINESS[b.id]; n++;
    }
    if (n) { slip /= n; lie = 'land'; }
  }
  c.afloat = m.inWater = lie === 'water' || lie === 'under' || lie === 'flowing';
  c.under = m.underWater = lie === 'under' || lie === 'flowing';
  c.sunk = c.under ? c.sunk + 1 : 0;
  const r = m.riders.length ? m.rideInput : null;
  let keeps = 0.05;
  if (c.aloft && lie !== 'air' && lie !== 'land') {
    // It came down on the water: it lies on top of it at once.
    let on = -Infinity;
    for (const b of under(w, m, h, m.y, top)) on = Math.max(on, surface(b));
    const y = on - d.height + 0.101;
    if (on > -Infinity && y > m.y && hullFits(w, d, m.x, y, m.z, m.yaw)) m.y = y;
    m.vy = 0; keeps = 1;
  } else {
    const lift = lie === 'water' ? (level - m.y) / d.height : lie === 'under' ? 0.01 : 0;
    keeps = lie === 'under' ? 0.45 : lie === 'land' ? slip : 0.9;
    m.vx *= keeps; m.vz *= keeps; c.spin *= keeps;
    m.vy += lie === 'flowing' ? -0.0007 : -0.04;
    if (lift > 0) m.vy = (m.vy + lift * (0.04 / 0.65)) * 0.75;
  }
  c.aloft = lie === 'air';
  let oars = 0;
  if (r) {
    const helm = r.strafe, ahead = r.forward, left = helm > 0.2, right = helm < -0.2, up = ahead > 0.2, down = ahead < -0.2;
    c.spin += helm * Math.PI / 180;
    let push = left !== right && !up && !down ? 0.005 : 0;
    if (up) push += 0.04 * ahead;
    if (down) push += 0.005 * ahead;
    m.yaw = wrap(m.yaw + c.spin);
    m.vx -= Math.sin(m.yaw) * push; m.vz -= Math.cos(m.yaw) * push;
    oars = ((right && !left) || up ? 1 : 0) | ((left && !right) || up ? 2 : 0);
  } else m.yaw = wrap(m.yaw + c.spin);
  if (Math.abs(c.spin) < 1e-4) c.spin = 0;
  if (oars !== c.oars) { c.oars = oars; m.extraVersion++; }
  m.headYaw = m.yaw;
  m.pitch = 0;
  clearWay(m, env, d, 0);
  const b: MovingBody = { x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, onGround: false, horizontalCollision: false };
  moveBox(b, h, d.height, w, m.vx, m.vy, m.vz, false);
  m.x = b.x; m.y = b.y; m.z = b.z; m.vx = b.vx; m.vy = b.vy; m.vz = b.vz;
  if (Math.abs(m.vx) < 1e-5) m.vx = 0;
  if (Math.abs(m.vz) < 1e-5) m.vz = 0;
  m.onGround = b.onGround; m.horizontalCollision = b.horizontalCollision;
}

/** What bubbles under a boat do to it (vanilla onAboveBubbleColumn and tickBubbleColumn): after three seconds it goes down and throws all out, or up. */
export function bubbled(m: Mob, w: World): boolean {
  const c = m.craft!;
  if (!CRAFTS[m.type as CraftType].rows || !c.afloat) { c.bubbles = 0; return false; }
  const x = Math.floor(m.x), z = Math.floor(m.z), at = [0.1, -0.6].map((dy) => w.getBlockOr(x, Math.floor(m.y + dy), z, AIR)), down = at.includes(BUBBLES_DOWN);
  if (!down && !at.includes(BUBBLES_UP)) { c.bubbles = Math.max(0, c.bubbles - 1); return false; }
  if (++c.bubbles < 60) return false;
  c.bubbles = 0;
  if (down) m.vy -= 0.7; else m.vy = m.riders.length ? 2.7 : 0.6;
  return down;
}

/** One tick of a craft: water under it, engine, helm, and what is in the way. */
export function tickCraft(m: Mob, env: CraftEnv): void {
  const w = env.world, d = CRAFTS[m.type as CraftType], c = m.craft!;
  if (c.hull > 0) c.hull--;
  if (c.bumpWait > 0) c.bumpWait--;
  m.fire = 0; m.fallDistance = 0;
  m.inLava = isInLava(w, m, d.beam / 2);
  if (d.rows) { row(m, env, d); return; }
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
