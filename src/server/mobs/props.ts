import { slotFor, standSlot, type StandSlot } from '../../mobs/propUse';
export { slotFor };
import { copyStack, sanitize, type ItemStack } from '../../inventory/Inventory';
import { getItem } from '../../inventory/items';
import { EQUIP_SLOTS } from '../../mobs/defs';
import {
  ALIGNS, BILLBOARDS, ITEM_POSES, PAINTINGS, PLACEABLE, PLAIN, STAND_PARTS, STEP, behind, hungAt, isDisplay, isFrame, isHung, isPainting, newProp, propBox,
  type Display, type PaintingId, type Placing, type Prop, type PropType, type Stand, type TextRun, type TextShown, type Touch, type Turns,
} from '../../mobs/props';
import { moveBox } from '../../player/physics';
import { AIR, COLLISION, FIRE_AGE, FLUID_KIND, FLUID_LAVA, FLUID_WATER, RS_STATE, SHEEP_WOOL_COLOURS, type SheepColour } from '../../world/blocks';
import { boxesOf } from '../../world/moving';
import { IS_SHAPED } from '../../world/shapes';
import { carry } from '../../world/fluids';
import type { World } from '../../world/World';
import type { Mob } from './Mob';
import type { MobDamage, MobManager } from './manager';

/** What hangs, stands or only shows something, on the server (see mobs/props.ts for what each is). */



// --- The world about them --------------------------------------------------------------------------

/** Firm enough to hang something on (vanilla isSolid: a shape of about three quarters of a block, or a whole block high). */
const firm = new Map<number, boolean>();
export function holdsUp(id: number): boolean {
  let v = firm.get(id);
  if (v === undefined) {
    let [x0, y0, z0, x1, y1, z1] = [9, 9, 9, -9, -9, -9];
    for (const b of boxesOf(id)) { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); z0 = Math.min(z0, b[2]); x1 = Math.max(x1, b[3]); y1 = Math.max(y1, b[4]); z1 = Math.max(z1, b[5]); }
    v = x1 > x0 && ((x1 - x0 + (y1 - y0) + (z1 - z0)) / 3 >= 0.7291666666666666 || y1 - y0 >= 1);
    firm.set(id, v);
  }
  return v;
}
const WIRED = new Set(['repeater', 'comparator']);

/** Is anything solid inside a box (vanilla noCollision, the other way round)? */
export function crowded(w: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const e = 1e-5;
  for (let y = Math.floor(y0) - 1; y <= Math.floor(y1 - e); y++) for (let z = Math.floor(z0); z <= Math.floor(z1 - e); z++) for (let x = Math.floor(x0); x <= Math.floor(x1 - e); x++) {
    const id = w.getBlockOr(x, y, z, AIR);
    if (!IS_SHAPED[id] && Number.isNaN(COLLISION[id * 6])) continue;
    for (const b of boxesOf(id)) if (x + b[0] < x1 - e && x + b[3] > x0 + e && y + b[1] < y1 - e && y + b[4] > y0 + e && z + b[2] < z1 - e && z + b[5] > z0 + e) return true;
  }
  return false;
}
function boxAt(t: PropType, p: Prop, at: { x: number; y: number; z: number }): [number, number, number, number, number, number] {
  const b = propBox(t, p);
  return [at.x - b.hx, at.y, at.z - b.hz, at.x + b.hx, at.y + b.height, at.z + b.hz];
}

/** Could it hang there (vanilla HangingEntity.survives)? `self`: the one that does already. */
export function hangs(mobs: MobManager, t: PropType, p: Prop, self: Mob | null = null): boolean {
  if (p.fixed) return true;
  const w = mobs.world, box = boxAt(t, p, hungAt(t, p));
  if (crowded(w, ...box)) return false;
  for (const [x, y, z] of behind(t, p)) {
    const id = w.getBlockOr(x, y, z, AIR);
    if (!holdsUp(id) && !(WIRED.has(RS_STATE[id]?.kind ?? '') && p.face! !== 2 && p.face! !== 3)) return false;
  }
  // Two of a kind never overlap, nor do two that look the same way; frames may share a cell with other frames.
  for (const o of mobs.touching(...box)) {
    if (o === self || !o.prop || o.removed || !isHung(o.type)) continue;
    if (o.prop.face === p.face || (t === 'painting' && o.type === t)) return false;
  }
  return true;
}

