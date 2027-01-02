import { BEDROCK, COLLISION, END_GATEWAY, END_PORTAL, IS_SOLID } from '../world/blocks';
import type { Chunk } from '../world/Chunk';
import { sectionBottom } from '../world/constants';
import { END } from '../world/dimensions';
import { ARRIVAL, arrivalCells } from '../world/gen/end/places';
import { PLAYER_WIDTH, poseHeight } from '../player/physics';
import type { Realm } from './Dimensions';
import type { GameServer, ServerPlayer } from './GameServer';
import { moveMob, moveThing, thingsOf, type Way } from './portals';

/** The black sheet of an end portal lies in the middle of its block. */
const SHEET = { low: 6 / 16, high: 12 / 16 };
/** Things that came through a gateway are left alone by it for this long (vanilla: 40 ticks). */
const REST = 40, HOLD = 200, LET_BE = 100;
/** Someone whose client is still loading the new place is safe for this long at most. */
const SETTLE = 60 * 20;
/** So long at most nothing harms someone who reads the credits: ten minutes. */
const READING = 12000;

type Body = { x: number; y: number; z: number };
interface Hole { x: number; y: number; z: number; gate: boolean }
const keyOf = (cx: number, cz: number): number => (cx + 0x200000) * 0x400000 + (cz + 0x200000);

/**
 * End portals and end gateways, in whatever dimension they are: whoever
 * touches one is gone at once. A portal leads to the slab in the End, and
 * from the End back to where one wakes; a gateway to another place in the
 * same dimension (vanilla EndPortalBlock, EndGatewayBlock).
 */
export class EndGates {
  /** The holes of the chunks that have some, by chunk. */
  private readonly holes = new Map<number, Hole[]>();
  /** Players in a gateway whose other side is not loaded yet. */
  private readonly waiting = new Map<string, { to: Body; hole: Hole; since: number }>();

  constructor(private readonly s: GameServer) {
    const w = s.world, all = w.dimension.id === END.id;
    w.onChunkAdded((c) => { if (all || c.modified) this.scan(c); });
    w.onChunkRemoved((c) => { this.holes.delete(keyOf(c.cx, c.cz)); });
    w.onBlockChanged((c) => {
      const was = c.prev === END_PORTAL || c.prev === END_GATEWAY, is = c.id === END_PORTAL || c.id === END_GATEWAY;
      if (!was && !is) return;
      const k = keyOf(c.x >> 4, c.z >> 4), list = (this.holes.get(k) ?? []).filter((h) => h.x !== c.x || h.y !== c.y || h.z !== c.z);
      if (is) list.push({ x: c.x, y: c.y, z: c.z, gate: c.id === END_GATEWAY });
      if (list.length) this.holes.set(k, list); else this.holes.delete(k);
    });
  }
  private scan(c: Chunk): void {
    const list: Hole[] = [];
    c.sections.forEach((cells, si) => {
      if (cells) for (const id of [END_PORTAL, END_GATEWAY]) for (let i = cells.indexOf(id); i >= 0; i = cells.indexOf(id, i + 1)) list.push({ x: c.cx * 16 + (i & 15), y: sectionBottom(si) + (i >> 8), z: c.cz * 16 + ((i >> 4) & 15), gate: id === END_GATEWAY });
    });
    if (list.length) this.holes.set(keyOf(c.cx, c.cz), list);
  }

