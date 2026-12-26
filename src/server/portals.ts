import { FIRE_AGE, OBSIDIAN } from '../world/blocks';
import { MAX_Y, sectionBottom } from '../world/constants';
import { NETHER, OVERWORLD } from '../world/dimensions';
import {
  buildPortal, cellsOf, framedOpening, inPortal, isPortal, portalAxis, portalBlock, portalDistance, throughPortal, touchedPortal, unlitOpening, PORTAL_MAX, type Axis, type Portal,
} from '../world/portalShape';
import { PLAYER_WIDTH, fitsPose, poseHeight } from '../player/physics';
import type { Realm } from './Dimensions';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Mob, SavedMob } from './mobs/Mob';
import type { FallingBlock, ItemEntity } from './entities';
import type { Cloud } from './clouds';
import type { XpOrb } from './xpOrbs';
import type { Arrow } from './arrows';
import type { Thrown } from './thrown';

/** Ticks a player stands in a portal before it takes them (vanilla players_nether_portal_default_delay, _creative_delay). */
export const PORTAL_TICKS = 80;
/** After coming out, a portal does nothing until they have been out of it for this long (vanilla getDimensionChangingDelay). */
export const PLAYER_WAIT = 10;
const OTHERS_WAIT = 300;
/** Things stay in the sheet while the other side loads, but not for longer than this (10 seconds); after that it leaves them be for five. */
const HOLD = 200, LET_BE = 100;
/** How far around where one should come out a portal is looked for (vanilla PortalForcer.findClosestPortalPosition). */
const LOOK = { nether: 16, overworld: 128 };
/** No portal leads further out than this. */
const FAR = 29_999_872;

/** A portal as it is saved. */
export type SavedPortal = [number, number, number, Axis, number, number];
/** Whatever else can go through a portal. */
type Thing = ItemEntity | XpOrb | Arrow | Thrown | FallingBlock | Cloud;
interface Body { x: number; y: number; z: number; yaw: number }
/** What a portal knows of whatever stands in it. */
export interface Way { e: { x: number; y: number; z: number; portalWait: number; gripped: number } }

const keyOf = (p: { x: number; y: number; z: number }) => `${p.x},${p.y},${p.z}`;

/**
 * The portals of one dimension: lighting them, putting them out when the
 * frame breaks, knowing where they are (also far from any player, so that
 * they can be linked), and carrying whoever stands in one to the other
 * side. A place in the Nether is an eighth as far out as the place in the
 * overworld it belongs to; the nearest portal around there is taken, and if
 * there is none, one is built.
 */
export class Portals {
  /** By their lowest corner. */
  private readonly known = new Map<string, Portal>();
  /** Fires that just started, and cells next to which a frame or a sheet is gone: looked at with the next tick, not amid the change. */
  private fires: [number, number, number][] = [];
  private torn: [number, number, number][] = [];
  /** Portals work here at all (vanilla: only in the overworld and the Nether). */
  private readonly works: boolean;

  constructor(private readonly s: GameServer, saved?: unknown) {
    const w = s.world, id = w.dimension.id;
    this.works = id === OVERWORLD.id || id === NETHER.id;
    if (!this.works) return;
    for (const v of Array.isArray(saved) ? saved as unknown[] : []) {
      if (!Array.isArray(v) || (v[3] !== 'x' && v[3] !== 'z') || ![v[0], v[1], v[2], v[4], v[5]].every(Number.isInteger) || v[4] < 1 || v[5] < 1 || v[4] > PORTAL_MAX || v[5] > PORTAL_MAX) continue;
      this.add({ x: v[0], y: v[1], z: v[2], axis: v[3], w: v[4], h: v[5] });
    }
    w.onBlockChanged((c) => {
      if (FIRE_AGE[c.id] >= 0 && FIRE_AGE[c.prev] < 0) this.fires.push([c.x, c.y, c.z]);
      if ((c.prev === OBSIDIAN && c.id !== OBSIDIAN) || (isPortal(c.prev) && !isPortal(c.id))) this.torn.push([c.x, c.y, c.z]);
    });
    // Should the list ever be behind the chunks (the page was closed while saving), it finds them again.
    w.onChunkAdded((c) => {
      if (!c.modified) return;
      for (let si = 0; si < c.sections.length; si++) {
        const cells = c.sections[si];
        if (!cells) continue;
        for (const axis of ['x', 'z'] as const) {
          const id = portalBlock(axis);
          for (let i = cells.indexOf(id); i >= 0; i = cells.indexOf(id, i + 1)) this.at(c.cx * 16 + (i & 15), sectionBottom(si) + (i >> 8), c.cz * 16 + ((i >> 4) & 15));
        }
      }
    });
  }

