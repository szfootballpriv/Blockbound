import type { ClientMessage, EntityState, MobState, ServerMessage } from '../game/protocol';
import type { GameServer } from '../server/GameServer';
import type { ItemStack } from '../inventory/Inventory';
import { PICKUP_DELAY_DROP, PICKUP_DELAY_THROWN, type ItemEntity, type FallingBlock } from '../server/entities';
import { tickArrow, type Arrow } from '../server/arrows';
import { tickThrown, type Thrown } from '../server/thrown';
import type { Bobber } from '../server/fishing';
import { carryInBubbles } from '../world/bubbles';

type Body = ItemEntity | FallingBlock | Arrow | Thrown | Bobber;
interface Ghost {
  id: number;
  /** The counted message it came of. */
  n: number;
  /** What it is, for finding the server's among all that comes: a boat or cart has no `e`. */
  what: string;
  e: Body | null;
  /** The server's id of it, once that is known. */
  real: number | null;
  /** The server's own words about it, its last place among them. */
  said: EntityState | null;
  /** How far it is shown from where it is reckoned to be: falls to nothing. */
  off: [number, number, number];
  age: number;
  /** Ticks since the server's word of it arrived, and since its news last changed. */
  known: number; still: number;
  /** Ticks since the server had dealt with the message and still not said a word of it. */
  due: number;
  /** It goes where the server says from now on. */
  follows: boolean;
  /** Here it is over already: ticks since. */
  over: number;
  /** A pearl flies as much slower as it takes for the server's word that one is there. */
  pace: number; part: number; from: [number, number, number];
  shown: [number, number, number];
  /** It fell out of a block. */
  loot: boolean;
  /** What was asked of it before the server's id was known. */
  asks: ClientMessage[];
}

export interface GhostHost {
  receive(m: ServerMessage): void;
  /** Ticks to the server and back. */
  way(): number;
  /** The last of the counted messages the server has dealt with. */
  acked(): number;
  /** The server's id of what is `here` is known now. */
  named(here: number, s: EntityState): void;
  /** Send this after all. */
  send(m: ClientMessage): void;
}

/** So long (ticks) the server may take over telling of something, once it has dealt with what it came of. */
const PATIENCE = 20;
const FADE = 0.7;
const PEARL = 'blockbound:ender_pearl';
const whatOf = (s: EntityState): string => `${s.kind} ${s.stack.item}`;

/**
 * What the player threw, shot or dropped, on its way before the server has
 * heard of it. It flies and falls by the server's own rules; when the
 * server's word of it comes, with the little chance there is in every throw,
 * it bends its way to that one. For the game it is one and the same thing
 * from the hand to the end: the server's name for it is put in its place.
 */
export class Ghosts {
  private all = new Map<number, Ghost>();
  private byReal = new Map<number, Ghost>();
  constructor(private server: GameServer, private host: GhostHost) {}

  /** So many things that should have fallen out of blocks did not, one after the other. */
  duds = 0;

  /** What was heard of it is not to be heard again. */
  quiet = false;

  get size(): number { return this.all.size; }
  has(id: number): boolean { return this.all.has(id); }

  /** Everything the shadow of the server brought into its world since it gave out the id `from`. */
  born(from: number, n: number, loot = false): void {
    const { entities: es, mobs } = this.server;
    if (es.ids.next === from) return;
    for (const e of [...es.all()]) {
      if (e.id < from || this.all.has(e.id)) continue;
      if (e.kind === 'xp' || e.kind === 'cloud' || (e.kind === 'thrown' && e.rocket)) { es.remove(e); continue; }
      const s = e.state(), g = this.add(e.id, n, whatOf(s), e);
      g.shown = [e.x, e.y, e.z];
      g.loot = loot;
      if (e.kind === 'thrown' && e.item === PEARL) { const f = this.flight(e); g.pace = f / (f + this.host.way()); }
      this.host.receive({ t: 'entityAdd', entity: s });
    }
    for (const m of [...mobs.mobs.values()]) {
      if (m.id < from) continue;
      this.add(m.id, n, `mob ${m.type}`, null);
      this.host.receive({ t: 'mobAdd', mob: m.state() });
      mobs.mobs.delete(m.id);
    }
    es.removedThisTick.length = 0;
  }

