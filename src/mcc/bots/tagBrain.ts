import type { BotClient, Player, Rival } from '../../bot/BotClient';
import type { BotLevel } from '../../pvp/kit';
import { canSeeBox } from '../../server/pvp';
import type { ParkourTag } from '../games/parkourTag';
import type { Seat } from '../match';
import { slotWith } from './hands';
import { Legs, codeOf, flood, type Ground, type Spot, type WayOptions } from './legs';
import { FEET } from './skill';

/** How good a bot is at this: ticks behind what goes on, how often it thinks again, how far it reaches out, how well it chooses, how far off (in steps of the hunter) it takes to its heels, and how often it goes along in jumps. */
const WITS: Record<BotLevel, { late: number; think: number; reach: number; blunder: number; clicks: number; wary: number; bounds: number }> = {
  easy: { late: 9, think: 24, reach: 2.3, blunder: 7, clicks: 14, wary: 9, bounds: 0.25 }, normal: { late: 6, think: 15, reach: 2.6, blunder: 4, clicks: 10, wary: 13, bounds: 0.8 },
  hard: { late: 4, think: 10, reach: 2.8, blunder: 1.5, clicks: 8, wary: 15, bounds: 1 }, expert: { late: 2, think: 7, reach: 2.95, blunder: 0, clicks: 6, wary: 17, bounds: 1 },
};
/** One hears somebody run this close, seen or not. */
const EARSHOT = 6;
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

  constructor(private match: ParkourTag, private seat: Seat, private level: BotLevel) {
    this.ground = match.arena;
    this.legs = new Legs(this.ground, FEET[level].slips); this.legs.bounds = WITS[level].bounds;
    this.o = { drop: 12, most: 700 };
  }
  renewed(): void { this.legs.reset(); this.goal = null; this.known.clear(); this.trail.clear(); this.been.clear(); this.thought = -99; }

  play(me: BotClient): void {
    const m = this.match, now = `${m.round}${m.phase}${m.choosing}`;
    me.input.releaseAll();
    if (now !== this.wasIn) { this.wasIn = now; this.goal = null; this.thought = -99; this.legs.reset(); }
    if (m.choosing) { this.wait(me); return; }
    this.watch(me);
    if (m.isHunter(this.seat)) { if (m.phase === 'count') this.den(me); else this.hunt(me); } else this.flee(me);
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
  private hunt(me: BotClient): void {
    const w = WITS[this.level], p = me.physics, here = this.ground.under(p.x, p.y, p.z);
    if (me.ticks - this.thought >= w.think && here) {
      this.thought = me.ticks;
      const far = flood(this.ground, here, 45, 12);
      let best = Infinity; this.target = null;
      for (const [id, k] of this.known) {
        const s = this.spotOf(k), d = (s && far.get(codeOf(s))?.far) ?? 60 + Math.hypot(k.x - p.x, k.z - p.z), c = d + (me.ticks - k.tick) * 0.25 + Math.random() * w.blunder;
        if (c < best) { best = c; this.target = id; }
      }
      const k = this.target ? this.known.get(this.target) : undefined;
      if (k && me.ticks - k.tick > 60 && Math.hypot(k.x - p.x, k.z - p.z) < 3) { this.known.delete(this.target!); this.target = null; }
      if (!this.target && (!this.goal || Math.hypot(this.goal.x + 0.5 - p.x, this.goal.z + 0.5 - p.z) < 2 || me.ticks % 80 < w.think)) {
        // Nobody to be seen: somewhere high from where one sees more.
        const all = [...far.values()].filter((s) => s.far > 6);
        this.goal = all.length ? all.reduce((a, b) => (b.spot.h * 1.5 + Math.random() * 12 > a.spot.h * 1.5 + Math.random() * 12 ? b : a)).spot : null;
      }
    }
    const k = this.target ? this.known.get(this.target) : undefined, r = this.target ? me.foes().find((f) => f.playerId === this.target) : undefined;
    if (k) {
      // Not where they were but where they are going.
      const l = this.trail.get(this.target!), s = this.spotOf(l?.length ? l[0] : k);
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
  /** The places it gets to before the hunter does. */
  private safe: ReadonlyMap<number, unknown> | null = null;
  private static part(s: { x: number; z: number }): number { return Math.floor(s.x / 5) * 4096 + Math.floor(s.z / 5); }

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
    const near = theirs && here && age < 60 ? theirs.get(codeOf(here))?.far ?? 40 : 40, chased = near < w.wary + (this.chased ? 3 : 0);
    const left = this.goal ? Math.hypot(this.goal.x + 0.5 - p.x, this.goal.z + 0.5 - p.z) + Math.abs(this.goal.h - p.y) * 0.5 : 0;
    if (here && (chased ? !this.goal || !this.chased || left < 1.5 || me.ticks - this.thought >= w.think : !this.goal || left < 2.4 || me.ticks - this.since > 140)) {
      this.thought = me.ticks;
      const to = chased && from && theirs ? this.away(me, here, theirs, from, near) : this.lap(me, here, theirs, k ? age : 0);
      if (to !== this.goal) this.since = me.ticks;
      this.goal = to; this.chased = chased;
    }
    if (!this.goal) return;
    const by = k && age < 40 ? k : null, off = by ? Math.hypot(by.x - p.x, by.z - p.z) : 99;
    const r = this.legs.go(me, { x: this.goal.x + 0.5, y: this.goal.h, z: this.goal.z + 0.5 }, { ...this.o, avoid: chased && this.safe ? (x, z, y) => !this.safe!.has(codeOf({ x, z, h: y, kind: 'floor' })) && !this.safe!.has(codeOf({ x, z, h: y, kind: 'ladder' })) : by && off > 2.5 ? (x, z, y) => Math.hypot(x + 0.5 - by.x, (y - by.y) * 0.7, z + 0.5 - by.z) < (dist > 7 ? 3.6 : 2.4) : undefined }, 0.6);
    if (r !== 'going') this.goal = null;
  }
  /** In a corner one is caught: how far into one a place is, 0 to 1. */
  private cornered(s: Spot): number { const [c] = this.match.marks('centre').filter((o) => o.of === this.match.arenaOf(this.seat)), x = Math.abs(s.x + 0.5 - c.x), z = Math.abs(s.z + 0.5 - c.z); return Math.max(0, Math.min(1, (Math.min(x, z) - 6) / 5)) + (Math.max(x, z) > 11 ? 0.15 : 0); }
  private mates(): { x: number; z: number }[] { const m = this.match; return m.runners(this.seat.team).filter((s) => s !== this.seat && s.up).flatMap((s) => { const b = m.body(s); return b ? [{ x: b.x, z: b.z }] : []; }); }

  /** The next stretch of a lap: somewhere it has not been for a while, where the hunter is not. */
  private lap(me: BotClient, here: Spot, theirs: ReadonlyMap<number, { far: number }> | null, age: number): Spot | null {
    const m = this.match, w = WITS[this.level], p = me.physics, mates = this.mates(), [den] = m.marks('den').filter((o) => o.of === m.arenaOf(this.seat));
    const v = Math.hypot(p.vx, p.vz) || 1, sure = Math.max(0.3, 1 - age / 160);
    let best: Spot | null = null, most = -Infinity;
    for (const { spot: s, far } of flood(this.ground, here, 24, 12).values()) {
      if (s.kind !== 'floor' || far < 7) continue;
      // Nobody has seen the hunter yet: it comes out of its box.
      const h = theirs ? theirs.get(codeOf(s))?.far ?? 40 : Math.hypot(s.x + 0.5 - den.x, s.z + 0.5 - den.z) * 1.1, dx = s.x + 0.5 - p.x, dz = s.z + 0.5 - p.z, d = Math.hypot(dx, dz) || 1;
      let c = Math.min(h, 22) * 0.45 * sure - Math.max(0, 5 - (h - far)) * 0.8 * sure;
      c += Math.min(300, me.ticks - (this.been.get(TagBrain.part(s)) ?? -999)) / 60;
      c += (dx * p.vx + dz * p.vz) / d / v * 1.2 - this.cornered(s) * 5 + Math.min(this.ground.ways(s).edges.length, 14) * 0.12 + Math.min(far, 16) * 0.12 + Math.min(s.h - this.ground.low, 7) * 0.22;
      for (const o of mates) c -= Math.max(0, 7 - Math.hypot(o.x - s.x - 0.5, o.z - s.z - 0.5)) * 0.5;
      c += Math.random() * (3 + w.blunder * 0.5);
      if (c > most) { most = c; best = s; }
    }
    return best;
  }
  /** Where to: a place one gets to well before the hunter does, far from them, and with ways to go on from. */
  private away(me: BotClient, here: Spot, theirs: ReadonlyMap<number, { far: number }>, from: Spot, near: number): Spot | null {
    const w = WITS[this.level], p = me.physics, all = near < 7 ? 26 : 32, lead = Math.min(5, near * 0.55);
    // Only by ways on which it is everywhere before the hunter is. If those lead nowhere: any way.
    let mine = flood(this.ground, here, all, 12, (k, far) => (theirs.get(k)?.far ?? 50) > far + lead);
    this.safe = mine;
    if (mine.size < 14 || ![...mine.values()].some((o) => o.far > 6)) { mine = flood(this.ground, here, 18, 12); this.safe = null; }
    let best: Spot | null = null, most = -Infinity;
    const value = (s: Spot, far: number) => {
      const h = theirs.get(codeOf(s))?.far ?? 50, lead = h - far, dx = s.x + 0.5 - p.x, dz = s.z + 0.5 - p.z, d = Math.hypot(dx, dz) || 1, fx = from.x + 0.5 - p.x, fz = from.z + 0.5 - p.z, f = Math.hypot(fx, fz) || 1;
      return Math.min(lead, 11) * 1.4 + Math.min(h, 34) * 0.5 + Math.min(this.ground.ways(s).edges.length, 20) * 0.3 + Math.min(far, 24) * 0.12 - this.cornered(s) * 14 - Math.max(0, 5 - far) * 1.5 - (dx * fx + dz * fz) / d / f * 1.5 + Math.random() * w.blunder;
    };
    for (const { spot, far } of mine.values()) if (spot.kind === 'floor') { const v = value(spot, far); if (v > most) { most = v; best = spot; } }
    // Where it was going anyway, unless there is something clearly better.
    if (this.goal && this.chased) { const g = mine.get(codeOf(this.goal)); if (g && g.far > 2 && value(this.goal, g.far) > most - 3.5) return this.goal; }
    return best;
  }
}