  /** There are some about: what waits for one is counted down. */
  get active(): boolean { return this.known.size > 0; }
  get list(): Iterable<Portal> { return this.known.values(); }
  save(): SavedPortal[] { return [...this.known.values()].map((p) => [p.x, p.y, p.z, p.axis, p.w, p.h]); }
  private add(p: Portal): Portal { const q = { x: p.x, y: p.y, z: p.z, axis: p.axis, w: p.w, h: p.h }; this.known.set(keyOf(q), q); return q; }

  /** The portal a cell belongs to, or null. */
  at(x: number, y: number, z: number): Portal | null {
    for (const p of this.known.values()) if (inPortal(p, x, y, z)) return p;
    const axis = portalAxis(this.s.world.getBlock(x, y, z)), o = axis && framedOpening(this.s.world, x, y, z, axis);
    return o ? this.add(o) : null;
  }

  // --- Lighting and going out ----------------------------------------------------------

  /** Light the frame around a cell, if there is one. */
  light(x: number, y: number, z: number): boolean {
    if (!this.works) return false;
    const p = unlitOpening(this.s.world, x, y, z);
    if (!p) return false;
    this.add(p);
    const id = portalBlock(p.axis);
    for (const [cx, cy, cz] of cellsOf(p)) this.s.world.setBlock(cx, cy, cz, id);
    return true;
  }