// --- Hanging things up, and putting things down ---------------------------------------------------------

export type Placer = { yaw: number; creative: boolean };

/** Hang a picture or a frame on the side of a block: what comes of it, or null when nothing fits. */
export function hang(mobs: MobManager, t: PropType, x: number, y: number, z: number, face: number, stack: ItemStack): Mob | null {
  const [dx, dy, dz] = STEP[face], p: Prop = { ...newProp(t), face, at: [x + dx, y + dy, z + dz] };
  if (t === 'painting') {
    if (face === 2 || face === 3) return null;
    // vanilla Painting.create: of all that fit there, one of the largest (unless the item says which).
    const fits = (stack.art ? [stack.art] : PLACEABLE).filter((art) => hangs(mobs, t, { ...p, art })), size = (a: PaintingId) => PAINTINGS[a][0] * PAINTINGS[a][1];
    if (!fits.length) return null;
    const most = Math.max(...fits.map(size)), best = fits.filter((a) => size(a) === most);
    p.art = best[Math.floor(mobs.rand() * best.length)];
  } else if (!hangs(mobs, t, p)) return null;
  const at = hungAt(t, p), m = mobs.place(t, at.x, at.y, at.z, 0, p);
  if (stack.name) m.customName = stack.name;
  mobs.sound(m, t === 'painting' ? 'entity.painting.place' : t === 'item_frame' ? 'entity.item_frame.place' : 'entity.glow_item_frame.place');
  return m;
}

const free = (mobs: MobManager, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, spares: (m: Mob) => boolean = () => false): boolean => {
  for (const o of mobs.touching(x0, y0, z0, x1, y1, z1)) if (!o.removed && !spares(o)) return false;
  return true;
};
/** Stand an armor stand on a spot (vanilla ArmorStandItem.useOn): null when there is no room. */
export function standUp(mobs: MobManager, x: number, y: number, z: number, yaw: number, stack: ItemStack, clear: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => boolean): Mob | null {
  const p = newProp('armor_stand'), box = boxAt('armor_stand', p, { x: x + 0.5, y, z: z + 0.5 });
  if (crowded(mobs.world, ...box) || !free(mobs, ...box) || !clear(...box)) return null;
  const eighth = Math.PI / 4, m = mobs.place('armor_stand', x + 0.5, y, z + 0.5, Math.floor(yaw / eighth + 0.5) * eighth, p);
  if (stack.name) m.customName = stack.name;
  mobs.sound(m, 'entity.armor_stand.place', 0.75, 0.8);
  return m;
}
/** Lay a cushion on top of what was clicked. Never one in another, nor where nothing bears it. */
export function layCushion(mobs: MobManager, x: number, y: number, z: number, colour: SheepColour, name?: string): Mob | null {
  const p: Prop = { colour }, at = { x: x + 0.5, y, z: z + 0.5 };
  const [x0, y0, z0, x1, y1, z1] = boxAt('cushion', p, at);
  if (!borne(mobs.world, at) || !free(mobs, x0, y0, z0, x1, y1, z1, (o) => o.type !== 'cushion')) return null;
  const m = mobs.place('cushion', at.x, at.y, at.z, 0, p);
  if (name) m.customName = name;
  mobs.sound(m, 'entity.cushion.place');
  return m;
}
/** Does any block lie under a cushion, or reach into it? */
const borne = (w: World, at: { x: number; y: number; z: number }): boolean => crowded(w, at.x - 0.4995, at.y - 0.0625, at.z - 0.4995, at.x + 0.4995, at.y + 0.25, at.z + 0.4995);

// --- Every tick --------------------------------------------------------------------------------------

