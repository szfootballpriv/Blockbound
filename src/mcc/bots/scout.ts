import type { BotClient, Rival } from '../../bot/BotClient';
import type { ItemStack } from '../../inventory/Inventory';
import { MENU_SLOT_BASE } from '../../game/protocol';
import type { BotLevel } from '../../pvp/kit';
import { getItem } from '../../inventory/items';
import { AIR, ENCHANTING_TABLE, getBlock } from '../../world/blocks';
import { LAST_STAND, type SurvivalGames } from '../games/survivalGames';
import type { LootChest } from '../games/lastUp';
import type { Seat } from '../match';
import type { Drop } from '../view';
import type { Spot, WayOptions } from './legs';
import { canSeeBox } from '../../server/pvp';
import { RaiderBrain, WITS, keyOf } from './raider';
import { armorOf, bare, bladeOf } from './spare';

/** Orders that take it somewhere, past others if need be. */
const ERRANDS: ReadonlySet<string> = new Set(['follow', 'crate', 'table', 'middle', 'give', 'heal']);
/** What can be made better at a table. */
const plain = (s: { item: string; ench?: object } | null | undefined): boolean => { if (!s || s.ench) return false; const d = getItem(s.item); return !!d?.armor && d.armor.slot !== undefined && d.armor.material !== 'elytra' || d?.tool?.kind === 'sword' || d?.tool?.kind === 'axe' || /bow$/.test(s.item); };

/**
 * Somebody in a large land it does not see to the end of. It goes from chest
 * to chest by what is near and what may be in them, to a crate that comes
 * down when it dares to, to an enchanting table when it has lapis, after
 * others once it has something to fight with, and in time out of the way of
 * the border.
 */
export class ScoutBrain extends RaiderBrain {
  /** The crate it has set out for. */
  private crate: Drop | null = null;
  private bench: { x: number; y: number; z: number; step: number; next: number; since: number } | null = null;
  private benches = 0;
  /** Crates opened and things enchanted, for the tests. */
  crates = 0; charmed = 0;
  /** How far it lets its mood lead it: not all go the same way. */
  private whim = Math.random() * 1000;

  constructor(private sg: SurvivalGames, seat: Seat, level: BotLevel) { super(sg, seat, level, { bridges: false }); }
  override renewed(): void { super.renewed(); this.crate = null; this.bench = null; this.benches = 0; }

  override play(me: BotClient): void {
    if (this.sg.phase === 'play' && this.round === this.sg.round) { if (this.charm(me)) return; if (this.dig(me)) return; }
    super.play(me);
    // Somewhere it only went to be there: as near as one gets will do.
    const j = this.job;
    if (j?.kind === 'go' && (j.why === 'away' || j.why === 'roam' || j.why === 'safe' || j.why === 'order') && this.legs.nearest && me.ticks - this.since > 20 && this.sg.outside(me.physics.x, me.physics.z, this.sg.halfAt(200)) === 0) { this.job = null; this.legs.reset(); this.thought = -99; }
  }
  /** Nobody can do anybody harm yet: others are left alone. */
  protected override near(me: BotClient): ReturnType<RaiderBrain['near']> { return this.sg.calm ? null : super.near(me); }

  protected override ways(): WayOptions {
    const m = this.match, edge = m.halfAt(80) + 1;
    return { drop: 8, most: 14000, avoid: m.halfAt(400) < 74 ? ({ x, z }) => { const out = m.outside(x + 0.5, z + 0.5, edge); return out > 0 && out > this.outNow + 0.5; } : undefined };
  }

  // --- Whom to take on ---------------------------------------------------------------------------

