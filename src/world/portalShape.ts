import { AIR, FIRE_AGE, IS_REPLACEABLE, FLUID_KIND, IS_SOLID, NETHER_PORTAL_X, NETHER_PORTAL_Z, OBSIDIAN } from './blocks';

/** The way a portal's frame runs: along x, or along z. */
export type Axis = 'x' | 'z';
/** A portal: its lowest corner (least x and z), the way it runs, and its width and height in blocks. */
export interface Portal { x: number; y: number; z: number; axis: Axis; w: number; h: number }

/** Vanilla PortalShape: the opening is 2 to 21 wide and 3 to 21 high. */
export const PORTAL_MIN = { w: 2, h: 3 }, PORTAL_MAX = 21;
export const portalBlock = (axis: Axis): number => (axis === 'x' ? NETHER_PORTAL_X : NETHER_PORTAL_Z);
export const portalAxis = (id: number): Axis | null => (id === NETHER_PORTAL_X ? 'x' : id === NETHER_PORTAL_Z ? 'z' : null);
export const isPortal = (id: number): boolean => id === NETHER_PORTAL_X || id === NETHER_PORTAL_Z;

type Reader = { getBlock(x: number, y: number, z: number): number };
/** What may be inside a frame: nothing, fire, or the portal itself. */
const empty = (id: number): boolean => id === AIR || FIRE_AGE[id] >= 0 || isPortal(id);

/**
 * The opening a cell belongs to, framed by obsidian all around (corners do
 * not matter), or null (vanilla PortalShape). `lit` counts the portal
 * blocks in it.
 */
export function framedOpening(w: Reader, x: number, y: number, z: number, axis: Axis): (Portal & { lit: number }) | null {
  const dx = axis === 'x' ? 1 : 0, dz = 1 - dx;
  if (!empty(w.getBlock(x, y, z))) return null;
  for (let n = 0; n < PORTAL_MAX && empty(w.getBlock(x, y - 1, z)); n++) y--;
  /** Cells from here to the frame on one side, going along obsidian ground; -1 when there is no frame. */
  const reach = (step: number): number => {
    for (let i = 0; i <= PORTAL_MAX; i++) {
      const px = x + dx * step * i, pz = z + dz * step * i, id = w.getBlock(px, y, pz);
      if (!empty(id)) return id === OBSIDIAN ? i : -1;
      if (w.getBlock(px, y - 1, pz) !== OBSIDIAN) return -1;
    }
    return -1;
  };
  const back = reach(-1), on = reach(1);
  if (back < 1 || on < 1) return null;
  const width = back + on - 1, x0 = x - dx * (back - 1), z0 = z - dz * (back - 1);
  if (width < PORTAL_MIN.w || width > PORTAL_MAX) return null;
  let height = 0, lit = 0;
  for (; height < PORTAL_MAX; height++) {
    const at = (i: number) => w.getBlock(x0 + dx * i, y + height, z0 + dz * i);
    if (at(-1) !== OBSIDIAN || at(width) !== OBSIDIAN) break;
    let open = true, here = 0;
    for (let i = 0; i < width && open; i++) { const id = at(i); if (!empty(id)) open = false; else if (isPortal(id)) here++; }
    if (!open) break;
    lit += here;
  }
  if (height < PORTAL_MIN.h) return null;
  for (let i = 0; i < width; i++) if (w.getBlock(x0 + dx * i, y + height, z0 + dz * i) !== OBSIDIAN) return null;
  return { x: x0, y, z: z0, axis, w: width, h: height, lit };
}

/** A frame around this cell that could be lit (vanilla findEmptyPortalShape); the way it runs may be given to try first. */
export function unlitOpening(w: Reader, x: number, y: number, z: number, first: Axis = 'x'): Portal | null {
  for (const axis of first === 'x' ? ['x', 'z'] as const : ['z', 'x'] as const) {
    const o = framedOpening(w, x, y, z, axis);
    if (o && !o.lit) return o;
  }
  return null;
}

/** All cells of a portal. */
export function* cellsOf(p: Portal): Generator<[number, number, number]> {
  for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) yield p.axis === 'x' ? [p.x + i, p.y + j, p.z] : [p.x, p.y + j, p.z + i];
}
export function inPortal(p: Portal, x: number, y: number, z: number): boolean {
  const along = p.axis === 'x' ? x - p.x : z - p.z, across = p.axis === 'x' ? z - p.z : x - p.x;
  return across === 0 && along >= 0 && along < p.w && y >= p.y && y < p.y + p.h;
}
/** The square of the distance from a point to the nearest block of a portal, and that block's height. */
export function portalDistance(p: Portal, x: number, y: number, z: number): { d: number; y: number } {
  const near = (v: number, from: number, n: number) => Math.max(from, Math.min(from + n - 1, Math.floor(v)));
  const bx = near(x, p.x, p.axis === 'x' ? p.w : 1), by = near(y, p.y, p.h), bz = near(z, p.z, p.axis === 'z' ? p.w : 1);
  return { d: (bx - Math.floor(x)) ** 2 + (by - Math.floor(y)) ** 2 + (bz - Math.floor(z)) ** 2, y: by };
}

/** Does a body touch the sheet of a portal (a quarter of a block thick)? The way that portal runs, or null. */
export function touchedPortal(w: Reader, b: { x: number; y: number; z: number }, width: number, height: number): { x: number; y: number; z: number; axis: Axis } | null {
  const h = width / 2, e = 1e-7;
  for (let y = Math.floor(b.y + e); y <= Math.floor(b.y + height - e); y++) for (let z = Math.floor(b.z - h + e); z <= Math.floor(b.z + h - e); z++) for (let x = Math.floor(b.x - h + e); x <= Math.floor(b.x + h - e); x++) {
    const axis = portalAxis(w.getBlock(x, y, z));
    if (!axis) continue;
    const off = axis === 'x' ? b.z - z : b.x - x;
    if (off + h > 0.375 && off - h < 0.625) return { x, y, z, axis };
  }
  return null;
}