export function tickProp(mobs: MobManager, m: Mob): void {
  const p = m.prop!, w = mobs.world;
  if (isHung(m.type)) {
    // vanilla BlockAttachedEntity.tick: every five seconds it looks whether it still hangs on something.
    if (m.age % 101 === 100 && !hangs(mobs, m.type as PropType, p, m)) fallOff(mobs, m, null);
    return;
  }
  if (m.type === 'cushion') {
    if (m.age % 101 === 100 && !borne(w, m)) { fallOff(mobs, m, null); return; }
    if (m.age % 4 === 0 && burning(w, m, 0.5, 0.25)) fallOff(mobs, m, null);
    return;
  }
  if (m.type === 'armor_stand') tickStand(mobs, m, p.stand!);
}
/** Fire or lava in its box. */
function burning(w: World, m: Mob, h: number, high: number): boolean {
  const e = 0.001;
  for (let y = Math.floor(m.y + e); y <= Math.floor(m.y + high - e); y++) for (let z = Math.floor(m.z - h + e); z <= Math.floor(m.z + h - e); z++) for (let x = Math.floor(m.x - h + e); x <= Math.floor(m.x + h - e); x++) {
    const id = w.getBlockOr(x, y, z, AIR);
    if (FIRE_AGE[id] >= 0 || FLUID_KIND[id] === FLUID_LAVA) return true;
  }
  return false;
}

function tickStand(mobs: MobManager, m: Mob, s: Stand): void {
  if (m.y < mobs.world.minY - 64) { mobs.remove(m); return; }
  if (m.vehicle) { m.positionOnVehicle(); return; }
  if (s.spot || m.noAi || m.weightless) return;
  const w = mobs.world, k = s.small ? 0.5 : 1, h = 0.25 * k, high = 1.975 * k;
  // (One that stands still is looked after now and then.)
  if (m.onGround && !m.vx && !m.vz && Math.abs(m.vy) < 0.1 && m.fire <= 0 && (m.age + m.id) % 5 !== 0) return;
  const feet = FLUID_KIND[w.getBlockOr(Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z), AIR)], wet = feet === FLUID_WATER, hot = feet === FLUID_LAVA;
  if (wet || hot) carry(w, m, h, high, feet, false);
  m.vy -= wet || hot ? 0.02 : 0.08;
  moveBox(m, h, high, w, m.vx, m.vy, m.vz, false);
  const drag = wet ? 0.8 : hot ? 0.5 : 0.98, slide = wet ? 0.8 : hot ? 0.5 : m.onGround ? 0.546 : 0.91;
  m.vy *= drag; m.vx *= slide; m.vz *= slide;
  if (Math.abs(m.vx) < 0.003) m.vx = 0;
  if (Math.abs(m.vz) < 0.003) m.vz = 0;
  if (wet) m.fire = 0;
  // vanilla: fire sets it alight, and what burns wears away.
  if (burning(w, m, h, high)) { if (m.fire > 0) wearAway(mobs, m, 0.15); else { m.fire = 100; m.extraVersion++; } }
  if (m.fire > 0 && --m.fire % 20 === 0) wearAway(mobs, m, 4);
}
function wearAway(mobs: MobManager, m: Mob, by: number): void {
  if ((m.health -= by) <= 0.5) { scatter(mobs, m); mobs.remove(m); }
}

// --- Being struck -------------------------------------------------------------------------------------

const drops = (mobs: MobManager) => mobs.rules.get('entity_drops');
const creative = (mobs: MobManager, src: MobDamage | null): boolean => !!src?.player && mobs.host.creative?.(src.player.id) === true;
const middle = (m: Mob): [number, number, number] => [m.x, m.y + m.height / 2, m.z];

/** It comes off, and lies there as what it was. */
export function fallOff(mobs: MobManager, m: Mob, src: MobDamage | null): void {
  if (m.removed) return;
  const p = m.prop!, [x, y, z] = middle(m), own = m.customName ? { name: m.customName } : {}, lie = (s: ItemStack) => mobs.host.spawnItem(x, y, z, s);
  mobs.sound(m, m.type === 'painting' ? 'entity.painting.break' : m.type === 'cushion' ? 'entity.cushion.break' : m.type === 'item_frame' ? 'entity.item_frame.break' : 'entity.glow_item_frame.break');
  if (m.riders.length) mobs.host.unseat(m);
  mobs.remove(m);
  if (isFrame(m.type)) { readsAnew(mobs, m); if (p.item) mobs.host.emptied?.(m, p.item); }
  if (!drops(mobs) || creative(mobs, src)) return;
  if (m.type === 'painting') lie({ item: 'blockbound:painting', count: 1, ...own });
  else if (m.type === 'cushion') lie({ item: `blockbound:${p.colour}_cushion`, count: 1, ...own });
  else {
    lie({ item: `blockbound:${m.type}`, count: 1, ...own });
    if (p.item && mobs.rand() < (p.chance ?? 1)) lie(copyStack(p.item));
  }
}
/** Comparators behind the wall look again. */
function readsAnew(mobs: MobManager, m: Mob): void { const [x, y, z] = m.prop!.at!; mobs.host.reads?.(x, y, z); }