  /** What somebody looks like they can do, from what they wear and hold, as anybody can see. */
  private strong(armor: readonly (string | null | undefined)[], hand: string | undefined, health: number): number {
    return armor.reduce((n, a) => n + (a ? armorOf({ item: a } as ItemStack) : 0), 0) * 0.55 + Math.min(12, bladeOf(hand ? { item: hand } as ItemStack : null)) + Math.min(20, health) * 0.55;
  }
  /** Is this a fight to go into? Not with more of them than of its own around, nor with somebody much better off; and in the first minutes one looks for things, not for trouble. */
  protected dares(me: BotClient, foe: { r: Rival; d: number }): boolean {
    if (this.sg.played > LAST_STAND || this.order?.do === 'attack' || this.order?.do === 'help' || this.order?.do === 'stay') return true;
    if (me.ticks < this.judged && this.judge === foe.r.id) return this.dare;
    const m = this.sg, p = me.physics, near = (x: number, z: number, r: number) => Math.hypot(x - foe.r.x, z - foe.r.z) < r, s = me.inventory.slots;
    const mine = this.strong((me.inventory.armor ?? []).map((a) => a?.item), s.reduce<ItemStack | null>((b, o) => (bladeOf(o) > bladeOf(b) ? o : b), null)?.item, me.stats.health), theirs = this.strong(foe.r.look.armor as (string | null)[], foe.r.look.main ?? undefined, 17);
    const more = me.foes().filter((r) => r.id !== foe.r.id && near(r.x, r.z, 9)).length, mates = m.inIt.filter((q) => q.up && q !== this.seat && q.team === this.seat.team && (() => { const b = m.body(q); return !!b && Math.hypot(b.x - p.x, b.z - p.z) < 12; })()).length;
    const early = Math.max(0, 1 - m.played / 3000) * 5, late = m.halfAt() < 30 ? 6 : 0;
    this.judge = foe.r.id; this.judged = me.ticks + 30;
    // (Somebody who has put out one after the other is more than they look; and how bold one is depends on what one means to do.)
    const fear = this.notes.threat(m.seat(foe.r.playerId)) * 5, bold = { gear: 0, rush: 5, middle: 1, wait: -5 }[this.raid];
    return this.dare = mine + mates * 5 + late + this.nerve + bold > theirs + more * 6 + early + fear;
  }
  private judge = -1; private judged = 0; private dare = true;
  /** Some are bolder than others. */
  private nerve = (Math.random() - 0.35) * 7;
  protected override fights(me: BotClient, foe: { r: Rival; d: number; sees: boolean } | null): boolean {
    const now = me.ticks;
    if (foe && this.sg.played > 0) {
      // Nearly done for and not cornered: away, and eat.
      const weak = me.stats.health < 7 && this.sg.halfAt() > 16 && foe.d > 2.5, struck = now - this.hurtAt < 25;
      // With something to do for its side it does not run from everybody on the way.
      if (!weak && !struck && this.order && ERRANDS.has(this.order.do) && !this.dares(me, foe)) { if (foe.d > 6) { this.duel = -1; return false; } return super.fights(me, foe); }
      if ((weak || (!this.dares(me, foe) && !(struck && foe.d < 4))) && foe.d < 22 && now > this.noFlee) {
        if (this.job?.kind !== 'go' || this.job.why !== 'away' || now - this.since > 100) { if (!this.away(me, foe.r)) { this.noFlee = now + 60; return super.fights(me, foe); } }
        this.duel = -1;
        return false;
      }
    }
    return super.fights(me, foe);
  }
  private noFlee = 0;
  /** Somewhere else, with something between. */
  private away(me: BotClient, r: { x: number; z: number }): boolean {
    const m = this.sg, p = me.physics, half = m.halfAt(300) - 2, from = Math.atan2(p.z - r.z, p.x - r.x);
    for (let n = 0; n < 9; n++) {
      const a = from + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.35, d = 18 + Math.random() * 12, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (m.outside(x, z, half) > 0) continue;
      const s = this.spotAt(x, z, p.y);
      if (!s || Math.hypot(s.x - r.x, s.z - r.z) < 14) continue;
      this.legs.reset(); this.take({ kind: 'go', at: { x: s.x + 0.5, y: s.h, z: s.z + 0.5 }, why: 'away' }, me);
      return true;
    }
    return false;
  }

  // --- A crate ---------------------------------------------------------------------------------

  private dig(me: BotClient): boolean {
    const d = this.crate && this.sg.drops.find((o) => o.n === this.crate!.n);
    if (!d || d.state === 'broken') { if (this.crate) { if (d && d.by === this.seat.id) this.crates++; this.crate = null; if (this.job?.kind === 'go' && this.job.why === 'crate') { this.job = null; this.legs.reset(); } } return false; }
    this.crate = d;
    const foe = this.near(me), r = this.reach(me, d);
    if (r > 3.9 || (foe && foe.sees && foe.d < 9) || me.ticks - this.hurtAt < 30 || !me.physics.onGround) return false;
    me.input.releaseAll();
    // (Not right under it.)
    if (d.state === 'falling') { this.look(me, d.x + 0.5, d.y + 6, d.z + 0.5); if (Math.hypot(d.x + 0.5 - me.physics.x, d.z + 0.5 - me.physics.z) < 1.6) { me.pitch = 0; me.input.forward = -1; } return true; }
    this.look(me, d.x + 0.5, d.y + 0.5, d.z + 0.5);
    me.input.attack = true;
    this.job = null;
    return true;
  }

  // --- Enchanting --------------------------------------------------------------------------------

