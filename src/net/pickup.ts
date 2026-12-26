import type { EntityState, ServerMessage } from '../game/protocol';
import type { ItemStack } from '../inventory/Inventory';
import { PLAYER_WIDTH, poseHeight } from '../player/physics';
import { ITEM_HALF, ITEM_SIZE } from '../server/entities';

/** Something that lies there and could be picked up. */
interface Lying { state: EntityState; /** Ticks until it may be, there and here alike; and since it last moved. */ wait: number; still: number }
/** Something picked up here that the server has yet to hand over. */
interface Taken { key: number; /** By the server's name, or the one it has here. */ id: number; stack: ItemStack; until: number; /** It lay with another of its kind and is one with it now. */ merged: boolean; state: EntityState | null }

export interface PickupHost {
  me(): { x: number; y: number; z: number; sneaking: boolean; prone?: boolean };
  others(): Iterable<{ x: number; y: number; z: number }>;
  /** What the player threw or dug out themselves and is ripe, by the name it has here (and the server's). */
  ripe(): Iterable<{ id: number; real: number | null; stack: ItemStack; at: [number, number, number] }>;
  /** One's own thing was picked up: it is gone from view; or it was not after all. */
  took(id: number): EntityState | null;
  free(real: number): void;
  /** Would all of it fit? Then it goes into the bag, under this key. */
  put(stack: ItemStack, key: number): boolean;
  /** It is in the bag by the server's own word, from the next one on; or it never was. */
  landed(key: number): void;
  back(key: number): void;
  receive(m: ServerMessage): void;
  player(): string;
  /** Ticks to the server and back. */
  way(): number;
  mayNot(): boolean;
}

/** A little nearer than the server asks for; more while it is not known just where the thing lies there. */
const NEARER = 0.02, UNSURE = 0.1;
/** Where another player is this near, the server says who gets it. */
const CONTESTED = 3;
/** Ticks beyond the way there and back until something picked up here has clearly not been picked up there. */
const PATIENCE = 20;

/**
 * Picking things up without waiting for the server: whatever the player
 * touches flies to them and is in the bag at once. The server sees them walk
 * over it a moment later and says the same; if somebody was quicker, or it
 * was not there any more, it leaves the bag again.
 */
export class Pickups {
  private lying = new Map<number, Lying>();
  private taken = new Map<number, Taken>();
  private keys = 0;
  private tickNo = 0;

  constructor(private host: PickupHost) {}

  /** An item came into view, or its stack changed; false: it is on its way to the player and is not to be shown. */
  seen(s: EntityState): boolean {
    if (s.kind !== 'item') return true;
    const t = this.taken.get(s.id);
    if (t) { t.state = s; return false; }
    const l = this.lying.get(s.id);
    this.lying.set(s.id, { state: s, wait: s.wait ? Math.max(0, s.wait - this.host.way()) + 1 : l?.wait ?? 0, still: 0 });
    return true;
  }

  moves(data: number[]): void {
    for (let i = 0; i + 3 < data.length; i += 4) {
      const l = this.lying.get(data[i]), s = l?.state ?? this.taken.get(data[i])?.state;
      if (!s) continue;
      if (l && Math.abs(s.x - data[i + 1]) + Math.abs(s.y - data[i + 2]) + Math.abs(s.z - data[i + 3]) > 1e-3) l.still = 0;
      s.x = data[i + 1]; s.y = data[i + 2]; s.z = data[i + 3];
    }
  }

  /** The server says that somebody picked it up; true: that is known here. `name`: what it is called here. */
  picked(m: Extract<ServerMessage, { t: 'itemPickup' }>, name: number): boolean {
    const t = this.taken.get(m.id) ?? this.taken.get(name), l = this.lying.get(m.id);
    if (m.mobId !== undefined || m.playerId !== this.host.player()) {
      if (!t) return false;
      this.taken.delete(t.id);
      this.host.back(t.key);
      return true;
    }
    let left = m.count;
    const item = (t?.stack ?? l?.state.stack)?.item;
    if (t) { this.done(t); left -= t.stack.count; }
    // With it came those that had become one with it.
    if (item) for (const o of [...this.taken.values()]) if (left >= o.stack.count && o.merged && o.stack.item === item) { this.done(o); left -= o.stack.count; }
    return !!t;
  }
  private done(t: Taken): void { this.taken.delete(t.id); this.host.landed(t.key); }

  /** No longer there: the ids still to be told of. */
  gone(id: number): void {
    this.lying.delete(id);
    const t = this.taken.get(id);
    if (t) { t.merged = true; t.state = null; }
  }

  /** Something of one's own has a name with the server now. */
  named(here: number, s: EntityState): void {
    const t = this.taken.get(here);
    if (!t) return;
    this.taken.delete(here);
    t.id = s.id;
    t.state = s;
    this.taken.set(s.id, t);
  }

  /** Once a tick. */
  tick(): void {
    this.tickNo++;
    for (const t of [...this.taken.values()]) {
      if (this.tickNo < t.until) continue;
      // It lies there still, or never did.
      this.taken.delete(t.id);
      this.host.back(t.key);
      this.host.free(t.id);
      if (t.state) { this.lying.set(t.id, { state: t.state, wait: 10, still: 0 }); this.host.receive({ t: 'entityAdd', entity: t.state }); }
    }
    for (const l of this.lying.values()) { if (l.wait > 0) l.wait--; l.still++; }
    if (this.host.mayNot()) return;
    const p = this.host.me(), h = PLAYER_WIDTH / 2 + 1 + ITEM_HALF, top = p.y + poseHeight(p.sneaking, p.prone) + 0.5;
    const near = (x: number, y: number, z: number, less = NEARER) => Math.abs(x - p.x) <= h - less && Math.abs(z - p.z) <= h - less && y <= top - less && y + ITEM_SIZE >= p.y - 0.5 + less
      && ![...this.host.others()].some((o) => Math.abs(o.x - x) < CONTESTED && Math.abs(o.z - z) < CONTESTED && Math.abs(o.y - y) < CONTESTED);
    for (const { id, real, stack, at } of [...this.host.ripe()]) {
      if (!near(...at, real === null ? UNSURE : NEARER) || !this.take(real ?? id, stack, null)) continue;
      const t = this.taken.get(real ?? id)!;
      this.fly(id, stack.count);
      t.state = this.host.took(id);
    }
    for (const [id, l] of this.lying) {
      const s = l.state;
      if (l.wait > 0 || l.still < 3 || !near(s.x, s.y, s.z) || !this.take(id, s.stack, s)) continue;
      this.lying.delete(id);
      this.fly(id, s.stack.count);
    }
  }
  private take(id: number, stack: ItemStack, state: EntityState | null): boolean {
    const key = ++this.keys;
    if (!this.host.put(stack, key)) return false;
    this.taken.set(id, { key, id, stack: { ...stack }, until: this.tickNo + this.host.way() + PATIENCE, merged: false, state });
    return true;
  }
  private fly(id: number, count: number): void { this.host.receive({ t: 'itemPickup', id, playerId: this.host.player(), count }); }

  clear(): void { this.lying.clear(); for (const t of this.taken.values()) this.host.back(t.key); this.taken.clear(); }
}
