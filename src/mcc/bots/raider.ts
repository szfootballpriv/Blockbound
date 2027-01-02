import type { BotClient, Player, Rival } from '../../bot/BotClient';
import { Brain } from '../../bot/Brain';
import { SKILLS } from '../../bot/skill';
import { MENU_SLOT_BASE, type PlayerEvent } from '../../game/protocol';
import { ARMOR_SLOT_BASE, type ItemStack } from '../../inventory/Inventory';
import { ARMOR_SLOTS, getItem } from '../../inventory/items';
import { enchantLevel } from '../../inventory/enchantments';
import type { BotLevel } from '../../pvp/kit';
import { canSeeBox } from '../../server/pvp';
import { tickPhysics, type PhysicsState } from '../../player/physics';
import { AIR } from '../../world/blocks';
import type { LastUp, LootChest } from '../games/lastUp';
import type { Seat, Standing } from '../match';
import type { ServerPlayer } from '../../server/GameServer';
import { aimInto, slotWith } from './hands';
import { armorOf, bare, bladeOf, spare } from './spare';
import { RAID, RaidNotes, type Raid } from './raidNotes';
import { Legs, flood, type Far, type Ground, type Spot, type WayOptions } from './legs';

/** How good a bot is at this: how often it thinks, how quickly it goes through a chest, how far it looks for a fight, and how sure of itself it bridges. */
export const WITS: Record<BotLevel, { think: number; grab: number; keen: number; quick: boolean; sees: number; /** How often it runs in jumps, where there is room for it. */ runs: number }> = {
  easy: { think: 22, grab: 11, keen: 6, quick: false, sees: 22, runs: 0.5 }, normal: { think: 15, grab: 7, keen: 8, quick: false, sees: 30, runs: 0.85 },
  hard: { think: 11, grab: 5, keen: 10, quick: true, sees: 40, runs: 1 }, expert: { think: 8, grab: 3, keen: 12, quick: true, sees: 48, runs: 1 },
};

/** What one likes to have at hand, in this order: after the blade, the blocks and the bow. */
const HANDY = [/^golden_apple$/, /^(crossbow)$/, /_(healing|regeneration|strength|swiftness)_potion$|^(healing|regeneration|strength|swiftness)_potion$/, /^ender_pearl$/, /^splash_/, /^creeper_spawn_egg$/, /^tnt$/, /^(cooked_beef|bread|golden_carrot|cooked_porkchop|baked_potato)$/, /^snowball$|^egg$/, /^cobweb$/, /^shield$/];

/**
 * Somebody who has to find what to fight with: searches chests, puts on and
 * sorts what is in them, builds a way over to the next isle, keeps inside
 * the border, and fights like the PvP bots whoever comes near.
 */
export class RaiderBrain implements Player {
  readonly fighter: Brain;
  readonly legs: Legs;
  protected readonly ground: Ground;
  protected readonly seen = new Set<string>();
  protected thought = -99;
  protected job: { kind: 'chest'; chest: LootChest; at: Spot } | { kind: 'go'; at: { x: number; y: number; z: number }; why: 'hunt' | 'safe' | 'roam' | 'crate' | 'table' | 'away' | 'order' } | null = null;
  protected since = 0;
  /** Cells it may build in on its way, for the bridge it has in mind. */
  protected span: Set<string> | null = null;
  protected duel = -1;
  protected open: { chest: LootChest; next: number; since: number } | null = null;
  protected round = 0;
  /** What its side has learned in this match, and how it goes about this round. */
  readonly notes: RaidNotes;
  raid: Raid = 'gear';
  private lasted = 0;
  private took = 0;
  /** For the tests: chests searched, bridges begun. */
  opened = 0; bridges = 0;

  constructor(protected match: LastUp, protected seat: Seat, protected level: BotLevel, protected o: { bridges: boolean; item?: () => string }) {
    this.fighter = new Brain({ world: match.server.world }, SKILLS[level]);
    this.ground = match.land;
    this.legs = new Legs(this.ground, 0);
    this.legs.quick = WITS[level].quick; this.legs.flows = WITS[level].runs;
    this.notes = RaidNotes.of(match, seat.team);
    this.fighter.share(this.notes.study);
  }
  noticed(id: number, e: PlayerEvent): void { this.fighter.noticed?.(id, e); }
  hurt(n: number): void { this.fighter.hurt?.(n); this.hurtAt = this.now; if (this.last && this.last.d < 7) this.notes.struck(); }
  protected hurtAt = -999; protected now = 0;
  renewed(): void { this.fighter.renewed?.(); this.legs.reset(); this.job = null; this.span = null; this.open = null; this.duel = -1; this.thought = -99; }