  private lapis(me: BotClient): number { return me.inventory.slots.reduce((n, s) => n + (bare(s) === 'lapis_lazuli' ? s!.count : 0), 0); }
  private toCharm(me: BotClient): number { const s = me.inventory.slots; let best = -1, v = 0; s.forEach((o, i) => { if (plain(o)) { const k = bladeOf(o) * 2 + armorOf(o) + 1; if (k > v) { v = k; best = i; } } }); return best; }
  /** At a table: the thing in, the lapis in, the best that is offered, and out again. True: it is at it. */
  private charm(me: BotClient): boolean {
    const b = this.bench;
    if (!b) return false;
    me.input.releaseAll();
    const foe = this.near(me), menu = me.player.menu, say = (m: Parameters<typeof me.server.handle>[1]) => me.server.handle(me.player.id, m), grab = WITS[this.level].grab;
    const done = () => { me.closeBag(); this.bench = null; this.nextSort = 0; this.thought = -99; };
    if ((foe?.sees && foe.d < 10) || me.ticks - this.hurtAt < 20 || me.ticks - b.since > 260) { done(); return false; }
    if (me.ticks < b.next) return true;
    b.next = me.ticks + grab;
    if (!menu || menu.kind !== 'enchanting') {
      if (me.ticks - b.since > 40) { done(); return false; }
      this.look(me, b.x + 0.5, b.y + 0.6, b.z + 0.5); me.input.press('use'); return true;
    }
    const inSlot = menu.slots[0], item = this.toCharm(me), stone = me.inventory.slots.findIndex((s) => bare(s) === 'lapis_lazuli');
    if (inSlot?.ench) { this.charmed++; say({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true }); return true; }
    if (!inSlot) { if (item < 0 || (stone < 0 && !menu.slots[1])) { done(); return true; } say({ t: 'inventoryClick', slot: item, button: 0, shift: true }); return true; }
    if (stone >= 0 && (menu.slots[1]?.count ?? 0) < 3) { say({ t: 'inventoryClick', slot: stone, button: 0, shift: true }); return true; }
    const have = menu.slots[1]?.count ?? 0;
    if (!have || ++b.step > 6) { say({ t: 'inventoryClick', slot: MENU_SLOT_BASE, button: 0, shift: true }); done(); return true; }
    say({ t: 'menuButton', index: Math.min(3, have) - 1 - (b.step > 1 ? Math.min(b.step - 1, Math.min(3, have) - 1) : 0) });
    return true;
  }