const KILLS: ReadonlySet<MobDamage['cause']> = new Set(['arrow', 'trident', 'thrown', 'fireball']);
const BLASTS: ReadonlySet<MobDamage['cause']> = new Set(['explosion', 'badRespawn']);

/** Something struck it: did it feel that? */
export function strikeProp(mobs: MobManager, m: Mob, amount: number, src: MobDamage): number {
  if (!m.alive) return 0;
  const gone = src.cause === 'outOfWorld' || src.cause === 'generic', p = m.prop!;
  if (m.type === 'interaction' && !gone) { if (src.player) { p.struck = { player: src.player.id, time: mobs.host.gameTime() }; } return 0; }
  if (isDisplay(m.type) || m.type === 'marker' || m.type === 'interaction') { if (gone) mobs.remove(m); return gone ? 1 : 0; }
  // vanilla: a mob does it no harm where mobs may not change the world, and nothing does to one that is out of harm's way, but for those in creative mode.
  if (src.mob && !mobs.rules.get('mob_griefing') && !gone) return 0;
  if (m.type === 'armor_stand') return strikeStand(mobs, m, amount, src, gone);
  if (m.sacred && !gone && !creative(mobs, src)) return 0;
  if (gone) { mobs.remove(m); if (isFrame(m.type)) { readsAnew(mobs, m); if (p.item) mobs.host.emptied?.(m, p.item); } return 1; }
  if (isFrame(m.type)) {
    if (p.fixed && !creative(mobs, src)) return 0;
    if (p.item && !BLASTS.has(src.cause)) {
      const it = p.item, [x, y, z] = middle(m);
      p.item = null;
      mobs.host.emptied?.(m, it);
      if (drops(mobs) && !creative(mobs, src) && mobs.rand() < (p.chance ?? 1)) mobs.host.spawnItem(x, y, z, copyStack(it));
      mobs.sound(m, m.type === 'item_frame' ? 'entity.item_frame.remove_item' : 'entity.glow_item_frame.remove_item');
      m.extraVersion++;
      readsAnew(mobs, m);
      return 1;
    }
  }
  fallOff(mobs, m, src);
  return 1;
}

/** What it wore and held lies about it. */
function scatter(mobs: MobManager, m: Mob): void {
  mobs.sound(m, 'entity.armor_stand.break');
  const [x, y, z] = [Math.floor(m.x) + 0.5, Math.floor(m.y) + 1.5, Math.floor(m.z) + 0.5];
  for (const st of [...Object.values(m.equipment), m.offhand]) if (st) mobs.host.spawnItem(x, y, z, { ...st });
  for (const slot of EQUIP_SLOTS) delete m.equipment[slot];
  m.offhand = null;
}
function strikeStand(mobs: MobManager, m: Mob, _amount: number, src: MobDamage, gone: boolean): number {
  if (gone) { mobs.remove(m); return 1; }
  const p = m.prop!;
  if (m.sacred && !creative(mobs, src)) return 0;
  if (p.unseen || p.stand?.spot) return 0;
  if (BLASTS.has(src.cause)) { scatter(mobs, m); mobs.remove(m); return 1; }
  if (src.cause === 'lightning') { m.fire = Math.max(m.fire, 160); return 1; }
  const shot = KILLS.has(src.cause);
  if (!shot && !(src.cause === 'player' && src.player)) return 0;
  if (src.cause === 'thrown' && _amount <= 0) return 0; // a snowball
  if (creative(mobs, src)) { mobs.sound(m, 'entity.armor_stand.break'); mobs.host.splinters?.(m); mobs.remove(m); return 1; }
  const now = mobs.time;
  // vanilla: two blows soon after one another, or one shot.
  if (!shot && now - (m.struckAt ?? -100) > 5) { m.struckAt = now; mobs.event(m, 'hurt'); mobs.sound(m, 'entity.armor_stand.hit', 0.3); return 1; }
  if (drops(mobs)) mobs.host.spawnItem(Math.floor(m.x) + 0.5, Math.floor(m.y) + 0.5, Math.floor(m.z) + 0.5, { item: 'blockbound:armor_stand', count: 1, ...(m.customName ? { name: m.customName } : {}) });
  scatter(mobs, m);
  mobs.host.splinters?.(m);
  mobs.remove(m);
  return 1;
}