/** How far along a step a small thing first meets the sheet of a portal, 0 to 1, or Infinity: what is fast must not leap over it. */
export function meetsPortal(w: Reader, x: number, y: number, z: number, dx: number, dy: number, dz: number, size = 0.25): number {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.2));
  for (let i = 0; i <= n; i++) if (touchedPortal(w, { x: x + dx * i / n, y: y + dy * i / n, z: z + dz * i / n }, size, size)) return i / n;
  return Infinity;
}

type Editor = Reader & { setBlock(x: number, y: number, z: number, id: number): boolean; getHeight(x: number, z: number): number; readonly minY: number; readonly maxY: number };
const free = (id: number): boolean => (id === AIR || IS_REPLACEABLE[id] === 1) && FLUID_KIND[id] === 0;

/**
 * Build a portal near a spot (vanilla PortalForcer.createPortal): on ground
 * with room before and behind it if there is such a place within 16 blocks,
 * else where the frame alone fits, else on a floor of its own hewn into
 * whatever is there. `top` is the highest y it may reach.
 */
export function buildPortal(w: Editor, x: number, y: number, z: number, axis: Axis, top: number): Portal {
  const dx = axis === 'x' ? 1 : 0, dz = 1 - dx;
  /** Four wide, four high, on solid ground, `off` cells to a side of the frame. */
  const fits = (px: number, py: number, pz: number, off: number): boolean => {
    for (let i = -1; i < 3; i++) for (let j = -1; j < 4; j++) {
      const id = w.getBlock(px + dx * i + dz * off, py + j, pz + dz * i + dx * off);
      if (j < 0 ? !IS_SOLID[id] : !free(id)) return false;
    }
    return true;
  };
  x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  let best: [number, number, number] | null = null, near = Infinity, tight: [number, number, number] | null = null, tightNear = Infinity;
  for (let oz = -16; oz <= 16; oz++) for (let ox = -16; ox <= 16; ox++) {
    const px = x + ox, pz = z + oz;
    // (What does not shade, as leaves, may stand above the height known.)
    for (let py = Math.min(top, w.getHeight(px, pz) + 40); py > w.minY; py--) {
      if (!free(w.getBlock(px, py, pz))) continue;
      const roof = py;
      while (py > w.minY + 1 && free(w.getBlock(px, py - 1, pz))) py--;
      if (py + 4 > top) continue;
      const room = roof - py;
      if (room > 0 && room < 3) continue;
      const d = ox * ox + oz * oz + (py - y) ** 2;
      if (d >= near || !fits(px, py, pz, 0)) continue;
      if (fits(px, py, pz, -1) && fits(px, py, pz, 1)) { near = d; best = [px, py, pz]; }
      else if (d < tightNear) { tightNear = d; tight = [px, py, pz]; }
    }
  }
  const [fx, fy, fz] = best ?? tight ?? [x, Math.max(70, Math.min(top - 9, y)), z];
  const at = (i: number, j: number, off: number): [number, number, number] => [fx + dx * i + dz * off, fy + j, fz + dz * i + dx * off];
  if (!best) {
    // A floor to step out on, and air to stand in; what is solid already may stay the floor.
    for (const off of [-1, 0, 1]) for (let i = 0; i < 2; i++) for (let j = -1; j < 3; j++) {
      const c = at(i, j, off), id = w.getBlock(...c);
      if (j < 0) { if (!tight || !IS_SOLID[id]) w.setBlock(...c, OBSIDIAN); } else if (id !== AIR && (!tight || !IS_SOLID[id])) w.setBlock(...c, AIR);
    }
  }
  for (let i = -1; i < 3; i++) for (let j = -1; j < 4; j++) if (i < 0 || i > 1 || j < 0 || j > 2) w.setBlock(...at(i, j, 0), OBSIDIAN);
  const p: Portal = { x: fx, y: fy, z: fz, axis, w: 2, h: 3 };
  for (const c of cellsOf(p)) w.setBlock(...c, portalBlock(axis));
  return p;
}

/**
 * Where a body that goes into one portal comes out of another (vanilla
 * getRelativePosition and createDimensionTransition): at the same place in
 * its opening, turned with it.
 */
export function throughPortal(from: Portal, to: Portal, b: { x: number; y: number; z: number; yaw: number }, width: number, height: number): { x: number; y: number; z: number; yaw: number } {
  const part = (v: number, room: number, none: number) => (room > 0 ? Math.max(0, Math.min(1, v / room)) : none);
  const along = from.axis === 'x' ? b.x - from.x : b.z - from.z, across = from.axis === 'x' ? b.z - from.z - 0.5 : b.x - from.x - 0.5;
  const u = part(along - width / 2, from.w - width, 0.5), v = part(b.y - from.y, from.h - height, 0);
  // Not further to a side than the sheet and the frame leave room for on any ground.
  const off = Math.max(-0.5, Math.min(0.5, across));
  const s = width / 2 + Math.max(0, to.w - width) * u, y = to.y + Math.max(0, to.h - height) * v;
  return { x: to.x + (to.axis === 'x' ? s : 0.5 + off), y, z: to.z + (to.axis === 'x' ? 0.5 + off : s), yaw: b.yaw + (from.axis === to.axis ? 0 : Math.PI / 2) };
}