  /** Where one can stand to open a chest: on whichever side of it that looks at it, and not behind the wall. */
  protected override beside(mine: null, c: LootChest, top = 0.9): { spot: Spot; far: number } | null {
    void mine;
    const w = this.match.server.world;
    let best: { spot: Spot; far: number } | null = null;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) for (const s of dx || dz ? this.ground.spots(c.x + dx, c.z + dz) : []) {
      const far = Math.hypot(dx, dz) + Math.abs(s.h - c.y) * 0.6 + (s.kind === 'floor' ? 0 : 3);
      if (s.kind === 'ladder' || s.h > c.y + 2 || s.h < c.y - 2.1 || (best && best.far <= far)) continue;
      if (canSeeBox(w, s.x + 0.5, s.h + 1.62, s.z + 0.5, c.x + 0.5, c.y + top, c.z + 0.5, 0.3, 0.3)) best = { spot: s, far };
    }
    return best;
  }

  // --- What it is told ----------------------------------------------------------------------------

  /** (It is one piece of land, and its legs find out for themselves whether they get there.) */
  protected override wayTo(): boolean { return true; }
  protected override awayFrom(me: BotClient, _here: Spot, r: { x: number; z: number }): boolean { return this.away(me, r); }
  protected override centre(): { x: number; y: number; z: number } { const m = this.match, s = this.spotAt(m.ox + 0.5, m.oz + 0.5, 90); return { x: m.ox + 0.5, y: s?.h ?? 90, z: m.oz + 0.5 }; }
  protected override obey(me: BotClient, here: Spot): boolean {
    const o = this.order, m = this.sg, p = me.physics;
    if (o?.do === 'crate') {
      if (this.crate) return false;
      const d = m.drops.filter((q) => q.state !== 'broken').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], at = d && this.beside(null, { x: d.x, y: d.y, z: d.z } as LootChest, 1.05);
      if (!d || !at) { this.finish(); return false; }
      this.crate = d; this.job = null; this.legs.reset(); this.take({ kind: 'go', at: { x: at.spot.x + 0.5, y: at.spot.h, z: at.spot.z + 0.5 }, why: 'crate' }, me);
      return true;
    }
    if (o?.do === 'table') {
      if (this.bench || (this.job?.kind === 'go' && this.job.why === 'table')) return true;
      if (this.lapis(me) < 1 || this.toCharm(me) < 0 || this.benches > this.tables) { this.finish(); return false; }
      const [t] = m.marks('table').filter((q) => m.outside(q.x, q.z, m.halfAt(400)) === 0).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      if (!t) { this.finish('cannot'); return false; }
      this.tables = this.benches; this.take({ kind: 'go', at: { x: t.x, y: t.y, z: t.z }, why: 'table' }, me);
      return true;
    }
    return super.obey(me, here);
  }
  /** Tables it had been at before it was sent to one. */
  private tables = 0;

  // --- Where to ------------------------------------------------------------------------------------

  protected override think(me: BotClient, here: Spot): void {
    const m = this.sg, p = me.physics, soon = m.halfAt(300), later = m.halfAt(900);
    this.outNow = m.outside(p.x, p.z, m.halfAt(80));
    if (m.outside(p.x, p.z, soon - 2) > 0) { this.run(me, soon); return; }
    if (this.job?.kind === 'go' && (this.job.why === 'safe' || this.job.why === 'away')) return;
    if (this.obey(me, here)) return;
    const armor = (me.inventory.armor ?? []).reduce((n, s) => n + armorOf(s), 0), blade = Math.max(0, ...me.inventory.slots.map(bladeOf)), armed = blade >= 7.5 && armor >= 10, well = me.stats.health >= 12;
    const mates = new Set(m.inIt.filter((s) => s !== this.seat && s.team === this.seat.team).map((s) => m.goingFor.get(s))), dist = (x: number, y: number, z: number) => Math.hypot(x - p.x, z - p.z) + Math.abs(y - p.y) * 1.4;
    // A crate, when it is near enough and there is something to hold it with.
    if (!this.crate && !m.calm) {
      const d = m.drops.filter((o) => o.state !== 'broken' && m.outside(o.x, o.z, m.halfAt(400) - 1) === 0 && me.ticks > this.shun.till).sort((a, b) => dist(a.x, a.y, a.z) - dist(b.x, b.y, b.z))[0];
      if (d && dist(d.x, d.y, d.z) < (armed ? 60 : blade > 0 ? 28 : 10) && (m.played / 97 + this.whim) % 1 < 0.75) { const at = this.beside(null, { x: d.x, y: d.y, z: d.z } as LootChest, 1.05); if (at) { this.crate = d; this.legs.reset(); this.take({ kind: 'go', at: { x: at.spot.x + 0.5, y: at.spot.h, z: at.spot.z + 0.5 }, why: 'crate' }, me); return; } }
    }
    if (this.job) return;
    if (this.crate) { const at = this.beside(null, { x: this.crate.x, y: this.crate.y, z: this.crate.z } as LootChest, 1.05); if (at && m.outside(this.crate.x, this.crate.z, soon - 1) === 0) { this.take({ kind: 'go', at: { x: at.spot.x + 0.5, y: at.spot.h, z: at.spot.z + 0.5 }, why: 'crate' }, me); return; } this.crate = null; }
    // Somebody it can see, or hears, once it can fight.
    const foes = m.calm || this.order?.do === 'loot' ? [] : me.foes().map((r) => ({ r, d: dist(r.x, r.y, r.z) })).filter((f) => f.d < WITS[this.level].sees * 1.3 && m.outside(f.r.x, f.r.z, soon) === 0 && (me.ticks > this.shun.till || Math.hypot(f.r.x - this.shun.x, f.r.z - this.shun.z) > 4)).sort((a, b) => a.d - b.d);
    const goals: { v: number; go: () => boolean }[] = [];
    // Things near somebody it would rather not meet can wait, and so can those far from its own.
    const shy = foes.filter((f) => f.d < 30 && !(armed && well)).slice(0, 4), side = m.inIt.filter((s) => s.up && s !== this.seat && s.team === this.seat.team).map((s) => m.body(s)!).filter(Boolean), cx = side.reduce((n, b) => n + b.x, 0) / side.length, cz = side.reduce((n, b) => n + b.z, 0) / side.length;
    const cost = (x: number, z: number) => shy.reduce((n, f) => n + Math.max(0, 16 - Math.hypot(f.r.x - x, f.r.z - z)) * 2, 0) + (side.length ? Math.min(40, Math.max(0, Math.hypot(cx - x, cz - z) - 16)) * 0.7 : 0);
    for (const c of m.chests) {
      const k = keyOf(c);
      if (this.seen.has(k) || mates.has(k) || m.outside(c.x + 0.5, c.z + 0.5, later - 2) > 0) continue;
      const v = dist(c.x, c.y, c.z) - c.tier * 9 + ((c.x * 31 + c.z * 17 + this.whim) % 12 + 12) % 12 + cost(c.x, c.z);
      if (v < 110) goals.push({ v, go: () => { const at = this.beside(null, c); if (!at) { this.seen.add(k); return false; } this.take({ kind: 'chest', chest: c, at: at.spot }, me); return true; } });
    }
    if (this.benches < 3 && this.lapis(me) >= 3 && this.toCharm(me) >= 0) for (const t of m.marks('table')) if (m.outside(t.x, t.z, later - 2) === 0) { const v = dist(t.x, t.y, t.z) - 14; if (v < 45) goals.push({ v, go: () => { this.take({ kind: 'go', at: { x: t.x, y: t.y, z: t.z }, why: 'table' }, me); return true; } }); }
    for (const f of foes.slice(0, 2)) if (((armed && well) || !goals.length) && this.dares(me, f)) { const s = this.ground.under(f.r.x, f.r.y, f.r.z); if (s) goals.push({ v: f.d * (armed ? 0.8 : 1.5), go: () => { this.take({ kind: 'go', at: { x: s.x + 0.5, y: s.h, z: s.z + 0.5 }, why: 'hunt' }, me); return true; } }); }
    goals.sort((a, b) => a.v - b.v);
    for (const g of goals.slice(0, 6)) if (g.go()) return;
    // Nothing left to look for: to where the others will have to go too.
    this.roam(me, Math.max(5, Math.min(later, 30)));
  }
  protected override arrived(me: BotClient, why: string): void {
    if (why !== 'table') return;
    const p = me.physics, w = this.match.server.world;
    for (let y = -1; y <= 1; y++) for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) if (w.getBlock(Math.floor(p.x) + x, Math.floor(p.y) + y, Math.floor(p.z) + z) === ENCHANTING_TABLE) { this.benches++; this.bench = { x: Math.floor(p.x) + x, y: Math.floor(p.y) + y, z: Math.floor(p.z) + z, step: 0, next: 0, since: me.ticks }; return; }
  }

  /** A place to stand in a column, as near as can be to a height. */
  private spotAt(x: number, z: number, y: number): Spot | null {
    let best: Spot | null = null;
    // (Nor up in a tree.)
    for (const s of this.ground.spots(Math.floor(x), Math.floor(z))) if (s.kind === 'floor' && !/leaves$|_log$|_wood$/.test(getBlock(this.ground.block(s.x, Math.ceil(s.h) - 1, s.z)).name) && (!best || Math.abs(s.h - y) < Math.abs(best.h - y)) && this.airy(s)) best = s;
    return best;
  }
  /** Under the sky, more or less: not in a cellar one does not know the way into. */
  private airy(s: Spot): boolean { const w = this.match.server.world; for (let y = Math.floor(s.h) + 2; y < s.h + 12; y++) if (w.getBlock(s.x, y, s.z) !== AIR) return false; return true; }
  /** Into what the border will leave. */
  private run(me: BotClient, half: number): void {
    const m = this.match, p = me.physics;
    if (this.job?.kind === 'go' && this.job.why === 'safe' && m.outside(this.job.at.x, this.job.at.z, half - 2) === 0 && me.ticks - this.since < 260) return;
    const lx = p.x - m.ox, lz = p.z - m.oz, k = Math.max(1, half - 5);
    for (let n = 0; n < 14; n++) {
      const r = n < 2 ? 0 : n * 1.6, x = Math.max(-k, Math.min(k, lx)) + (Math.random() - 0.5) * r * 2, z = Math.max(-k, Math.min(k, lz)) + (Math.random() - 0.5) * r * 2;
      if (Math.max(Math.abs(x), Math.abs(z)) > k + 0.5) continue;
      const s = this.spotAt(x + m.ox, z + m.oz, p.y);
      if (!s || (me.ticks < this.shun.till && Math.hypot(s.x - this.shun.x, s.z - this.shun.z) < 5)) continue;
      this.crate = null; this.legs.reset();
      this.take({ kind: 'go', at: { x: s.x + 0.5, y: s.h, z: s.z + 0.5 }, why: 'safe' }, me);
      return;
    }
  }
  private roam(me: BotClient, half: number): void {
    const m = this.match, a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (half - 3), s = this.spotAt(m.ox + Math.cos(a) * r, m.oz + Math.sin(a) * r, me.physics.y);
    if (s) this.take({ kind: 'go', at: { x: s.x + 0.5, y: s.h, z: s.z + 0.5 }, why: 'roam' }, me);
  }
}