  play(me: BotClient): void {
    const m = this.match, w = WITS[this.level], p = me.physics;
    this.now = me.ticks;
    if (this.round !== m.round) {
      if (this.round) { this.notes.ways.result(Math.min(1, this.lasted / Math.max(1, m.lastPlayed) * 1.5 - 1 + (this.seat.kills - this.took) * 0.25), this.raid); this.notes.settle(this.round); }
      this.round = m.round; this.seen.clear(); this.renewed();
      this.raid = this.notes.choose(); this.took = this.seat.kills; this.lasted = 0;
    }
    if (m.phase === 'play' && this.seat.up) this.lasted = m.played;
    if (m.phase === 'count') { me.input.releaseAll(); return; }
    const told = m.orderOf(this.seat);
    if (told !== this.order) { this.order = told; this.giving = null; this.healing = -1; if (this.open) { me.closeBag(); this.open = null; } this.legs.reset(); this.job = null; this.span = null; this.thought = -99; }
    if (this.open) { this.search(me); return; }
    const foe = this.near(me);
    if (this.healing > me.ticks) { this.fighter.play(me); return; }
    if (this.holdsBack(me, foe)) { this.duel = -1; me.fighting = null; } else if (this.fights(me, foe)) return;
    if (me.fighting !== null && this.duel < me.ticks) me.fighting = null;
    me.input.releaseAll();
    if (this.legs.leapOn(me)) return;
    if (this.hand(me) || this.sort(me, foe) || this.eat(me, foe)) { this.legs.cling(me); return; }
    const here = p.onGround || p.inWater ? this.ground.under(p.x, p.y, p.z) : null;
    if (here && me.ticks - this.thought >= (this.job ? w.think * 3 : w.think) && m.mayThink()) { this.thought = me.ticks; this.think(me, here); }
    const j = this.job;
    if (!j) { if (foe) this.look(me, foe.r.x, foe.r.y + 1.2, foe.r.z); return; }
    if (me.ticks - this.since > 900) { if (j.kind === 'chest') this.seen.add(keyOf(j.chest)); this.job = null; return; }
    // (Not from a ladder: with the hands at the chest one slides down it again.)
    if (j.kind === 'chest' && (me.physics.onGround || me.physics.inWater) && this.reach(me, j.chest) < 3.6 && canTouch(me, j.chest)) {
      const c = j.chest;
      this.look(me, c.x + 0.5, c.y + 0.5, c.z + 0.5);
      me.input.press('use');
      if (me.player.menu?.kind === 'chest' || me.ticks - this.since > 0) { this.open = { chest: c, next: me.ticks + 6, since: me.ticks }; this.job = null; }
      return;
    }
    const to = j.kind === 'chest' ? { x: j.at.x + 0.5, y: j.at.h, z: j.at.z + 0.5 } : j.at, r = this.legs.go(me, to, this.ways(), j.kind === 'chest' ? (this.waits > 4 ? 0.15 : 0.5) : 1.2);
    this.brink(me);
    // (There, and the chest still not to be got at: right into the middle of the place, and then it is not for it.)
    if (r === 'there' && j.kind === 'chest') { if (++this.waits > 30) { this.seen.add(keyOf(j.chest)); this.job = null; this.waits = 0; } } else if (j.kind !== 'chest') this.waits = 0;
    if (r === 'there' && j.kind === 'go') { this.job = null; this.thought = -99; this.arrived(me, j.why); }
    // No way on, several times from the same place: something else, and not that again for a while.
    if (r === 'stuck') {
      const p = me.physics;
      if (Math.hypot(p.x - this.failAt.x, p.z - this.failAt.z) > 1) { this.fails = 0; this.failAt = { x: p.x, z: p.z }; }
      if (++this.fails > 7) { this.fails = 0; if (j.kind === 'chest') this.seen.add(keyOf(j.chest)); else this.shun = { x: j.at.x, z: j.at.z, till: me.ticks + 200 }; this.job = null; this.span = null; }
    }
  }
  /** It has got to where it wanted to go. */
  protected arrived(_me: BotClient, _why: string): void { /* that was all */ }
  protected fails = 0; private waits = 0;
  protected failAt = { x: 0, z: 0 };
  protected shun = { x: 0, z: 0, till: 0 };

  protected ways(): WayOptions {
    const s = this.span, edge = this.match.halfAt(60) + 1;
    return { drop: 3, most: 2000, ...(s ? { toll: 1.1, build: (x, y, z) => s.has(`${x},${y},${z}`), blocks: 60 } : {}), avoid: edge < 60 ? ({ x, z, h }) => { const out = this.match.outside(x + 0.5, z + 0.5, edge) + this.match.above(h, this.match.lidAt(60)); return out > 0 && out > this.outNow + 0.5; } : undefined };
  }
  protected outNow = 0;
  protected look(me: BotClient, x: number, y: number, z: number): void { const p = me.physics; me.yaw = Math.atan2(-(x - p.x), -(z - p.z)); me.pitch = Math.atan2(y - me.eyeY, Math.max(0.05, Math.hypot(x - p.x, z - p.z))); }
  protected reach(me: BotClient, c: { x: number; y: number; z: number }): number { return Math.hypot(c.x + 0.5 - me.physics.x, c.y + 0.5 - me.eyeY, c.z + 0.5 - me.physics.z); }

  // --- Others -------------------------------------------------------------------------------

