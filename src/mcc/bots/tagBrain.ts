import type { BotClient, Player, Rival } from '../../bot/BotClient';
import type { BotLevel } from '../../pvp/kit';
import { canSeeBox } from '../../server/pvp';
import type { ParkourTag } from '../games/parkourTag';
import type { Seat } from '../match';
import { slotWith } from './hands';
import { Legs, flood, type Far, type Ground, type Spot, type WayOptions } from './legs';
import { LEARNS } from '../../bot/study';
import { FEET } from './skill';
import { TagNotes, type Hunt, type Run } from './tagNotes';

/** How good a bot is at this: ticks behind what goes on, how often it thinks again, how far it reaches out, how well it chooses, how far off (in steps of the hunter) it takes to its heels, how often it goes along in jumps, and how far ahead of a runner it aims. */
const WITS: Record<BotLevel, { late: number; think: number; reach: number; blunder: number; clicks: number; wary: number; bounds: number; lead: number }> = {
  easy: { late: 9, think: 24, reach: 2.4, blunder: 8, clicks: 14, wary: 7, bounds: 0.25, lead: 0.4 }, normal: { late: 5, think: 12, reach: 2.7, blunder: 4.5, clicks: 10, wary: 11, bounds: 0.8, lead: 0.8 },
  hard: { late: 4, think: 10, reach: 2.8, blunder: 1.5, clicks: 8, wary: 15, bounds: 1, lead: 0.8 }, expert: { late: 2, think: 7, reach: 2.95, blunder: 0, clicks: 6, wary: 17, bounds: 1, lead: 1 },
};
/** One hears somebody run this close, seen or not (Java's steps carry sixteen blocks). */
const EARSHOT = 10;
/** When a runner is so safe that it may stand still: this many steps of the hunter away to begin with, off again when it gets to so many, and not again for so many ticks. */
export const REST = { far: 38, near: 28, again: 200 };
interface Known { x: number; y: number; z: number; tick: number }

/**
 * Hunts and runs over the jumps with the same legs as anybody. It goes by
 * what it can see from where it stands, what it hears close by, and what
 * Runner Vision shows it: whoever is out of sight is looked for where they
 * were last.
 */
export class TagBrain implements Player {
  readonly legs: Legs;
  private readonly ground: Ground;
  private known = new Map<string, Known>();
  private trail = new Map<string, Known[]>();
  private goal: Spot | null = null;
  private thought = -99;
  private wasIn = '';
  private click = 0;
  private readonly o: WayOptions;

  /** What its side has learned in this match, and what it tries this round. */
  readonly notes: TagNotes;
  hunts: Hunt = 'after';
  runs: Run = 'laps';
  private inRound = 0;
  private hunted = false;
  /** How long in this round it was up itself, and those it was after. */
  private lasted = 0;
  private readonly lasting = new Map<string, number>();
  private fell = false;
  private at = { x: 0, z: 0, arena: 0 };

  constructor(private match: ParkourTag, private seat: Seat, private level: BotLevel) {
    this.notes = TagNotes.of(match, seat.team);
    this.ground = match.arena;
    this.legs = new Legs(this.ground, FEET[level].slips); this.legs.bounds = WITS[level].bounds;
    this.o = { drop: 12, most: 2500 };
  }
  renewed(): void { this.legs.reset(); this.goal = null; this.known.clear(); this.trail.clear(); this.been.clear(); this.thought = -99; this.rest = 0; this.centre = null; }

  play(me: BotClient): void {
    const m = this.match, now = `${m.round}${m.phase}${m.choosing}`;
    me.input.releaseAll();
    if (now !== this.wasIn) { this.wasIn = now; this.goal = null; this.thought = -99; this.legs.reset(); }
    if (this.inRound !== m.round) this.judge();
    if (m.choosing) { this.wait(me); return; }
    if (m.phase === 'play') this.keep(me);
    this.watch(me);
    if (m.isHunter(this.seat)) { if (m.phase === 'count') this.den(me); else this.hunt(me); } else this.flee(me);
  }

  // --- From round to round ------------------------------------------------------------------