// --- Being used ----------------------------------------------------------------------------------------

const onStand = (m: Mob, slot: StandSlot): ItemStack | null => (slot === 'offhand' ? m.offhand : m.equipment[slot] ?? null);
const wear = (m: Mob, slot: StandSlot, st: ItemStack | null): void => { if (slot === 'offhand') m.setOffhand(st); else m.setEquip(slot, st); };

/** A hand on it: what is in the hand afterwards, or null when nothing came of it. `high`: how far above its foot it was touched. */
export function useProp(mobs: MobManager, m: Mob, held: ItemStack | null, high: number, free: boolean): { held: ItemStack | null } | null {
  const p = m.prop!;
  if (isFrame(m.type)) {
    const glow = m.type === 'glow_item_frame';
    if (p.fixed) return null;
    if (!p.item) {
      if (!held) return null;
      p.item = copyStack(held, 1);
      mobs.sound(m, glow ? 'entity.glow_item_frame.add_item' : 'entity.item_frame.add_item');
      m.extraVersion++;
      readsAnew(mobs, m);
      return { held: free ? held : held.count > 1 ? copyStack(held, held.count - 1) : null };
    }
    p.turn = ((p.turn ?? 0) + 1) % 8;
    mobs.sound(m, glow ? 'entity.glow_item_frame.rotate_item' : 'entity.item_frame.rotate_item');
    m.extraVersion++;
    readsAnew(mobs, m);
    return { held };
  }
  if (m.type !== 'armor_stand') return null;
  const slot = standSlot(p, (o) => !!onStand(m, o), held?.item ?? null, held?.count ?? 0, high);
  if (!slot) return null;
  const was = onStand(m, slot);
  wear(m, slot, held ? copyStack(held, 1) : null);
  if (held) mobs.host.dressed?.(m, held.item);
  if (free && !was && held) return { held };
  return { held: held && held.count > 1 ? copyStack(held, held.count - 1) : was };
}

// --- Kept and read ---------------------------------------------------------------------------------------

const num = (v: unknown, d: number, min = -1e6, max = 1e6): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : d);
const nums = <T extends number[]>(v: unknown, d: T, min = -1e4, max = 1e4): T => (Array.isArray(v) && v.length === d.length ? d.map((o, i) => num(v[i], o, min, max)) as T : [...d] as T);
const stack = (v: unknown): ItemStack | null => { const s = v as ItemStack | null; return s && typeof s === 'object' && typeof s.item === 'string' && getItem(s.item) && s.count > 0 ? sanitize(s) : null; };
const touch = (v: unknown): Touch | undefined => { const t = v as Touch | undefined; return t && typeof t.player === 'string' && Number.isFinite(t.time) ? { player: t.player, time: t.time } : undefined; };

/** Another thing in a frame or in the air, from a command. */
export function showIn(mobs: MobManager, m: Mob, st: ItemStack | null): void {
  m.prop!.item = st;
  m.extraVersion++;
  if (isFrame(m.type)) readsAnew(mobs, m);
}