  /** A block of a frame or a sheet went: a sheet without a whole frame around it goes too (vanilla NetherPortalBlock.updateShape). */
  private tear(x: number, y: number, z: number): void {
    const w = this.s.world, todo: [number, number, number][] = [[x, y, z]];
    for (const [k, p] of this.known) if (inPortal(p, x, y, z)) this.known.delete(k);
    while (todo.length) {
      const [cx, cy, cz] = todo.pop()!;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nx = cx + dx, ny = cy + dy, nz = cz + dz, axis = portalAxis(w.getBlock(nx, ny, nz));
        if (!axis || (axis === 'x' ? dz : dx) !== 0) continue;
        const o = framedOpening(w, nx, ny, nz, axis);
        if (o && o.lit === o.w * o.h) continue;
        for (const [k, p] of this.known) if (inPortal(p, nx, ny, nz)) this.known.delete(k);
        w.setBlock(nx, ny, nz, 0);
        todo.push([nx, ny, nz]);
      }
    }
  }

  // --- Where they lead ------------------------------------------------------------------

  /** The place in another dimension that belongs to one here. */
  private beyond(to: GameServer, b: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const k = this.s.world.dimension.scale / to.world.dimension.scale, far = Math.max(0, Math.min(FAR, to.world.border - 17)), clamp = (v: number) => Math.max(-far, Math.min(far, v * k));
    return { x: clamp(b.x), y: b.y, z: clamp(b.z) };
  }

  /** The nearest portal whose blocks come within `r` of a place sideways; the lower one of two as near. */
  near(x: number, y: number, z: number): Portal | null {
    const r = this.s.world.dimension.id === NETHER.id ? LOOK.nether : LOOK.overworld, bx = Math.floor(x), bz = Math.floor(z);
    let best: Portal | null = null, bd = Infinity, by = 0;
    for (const p of this.known.values()) {
      const x1 = p.axis === 'x' ? p.x + p.w - 1 : p.x, z1 = p.axis === 'z' ? p.z + p.w - 1 : p.z;
      if (p.x > bx + r || x1 < bx - r || p.z > bz + r || z1 < bz - r) continue;
      const n = portalDistance(p, x, y, z);
      if (n.d < bd || (n.d === bd && n.y < by)) { best = p; bd = n.d; by = n.y; }
    }
    return best;
  }

  /** The portal one comes out of for a place here, built if there is none. The ground around has to be loaded. */
  private exit(at: { x: number; y: number; z: number }, axis: Axis): Portal {
    const w = this.s.world;
    for (let p = this.near(at.x, at.y, at.z); p; p = this.near(at.x, at.y, at.z)) {
      if (!w.isLoadedAt(p.x, p.z) || portalAxis(w.getBlock(p.x, p.y, p.z)) === p.axis) return p;
      this.known.delete(keyOf(p)); // it was only on the list
    }
    // Nothing that is loaded there: beside the portal that turned out not to be.
    return this.add(buildPortal(w, at.x, at.y, at.z, axis, w.dimension.hasCeiling ? 127 : MAX_Y - 1));
  }

  /** The other side of here, and what has to be loaded there to come out. */
  private way(b: { x: number; y: number; z: number }): { to: Realm; at: { x: number; y: number; z: number }; load: { x: number; z: number; r: number } } | null {
    const to = this.s.dimensions?.get(this.s.world.dimension.id === NETHER.id ? OVERWORLD.id : NETHER.id);
    if (!to || (to.server.world.dimension.id === NETHER.id && !this.s.gamerules.get('allow_entering_nether_using_portals'))) return null;
    const at = this.beyond(to.server, b), p = to.server.portals.near(at.x, at.y, at.z);
    return { to, at, load: p ? { x: p.x, z: p.z, r: 1 } : { x: at.x, z: at.z, r: 2 } };
  }

  // --- Going through ---------------------------------------------------------------------

  /** Once a tick for a player who is here: true when they have gone through. */
  tread(p: ServerPlayer): boolean {
    const g = p.portal;
    const t = this.known.size && p.riding === null && !p.sleeping ? touchedPortal(this.s.world, p, PLAYER_WIDTH, poseHeight(p.sneaking, p.prone)) : null;
    if (!t) {
      g.time = Math.max(0, g.time - 4);
      if (g.wait > 0) g.wait--;
      return false;
    }
    if (g.wait > 0) { g.wait = PLAYER_WAIT; return false; }
    if (++g.time < Math.max(1, this.s.gamerules.get(p.gameMode === 'creative' ? 'players_nether_portal_creative_delay' : 'players_nether_portal_default_delay'))) return false;
    g.time = 0;
    const from = this.at(t.x, t.y, t.z), way = this.way(p);
    if (!from || !way) return false;
    const body: Body = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
    return this.s.dimensions!.travel(p, {
      to: way.to.server.world.dimension.id, x: way.load.x, y: way.at.y, z: way.load.z, reach: way.load.r,
      arrive: (there) => {
        const to = there.portals.exit(this.beyond(there, body), from.axis), at = throughPortal(from, to, body, PLAYER_WIDTH, poseHeight(false));
        // Something stands right before it: come out in the middle of the sheet.
        if (!fitsPose(there.world, at, false)) { if (to.axis === 'x') at.z = to.z + 0.5; else at.x = to.x + 0.5; }
        return at;
      },
    });
  }

  /** Before anything moves: things in flight look out for portals only where there are some. */
  ready(): void { if (this.known.size && this.s.dimensions) this.s.entities.portals = true; }

  tick(): void {
    if (!this.works) return;
    if (this.fires.length) for (const c of this.fires.splice(0)) if (FIRE_AGE[this.s.world.getBlock(...c)] >= 0) this.light(...c);
    if (this.torn.length) for (const c of this.torn.splice(0)) this.tear(...c);
    const e = this.s.entities;
    if (!this.known.size || !this.s.dimensions) {
      // The last one is gone: what it held is free.
      if (e.portals) { e.portals = false; for (const t of [...e.all(), ...this.s.mobs.mobs.values()]) t.gripped = 0; }
      return;
    }
    for (const m of [...this.s.mobs.mobs.values()]) {
      if (m.vehicle || !m.alive || m.def.boss || m.wither) continue;
      if (this.waits(m, m.width, m.height)) this.carry(m, m.width, m.height, (at, there) => moveMob(this.s, m, at, there, OTHERS_WAIT));
    }
    for (const t of thingsOf(this.s)) {
      // (A block that falls is nearly a block wide; of a cloud it is the middle that counts.)
      const size = t.kind === 'fallingBlock' ? 0.98 : 0.25;
      if (!t.removed && this.waits(t, size, size)) this.carry(t, size, size, (at, there) => moveThing(this.s, t, at, there, OTHERS_WAIT));
    }
  }

  /** Is it in a portal that takes it now? */
  private waits(e: { x: number; y: number; z: number; portalWait: number; gripped: number }, width: number, height: number): boolean {
    const inside = this.s.world.isLoadedAt(e.x, e.z) && touchedPortal(this.s.world, e, width, height);
    if (!inside) { e.gripped = 0; if (e.portalWait > 0) e.portalWait--; else e.portalWait = 0; return false; }
    if (e.portalWait > 0) { e.portalWait = OTHERS_WAIT; return false; }
    if (e.portalWait < 0) { e.portalWait++; return false; }
    if (e.gripped >= HOLD) { e.gripped = 0; e.portalWait = -LET_BE; return false; }
    return true;
  }

  /** Take something through once the other side is loaded; until then it stays where it is, so nothing is lost on the way. */
  private carry(e: { x: number; y: number; z: number; yaw?: number; gripped: number }, width: number, height: number, move: (at: Body & { turned: boolean }, there: GameServer) => void): void {
    const t = touchedPortal(this.s.world, e, width, height)!, from = this.at(t.x, t.y, t.z), way = this.way(e);
    if (!from || !way) return;
    const { to, load } = way, there = to.server;
    this.s.dimensions!.linger(to, load.x, load.z, load.r);
    if (!to.chunks.around(load.x, load.z, load.r)) { e.gripped++; return; }
    e.gripped = 0;
    const out = there.portals.exit(way.at, from.axis);
    move({ ...throughPortal(from, out, { x: e.x, y: e.y, z: e.z, yaw: e.yaw ?? 0 }, width, height), turned: out.axis !== from.axis }, there);
  }
}