  /** A new round: how did the last one go, and with what? */
  private judge(): void {
    const all = this.match.roundTicks, n = this.notes;
    // (Whoever was still up when it ended, got through.)
    if (!this.hunted && !this.fell && this.lasted) this.lasted = all;
    if (this.inRound && this.lasted) {
      if (this.hunted) {
        const l = [...this.lasting].map(([id, t]) => [id, Math.min(1, t / all)] as const);
        n.settle(this.inRound, new Map(l));
        if (l.length) n.hunts.result(1 - 1.6 * l.reduce((a, [, t]) => a + t, 0) / l.length, this.hunts);
      } else {
        n.runs.result(2 * Math.min(1, this.lasted / all) - 1, this.runs);
        // Caught: not there again.
        if (this.fell) n.lost(this.at.x, this.at.z, this.at.arena);
      }
    }
    this.inRound = this.match.round; this.lasted = 0; this.fell = false; this.lasting.clear();
  }
  private keep(me: BotClient): void {
    const m = this.match, n = this.notes, wits = LEARNS[this.level];
    if (!this.lasted) {
      // It has begun: what to try this time.
      this.hunted = m.isHunter(this.seat);
      if (this.hunted) this.hunts = n.hunts.pick((h) => (h === 'after' ? 1 : h === 'before' ? 1.1 : 0.7), wits); else this.runs = n.runs.pick((r) => (r === 'laps' ? 1.5 : 1), wits);
    }
    if (this.seat.up) { this.lasted = Math.max(1, m.played); this.at = { x: me.physics.x, z: me.physics.z, arena: m.arenaOf(this.seat) }; } else this.fell = true;
    if (this.hunted) for (const r of m.runners(m.other(this.seat.team))) if (r.up || !this.lasting.has(r.id)) this.lasting.set(r.id, Math.max(1, m.played));
    if (me.ticks % 10 === 0) for (const [id, k] of this.known) if (me.ticks - k.tick < 12) { const s = m.seat(id); if (s && this.hunted) n.sawRunner(s, k.x, k.z, m.arenaOf(this.seat)); else if (s) n.sawHunter(k.x, k.z, m.arenaOf(this.seat)); }
  }

  // --- What it knows ------------------------------------------------------------------------