/** What was kept of one, made safe; null when it cannot be one. */
export function loadProp(t: PropType, v: unknown): Prop | null {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Prop>, p = newProp(t);
  if (isHung(t)) {
    if (!Array.isArray(s.at) || s.at.length !== 3 || !s.at.every(Number.isInteger) || !Number.isInteger(s.face) || s.face! < 0 || s.face! > 5) return null;
    p.at = [...s.at]; p.face = s.face;
    if (t === 'painting') { if (!isPainting(s.art) || s.face === 2 || s.face === 3) return null; p.art = s.art; return p; }
    p.item = stack(s.item);
    if (s.turn) p.turn = Math.floor(num(s.turn, 0, 0, 7));
    if (s.fixed === true) p.fixed = true;
    if (s.unseen === true) p.unseen = true;
    if (s.chance !== undefined) p.chance = num(s.chance, 1, 0, 1);
    return p;
  }
  if (t === 'cushion') { if ((SHEEP_WOOL_COLOURS as readonly string[]).includes(s.colour ?? '')) p.colour = s.colour; return p; }
  if (t === 'armor_stand') {
    const o = (s.stand ?? {}) as Stand;
    p.stand = { ...(o.small ? { small: true } : {}), ...(o.arms ? { arms: true } : {}), ...(o.noBase ? { noBase: true } : {}), ...(o.spot ? { spot: true } : {}), ...(o.barred ? { barred: Math.floor(num(o.barred, 0, 0, 2 ** 24)) } : {}) };
    for (const k of STAND_PARTS) if (o.pose?.[k]) (p.stand.pose ??= {})[k] = nums<Turns>(o.pose[k], [0, 0, 0], -36000, 36000);
    if (s.unseen === true) p.unseen = true;
    return p;
  }
  if (t === 'interaction') { p.size = nums(s.size, [1, 1] as [number, number], 0, 64); if (s.answers === true) p.answers = true; const a = touch(s.struck), b = touch(s.used); if (a) p.struck = a; if (b) p.used = b; return p; }
  if (t === 'marker') { if (s.keeps !== undefined && JSON.stringify(s.keeps).length < 20_000) p.keeps = s.keeps; return p; }
  p.show = loadDisplay(s.show);
  if (t === 'item_display') p.item = stack(s.item);
  return p;
}
function loadDisplay(v: unknown): Display {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Display>, g = (s.placing ?? PLAIN) as Placing;
  const d: Display = { placing: { move: nums(g.move, [0, 0, 0] as Placing['move'], -256, 256), left: nums(g.left, [0, 0, 0, 1] as Placing['left'], -1, 1), size: nums(g.size, [1, 1, 1] as Placing['size'], -256, 256), right: nums(g.right, [0, 0, 0, 1] as Placing['right'], -1, 1) } };
  if (s.billboard && BILLBOARDS.includes(s.billboard) && s.billboard !== 'fixed') d.billboard = s.billboard;
  if (s.light) d.light = nums(s.light, [0, 0] as [number, number], 0, 15);
  if (s.shadow) d.shadow = nums(s.shadow, [0, 1] as [number, number], 0, 64);
  if (s.reach !== undefined) d.reach = num(s.reach, 1, 0, 64);
  if (s.over) d.over = Math.floor(num(s.over, 0, 0, 1e6));
  if (s.after) d.after = Math.floor(num(s.after, 0, -1e6, 1e6));
  if (s.glide) d.glide = Math.floor(num(s.glide, 0, 0, 59));
  if (s.outline !== undefined) d.outline = num(s.outline, 0, 0, 0xffffff);
  if (s.size) d.size = nums(s.size, [0, 0] as [number, number], 0, 256);
  if (Number.isInteger(s.block) && s.block! > 0) d.block = s.block;
  if (s.pose && ITEM_POSES.includes(s.pose) && s.pose !== 'none') d.pose = s.pose;
  if (s.text && Array.isArray(s.text.lines)) {
    const x = s.text, t: TextShown = { lines: x.lines.slice(0, 64).map((l) => (Array.isArray(l) ? l : []).slice(0, 64).filter((r): r is TextRun => !!r && typeof r.text === 'string').map((r) => ({ ...r, text: r.text.slice(0, 2000) }))) };
    if (x.width !== undefined) t.width = num(x.width, 200, 1, 4096);
    if (x.see !== undefined) t.see = num(x.see, 255, 0, 255);
    if (x.back !== undefined) t.back = num(x.back, 0x40000000, 0, 0xffffffff);
    if (x.plainBack) t.plainBack = true;
    if (x.shadow) t.shadow = true;
    if (x.through) t.through = true;
    if (x.align && ALIGNS.includes(x.align) && x.align !== 'center') t.align = x.align;
    d.text = t;
  }
  return d;
}