  /** The nearest of the others it can see, or hears. */
  protected near(me: BotClient): { r: Rival; d: number; sees: boolean } | null {
    const p = me.physics, w = WITS[this.level];
    if (me.ticks < this.lookAgain && this.last) { const r = me.rivals.get(this.last.r.id); return r && me.isFoe(r.id) ? { r, d: Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z), sees: this.last.sees } : null; }
    this.lookAgain = me.ticks + 4;
    const l: { r: Rival; d: number }[] = [];
    for (const r of me.foes()) { const d = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z); if (d <= w.sees) l.push({ r, d }); }
    if (l.length > 1) l.sort((a, b) => a.d - b.d);
    for (const { r, d } of l) {
      const sees = canSeeBox(this.match.server.world, p.x, me.eyeY, p.z, r.x, r.y, r.z, 0.3, 1.8, d > 14);
      if (sees || d < 7) return this.last = { r, d, sees };
    }
    return this.last = null;
  }
  protected last: { r: Rival; d: number; sees: boolean } | null = null;
  protected lookAgain = 0;

  protected fights(me: BotClient, foe: { r: Rival; d: number; sees: boolean } | null): boolean {
    const keen = WITS[this.level].keen + RAID[this.raid].keen, p = me.physics, now = me.ticks;
    if (!foe) { return this.duel > now && now - this.hurtAt < 30 ? (this.fight(me), true) : false; }
    const flat = Math.hypot(foe.r.x - p.x, foe.r.z - p.z), level = Math.abs(foe.r.y - p.y) < 3.2, struck = now - this.hurtAt < 40;
    // Out of the border one goes on; everything else waits.
    if (this.match.outside(p.x, p.z, this.match.halfAt(40)) > 0 && flat > 4) return false;
    if (this.duel > now) { if (flat < 26) { if (flat < keen && level) this.duel = Math.max(this.duel, now + 30); if (this.trick(me, foe, flat)) return true; this.fight(me); return true; } this.duel = -1; return false; }
    // On a bridge of its own it goes on unless somebody is right there.
    const close = foe.sees && flat < (this.legs.building ? 4 : keen) && level && (flat < 4.5 || this.canGet(me, foe.r));
    if (close) { this.duel = now + 50; this.stop(me); this.fight(me); return true; }
    // From farther off with a bow, now and then.
    if (foe.sees && flat < 24 && now % 20 === 0 && this.shots(me) && Math.random() < (struck ? 0.5 : 0.12)) { this.duel = now + 70; this.stop(me); this.fight(me); return true; }
    return false;
  }
  /** Walking somewhere: no step into nothing, whatever the way says. */
  protected brink(me: BotClient): void {
    const p = me.physics, i = me.input;
    // (On to a ladder that leads down it does go over the edge, and down to ground that is right there.)
    const n = this.legs.ahead;
    if (this.legs.sure) { this.held = 0; return; }
    if (n?.how === 'climb' || (n?.how === 'drop' && Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z) < 1.3)) { this.held = 0; return; }
    if (!p.onGround || i.sneak || i.jump || (!i.forward && !i.strafe) || !this.edge(me)) { if (p.onGround) this.held = 0; return; }
    if (this.lands(me, i.forward, i.strafe, false)) { this.held = 0; return; }
    i.sneak = true; i.sprint = false;
    if (++this.held > 12) { this.held = 0; this.legs.reset(); i.forward = i.strafe = 0; }
  }
  protected held = 0;
  /** Is there nothing under where it is going? A quick look, before a careful one. */
  protected edge(me: BotClient): boolean {
    const p = me.physics, i = me.input, w = this.match.server.world, sin = Math.sin(me.yaw), cos = Math.cos(me.yaw), dx = -sin * i.forward - cos * i.strafe, dz = -cos * i.forward + sin * i.strafe, l = Math.hypot(dx, dz) || 1;
    for (const k of [0, 0.7, 1.4]) { const x = Math.floor(p.x + dx / l * k + p.vx * 2), z = Math.floor(p.z + dz / l * k + p.vz * 2), y = Math.floor(p.y - 0.01); if (w.getBlock(x, y, z) === AIR && w.getBlock(x, y - 1, z) === AIR && w.getBlock(x, y - 2, z) === AIR && w.getBlock(x, y + 1, z) === AIR) return true; }
    return false;
  }
  /** The fight itself, with an eye on the edge: a step or a jump that would end in the void is not made. */
  protected fight(me: BotClient): void {
    this.fighter.play(me);
    const p = me.physics, i = me.input;
    if (!this.edge(me)) return;
    if (!p.onGround) {
      // In the air towards nothing, as after a blow: back to where there is ground.
      if (this.lands(me, i.forward, i.strafe, false)) return;
      const home = this.shore(me);
      if (home) { me.yaw = Math.atan2(-(home.x - p.x), -(home.z - p.z)); i.forward = 1; i.strafe = 0; i.sprint = true; i.use = false; }
      return;
    }
    if (i.jump && !this.lands(me, i.forward, i.strafe, true)) i.jump = false;
    if (i.jump || this.lands(me, i.forward, i.strafe, false)) return;
    // Along the edge or back from it, holding on with a sneak.
    i.sneak = true; i.sprint = false;
    if (this.lands(me, i.forward, 0, false)) i.strafe = 0; else if (this.lands(me, 0, -i.strafe, false)) { i.forward = 0; i.strafe = -i.strafe; } else i.forward = i.strafe = 0;
  }
  /** Keep on like this for a little, and there is still ground under the feet, or not far below. */
  protected lands(me: BotClient, forward: number, strafe: number, jump: boolean): boolean {
    const s: PhysicsState = { ...me.physics }, w = this.match.server.world;
    for (let n = 0; n < (jump || !s.onGround ? 26 : 7); n++) {
      tickPhysics(s, { forward: n < 14 ? forward : 0, strafe: n < 14 ? strafe : 0, jump: jump && n === 0, descend: false, sneak: false, sprint: me.input.sprint, sprintOn: me.input.sprint, yaw: me.yaw, speed: me.stats.speed ?? 1 }, w);
      if (s.onGround && (jump || n > 5 || !me.physics.onGround)) return true;
    }
    if (s.onGround) return true;
    for (let y = Math.floor(s.y); y > s.y - 5; y--) if (w.getBlock(Math.floor(s.x), y, Math.floor(s.z)) !== AIR) return true;
    return false;
  }
  /** The nearest ground one could still come down on. */
  protected shore(me: BotClient): { x: number; z: number } | null {
    const p = me.physics;
    let best: { x: number; z: number } | null = null, least = 4.5;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (const s of this.ground.spots(Math.floor(p.x) + dx, Math.floor(p.z) + dz)) {
      const d = Math.hypot(s.x + 0.5 - p.x, s.z + 0.5 - p.z);
      if (s.kind === 'floor' && s.h < p.y + 0.4 && s.h > p.y - 4 && d < least) { least = d; best = { x: s.x + 0.5, z: s.z + 0.5 }; }
    }
    return best;
  }
  protected stop(me: BotClient): void { this.legs.reset(); me.input.releaseAll(); }
  protected shots(me: BotClient): boolean { const s = me.inventory.slots; return (s.some((o) => /arrow$/.test(bare(o))) && (slotWith(me, 'bow') >= 0 || slotWith(me, 'crossbow') >= 0)) || slotWith(me, 'snowball') >= 0; }
  protected canGet(me: BotClient, r: Rival): boolean {
    const p = me.physics, a = this.ground.under(p.x, p.y, p.z), b = this.ground.under(r.x, r.y, r.z);
    if (!a || !b) return !!a && Math.hypot(r.x - p.x, r.z - p.z) < 5;
    return flood(this.ground, a, Math.hypot(r.x - p.x, r.z - p.z) * 1.6 + 5, 4).has(b);
  }

  /** A creeper or TNT at somebody's feet, and back. */
  protected back = -1; protected noTrick = 0;
  protected trick(me: BotClient, foe: { r: Rival; d: number; sees: boolean }, flat: number): boolean {
    const now = me.ticks, p = me.physics;
    if (this.back > now) {
      const yaw = Math.atan2(-(foe.r.x - p.x), -(foe.r.z - p.z)), bx = p.x + Math.sin(yaw) * 1.4, bz = p.z + Math.cos(yaw) * 1.4;
      me.input.releaseAll(); me.yaw = yaw;
      if (this.ground.under(bx, p.y, bz)) { me.input.forward = -1; return true; }
      this.back = -1;
      return false;
    }
    if (now < this.noTrick || !foe.sees || flat < 2.6 || flat > 4.2 || !p.onGround) return false;
    const slot = ['creeper_spawn_egg', 'tnt'].map((n) => slotWith(me, n)).find((i) => i >= 0);
    if (slot === undefined || Math.random() > 0.08) return false;
    me.input.releaseAll();
    if (!aimInto(me, Math.floor(foe.r.x), Math.floor(foe.r.y + 0.01), Math.floor(foe.r.z)) && !aimInto(me, Math.floor((foe.r.x + p.x) / 2), Math.floor(foe.r.y + 0.01), Math.floor((foe.r.z + p.z) / 2))) return false;
    me.selectSlot(slot); me.input.press('use');
    this.back = now + 34; this.noTrick = now + 160;
    return true;
  }

  // --- What it is told --------------------------------------------------------------------------

  protected order: Standing | undefined;
  protected healing = -1;
  private giving: { slot: number; n: number; all: boolean; next: number } | null = null;
  private cannot = 0; private misled = 0;
  /** Whoever the order is about, if they are still in it. */
  protected lead(): ServerPlayer | undefined { const s = this.order && this.match.seat(this.order.with); return s?.up && s !== this.seat ? this.match.body(s) : undefined; }
  /** Does what it was told keep it out of a fight it need not have? */
  protected holdsBack(me: BotClient, foe: { r: Rival; d: number } | null): boolean {
    const o = this.order, p = me.physics;
    if (!o || !foe) return false;
    const struck = me.ticks - this.hurtAt < 30, b = o.do === 'follow' || o.do === 'help' ? this.lead() : undefined;
    switch (o.do) {
      case 'back': case 'give': return !(struck && foe.d < 3.6);
      case 'loot': case 'crate': case 'table': case 'middle': return foe.d > 6 && !(struck && foe.d < 9);
      case 'stay': return Math.hypot(o.at!.x - p.x, o.at!.z - p.z) > 7 && !(struck && foe.d < 3.5);
      case 'follow': return !!b && Math.hypot(b.x - p.x, b.z - p.z) > 15 && !(struck && foe.d < 6);
      // Those who are on the other one, not those who happen to be about.
      case 'help': return !!b && Math.hypot(b.x - p.x, b.z - p.z) > 12 && Math.hypot(b.x - foe.r.x, b.z - foe.r.z) > 12 && !(struck && foe.d < 5);
      default: return false;
    }
  }
  /** Somewhere to stand at a place, or as near to it as can be. */
  protected spotNear(x: number, y: number, z: number): Spot | null {
    let best: Spot | null = null, least = Infinity;
    for (let r = 0; r <= 3 && !best; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) for (const s of this.ground.spots(Math.floor(x) + dx, Math.floor(z) + dz)) {
      const v = Math.abs(s.h - y) + Math.hypot(dx, dz) * 0.5;
      if (s.kind === 'floor' && Math.abs(s.h - y) < 7 && v < least && this.match.outside(s.x + 0.5, s.z + 0.5, this.match.halfAt(160)) === 0) { least = v; best = s; }
    }
    return best;
  }
  /** Set out for a place. True: on the way, or there. */
  protected walkTo(me: BotClient, here: Spot, x: number, y: number, z: number, near: number): boolean {
    const p = me.physics, j = this.job, d = Math.hypot(x - p.x, z - p.z), mine = j?.kind === 'go' && j.why === 'order' ? j : null;
    if (d < near && Math.abs(y - p.y) < 2.5) { if (mine) { this.job = null; this.legs.reset(); } return !this.job; }
    if (mine && Math.hypot(mine.at.x - x, mine.at.z - z) < 2 + d * 0.15 && me.ticks - this.since < 400) return true;
    if (me.ticks < this.cannot) return false;
    const to = this.spotNear(x, y, z);
    if (!to || !this.wayTo(me, here, to)) { this.cannot = me.ticks + 50; return false; }
    this.take({ kind: 'go', at: { x: to.x + 0.5, y: to.h, z: to.z + 0.5 }, why: 'order' }, me);
    return true;
  }
  /** Is there a way, if need be over a bridge of its own? */
  protected wayTo(me: BotClient, here: Spot, to: Spot): boolean {
    void me;
    const avoid = this.ways().avoid, mine = flood(this.ground, here, 60, 3, avoid ? (s) => !avoid(s) : undefined);
    return this.o.bridges ? this.plan(mine, to) : mine.has(to);
  }
  /** Away from somebody, to where one can get. */
  protected awayFrom(me: BotClient, here: Spot, r: { x: number; z: number }): boolean {
    const p = me.physics, from = Math.atan2(p.z - r.z, p.x - r.x), mine = flood(this.ground, here, 30, 3);
    for (let n = 0; n < 9; n++) { const a = from + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.4, k = n > 5 ? 8 : 14, s = this.spotNear(p.x + Math.cos(a) * k, p.y, p.z + Math.sin(a) * k); if (s && mine.has(s)) { this.legs.reset(); this.take({ kind: 'go', at: { x: s.x + 0.5, y: s.h, z: s.z + 0.5 }, why: 'away' }, me); return true; } }
    return false;
  }
  protected finish(how?: 'done' | 'cannot'): void { const o = this.order; if (!o) return; if (how) o.done = how; else this.match.standing.delete(this.seat); this.order = undefined; if (this.job?.kind === 'go') { this.job = null; this.legs.reset(); } }
  /** What to do about it just now. True: that is settled; false: as it would without. */
  protected obey(me: BotClient, here: Spot): boolean {
    const o = this.order, m = this.match, p = me.physics;
    if (!o) return false;
    const foes = () => me.foes().filter((r) => m.seat(r.playerId)?.up).map((r) => ({ r, d: Math.hypot(r.x - p.x, r.z - p.z) })).sort((a, b) => a.d - b.d);
    switch (o.do) {
      case 'follow': case 'help': {
        const b = this.lead();
        if (!b) { this.finish(); return false; }
        if (o.do === 'help') { const f = foes().filter((q) => Math.hypot(q.r.x - b.x, q.r.z - b.z) < 16).sort((a, c) => Math.hypot(a.r.x - b.x, a.r.z - b.z) - Math.hypot(c.r.x - b.x, c.r.z - b.z))[0]; if (f && this.walkTo(me, here, f.r.x, f.r.y, f.r.z, 2)) return true; }
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        // What lies by the way is looked into.
        if (this.job?.kind === 'chest') { if (Math.hypot(this.job.chest.x - b.x, this.job.chest.z - b.z) < 19) return true; this.job = null; this.legs.reset(); }
        if (o.do === 'follow' && d < 16) for (const c of m.chests) if (Math.hypot(c.x - b.x, c.z - b.z) < 13 && Math.abs(c.y - p.y) < 5 && !this.seen.has(keyOf(c)) && ![...m.goingFor].some(([s, k]) => s !== this.seat && k === keyOf(c))) { const at = this.beside(this.o.bridges ? flood(this.ground, here, 24, 3) : null, c); if (at) { this.take({ kind: 'chest', chest: c, at: at.spot }, me); return true; } this.seen.add(keyOf(c)); }
        return this.walkTo(me, here, b.x, b.y, b.z, 3 + (Number(this.seat.id.replace(/\D/g, '')) % 3) * 1.1);
      }
      case 'stay': return this.walkTo(me, here, o.at!.x, o.at!.y, o.at!.z, 2);
      case 'middle': { const c = this.centre(); if (Math.hypot(c.x - p.x, c.z - p.z) < 7) { this.finish(); return false; } return this.walkTo(me, here, c.x, c.y, c.z, 6); }
      case 'attack': {
        const f = o.foe, is = (s: Seat) => !f || (f.id ? s.id === f.id : s.team === f.team);
        if (f && !m.inIt.some((s) => s.up && s.team !== this.seat.team && is(s))) { this.finish('done'); return false; }
        const t = foes().find((q) => is(m.seat(q.r.playerId)!));
        return !!t && t.d < 90 && this.walkTo(me, here, t.r.x, t.r.y, t.r.z, 1.6);
      }
      case 'back': {
        if (this.job?.kind === 'go' && this.job.why === 'away') return true;
        const [f] = foes(), b = this.lead();
        if (f && f.d < 26) return this.awayFrom(me, here, f.r);
        return !!b && this.walkTo(me, here, b.x, b.y, b.z, 5);
      }
      case 'give': { const b = this.lead(); if (!b) { this.finish(); return false; } if (this.walkTo(me, here, b.x, b.y, b.z, 2.6)) this.misled = 0; else if (++this.misled > 12) { this.misled = 0; this.finish('cannot'); return false; } return true; }
      case 'heal': {
        const b = this.lead(), item = me.inventory.slots.map((s) => bare(s)).find((n) => /^splash_(healing|regeneration)_potion$/.test(n));
        if (!b || !item) { this.finish(); return false; }
        if (Math.hypot(b.x - p.x, b.z - p.z) < 6) { if (this.fighter.aid(me, `blockbound:${item}`, () => this.lead() ?? null)) { this.healing = me.ticks + 26; this.match.standing.delete(this.seat); } return true; }
        return this.walkTo(me, here, b.x, b.y, b.z, 5);
      }
      // (Chests only: the rest of its thinking keeps to that.)
      default: return false;
    }
  }
  protected centre(): { x: number; y: number; z: number } { const m = this.match, [i] = m.marks('isle').sort((a, b) => Math.hypot(a.x - m.ox, a.z - m.oz) - Math.hypot(b.x - m.ox, b.z - m.oz)); return i ?? { x: m.ox + 0.5, y: 80, z: m.oz + 0.5 }; }
  /** Somebody of its side is to have something: out with it, at their feet. True: it is at it. */
  private hand(me: BotClient): boolean {
    const o = this.order, b = o?.do === 'give' ? this.lead() : undefined, p = me.physics;
    if (!o || !b || !o.what) { this.giving = null; return false; }
    if (!this.giving) {
      if (Math.hypot(b.x - p.x, b.z - p.z) > 3.2 || Math.abs(b.y - p.y) > 2.5) return false;
      const g = spare(me.inventory, o.what, b.inventory);
      if (!g) { this.finish('cannot'); return false; }
      this.giving = { slot: g.slot, n: g.n === 'all' ? 1 : g.n, all: g.n === 'all', next: me.ticks + 5 };
      me.openBag();
    }
    const g = this.giving;
    this.look(me, b.x, b.y + 0.9, b.z);
    if (me.ticks < g.next) return true;
    g.next = me.ticks + 3;
    if (g.n-- > 0) { me.server.handle(me.player.id, { t: 'inventoryKey', slot: g.slot, to: g.all ? 'all' : 'one' }); return true; }
    me.closeBag();
    this.giving = null;
    this.finish('done');
    // A step back, so as not to pick it up again.
    const here = this.ground.under(p.x, p.y, p.z);
    if (here) this.awayFrom(me, here, b);
    return true;
  }
  /** What it would say it is at. */
  doing(): string {
    const j = this.job;
    if (this.duel > this.now) return 'I am fighting!';
    if (this.open || j?.kind === 'chest') return 'I am searching a chest.';
    return j ? { hunt: 'I am going after somebody.', safe: 'I am getting to where the border will not get me.', roam: 'I am looking around.', crate: 'I am after the crate.', table: 'I am going to enchant.', away: 'I am getting away from somebody.', order: 'I am on my way.' }[j.why] : 'I am having a look around.';
  }

  // --- What it has ----------------------------------------------------------------------------

  protected readonly key = (slot: number, to: number) => ({ t: 'inventoryKey', slot, to } as const);
  protected nextSort = 0;
  /** Put on what is better, and the right things into the hotbar: one move at a time. True: it is at it. */
  protected sort(me: BotClient, foe: { d: number } | null): boolean {
    if (me.ticks < this.nextSort) return this.sorting;
    const s = me.inventory.slots, say = (m: Parameters<typeof me.server.handle>[1]) => me.server.handle(me.player.id, m), w = WITS[this.level];
    const move = this.sortMove(me);
    if (!move || (foe && foe.d < 9)) { if (this.sorting) { me.closeBag(); this.sorting = false; } this.nextSort = me.ticks + 20; return false; }
    if (!this.sorting) { me.openBag(); this.sorting = true; this.nextSort = me.ticks + w.grab; return true; }
    if ('wear' in move) { if (me.inventory.armor?.[move.part]) say({ t: 'inventoryClick', slot: ARMOR_SLOT_BASE + move.part, button: 0, shift: true }); say({ t: 'inventoryClick', slot: move.wear, button: 0, shift: true }); }
    else if ('drop' in move) say(this.keyDrop(move.drop));
    else say(this.key(move.from, move.to));
    void s;
    this.nextSort = me.ticks + w.grab;
    return true;
  }
  protected keyDrop(slot: number) { return { t: 'inventoryKey', slot, to: 'all' } as const; }
  protected sorting = false;
  protected sortMove(me: BotClient): { wear: number; part: number } | { from: number; to: number } | { drop: number } | null {
    const s = me.inventory.slots, worn = me.inventory.armor ?? [];
    const free = s.some((o) => !o);
    for (let part = 0; part < 4; part++) {
      let best = -1, most = armorOf(worn[part]);
      s.forEach((o, i) => { if (o && getItem(o.item)?.armor?.slot === ARMOR_SLOTS[part] && armorOf(o) > most + 0.01) { most = armorOf(o); best = i; } });
      if (best >= 0 && (free || !worn[part])) return { wear: best, part };
    }
    // The hotbar: blade, blocks, bow, then what is handy.
    const want: number[] = [], taken = new Set<number>(), take = (i: number) => { if (i >= 0 && !taken.has(i)) { taken.add(i); want.push(i); } };
    let blade = -1; s.forEach((o, i) => { if (bladeOf(o) > (blade < 0 ? 0 : bladeOf(s[blade])) + 0.01) blade = i; });
    take(blade);
    const block = this.o.item?.(); if (block) take(s.findIndex((o) => bare(o) === block));
    let bow = -1; s.forEach((o, i) => { if (bare(o) === 'bow' && (bow < 0 || enchantLevel(o, 'power') > enchantLevel(s[bow], 'power'))) bow = i; });
    take(bow);
    for (const re of HANDY) if (want.length < 9) take(s.findIndex((o, i) => !!o && !taken.has(i) && re.test(bare(o))));
    for (let k = 0; k < want.length; k++) if (want[k] !== k && !same(s[want[k]], s[k])) return { from: want[k], to: k };
    // Too full to take anything more: what is worse than what it has goes.
    if (s.filter((o) => !o).length < 6) { const junk = s.findIndex((o, i) => !!o && !taken.has(i) && ((armorOf(o) > 0) || (bladeOf(o) > 0) || bare(o) === 'bow')); if (junk >= 0) return { drop: junk }; }
    return null;
  }

  protected chew = -1;
  protected eat(me: BotClient, foe: { d: number } | null): boolean {
    const st = me.stats, hungry = st.food < 15 || (st.food < 20 && st.health < 16), slot = me.inventory.slots.findIndex((o, i) => i < 9 && /^(cooked_beef|bread|golden_carrot|cooked_porkchop|baked_potato)$/.test(bare(o)));
    if (this.chew < 0 && (!hungry || slot < 0 || (foe && foe.d < 14) || this.legs.building || !me.physics.onGround)) return false;
    if (slot < 0 || st.food >= 20 || (foe && foe.d < 8) || me.ticks - this.chew > 60 && this.chew >= 0) { this.chew = -1; return false; }
    if (this.chew < 0) this.chew = me.ticks;
    me.selectSlot(slot); me.pitch = 0.2; me.input.use = true;
    return true;
  }

  // --- Chests -----------------------------------------------------------------------------------

  protected search(me: BotClient): void {
    const o = this.open!, menu = me.player.menu, i = me.input, foe = this.near(me);
    i.releaseAll();
    const done = (searched: boolean) => { me.closeBag(); if (searched) { this.seen.add(keyOf(o.chest)); this.opened++; } this.open = null; this.thought = -99; this.nextSort = 0; };
    if ((foe && foe.d < 5 && foe.sees) || me.ticks - this.hurtAt < 5) { done(false); return; }
    if (!menu || menu.kind !== 'chest') { if (me.ticks - o.since > 25) done(this.reach(me, o.chest) < 4.5 && ++this.misses > 3); return; }
    this.misses = 0;
    if (me.ticks < o.next) return;
    o.next = me.ticks + WITS[this.level].grab;
    const slots = menu.slots, k = slots.findIndex((s) => !!s && this.wants(me, s));
    if (k < 0 || !me.inventory.slots.some((s) => !s)) { done(true); return; }
    me.server.handle(me.player.id, { t: 'inventoryClick', slot: MENU_SLOT_BASE + k, button: 0, shift: true });
  }
  protected misses = 0;
  protected wants(me: BotClient, s: ItemStack): boolean {
    const all = me.inventory.slots, part = getItem(s.item)?.armor?.slot;
    if (part) return armorOf(s) > Math.max(armorOf(me.inventory.armor?.[ARMOR_SLOTS.indexOf(part)]), ...all.filter((o) => o && getItem(o.item)?.armor?.slot === part).map((o) => armorOf(o)), 0) + 0.01;
    if (bladeOf(s)) return bladeOf(s) > Math.max(0, ...all.map((o) => bladeOf(o))) + 0.01;
    return true;
  }

  // --- Where to --------------------------------------------------------------------------------------

  protected think(me: BotClient, here: Spot): void {
    const m = this.match, p = me.physics, soon = m.halfAt(200), later = m.halfAt(500);
    this.outNow = m.outside(p.x, p.z, m.halfAt(60)) + m.above(p.y, m.lidAt(60));
    if (m.outside(p.x, p.z, soon - 1.5) > 0 || m.above(p.y, m.lidAt(200)) > 0) { this.flee(me, here, soon); return; }
    if (this.obey(me, here)) return;
    if (this.job) return;
    this.span = null;
    // (By the ways it will take: none of them outside the border.)
    const avoid = this.ways().avoid, mine = flood(this.ground, here, 60, 3, avoid ? (s) => !avoid(s) : undefined), others = m.inIt.filter((s) => s !== this.seat && s.team === this.seat.team).map((s) => m.goingFor.get(s));
    // What can be walked to, the best of what is near first.
    const way = RAID[this.raid];
    let best: { c: LootChest; at: Spot } | null = null, least = Infinity;
    const fresh = m.chests.filter((c) => !this.seen.has(keyOf(c)) && !others.includes(keyOf(c)) && m.outside(c.x + 0.5, c.z + 0.5, later - 1) === 0 && m.above(c.y, m.lidAt(500)) === 0);
    for (const c of fresh) {
      const at = this.beside(mine, c);
      if (at && at.far - c.tier * way.tier < least) { least = at.far - c.tier * way.tier; best = { c, at: at.spot }; }
    }
    const armed = Math.max(0, ...me.inventory.slots.map(bladeOf)) >= way.blade && (me.inventory.armor ?? []).filter((o) => armorOf(o) > 3).length >= way.worn, sure = this.notes.sure, foes = this.order?.do === 'loot' ? [] : me.foes().map((r) => ({ r, d: Math.hypot(r.x - p.x, r.z - p.z) })).filter((f) => f.d < WITS[this.level].sees * 1.5 * way.far && m.outside(f.r.x, f.r.z, soon) === 0 && (me.ticks > this.shun.till || Math.hypot(f.r.x - this.shun.x, f.r.z - this.shun.z) > 4))
      // (The nearest; but whoever has been putting everybody out rather not, unless there is nobody else.)
      .map((f) => ({ ...f, w: f.d + this.notes.threat(m.seat(f.r.playerId)) * 10 * sure })).sort((a, b) => a.w - b.w);
    const hunt = () => { for (const f of foes) { const s = this.ground.under(f.r.x, f.r.y, f.r.z), k = mine.of(s); if (k < Infinity && (armed || k < 14 || !fresh.length)) { this.take({ kind: 'go', at: { x: s!.x + 0.5, y: s!.h, z: s!.z + 0.5 }, why: 'hunt' }, me); return true; } } return false; };
    if (this.raid === 'rush' && armed && hunt()) return;
    if (best) { this.take({ kind: 'chest', chest: best.c, at: best.at }, me); return; }
    // Somebody within reach, once it has something to fight with.
    if (hunt()) return;
    if (this.o.bridges) {
      const goals: { v: number; at: { x: number; y: number; z: number }; job: () => NonNullable<RaiderBrain['job']> | null }[] = [];
      for (const c of fresh) goals.push({ v: Math.hypot(c.x - p.x, c.z - p.z) - c.tier * way.tier * 0.75 + Math.random() * 5, at: c, job: () => { const at = this.beside(null, c); return at ? { kind: 'chest', chest: c, at: at.spot } : null; } });
      if (armed || !fresh.length) for (const f of foes.slice(0, 3)) goals.push({ v: f.w + (this.raid === 'rush' ? -8 : 2), at: f.r, job: () => ({ kind: 'go', at: { x: f.r.x, y: f.r.y, z: f.r.z }, why: 'hunt' }) });
      goals.sort((a, b) => a.v - b.v);
      for (const g of goals.slice(0, 4)) { const j = g.job(); if (!j) continue; const to = j.kind === 'chest' ? j.at : this.ground.under(j.at.x, j.at.y, j.at.z); if (to && this.plan(mine, to)) { this.take(j, me); return; } }
    }
    // Nothing to do here: towards the middle.
    this.flee(me, here, Math.min(later, 10));
  }
  protected take(j: NonNullable<RaiderBrain['job']>, me: BotClient): void { this.job = j; this.since = me.ticks; this.match.goingFor.set(this.seat, j.kind === 'chest' ? keyOf(j.chest) : ''); }
  /** Where one can stand to open a chest. */
  protected beside(mine: Far | null, c: LootChest): { spot: Spot; far: number } | null {
    let best: { spot: Spot; far: number } | null = null;
    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) for (const s of this.ground.spots(c.x + dx, c.z + dz)) {
      if (s.kind !== 'floor' || Math.abs(s.h - c.y) > 1.6) continue;
      const far = mine ? mine.of(s) : 0;
      if (far < Infinity && (!best || far < best.far)) best = { spot: s, far };
    }
    return best;
  }

  /** Into the border: to where one can walk, else over a bridge. */
  protected flee(me: BotClient, here: Spot, half: number): void {
    const m = this.match, p = me.physics, lid = m.lidAt(200), avoid = this.ways().avoid, mine = flood(this.ground, here, 90, 3, avoid ? (s) => !avoid(s) : undefined);
    if (this.job?.kind === 'go' && this.job.why === 'safe' && m.outside(this.job.at.x, this.job.at.z, half - 1) === 0 && m.above(this.job.at.y, lid) === 0 && me.ticks - this.since < 300) return;
    let best: Spot | null = null, least = Infinity;
    for (const spot of mine.spots) if (spot.kind === 'floor') { const far = mine.of(spot), v = (m.outside(spot.x + 0.5, spot.z + 0.5, half - 2.5) + m.above(spot.h, lid)) * 6 + far * 0.4 + Math.random() * 2; if (v < least) { least = v; best = spot; } }
    if (best && ((m.outside(best.x + 0.5, best.z + 0.5, half - 1) === 0 && m.above(best.h, lid) === 0) || !this.o.bridges)) {
      if (Math.hypot(best.x + 0.5 - p.x, best.z + 0.5 - p.z) < 1.5) { this.job = null; return; }
      this.span = null; this.take({ kind: 'go', at: { x: best.x + 0.5, y: best.h, z: best.z + 0.5 }, why: 'safe' }, me); return;
    }
    // To the nearest ground that will still be in it.
    const goals = this.match.marks('isle').filter((q) => m.outside(q.x, q.z, half - 1) === 0).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 3);
    for (const g of goals) { const to = this.ground.under(g.x, g.y, g.z); if (to && this.plan(mine, to)) { this.take({ kind: 'go', at: { x: to.x + 0.5, y: to.h, z: to.z + 0.5 }, why: 'safe' }, me); return; } }
  }

  /** A bridge from the ground it is on to the ground around `to`: where it is shortest, straight or with one corner. True: there is one. */
  protected plan(mine: Far, to: Spot): boolean {
    if (mine.has(to)) { this.span = null; return true; }
    // (From there to here without falling further than one can climb again: for it is the other way round that it is walked.)
    const theirs = flood(this.ground, to, 34, 1.2), g = this.ground, dead: Far[] = [];
    const rim = (l: Far) => l.spots.filter((o) => o.kind === 'floor' && Math.abs(o.h - Math.round(o.h)) < 0.01 && g.ways(o).open.length).map((spot) => ({ spot, far: l.of(spot) }));
    const a = rim(mine), b = rim(theirs), pairs: { a: Spot; b: Spot; v: number }[] = [];
    // The shortest few, kept in order.
    let last = Infinity;
    for (const p of a) for (const q of b) {
      const dh = q.spot.h - p.spot.h, d = Math.abs(p.spot.x - q.spot.x) + Math.abs(p.spot.z - q.spot.z);
      if (dh > 1 || dh < -3 || d > 46 || d < 2) continue;
      const v = d * 5 + p.far + q.far * 0.8 + (p.spot.x !== q.spot.x && p.spot.z !== q.spot.z ? 3 : 0) + (dh > 0 ? 2 : 0);
      if (v >= last) continue;
      let i = pairs.length;
      while (i > 0 && pairs[i - 1].v > v) i--;
      pairs.splice(i, 0, { a: p.spot, b: q.spot, v });
      if (pairs.length > 30) { pairs.pop(); last = pairs[29].v; }
    }
    for (const { a: p, b: q } of pairs) {
      if (dead.some((l) => l.has(q))) continue;
      const on = flood(g, q, 60, 4);
      if (!on.has(to)) { dead.push(on); continue; }
      for (const first of Math.random() < 0.5 ? ['x', 'z'] : ['z', 'x']) {
      const cells = this.cells(p, q, first as 'x' | 'z');
      if (cells) { this.span = new Set(cells); this.legs.reset(); this.bridges++; return true; }
      }
    }
    return false;
  }
  protected cells(a: Spot, b: Spot, first: 'x' | 'z'): string[] | null {
    const out: string[] = [], y = Math.round(a.h), w = this.ground.world, sx = Math.sign(b.x - a.x), sz = Math.sign(b.z - a.z);
    let { x, z } = a;
    for (let n = 0; n < 60; n++) {
      if (x !== b.x && (first === 'x' || z === b.z)) x += sx; else z += sz;
      if (x === b.x && z === b.z) return out;
      if (w.getBlock(x, y - 1, z) !== AIR || !this.match.mayPlace(x, y - 1, z) || !this.ground.free(x + 0.5, y, z + 0.5)) return null;
      out.push(`${x},${y - 1},${z}`);
    }
    return null;
  }
}
export const keyOf = (c: { x: number; y: number; z: number }): string => `${c.x},${c.y},${c.z}`;
const same = (a: ItemStack | null | undefined, b: ItemStack | null | undefined): boolean => !!a && !!b && a.item === b.item && JSON.stringify(a) === JSON.stringify(b);
/** Nothing solid between the eyes and the chest. */
function canTouch(me: BotClient, c: { x: number; y: number; z: number }): boolean { const p = me.physics; return canSeeBox(me.server.world, p.x, me.eyeY, p.z, c.x + 0.5, c.y + 0.9, c.z + 0.5, 0.3, 0.3); }