  private watch(me: BotClient): void {
    const m = this.match, w = WITS[this.level], after = m.against(this.seat), seen = new Set(m.sighted(this.seat).map((s) => s.id)), p = me.physics;
    for (const id of this.known.keys()) if (!after.some((s) => s.id === id)) { this.known.delete(id); this.trail.delete(id); }
    for (const r of me.foes()) {
      if (!after.some((s) => s.id === r.playerId)) continue;
      const d = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z);
      // (Looking takes rays: not every bot every tick.)
      if (d > EARSHOT && !seen.has(r.playerId) && ((me.ticks + this.match.inIt.indexOf(this.seat)) % 3 || !canSeeBox(m.server.world, p.x, me.eyeY, p.z, r.x, r.y, r.z, 0.3, 1.8))) continue;
      const l = this.trail.get(r.playerId) ?? [];
      l.push({ x: r.x, y: r.y, z: r.z, tick: me.ticks });
      this.trail.set(r.playerId, l);
    }
    for (const [id, l] of this.trail) { let k: Known | undefined; while (l.length && l[0].tick <= me.ticks - w.late) k = l.shift(); if (k) this.known.set(id, k); }
  }
  private spotOf(k: { x: number; y: number; z: number }): Spot | null {
    for (let dy = 0; dy >= -4; dy--) { const s = this.ground.under(k.x, k.y + dy, k.z); if (s) return s; }
    return null;
  }

  // --- Waiting ---------------------------------------------------------------------------------

  private look(me: BotClient, x: number, y: number, z: number): void { const p = me.physics; me.yaw = Math.atan2(-(x - p.x), -(z - p.z)); me.pitch = Math.atan2(y - me.eyeY, Math.max(0.05, Math.hypot(x - p.x, z - p.z))); }
  private wait(me: BotClient): void {
    // Real players choose first. If none of them rings, the bot whose turn it is goes for it (and whoever is real may still take over).
    const m = this.match, [bell] = m.marks('bell').filter((b) => b.of === m.end(this.seat.team));
    this.look(me, bell.x, bell.y + 0.4, bell.z);
    if (m.hunters.has(this.seat.team) || m.nextBot(this.seat.team) !== this.seat || !m.bellFree(this.seat.team)) { this.rang = -1; return; }
    if (this.rang < 0) { this.rang = me.ticks; me.input.press('use'); } else if (me.ticks - this.rang > 8) { m.volunteer(this.seat); this.rang = -1; }
  }
  private rang = -1;
  private den(me: BotClient): void {
    const [t] = [...this.known.values()], [c] = this.match.marks('centre').filter((o) => o.of === this.match.arenaOf(this.seat));
    this.look(me, t?.x ?? c.x, t?.y ?? c.y, t?.z ?? c.z);
  }

  // --- Hunting ------------------------------------------------------------------------------------

  private target: string | null = null;
  private far: Far | null = null;
  private hunt(me: BotClient): void {
    const w = WITS[this.level], p = me.physics, here = this.ground.under(p.x, p.y, p.z);
    this.been.set(TagBrain.part({ x: Math.floor(p.x), z: Math.floor(p.z) }), me.ticks);
    if (me.ticks - this.thought >= w.think && here) {
      this.thought = me.ticks;
      const far = this.far = flood(this.ground, here, 110, 12), was = this.target;
      const sure = this.notes.sure, ease = (id: string) => { const s = sure > 0 ? this.match.seat(id) : undefined; return s ? this.notes.easy(s) : 0.5; };
      let best = Infinity; this.target = null;
      for (const [id, k] of this.known) {
        const d = far.of(this.spotOf(k)), c = (d < Infinity ? d : 60 + Math.hypot(k.x - p.x, k.z - p.z)) + (me.ticks - k.tick) * 0.25 + Math.random() * w.blunder - (id === was ? 4 : 0) - (id === this.match.orderOf(this.seat)?.foe?.id ? 200 : 0) - (ease(id) - 0.5) * 16 * sure;
        if (c < best) { best = c; this.target = id; }
      }
      const k = this.target ? this.known.get(this.target) : undefined;
      if (k && me.ticks - k.tick > 60 && Math.hypot(k.x - p.x, k.z - p.z) < 3) { this.known.delete(this.target!); this.target = null; }
      if (!this.target && (!this.goal || Math.hypot(this.goal.x + 0.5 - p.x, this.goal.z + 0.5 - p.z) < 2 || me.ticks % 100 < w.think)) {
        // Nobody to be seen: where it has not been yet, and rather high up, from where one sees more.
        // (And, once it knows them, where they like to be.)
        let most = -Infinity; this.goal = null;
        const left = this.match.against(this.seat), arena = this.match.arenaOf(this.seat), up = this.hunts === 'high' ? 0.9 : 0.5;
        for (const s of far.spots) {
          const d = far.of(s); if (s.kind !== 'floor' || d < 8 || d > 45) continue;
          const v = (s.h - this.ground.low) * up + (sure > 0 ? this.notes.likely(left, s.x + 0.5, s.z + 0.5, arena) * 9 * sure : 0) + Math.min(400, me.ticks - (this.been.get(TagBrain.part(s)) ?? -999)) / 50 + this.ground.room(s) * 3 - d * 0.08 + Math.random() * 5;
          if (v > most) { most = v; this.goal = s; }
        }
      }
    }
    const k = this.target ? this.known.get(this.target) : undefined, r = this.target ? me.foes().find((f) => f.playerId === this.target) : undefined;
    if (k) {
      // Not where they were but where they are going.
      const l = this.trail.get(this.target!), at = l?.length ? l[0] : k, end = l?.length ? l[l.length - 1] : k, run = end.tick - at.tick;
      let s = this.spotOf(at);
      const d = this.far?.of(s) ?? 0;
      // Still some way off: to the first place on their way where one is before them.
      if (s && run > 1 && d > 4 && d < 90) {
        const vx = (end.x - at.x) / run, vz = (end.z - at.z) / run, was = me.ticks - k.tick;
        if (Math.hypot(vx, vz) > 0.1) for (let t = 6; t <= 50 * Math.min(1.2, w.lead * { after: 0.8, before: 1.25, high: 1 }[this.hunts]); t += 4) {
          const ahead = this.spotOf({ x: at.x + vx * t, y: at.y + 1.1, z: at.z + vz * t });
          if (!ahead) continue;
          const mine = this.far!.of(ahead); if (mine === Infinity) continue;
          if (mine * 3.7 + was <= t || mine < d - 6) { s = ahead; break; }
          if (mine < d) s = ahead;
        }
      }
      this.legs.go(me, s ? { x: s.x + 0.5, y: s.h, z: s.z + 0.5 } : k, this.o, 0.35);
    } else if (this.goal) this.legs.go(me, { x: this.goal.x + 0.5, y: this.goal.h, z: this.goal.z + 0.5 }, this.o, 1);
    // Whoever is within arm's reach is tagged, whoever that is.
    const close = me.foes().filter((f) => this.known.has(f.playerId)).map((f) => ({ f, d: this.reachTo(me, f) })).sort((a, b) => a.d - b.d)[0];
    if (close && close.d <= w.reach && canSeeBox(this.match.server.world, p.x, me.eyeY, p.z, close.f.x, close.f.y, close.f.z, 0.3, 1.8)) {
      this.aside(me, close.f);
      if (me.ticks >= this.click) { me.input.press('attack'); this.click = me.ticks + w.clicks; }
    } else if (r && k && Math.hypot(r.x - p.x, r.z - p.z) < 5) this.click = Math.max(this.click, me.ticks + 1);
  }
  /** From the eyes to the nearest point of a body. */
  private reachTo(me: BotClient, r: Rival): number { const p = me.physics, e = me.eyeY; return Math.hypot(Math.max(0, Math.abs(r.x - p.x) - 0.3), Math.max(0, r.y - e, e - r.y - 1.8), Math.max(0, Math.abs(r.z - p.z) - 0.3)); }
  /** Look at somebody and go on the way one was going: the keys pressed turn with the view. */
  private aside(me: BotClient, r: Rival): void {
    const p = me.physics, i = me.input, was = me.yaw, y = Math.max(r.y + 0.3, Math.min(r.y + 1.5, me.eyeY));
    this.look(me, r.x, y, r.z);
    if (!i.forward && !i.strafe) return;
    const f = i.forward, turn = was - me.yaw, a = Math.cos(turn) * f, b = Math.sin(turn) * f;
    i.forward = Math.abs(a) < 0.38 ? 0 : Math.sign(a); i.strafe = Math.abs(b) < 0.38 ? 0 : Math.sign(b);
    if (i.forward <= 0) i.sprint = false;
    void p;
  }

  // --- Running ----------------------------------------------------------------------------------------

  /** When it was last in which part of the arena, so that it does not run round in the same one. */
  private been = new Map<number, number>();
  private since = 0;
  private chased = false;
  private centre: { x: number; z: number } | null = null;
  /** Standing and watching until then. */
  private rest = 0;
  /** The places it gets to before the hunter does. */
  private safe: Far | null = null;
  private static part(s: { x: number; z: number }): number { return Math.floor(s.x / 7) * 4096 + Math.floor(s.z / 7); }

  /**
   * On the move from the first second to the last, as people are: laps over
   * the whole arena, each time another way and not where the others of the
   * side are. When the hunter gets near, away from there by a way that goes
   * on somewhere.
   */
  private flee(me: BotClient): void {
    const m = this.match, w = WITS[this.level], p = me.physics, here = this.ground.under(p.x, p.y, p.z), [h] = m.against(this.seat);
    if (m.phase !== 'count' && !h) return;
    const k = h && this.known.get(h.id), age = k ? me.ticks - k.tick : 999, dist = k ? Math.hypot(k.x - p.x, (k.y - p.y) * 0.8, k.z - p.z) : 99;
    this.been.set(TagBrain.part({ x: Math.floor(p.x), z: Math.floor(p.z) }), me.ticks);
    // Lost sight of the hunter: have a look through the walls.
    if (m.phase === 'play' && age > 40) { const s = slotWith(me, 'ender_eye'); if (s >= 0 && me.coolingDown('blockbound:ender_eye') <= 0 && me.ticks % 7 === 0) { me.selectSlot(s); me.input.press('use'); } }
    const from = k && age < 160 ? this.spotOf(k) : null, theirs = from && here ? m.fieldOf(from, me.ticks) : null;
    const near = theirs && here && age < 60 ? Math.min(60, theirs.of(here)) : 60, chased = near < w.wary + (this.chased ? 3 : 0);
    // What one of its side asked for, as long as the hunter is not near.
    const o = m.orderOf(this.seat), b = o && o.with !== this.seat.id ? this.bodyOf(o.with) : undefined, to_ = o?.do === 'stay' ? o.at : o?.do === 'follow' || o?.do === 'help' ? b : undefined;
    if (to_ && here && !chased) {
      const d = Math.hypot(to_.x - p.x, to_.z - p.z);
      this.goal = null; this.chased = false;
      if (d > (o!.do === 'stay' ? 1.2 : 3.2) || Math.abs(to_.y - p.y) > 2.5) this.legs.go(me, { x: to_.x, y: to_.y, z: to_.z }, this.o, o!.do === 'stay' ? 0.8 : 2.6); else if (k) this.look(me, k.x, k.y + 1.2, k.z); else if (b) me.yaw = b.yaw;
      return;
    }
    // Really safe (one knows where the hunter is, that is a long way off, and there are ways on from here): one may stand and watch for a while.
    if (this.rest > me.ticks && here && !chased && near >= REST.near && dist > 14 && age < 40) { if (k) this.look(me, k.x, k.y + 1.2, k.z); if (me.physics.onGround && Math.hypot(p.vx, p.vz) > 0.05) this.legs.go(me, { x: here.x + 0.5, y: here.h, z: here.z + 0.5 }, this.o, 0.4); return; }
    const left = this.goal ? Math.hypot(this.goal.x + 0.5 - p.x, this.goal.z + 0.5 - p.z) + Math.abs(this.goal.h - p.y) * 0.5 : 0;
    if (here && (chased ? !this.goal || !this.chased || left < 1.5 || me.ticks - this.thought >= w.think : !this.goal || left < 2.4 || me.ticks - this.since > 140)) {
      this.thought = me.ticks;
      const to = chased && from && theirs ? this.away(me, here, theirs, from, near) : this.lap(me, here, theirs, k ? age : 0);
      if (m.phase === 'play' && !chased && left < 2.4 && this.goal && me.ticks > this.rest + REST.again && age < 40 && near >= REST.far && dist > 18 && this.ground.room(here) > 0.55 && Math.random() < 0.35) { this.rest = me.ticks + 20 + Math.random() * 50; }
      if (to !== this.goal) this.since = me.ticks;
      this.goal = to; this.chased = chased;
    }
    if (!this.goal) return;
    const by = k && age < 40 ? k : null, off = by ? Math.hypot(by.x - p.x, by.z - p.z) : 99;
    const r = this.legs.go(me, { x: this.goal.x + 0.5, y: this.goal.h, z: this.goal.z + 0.5 }, { ...this.o, avoid: chased && this.safe ? (s) => !this.safe!.has(s) : by && off > 2.5 ? (s) => Math.hypot(s.x + 0.5 - by.x, (s.h - by.y) * 0.7, s.z + 0.5 - by.z) < (dist > 7 ? 3.6 : 2.4) : undefined }, 0.6);
    if (r !== 'going') this.goal = null;
  }
  private bodyOf(id: string) { const s = this.match.seat(id); return s?.up ? this.match.body(s) : undefined; }
  /** What it would say it is at. */
  doing(): string { const m = this.match; return m.phase === 'count' ? 'I am getting ready.' : m.isHunter(this.seat) ? (this.target ? 'I am after one of them!' : 'I am looking for the runners.') : this.chased ? 'The hunter is after me!' : 'I am keeping away from the hunter.'; }
  /** In a corner one is caught: how little room there is to run on from a place, 0 to 1. */
  private cornered(s: Spot): number { return Math.max(0, 0.62 - this.ground.room(s)) * 1.6; }
  /** Out in a corner of the whole arena: there are only half as many ways to run from there. */
  private outer(s: Spot): number { const c = this.centre ??= this.match.marks('centre').find((o) => o.of === this.match.arenaOf(this.seat))!; return Math.max(0, Math.min(Math.abs(s.x + 0.5 - c.x), Math.abs(s.z + 0.5 - c.z)) - 17) * 0.35; }
  private mates(): { x: number; z: number }[] { const m = this.match; return m.runners(this.seat.team).filter((s) => s !== this.seat && s.up).flatMap((s) => { const b = m.body(s); return b ? [{ x: b.x, z: b.z }] : []; }); }

  /** The next stretch of a lap: somewhere it has not been for a while, where the hunter is not. */
  private lap(me: BotClient, here: Spot, theirs: Far | null, age: number): Spot | null {
    const m = this.match, w = WITS[this.level], p = me.physics, mates = this.mates(), [den] = m.marks('den').filter((o) => o.of === m.arenaOf(this.seat));
    const v = Math.hypot(p.vx, p.vz) || 1, sure = Math.max(0.3, 1 - age / 160), mine = flood(this.ground, here, 30, 12);
    const known = this.notes.sure, arena = m.arenaOf(this.seat);
    const told = m.orderOf(this.seat), apart = told?.do === 'split' ? this.bodyOf(told.with) : undefined;
    let best: Spot | null = null, most = -Infinity;
    for (const s of mine.spots) {
      const far = mine.of(s);
      if (s.kind !== 'floor' || far < 9) continue;
      // Nobody has seen the hunter yet: it comes out of its box.
      const h = theirs ? Math.min(60, theirs.of(s)) : Math.hypot(s.x + 0.5 - den.x, s.z + 0.5 - den.z) * 1.1, dx = s.x + 0.5 - p.x, dz = s.z + 0.5 - p.z, d = Math.hypot(dx, dz) || 1;
      let c = Math.min(h, 34) * 0.35 * sure - Math.max(0, 5 - (h - far)) * 0.8 * sure;
      c += Math.min(400, me.ticks - (this.been.get(TagBrain.part(s)) ?? -999)) / 70;
      c += (dx * p.vx + dz * p.vz) / d / v * 1.6 - this.cornered(s) * 6 - this.outer(s) + Math.min(far, 22) * 0.12 + Math.min(s.h - this.ground.low, 16) * 0.16;
      for (const o of mates) c -= Math.max(0, 11 - Math.hypot(o.x - s.x - 0.5, o.z - s.z - 0.5)) * 0.4;
      const room = Math.min(s.h - this.ground.low, 16);
      c += this.runs === 'roofs' ? room * 0.2 : this.runs === 'low' ? -room * 0.32 : this.runs === 'far' ? Math.min(h, 60) * 0.1 * sure : this.runs === 'ways' ? this.ground.room(s) * 4 : Math.min(400, me.ticks - (this.been.get(TagBrain.part(s)) ?? -999)) / 160;
      if (known > 0) c -= this.notes.peril(s.x + 0.5, s.z + 0.5, arena) * 5 * known;
      if (apart) c -= Math.max(0, 26 - Math.hypot(apart.x - s.x - 0.5, apart.z - s.z - 0.5)) * 0.7;
      c += Math.random() * (3 + w.blunder * 0.5);
      if (c > most) { most = c; best = s; }
    }
    return best;
  }
  /** Where to: a place one gets to well before the hunter does, far from them, and with ways to go on from. */
  private away(me: BotClient, here: Spot, theirs: Far, from: Spot, near: number): Spot | null {
    const w = WITS[this.level], p = me.physics, all = near < 7 ? 30 : 40, lead = Math.min(5, near * 0.55);
    // Only by ways on which it is everywhere before the hunter is. If those lead nowhere: any way.
    let mine = flood(this.ground, here, all, 12, (s, far) => theirs.of(s) > far + lead);
    this.safe = mine;
    if (mine.size < 14 || !mine.spots.some((s) => mine.of(s) > 6)) { mine = flood(this.ground, here, 18, 12); this.safe = null; }
    let best: Spot | null = null, most = -Infinity;
    const value = (s: Spot, far: number) => {
      const h = Math.min(70, theirs.of(s)), lead = h - far, dx = s.x + 0.5 - p.x, dz = s.z + 0.5 - p.z, d = Math.hypot(dx, dz) || 1, fx = from.x + 0.5 - p.x, fz = from.z + 0.5 - p.z, f = Math.hypot(fx, fz) || 1;
      return Math.min(lead, 13) * 1.4 + Math.min(h, 45) * 0.45 - this.cornered(s) * 15 - this.outer(s) + Math.min(far, 30) * 0.12 - Math.max(0, 6 - far) * 1.5 - (dx * fx + dz * fz) / d / f * 1.5 + Math.random() * w.blunder;
    };
    for (const spot of mine.spots) if (spot.kind === 'floor') { const v = value(spot, mine.of(spot)); if (v > most) { most = v; best = spot; } }
    // Where it was going anyway, unless there is something clearly better.
    if (this.goal && this.chased) { const g = mine.of(this.goal); if (g < Infinity && g > 2 && value(this.goal, g) > most - 3.5) return this.goal; }
    return best;
  }
}