  private add(id: number, n: number, what: string, e: Body | null): Ghost {
    const g: Ghost = { id, n, what, e, real: null, said: null, off: [0, 0, 0], age: 0, known: 0, still: 0, due: 0, follows: false, over: 0, pace: 1, part: 0, from: [0, 0, 0], shown: [0, 0, 0], loot: false, asks: [] };
    if (e) g.from = [e.x, e.y, e.z];
    this.all.set(id, g);
    return g;
  }

  /** How many ticks it flies. */
  private flight(t: Thrown): number {
    const c = Object.assign(Object.create(Object.getPrototypeOf(t)) as Thrown, t), nobody = { targets: () => [], hitEntity: () => undefined, broke: () => undefined };
    let n = 0;
    while (!c.removed && n < 200) { tickThrown(c, this.server.world, nobody); n++; }
    return n;
  }

  // --- The server's word --------------------------------------------------------------

  /** Something new, of the player's own message `n`: is it one that is shown already? */
  meet(s: EntityState, n: number | undefined): boolean {
    if (n === undefined) return false;
    const what = whatOf(s), g = [...this.all.values()].find((o) => o.n === n && o.real === null && o.what === what);
    if (!g) return false;
    this.byReal.set(g.real = s.id, g);
    g.said = s;
    if (g.loot) this.duds = 0;
    this.host.named(g.id, s);
    if (g.over) return true;
    const e = g.e!;
    if (e.kind === 'fallingBlock') { this.follow(g); return true; }
    // From where the server has it begin, as far as it has come here.
    const was: [number, number, number] = [...g.shown], steps = e.kind === 'bobber' ? g.age : e.age;
    Object.assign(e, { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz });
    // (It has struck something here already, or gone into the water: that was heard.)
    this.quiet = (e.kind === 'arrow' && e.inGround) || (e.kind === 'bobber' && e.mode !== 'flying');
    if (e.kind === 'arrow') { e.yaw = s.yaw ?? e.yaw; e.pitch = s.pitch ?? e.pitch; e.inGround = !!s.inGround; }
    if (e.kind === 'item') { e.onGround = false; if (e.stack.count !== s.stack.count) { e.stack = { ...s.stack }; this.host.receive({ t: 'entityAdd', entity: { ...s, id: g.id } }); } }
    if (e.kind === 'bobber') { e.mode = 'flying'; e.onGround = false; }
    if (e.kind !== 'bobber') e.age = 1;
    for (let i = 1; i < steps && this.lives(e); i++) this.step(e);
    if (this.quiet) e.stackChanged = false;
    this.quiet = false;
    if (e.kind === 'thrown' && e.item === PEARL && this.lives(e)) { const f = this.flight(e); g.pace = Math.min(1, f / Math.max(1, f + this.host.way() - g.age * (1 - g.pace) - 1)); }
    g.off = [was[0] - e.x, was[1] - e.y, was[2] - e.z];
    g.from = [e.x, e.y, e.z];
    g.part = 0;
    if (Math.hypot(...g.off) > 6) g.off = [0, 0, 0];
    return true;
  }

  /** The same for a boat or a cart: it lies still, and gives its place to the real one. */
  meetMob(m: MobState, n: number | undefined): void {
    if (n === undefined) return;
    const g = [...this.all.values()].find((o) => o.n === n && o.what === `mob ${m.mob}`);
    if (!g) return;
    this.all.delete(g.id);
    this.host.receive({ t: 'entityRemove', ids: [g.id] });
    for (const a of g.asks) this.host.send({ ...a, id: m.id } as ClientMessage);
  }

  /** What becomes of a message that names something: it is held back while the server knows nothing by that name. */
  ask(m: ClientMessage & { id: number }): boolean {
    const g = this.all.get(m.id);
    if (!g) return false;
    if (g.asks.length < 2) g.asks.push(m);
    return true;
  }

