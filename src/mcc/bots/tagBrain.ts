import type { BotClient, Player, Rival } from '../../bot/BotClient';
import type { BotLevel } from '../../pvp/kit';
import { canSeeBox } from '../../server/pvp';
import { HEAD_START, type ParkourTag } from '../games/parkourTag';
import type { Seat } from '../match';
import { slotWith } from './hands';
import { Legs, codeOf, flood, type Ground, type Spot, type WayOptions } from './legs';
import { FEET } from './skill';

/** How good a bot is at this: ticks behind what goes on, how often it thinks again, how far it reaches out, how well it chooses. */
const WITS: Record<BotLevel, { late: number; think: number; reach: number; blunder: number; clicks: number }> = {
  easy: { late: 9, think: 24, reach: 2.3, blunder: 7, clicks: 14 }, normal: { late: 6, think: 15, reach: 2.6, blunder: 4, clicks: 10 },
  hard: { late: 4, think: 10, reach: 2.8, blunder: 1.5, clicks: 8 }, expert: { late: 2, think: 7, reach: 2.95, blunder: 0, clicks: 6 },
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
    this.legs = new Legs(this.ground, FEET[level].slips);
    this.o = { drop: 12, most: 700 };
  }
  renewed(): void { this.legs.reset(); this.goal = null; this.known.clear(); this.trail.clear(); this.thought = -99; }

  play(me: BotClient): void {
    const m = this.match, now = `${m.round}${m.phase}${m.choosing}`;
    me.input.releaseAll();
    if (now !== this.wasIn) { this.wasIn = now; this.goal = null; this.thought = -99; this.legs.reset(); this.start = me.ticks; }
    if (m.choosing) { this.wait(me); return; }
    this.watch(me);
    if (m.isHunter(this.seat)) { if (m.phase === 'count') this.den(me); else this.hunt(me); } else this.flee(me);
  }
  private start = 0;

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
    // Real players choose first. Nobody of the side has rung: now and then a bot does.
    const m = this.match, mates = m.inIt.filter((s) => s.team === this.seat.team), [bell] = m.marks('bell').filter((b) => b.of === m.end(this.seat.team));
    this.look(me, bell.x, bell.y + 0.5, bell.z);
    if (m.timer < HEAD_START + 50 && !m.hunters.has(this.seat.team) && mates.every((s) => s.bot) && m.huntsLeft(this.seat) > 0 && Math.random() < 0.02) m.volunteer(this.seat);
  }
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

  private flee(me: BotClient): void {
    const m = this.match, w = WITS[this.level], p = me.physics, here = this.ground.under(p.x, p.y, p.z), [h] = m.against(this.seat);
    if (m.phase === 'count') { this.hide(me, here); return; }
    if (!h) return;
    const k = this.known.get(h.id), dist = k ? Math.hypot(k.x - p.x, (k.y - p.y) * 0.8, k.z - p.z) : 99;
    // Lost sight of the hunter: have a look through the walls.
    if (!k || me.ticks - k.tick > 40 || (dist > 9 && Math.random() < 0.01)) { const s = slotWith(me, 'ender_eye'); if (s >= 0 && me.coolingDown('blockbound:ender_eye') <= 0 && me.ticks % 7 === 0) { me.selectSlot(s); me.input.press('use'); } }
    if (here && k && me.ticks - this.thought >= (dist < 7 ? w.think : w.think * 2)) {
      this.thought = me.ticks;
      const from = this.spotOf(k);
      if (from) this.goal = this.away(me, here, from, dist);
    }
    if (this.goal && (dist < 13 || Math.hypot(this.goal.x + 0.5 - p.x, this.goal.z + 0.5 - p.z) > 1)) {
      const near = k && me.ticks - k.tick < 40 ? k : null, me2 = near ? Math.hypot(near.x - p.x, near.z - p.z) : 99;
      const r = this.legs.go(me, { x: this.goal.x + 0.5, y: this.goal.h, z: this.goal.z + 0.5 }, { ...this.o, avoid: near && me2 > 2.5 ? (x, z, y) => Math.hypot(x + 0.5 - near.x, (y - near.y) * 0.7, z + 0.5 - near.z) < 2.4 : undefined }, 0.6);
      if (r !== 'going') { this.goal = null; this.thought = Math.min(this.thought, me.ticks - w.think + 3); }
    } else if (k) this.look(me, k.x, k.y + 1.2, k.z);
  }
  /** Before it begins: up to some place, not where the others go. */
  private hide(me: BotClient, here: Spot | null): void {
    if (!this.goal && here && me.ticks - this.start > FEET[this.level].wait) {
      const [den] = this.match.marks('den').filter((o) => o.of === this.match.arenaOf(this.seat)), all = [...flood(this.ground, here, 28, 12).values()];
      const worth = (s: Spot) => Math.hypot(s.x + 0.5 - den.x, s.z + 0.5 - den.z) + (s.h - this.ground.low) * 0.8 + Math.random() * 9;
      if (all.length) this.goal = all.map((s) => ({ s: s.spot, v: worth(s.spot) })).reduce((a, b) => (b.v > a.v ? b : a)).s;
    }
    if (this.goal) this.legs.go(me, { x: this.goal.x + 0.5, y: this.goal.h, z: this.goal.z + 0.5 }, this.o, 0.7);
  }
  /** Where to: a place one gets to well before the hunter does, far from them, and with ways to go on from. */
  private away(me: BotClient, here: Spot, from: Spot, dist: number): Spot | null {
    const w = WITS[this.level], theirs = this.match.fieldOf(from, me.ticks), mine = flood(this.ground, here, dist < 7 ? 16 : 24, 12);
    let best: Spot | null = null, most = -Infinity;
    const value = (s: Spot, far: number) => {
      const h = theirs.get(codeOf(s))?.far ?? 50, lead = h - far;
      return Math.min(lead, 9) * 1.4 + Math.min(h, 32) * 0.7 + Math.min(this.ground.ways(s).edges.length, 14) * 0.25 - far * 0.12 + Math.random() * w.blunder;
    };
    for (const { spot, far } of mine.values()) if (spot.kind === 'floor') { const v = value(spot, far); if (v > most) { most = v; best = spot; } }
    // Where it was going anyway, unless there is something clearly better.
    if (this.goal) { const g = mine.get(codeOf(this.goal)); if (g && value(this.goal, g.far) > most - 3.5) return this.goal; }
    return best;
  }
}