  /** The hole a body touches. */
  touched(b: Body, width: number, height: number): Hole | null {
    if (!this.holes.size) return null;
    const h = width / 2 - 1e-7, x0 = b.x - h, x1 = b.x + h, z0 = b.z - h, z1 = b.z + h;
    for (let cx = Math.floor(x0) >> 4; cx <= Math.floor(x1) >> 4; cx++) for (let cz = Math.floor(z0) >> 4; cz <= Math.floor(z1) >> 4; cz++) for (const o of this.holes.get(keyOf(cx, cz)) ?? []) {
      if (x1 > o.x && x0 < o.x + 1 && z1 > o.z && z0 < o.z + 1 && b.y + height > o.y + (o.gate ? 0 : SHEET.low) && b.y < o.y + (o.gate ? 1 : SHEET.high)) return o;
    }
    return null;
  }
  /** How far along a step a small thing first meets a hole, 0 to 1, or Infinity. */
  meets(x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
    if (!this.holes.size) return Infinity;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.2));
    for (let i = 0; i <= n; i++) if (this.touched({ x: x + dx * i / n, y: y + dy * i / n, z: z + dz * i / n }, 0.25, 0.25)) return i / n;
    return Infinity;
  }

  // --- Players ------------------------------------------------------------------------------

  /** Once a tick for a player who is here: true when they are gone to another dimension. */
  tread(p: ServerPlayer): boolean {
    const from = p.stepped ?? p;
    p.stepped = { x: p.x, y: p.y, z: p.z };
    if (!this.holes.size || p.riding !== null || p.sleeping) { this.waiting.delete(p.id); return false; }
    // Whoever flies fast may be through it between two ticks.
    const height = poseHeight(p.sneaking, p.prone), far = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z), n = far > 0.4 && far < 8 ? Math.ceil(far / 0.4) : 1;
    let hole: Hole | null = null;
    for (let i = 1; i <= n && !hole; i++) hole = this.touched({ x: from.x + (p.x - from.x) * i / n, y: from.y + (p.y - from.y) * i / n, z: from.z + (p.z - from.z) * i / n }, PLAYER_WIDTH, height);
    if (p.gateRest > 0) { p.gateRest--; if (hole?.gate) return false; }
    const w = this.waiting.get(p.id);
    if (w && (hole?.gate || Math.hypot(p.x - w.hole.x - 0.5, p.y - w.hole.y - 0.5, p.z - w.hole.z - 0.5) < 6)) { this.pass(p, w); return false; }
    if (!hole) { this.waiting.delete(p.id); return false; }
    if (hole.gate) {
      const to = this.s.end?.beyond(hole);
      if (to) { const go = { to, hole, since: this.s.tickCount }; this.waiting.set(p.id, go); this.pass(p, go); }
      return false;
    }
    return this.cross(p);
  }

  /** Through an end portal. */
  private cross(p: ServerPlayer): boolean {
    const dims = this.s.dimensions;
    if (!dims) return false;
    if (this.s.world.dimension.id === END.id) {
      // vanilla ServerPlayer.showEndCredits: the first time there is something to read on the way.
      if (!p.sawCredits && !p.helper) { p.sawCredits = true; p.reading = READING; p.send({ t: 'credits' }); }
      return this.s.goHome(p);
    }
    return dims.travel(p, { to: END.id, x: ARRIVAL.x + 0.5, y: ARRIVAL.y, z: ARRIVAL.z + 0.5, reach: 1, arrive: (there) => { layArrival(there); return { x: ARRIVAL.x + 0.5, y: ARRIVAL.y, z: ARRIVAL.z + 0.5, yaw: Math.PI / 2 }; } });
  }

  /** Through a gateway, once the ground on the other side is there. */
  private pass(p: ServerPlayer, go: { to: Body; hole: Hole; since: number }): void {
    const { s } = this, dims = s.dimensions, realm = dims?.get(s.world.dimension.id);
    if (!dims || !realm) return;
    dims.linger(realm, go.to.x, go.to.z, 1);
    if (!realm.chunks.around(go.to.x, go.to.z, 1)) { if (s.tickCount - go.since > SETTLE) this.waiting.delete(p.id); return; }
    this.waiting.delete(p.id);
    const at = s.end!.landing(go.hole, go.to);
    s.sound('entity.player.teleport', p.x, p.y, p.z);
    this.flash(go.hole);
    p.gateRest = REST;
    s.teleport(p, at.x, at.y, at.z, undefined, undefined, true);
    p.stepped = { ...at };
    p.unsettled = s.tickCount + SETTLE;
    s.fx('gateway', at.x, at.y, at.z);
  }
  /** Its beam shows for a moment, here and on the other side. */
  private flash(h: Hole): void { this.s.fx('gateway', h.x + 0.5, h.y + 0.5, h.z + 0.5); }
  /** Someone left: nothing waits for them any more. */
  forget(id: string): void { this.waiting.delete(id); }

  // --- Everything else ---------------------------------------------------------------------

  tick(): void {
    const { s } = this;
    if (!this.holes.size || !s.dimensions) return;
    for (const m of [...s.mobs.mobs.values()]) {
      if (m.vehicle || !m.alive || m.def.boss || m.wither || !this.waits(m, m.width, m.height)) continue;
      this.carry(m, m.width, m.height, (at, there, wait) => moveMob(s, m, at, there, wait));
    }
    for (const t of thingsOf(s)) {
      const size = t.kind === 'fallingBlock' ? 0.98 : 0.25;
      if (!t.removed && this.waits(t, size, size)) this.carry(t, size, size, (at, there, wait) => {
        // A pearl that goes through a gateway comes down on the other side, and whoever threw it is there (vanilla calculateExitMovement).
        const pearl = t.kind === 'thrown' && t.item === 'blockbound:ender_pearl' && wait === REST;
        moveThing(s, t, { ...at, turned: false, ...(pearl ? { motion: [0, -1, 0] as const } : {}) }, there, wait);
      });
    }
  }

  private waits(e: Way['e'], width: number, height: number): boolean {
    if (!this.s.world.isLoadedAt(e.x, e.z)) return false;
    const hole = this.touched(e, width, height);
    // (Where there are Nether portals too, those count the waiting down.)
    if (!hole) { if (!this.s.portals.active) { e.gripped = 0; if (e.portalWait > 0) e.portalWait--; else e.portalWait = 0; } return false; }
    if (e.portalWait > 0) { if (!hole.gate) e.portalWait = Math.max(e.portalWait, REST); else e.portalWait--; return false; }
    if (e.portalWait < 0) { e.portalWait++; return false; }
    if (e.gripped >= HOLD) { e.gripped = 0; e.portalWait = -LET_BE; return false; }
    return true;
  }

  private carry(e: Way['e'] & { yaw?: number }, width: number, height: number, move: (at: Body & { yaw: number }, there: GameServer, wait: number) => void): void {
    const { s } = this, dims = s.dimensions!, hole = this.touched(e, width, height)!, inEnd = s.world.dimension.id === END.id;
    let to: Realm | undefined, near: Body | null | undefined;
    if (hole.gate) { to = dims.get(s.world.dimension.id); near = s.end?.beyond(hole); }
    else if (inEnd) { to = dims.main; near = dims.main.server.spawn; }
    else { to = dims.get(END.id); near = { x: ARRIVAL.x + 0.5, y: ARRIVAL.y, z: ARRIVAL.z + 0.5 }; }
    if (!to || !near) return;
    dims.linger(to, near.x, near.z, 1);
    if (!to.chunks.around(near.x, near.z, 1)) { e.gripped++; return; }
    e.gripped = 0;
    const there = to.server;
    if (hole.gate) { const at = s.end!.landing(hole, near); this.flash(hole); s.fx('gateway', at.x, at.y, at.z); move({ ...at, yaw: e.yaw ?? 0 }, there, REST); return; }
    if (inEnd) { const at = there.spawnSpot(); move({ ...at, yaw: e.yaw ?? 0 }, there, REST); return; }
    layArrival(there);
    move({ ...near, yaw: Math.PI / 2 }, there, REST);
  }
}

/** The slab everyone comes out on, whole again; what stands in its way is dropped. */
export function layArrival(s: GameServer): void {
  for (const [x, y, z, id] of arrivalCells()) if (s.world.getBlock(x, y, z) !== id) { s.wreck(x, y, z); s.world.setBlock(x, y, z, id); }
}

/** The highest place to stand around a spot (vanilla TheEndGatewayBlockEntity.findTallestBlock); the spot itself when there is nothing. */
export function tallest(s: GameServer, x: number, y: number, z: number, r: number, bedrock: boolean): Body {
  let best: Body | null = null;
  const w = s.world;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (!dx && !dz && !bedrock) continue;
    for (let by = w.maxY - 1; by > (best?.y ?? w.minY); by--) {
      const id = w.getBlock(x + dx, by, z + dz);
      if (Number.isNaN(COLLISION[id * 6]) || COLLISION[id * 6 + 4] !== 1 || !IS_SOLID[id] || (!bedrock && id === BEDROCK)) continue;
      best = { x: x + dx, y: by, z: z + dz };
      break;
    }
  }
  return best ?? { x, y, z };
}