  /** Told once more of something shown under another name (its stack changed, it stuck in a wall): true when that has been dealt with. */
  again(s: EntityState): boolean {
    const g = this.byReal.get(s.id);
    if (!g) return false;
    g.said = s;
    if (g.over) return true;
    const e = g.e;
    if (s.kind === 'arrow' && !g.follows && e?.kind === 'arrow') {
      // (A trident that comes back to its owner, or that was sent back.)
      if (e.trident && !s.inGround) { this.follow(g); this.tell(g, s); return true; }
      // It has struck there. Here it did so long ago; if not, it does now.
      if (s.inGround && !e.inGround) { Object.assign(e, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, yaw: s.yaw, pitch: s.pitch, inGround: true }); this.follow(g); this.tell(g, s); }
      return true;
    }
    if (e?.kind === 'item') e.stack = { ...s.stack };
    this.tell(g, s);
    return true;
  }
  private tell(g: Ghost, s: EntityState): void { this.host.receive({ t: 'entityAdd', entity: { ...s, id: g.id, x: g.shown[0], y: g.shown[1], z: g.shown[2] } }); }

  /** These are gone, says the server: by the names they have here, those that were still to be seen. */
  gone(ids: number[]): number[] {
    if (!this.byReal.size) return ids;
    const out: number[] = [];
    for (const id of ids) {
      const g = this.byReal.get(id);
      if (!g) { out.push(id); continue; }
      if (!g.over) out.push(g.id);
      this.forget(g);
    }
    return out;
  }
  /** What the server calls `id` is called this here. */
  name(id: number): number { return this.byReal.get(id)?.id ?? id; }

  /** The places of everything, as the server has them: what is shown by its own reckoning is taken out, the rest gets its name of here. */
  moves(data: number[]): number[] {
    if (!this.byReal.size) return data;
    const out: number[] = [];
    for (let i = 0; i + 3 < data.length; i += 4) {
      const g = this.byReal.get(data[i]), at: [number, number, number] = [data[i + 1], data[i + 2], data[i + 3]];
      if (!g) { out.push(data[i], ...at); continue; }
      const s = g.said!;
      s.x = at[0]; s.y = at[1]; s.z = at[2];
      g.still = 0;
    }
    return out;
  }

  // --- Its own way -------------------------------------------------------------------

  private lives(e: Body): boolean {
    const es = this.server.entities;
    return (e.kind === 'item' ? es.items : e.kind === 'arrow' ? es.arrows : e.kind === 'thrown' ? es.thrown : e.kind === 'bobber' ? es.bobbers : es.falling).has(e.id);
  }

  private step(e: Body): void {
    const s = this.server, es = s.entities, w = s.world;
    if (!w.isLoadedAt(e.x, e.z)) return;
    switch (e.kind) {
      case 'item': es.tickItem(e); break;
      case 'fallingBlock': es.tickFalling(e); break;
      case 'bobber': s.fishing.move(e); break;
      case 'arrow':
        tickArrow(e, w, es.arrowHost!);
        if (!e.removed && !e.inGround) carryInBubbles(w, e, 0.25, 0.5);
        if (e.removed) es.remove(e);
        break;
      case 'thrown':
        tickThrown(e, w, es.thrownHost!);
        if (!e.removed) carryInBubbles(w, e, 0.125, 0.25);
        if (e.removed) { e.removed = false; es.remove(e); }
    }
  }

  private follow(g: Ghost): void {
    const e = g.e, s = g.said!;
    g.follows = true;
    g.off = [g.shown[0] - s.x, g.shown[1] - s.y, g.shown[2] - s.z];
    // (A float stays known to the rod it hangs on.)
    if (e && e.kind !== 'bobber') this.server.entities.remove(e);
  }

  private forget(g: Ghost): void {
    this.all.delete(g.id);
    if (g.real !== null) this.byReal.delete(g.real);
    const e = g.e;
    if (e?.kind === 'bobber') this.server.fishing.drop(e); else if (e && this.lives(e)) this.server.entities.remove(e);
  }

  /** Those that came to an end are no longer to be seen. */
  sweep(): void {
    const ids: number[] = [];
    for (const g of this.all.values()) if (g.e && !g.over && (!g.follows || g.e.kind === 'bobber') && !this.lives(g.e)) { g.over = 1; ids.push(g.id); }
    if (ids.length) this.host.receive({ t: 'entityRemove', ids });
  }

  /** Once a tick: all of them go on a step. */
  tick(): void {
    if (!this.all.size) return;
    const data: number[] = [], over: number[] = [], way = this.host.way(), acked = this.host.acked();
    for (const g of [...this.all.values()]) {
      const e = g.e;
      g.age++;
      if (g.real === null) {
        // The server has dealt with it and never said a word: there is no such thing.
        if (g.n <= acked && ++g.due > PATIENCE) { if (!g.over) over.push(g.id); if (g.loot) this.duds++; this.forget(g); continue; }
      } else { g.known++; g.still++; }
      if (!e) continue;
      if (g.over) {
        g.over++;
        // Here it had struck something, there it had not: it flies on.
        if (g.real !== null && g.over > way + 8 && g.still < 3 && (e.kind === 'arrow' || e.kind === 'thrown')) {
          const s = g.said!;
          this.forget(g);
          this.host.receive({ t: 'entityAdd', entity: s });
        } else if (g.over > way + 100) this.forget(g);
        continue;
      }
      if (!g.follows) {
        for (g.part += g.pace; g.part >= 1 - 1e-9 && this.lives(e); g.part -= 1) { g.from = [e.x, e.y, e.z]; this.step(e); }
        if (g.part < 1e-9) g.part = 0;
        if (!this.lives(e)) continue;
        if (e.kind === 'arrow' && e.stackChanged) { e.stackChanged = false; g.shown = [e.x + g.off[0], e.y + g.off[1], e.z + g.off[2]]; if (e.inGround) g.off = [0, 0, 0]; this.host.receive({ t: 'entityAdd', entity: e.state() }); }
        // At rest, here as there: from now on the server's word is as good.
        const rests = e.kind === 'item' ? e.onGround && Math.hypot(e.vx, e.vz) < 0.01 : e.kind === 'arrow' ? e.inGround : e.kind === 'bobber' && e.mode !== 'flying';
        if (g.real !== null && ((rests && g.still > 3 && g.known > way) || (g.known > way + 60 && e.kind !== 'thrown' && !(e.kind === 'arrow' && !e.inGround)))) this.follow(g);
      }
      // (Half way of a pearl's slower step.)
      const s = g.said, k = g.pace < 1 ? g.part : 1, base = g.follows ? [s!.x, s!.y, s!.z] : [g.from[0] + (e.x - g.from[0]) * k, g.from[1] + (e.y - g.from[1]) * k, g.from[2] + (e.z - g.from[2]) * k];
      g.off = g.off.map((v) => (Math.abs(v) < 1e-3 ? 0 : v * FADE)) as Ghost['off'];
      const at = base.map((v, i) => v + g.off[i]) as Ghost['shown'];
      if (at.some((v, i) => Math.abs(v - g.shown[i]) > 1e-5)) { g.shown = at; data.push(g.id, ...at); }
    }
    this.sweep();
    this.server.entities.removedThisTick.length = this.server.entities.burnedThisTick.length = 0;
    if (over.length) this.host.receive({ t: 'entityRemove', ids: over });
    if (data.length) this.host.receive({ t: 'entityMoves', data });
  }

  /** What lies there of the player's own and may be picked up by now. */
  *ripe(): Generator<{ id: number; real: number | null; stack: ItemStack; at: [number, number, number] }> {
    // (Two ticks later than there may be: the way there is not always the same.)
    for (const g of this.all.values()) if (g.e?.kind === 'item' && !g.over && g.age > (g.loot ? PICKUP_DELAY_DROP : PICKUP_DELAY_THROWN) + 2) yield { id: g.id, real: g.real, stack: g.e.stack, at: g.shown };
  }
  /** The server's own is shown again, by its own name. */
  free(real: number): void { const g = this.byReal.get(real); if (g) this.forget(g); }
  /** It was picked up: what the server last said of it. */
  took(id: number): EntityState | null {
    const g = this.all.get(id);
    if (!g) return null;
    g.over = 1;
    if (g.e && this.lives(g.e)) this.server.entities.remove(g.e);
    return g.said;
  }

  clear(): void { for (const g of [...this.all.values()]) this.forget(g); }
}
