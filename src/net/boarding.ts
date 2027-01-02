import type { ClientMessage, MobExtra, ServerMessage } from '../game/protocol';
import { LED_BY, MOBS, type MobType } from '../mobs/defs';
import { besideMount } from '../server/dismount';
import { Mob } from '../server/mobs/Mob';
import type { World } from '../world/World';

/** A mob as it is shown. */
export interface ShownMob { x: number; y: number; z: number; yaw: number; type: MobType; baby: boolean; extra: MobExtra | null }
interface Spot { x: number; y: number; z: number }
type Seat = { id: number; seat: number } | null;

export interface BoardingHost {
  world(): World;
  mob(id: number): ShownMob | null;
  /** How many mobs sit in it. */
  crew(id: number): number;
  /** Where the player is, what they hold, and whether they could sit down at all now. */
  player(): Spot & { sneaking: boolean };
  held(): string | null;
  able(): boolean;
  /** The last of the counted messages the server has dealt with. */
  acked(): number;
  /** Milliseconds to the server and back. */
  ping(): number;
  /** Tell the game, and take what it means for the link into account. */
  show(m: Extract<ServerMessage, { t: 'mount' | 'teleport' }>): void;
}

/** Vanilla's reach for this, a little short of the server's own. */
const REACH2 = 5.9 ** 2;
/** So long (ticks) the server may take over an answer, once it has dealt with the click. */
const PATIENCE = 10;
/** These are used on it first. */
const NOT_RIDING = /name_tag|lead|shears|brush|bucket|saddle|chest|_armor|_carpet|_harness|_spawn_egg|_on_a_stick/;

/**
 * Getting on and off, seen at once. Which seat it is and where one stands
 * afterwards follows from what both sides know; the server's own word of it
 * is then nothing new. Where it will not have it, everything is as it was.
 */
export class Boarding {
  /** Where one sits by the server's word, and the number of its last teleport. */
  private truth: Seat = null;
  private tp = 0;
  /** What was done here and the server has yet to say. */
  private steps: ({ on: { id: number; seat: number }; n: number; due: number; from: Spot } | { on: null; until: number; to: Spot; tp: number })[] = [];
  private seat: Seat = null;

  constructor(private host: BoardingHost) {}

  /** A click on a mob: do they sit on it now? */
  click(id: number, n: number): boolean {
    const h = this.host, m = this.seat ? null : h.mob(id), me = h.player();
    if (!m || !h.able() || (m.x - me.x) ** 2 + (m.y - me.y) ** 2 + (m.z - me.z) ** 2 > REACH2) return false;
    const { type, extra } = m, seats = MOBS[type].mount?.seats ?? 0, riders = extra?.riders ?? [], held = h.held();
    if (!seats || m.baby || riders.length + (MOBS[type].craft?.rows ? h.crew(id) : 0) >= seats || me.sneaking) return false;
    if (held && (NOT_RIDING.test(held) || MOBS[type].food.includes(held))) return false;
    if (!MOBS[type].craft && type !== 'minecart') {
      // One's own saddle is a seat; an empty hand gets on any that will have it.
      if (LED_BY[type] ? !extra?.saddle || riders.length > 0 : type === 'happy_ghast' ? !extra?.body || !!held : !extra?.saddle && !!held) return false;
      // (A nautilus lets nobody on that it does not know: what wears a saddle does.)
      if ((type === 'skeleton_horse' || MOBS[type].family === 'nautilus') && !extra?.saddle) return false;
    }
    const seat = { id, seat: riders.length };
    this.steps.push({ on: seat, n, due: 0, from: { x: me.x, y: me.y, z: me.z } });
    this.seat = seat;
    h.show({ t: 'mount', ...seat, yaw: m.yaw, pitch: 0 });
    return true;
  }

  /** The sneak key in the saddle: they stand beside it. The server is told where. */
  off(m: Extract<ClientMessage, { t: 'ride' }>): typeof m {
    const h = this.host, on = this.seat, s = on && h.mob(on.id);
    if (!on || !s || !h.able()) return m;
    const b = new Mob(on.id, s.type, s.x, s.y, s.z);
    b.yaw = b.headYaw = s.yaw;
    const to = besideMount(h.world(), b), tp = Math.max(this.tp, ...this.steps.map((e) => (e.on ? 0 : e.tp))) + 1;
    this.steps.push({ on: null, until: performance.now() + h.ping() + 1000, to, tp });
    this.seat = null;
    h.show({ t: 'mount', id: null });
    h.show({ t: 'teleport', ...to, tp });
    return { ...m, at: to };
  }

  /** The server's word of where they sit; true: that is known. */
  mount(m: Extract<ServerMessage, { t: 'mount' }>): boolean {
    this.truth = m.id === null ? null : { id: m.id, seat: m.seat ?? 0 };
    const next = this.steps[0];
    if (next?.on && m.id === next.on.id) {
      this.steps.shift();
      if (next.on.seat === (m.seat ?? 0)) return true;
      if (this.steps.length) return true; // (off it again already)
      this.seat = this.truth;
      this.host.show({ t: 'mount', id: m.id, seat: m.seat });
      return true;
    }
    if (next && !next.on && m.id === null) return true;
    this.steps.length = 0;
    this.seat = this.truth;
    return false;
  }

  /** The server puts them somewhere; true: they are there. */
  teleport(m: Extract<ServerMessage, { t: 'teleport' }>): boolean {
    this.tp = m.tp;
    const next = this.steps[0];
    if (!next) return false;
    if (next.on) { next.from = { x: m.x, y: m.y, z: m.z }; return false; }
    if (m.tp === next.tp && Math.hypot(m.x - next.to.x, m.y - next.to.y, m.z - next.to.z) < 0.01) { this.steps.shift(); return true; }
    // Somewhere else: then that, and whatever was done since is void.
    this.steps.length = 0;
    if (this.seat) { this.seat = null; this.host.show({ t: 'mount', id: null }); }
    return false;
  }

  /** Once a tick: what the server keeps silent about did not happen. */
  tick(): void {
    const next = this.steps[0], h = this.host;
    if (!next || (next.on ? h.acked() < next.n || ++next.due <= PATIENCE : performance.now() < next.until)) return;
    const { x, y, z } = next.on ? next.from : h.player();
    this.steps.length = 0;
    this.seat = this.truth;
    h.show(this.truth ? { t: 'mount', ...this.truth } : { t: 'mount', id: null });
    if (!this.truth) h.show({ t: 'teleport', x, y, z, tp: this.tp });
  }

  clear(): void { this.steps.length = 0; this.seat = this.truth = null; }
}