/** Everything loose in a dimension that can go through a portal. */
export function* thingsOf(s: GameServer): Generator<Thing> {
  const e = s.entities;
  for (const list of [e.items, e.orbs, e.arrows, e.thrown, e.falling, e.clouds]) yield* [...list.values()] as Thing[];
}

/** Something lies or flies on in another place, or another dimension: the same thing, under a new number. */
export function moveThing(s: GameServer, t: Thing, at: { x: number; y: number; z: number; turned: boolean; motion?: readonly [number, number, number] }, there: GameServer, wait: number): void {
  const saved = { ...t.save(), x: at.x, y: at.y, z: at.z };
  if ('vx' in saved && at.turned) [saved.vx, saved.vz] = [saved.vz, -saved.vx];
  if ('vx' in saved && at.motion) [saved.vx, saved.vy, saved.vz] = at.motion;
  s.entities.remove(t);
  const n = there.entities.load(saved) as Thing | null;
  if (!n) return;
  n.portalWait = wait;
  // Whose it is goes with it.
  if ((n.kind === 'arrow' && t.kind === 'arrow') || (n.kind === 'thrown' && t.kind === 'thrown')) n.owner = t.owner;
  if (n.kind === 'arrow' && t.kind === 'arrow') n.ownerName = t.ownerName;
}

/** A mob goes with whatever rides it, players included. */
export function moveMob(s: GameServer, m: Mob, at: { x: number; y: number; z: number; yaw: number }, there: GameServer, wait: number): void {
  const riders = m.riders.map((id) => s.players.get(id)).filter((p) => !!p);
  if (m.leash) s.mobs.unleash(m, true);
  for (const p of riders) s.leaveSeat(p);
  const saved: SavedMob = { ...m.save(), x: at.x, y: at.y, z: at.z, yaw: at.yaw };
  delete saved.riders;
  if (there !== s) {
    // Beds, work, hives and beaches are places in this dimension.
    if (saved.trader) { saved.trader.bed = null; saved.trader.work = null; }
    if (saved.bee) { delete saved.bee.hive; delete saved.bee.flower; }
    delete saved.home;
  }
  s.mobs.remove(m);
  const n = there.mobs.load(saved);
  if (n) n.portalWait = wait;
  if (n && riders.length) n.awaits = { riders: riders.map((p) => p.id), until: there.mobs.time + 1200 };
  for (const p of riders) {
    if (there === s) { s.teleport(p, at.x, at.y, at.z, at.yaw); p.unsettled = s.tickCount + 1200; if (n) p.remount = n.id; continue; }
    const go = s.dimensions!.travel(p, { to: there.world.dimension.id, x: at.x, y: at.y, z: at.z, reach: 1, arrive: () => ({ x: at.x, y: at.y, z: at.z, yaw: at.yaw }) });
    if (go && n) p.remount = n.id;
  }
}
