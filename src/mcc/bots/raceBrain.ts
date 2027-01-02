import type { BotClient, Player } from '../../bot/BotClient';
import type { BotLevel } from '../../pvp/kit';
import { FLUID_KIND, getBlock } from '../../world/blocks';
import { Beats } from '../beats';
import type { Tgttos } from '../games/tgttos';
import type { Mark } from '../maps/Canvas';
import type { Seat } from '../match';
import { slotWith, waits } from './hands';
import type { Step } from './ground';
import { Legs, type WayOptions } from './legs';
import { LEARNS } from '../../bot/study';
import { FEET } from './skill';
import { RaceNotes, raceWays, type Race } from './raceNotes';

/** How good a bot is at a race: how long it looks at a time, how often a jump goes wrong, how often it jumps along, how long until it heeds a light, and how often it gives a neighbour a shove. */
const WITS: Record<BotLevel, { look: number; slips: number; bounds: number; heed: [number, number]; rude: number; swift: number }> = {
  easy: { look: 26, slips: 0.14, bounds: 0, heed: [10, 42], rude: 0.1, swift: 0.55 }, normal: { look: 13, slips: 0.07, bounds: 0.2, heed: [6, 34], rude: 0.25, swift: 0.8 },
  hard: { look: 5, slips: 0.03, bounds: 0.55, heed: [4, 24], rude: 0.5, swift: 1 }, expert: { look: 1, slips: 0.008, bounds: 0.85, heed: [2, 14], rude: 0.75, swift: 1 },
};

/** Runs a race with the same legs, hands and blocks as anybody. It picks one of the ways across, takes another one when it keeps falling on that, and ends at the chickens. */
export class RaceBrain implements Player {
  readonly legs: Legs;
  private lane = -1;
  private at = 0;
  private round = -1;
  private wait = 0;
  private since = 0;
  private lost = 0;
  /** Falls on each way so far. */
  private sorry: number[] = [];
  private heed = { light: '', at: 0, stop: false };
  private spot: [number, number, number, number] = [0, 0, 0, 0];
  private ready = 0;
  private off = -1;
  private readonly w: (typeof WITS)[BotLevel];
  /** What everybody has seen in this match, and what it tries itself. */
  private readonly notes: RaceNotes;
  private readonly tries = raceWays();
  race: Race = 'even';
  private place = 0;
  /** The ways real players are taking: how often each was seen on which. */
  private readonly others = new Map<string, number[]>();
  constructor(private match: Tgttos, private seat: Seat, private level: BotLevel) {
    const w = this.w = WITS[level];
    this.notes = RaceNotes.of(match);
    this.legs = new Legs(match.ground, Math.max(w.slips, FEET[level].slips * 0.4)); this.legs.bounds = w.bounds; this.legs.holds = (a, b) => this.holdOn(a, b); this.legs.quick = level === 'hard' || level === 'expert';
  }
  renewed(): void { this.legs.reset(); this.pull = this.prey = null; if (this.lane >= 0 && this.at > 0) this.sorry[this.lane] = (this.sorry[this.lane] ?? 0) + 1; this.choose(); this.at = 0; this.wait = -1; this.since = -1; }

  /** Which way: any, but rather one it has not fallen from so often. */
  private choose(): void {
    const all = this.match.places.lanes;
    if (!all.length) { this.lane = -1; return; }
    const was = this.sorry[this.lane] ?? 0;
    if (this.lane >= 0 && was % 2 === 1) return; // once more
    const least = Math.min(...all.map((_, i) => Math.floor((this.sorry[i] ?? 0) / 2))), may = all.map((_, i) => i).filter((i) => Math.floor((this.sorry[i] ?? 0) / 2) === least);
    // (One that was good for those who were first is taken more often, and one where they fell less often.)
    const k = this.match.round > 1 ? LEARNS[this.level] : 0, value = may.map((i) => Math.exp(this.notes.worth(this.match.map, i) * 2 * k));
    let r = Math.random() * value.reduce((a, b) => a + b, 0), n = 0;
    while (n < may.length - 1 && (r -= value[n]) > 0) n++;
    this.lane = may[n];
  }

  /** A new round: how the last one went for it, and how to run this one. */
  private plan(): void {
    const m = this.match, of = Math.max(1, m.inIt.length - 1);
    if (this.round > 0) this.tries.result(this.place ? 1 - 2 * (this.place - 1) / of : -1, this.race);
    this.place = 0; this.others.clear();
    this.race = this.tries.pick((r) => ({ even: 1.5, bold: 1, rough: 0.8, clean: 1 })[r], LEARNS[this.level]);
    const w = this.w, slips = Math.max(w.slips, FEET[this.level].slips * 0.4);
    this.legs.slips = slips * { even: 1, bold: 1.3, rough: 1, clean: 0.8 }[this.race];
    this.legs.bounds = Math.min(1, w.bounds + { even: 0, bold: 0.2, rough: 0, clean: 0 }[this.race]);
  }
  /** Who is through, and by which way: what one sees when one looks round. */
  private watch(me: BotClient): void {
    const m = this.match, of = Math.max(1, m.inIt.length - 1);
    for (const s of m.inIt) {
      const r = m.raceOf(s), good = r.place ? 1 - 2 * (r.place - 1) / of : 0;
      if (s === this.seat) { if (r.place && !this.place) { this.place = r.place; this.notes.took(m.map, this.lane, s.id, m.round, good); } continue; }
      if (s.bot) continue;
      const p = m.body(s);
      if (r.place) { const l = this.others.get(s.id); if (l) this.notes.took(m.map, l.indexOf(Math.max(...l)), s.id, m.round, good); continue; }
      if (!p || !s.up) continue;
      m.places.lanes.forEach((lane, i) => { if (lane.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < 3 && Math.abs(v.y - p.y) < 3)) { let l = this.others.get(s.id); if (!l) this.others.set(s.id, l = m.places.lanes.map(() => 0)); l[i] = (l[i] ?? 0) + 1; } });
    }
    void me;
  }

  play(me: BotClient): void {
    const m = this.match, p = me.physics;
    me.input.releaseAll();
    if (this.round !== m.round) { this.plan(); this.round = m.round; this.sorry = []; this.lane = -1; this.at = 0; this.choose(); this.since = -1; }
    if (me.ticks % 10 === 0) this.watch(me);
    if (m.phase !== 'play' || !this.seat.up) { this.wait = -1; this.since = me.ticks; return; }
    if (this.legs.ground !== m.ground) { (this.legs as { ground: unknown }).ground = m.ground; this.legs.reset(); }
    if (this.since < 0) this.since = me.ticks;
    if (this.wait < 0) this.wait = me.ticks + Math.floor(this.w.look * (0.3 + Math.random() * 1.4));
    if (me.ticks < this.wait && p.onGround) { this.spot[3] = me.ticks; return; }
    if (this.red(me)) { this.spot[3] = me.ticks; this.since++; return; }
    if (waits(me, m, this.seat)) { this.spot[3] = me.ticks; this.since++; this.stand(me); return; }
    const lane = m.places.lanes[this.lane] ?? [], next = lane[this.at];
    if (!next) { this.hen(me); return; }
    if (this.shut(me)) { this.spot[3] = me.ticks; this.stand(me); return; }
    if (this.bird(me) || this.rude(me)) { this.spot[3] = me.ticks; return; }
    const [what, n] = (next.tag ?? '').split(':');
    if (what === 'cut') { if (this.cut(me, next, Number(n || 1))) this.on(me); return; }
    // Thrown by a pad: towards where that comes down.
    if (!p.onGround && this.flying) { this.legs.fly(me, this.flying); return; }
    if (this.flying) { if (Math.hypot(p.x - this.flying.x, p.z - this.flying.z) < 6) { this.flying = null; this.legs.reset(); this.on(me); return; } if (me.ticks - this.flew > 14) this.flying = null; }
    if (what === 'pad' && Math.hypot(p.x - next.x, p.z - next.z) < 1.6 && Math.abs(p.y - next.y) < 0.6) { const to = m.places.pads.find((q) => q.zone.of === Number(n))?.to; if (to) { this.flying = to; this.flew = me.ticks; } }
    const going = this.legs.go(me, next, this.ways(next), what === 'pad' ? 0.5 : 1.3);
    if (going === 'there' && what !== 'pad') { this.on(me); return; }
    // Past it already, as when one fell further than it meant to: on to the next one.
    if (p.onGround && what !== 'pad') { const b = lane[this.at + 1]; if (b && m.farAt(p.x, p.y, p.z) > m.farAt(next.x, next.y, next.z) + 0.015 && Math.hypot(p.x - b.x, p.z - b.z) < 14) { this.on(me); return; } }
    this.care(me, going === 'stuck' || !this.legs.reachable);
  }
  /** What it would say it is at. */
  doing(): string { return 'I am running!'; }
  private flying: Mark | null = null;
  private flew = 0;
  private on(me: BotClient): void { this.at++; this.since = me.ticks; this.lost = 0; if (Math.random() > this.w.swift) this.wait = me.ticks + Math.floor(this.w.look * Math.random()); }
  private ways(to: Mark): WayOptions {
    const m = this.match, wool = m.info_.wool, low = Math.min(to.y, this.seatY()) - 22, w = m.server.world;
    return { drop: 16, most: wool ? 2600 : 3200, avoid: (s) => s.h < low || FLUID_KIND[w.getBlockOr(s.x, Math.floor(s.h + 0.15), s.z, 0)] !== 0 || m.places.pits.some((q) => s.x >= q.x0 && s.x <= q.x1 && s.z >= q.z0 && s.z <= q.z1 && s.h >= q.y0 && s.h <= q.y1 + 1), ...(wool ? { toll: this.level === 'easy' ? 6 : 4.2, blocks: 60, build: (x, y, z) => m.mayPlace(x, y, z) } : {}) };
  }
  private seatY(): number { return this.match.server.players.get(this.seat.id)?.y ?? 0; }

  /** Caught on something, or no way to be found: another try, and in the end another way altogether. */
  private care(me: BotClient, none: boolean): void {
    const p = me.physics;
    if (none) { if (++this.lost === 25) this.legs.reset(); else if (this.lost > 60) { this.lost = 0; this.skip(me); return; } } else this.lost = 0;
    if (Math.hypot(p.x - this.spot[0], p.y - this.spot[1], p.z - this.spot[2]) > 0.4) this.spot = [p.x, p.y, p.z, me.ticks];
    else if (me.ticks - this.spot[3] === 45) this.legs.reset();
    else if (me.ticks - this.spot[3] > 80) { this.spot[3] = me.ticks; this.skip(me); }
  }
  /** The nearest next place of any way, this one's last. */
  private skip(me: BotClient): void {
    const p = me.physics, m = this.match, here = m.farAt(p.x, p.y, p.z);
    let best = Infinity, a = -1, b = 0;
    m.places.lanes.forEach((l, i) => l.forEach((v, k) => { const d = Math.hypot(v.x - p.x, v.z - p.z) + Math.abs(v.y - p.y) + (i === this.lane ? 8 : 0); if (m.farAt(v.x, v.y, v.z) > here + 0.01 && d < best && !(i === this.lane && k === this.at)) { best = d; a = i; b = k; } }));
    this.legs.reset();
    if (a >= 0) { this.lane = a; this.at = b; this.since = me.ticks; }
  }

  /** The light is red, or about to be: stand still, as soon as one notices. */
  private red(me: BotClient): boolean {
    const m = this.match, p = me.physics;
    if (m.mod !== 'lights') return false;
    const is = m.light.is;
    if (is !== this.heed.light) { const [a, b] = this.w.heed; this.heed = { ...this.heed, light: is, at: me.ticks + Math.floor(is === 'green' ? 3 + Math.random() * 8 : is === 'yellow' ? a + Math.random() * (b - a) : 6 + Math.random() * a) }; }
    // (Until it has seen that the light changed, it goes on as before. On yellow there is a little time left.)
    if (me.ticks >= this.heed.at) this.heed.stop = is === 'red' || (is === 'yellow' && m.light.until - m.played < 14);
    if (!this.heed.stop) return false;
    // In the air: come down first. On an edge with no time to stand: that is how it is.
    if (!p.onGround) { this.legs.go(me, this.match.places.lanes[this.lane]?.[this.at] ?? this.match.places.hens[0], { drop: 16 }, 0.5); return true; }
    this.stand(me);
    return true;
  }
  private stand(me: BotClient): void {
    const p = me.physics, v = Math.hypot(p.vx, p.vz);
    if (v > 0.06) { me.yaw = Math.atan2(p.vx, p.vz); me.input.forward = 1; me.input.sneak = true; }
  }
  /** Is a gate in front of it shut, or about to be? */
  private shut(me: BotClient): boolean {
    const b = this.match.beats, p = me.physics, n = this.legs.ahead;
    if (!b?.any || !n || !p.onGround) return false;
    const dx = n.x + 0.5 - p.x, dz = n.z + 0.5 - p.z, d = Math.hypot(dx, dz) || 1;
    if (b.gateAt(Math.floor(p.x), Math.floor(p.y + 0.5), Math.floor(p.z)) >= 0) return false;
    const y = Math.floor(p.y - 0.5), on = b.at(Math.floor(p.x), y, Math.floor(p.z));
    for (const k of [0.45, 0.9, 1.4]) { const of = b.at(Math.floor(p.x + (dx / d) * k), y, Math.floor(p.z + (dz / d) * k)); if (of >= 0 && of !== on && n.how !== 'jump') return Beats.left(of, this.match.clock) < (on >= 0 ? 18 : 38); }
    for (const k of [0.8, 1.6, 2.4]) { const g = b.gateAt(Math.floor(p.x + dx / d * k), Math.floor(p.y + 0.5), Math.floor(p.z + dz / d * k)); if (g >= 0) return Beats.open(g, this.match.clock) < 9; }
    return false;
  }
  /** Blocks that come and go: off when the next one is there, and will be for long enough. */
  private holdOn(from: Step, to: Step): boolean {
    const b = this.match.beats;
    if (!b) return false;
    const of = b.at(to.x, Math.round(to.h) - 1, to.z), on = b.at(from.x, Math.round(from.h) - 1, from.z);
    if (of < 0 || of === on) return false;
    const left = Beats.left(of, this.match.clock);
    this.legs.short = on >= 0;
    if (left > 26 || (this.off === to.n && left > 12)) { this.off = to.n; return false; }
    this.off = -1;
    return true;
  }

  /** Through a wall of wool with the shears: two blocks high, so many deep, to the north of where it stands. True: it is through that. */
  private cut(me: BotClient, mark: Mark, deep: number): boolean {
    const p = me.physics, w = me.server.world, y = Math.floor(mark.y + 0.01), z = Math.floor(mark.z);
    if (this.row.at !== mark || me.ticks > this.row.until) this.row = { at: mark, x: this.column(me, mark, deep), until: me.ticks + 30 };
    const x = this.row.x, at = { ...mark, x: x + 0.5 };
    for (let i = 1; i <= deep; i++) for (const h of [1, 0]) {
      if (w.getBlock(x, y + h, z - i) === 0) continue;
      const far = Math.hypot(at.x - p.x, at.z - i + 0.5 - p.z);
      if (far > 2.6 || Math.abs(p.x - at.x) > 0.45) { if (this.legs.go(me, { x: at.x, y: at.y, z: at.z - (i > 2 ? i - 2 : 0) }, this.ways(at), 0.3) === 'stuck') this.care(me, true); else this.care(me, false); return false; }
      const s = slotWith(me, 'shears');
      if (s >= 0) me.selectSlot(s);
      const ty = y + h + 0.5, tz = z - i + 0.98;
      me.yaw = Math.atan2(-(at.x - p.x), -(tz - p.z)); me.pitch = Math.atan2(ty - me.eyeY, Math.max(0.2, Math.hypot(at.x - p.x, tz - p.z)));
      me.input.attack = true;
      this.spot[3] = me.ticks;
      return false;
    }
    return true;
  }

  private row: { at: Mark | null; x: number; until: number } = { at: null, x: 0, until: 0 };
  /** Where to cut: where there is least left to cut and nobody in the way, as all at one spot only push each other about. */
  private column(me: BotClient, at: Mark, deep: number): number {
    const p = me.physics, m = this.match, w = me.server.world, x0 = Math.floor(at.x), y = Math.floor(at.y + 0.01), z = Math.floor(at.z);
    const near = m.inIt.filter((s) => s !== this.seat && s.up).map((s) => m.body(s)).filter((b) => b && b.z < z + 1.6 && b.z > z - deep - 1 && Math.abs(b.y - at.y) < 2);
    let best = Infinity, to = x0;
    for (let x = x0 - 4; x <= x0 + 4; x++) {
      let left = 0;
      for (let i = 0; i <= deep && left < 99; i++) for (const h of [0, 1]) { const id = w.getBlock(x, y + h, z - i); if (id !== 0) left += i > 0 && getBlock(id).name.endsWith('_wool') ? 1 : 99; }
      if (left >= 99 || w.getBlock(x, y - 1, z) === 0) continue;
      const cost = left + Math.abs(x + 0.5 - p.x) * 0.8 + (x === this.row.x && this.row.at === at ? -1 : 0) + near.filter((b) => Math.abs(b!.x - x - 0.5) < 0.85).length * 5;
      if (cost < best) { best = cost; to = x; }
    }
    return to;
  }

  /** Early Birds: one is out near by, and not behind: that one will do. */
  private bird(me: BotClient): boolean {
    const m = this.match, p = me.physics;
    if (m.mod !== 'early' || !p.onGround && !this.prey) return false;
    const far = m.farAt(p.x, p.y, p.z), all = m.loose, near = all.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < 16 && Math.abs(h.y - p.y) < 6 && m.farAt(h.x, h.y, h.z) > far - 0.04).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!near || (this.lost > 20 && this.prey === near)) { this.prey = null; return false; }
    if (this.prey !== near) { this.prey = near; this.legs.reset(); }
    if (this.tap(me, near)) return true;
    if (this.legs.go(me, near, this.ways(near), 1) === 'stuck' || !this.legs.reachable) this.lost++;
    return true;
  }
  private prey: Mark | null = null;

  /** Somebody of another side is in reach, or well in front with nothing but air beside them: a shove, a slap, an arrow. Not while it is on a jump itself. */
  private rude(me: BotClient): boolean {
    const m = this.match, p = me.physics;
    if (this.pull) return this.draw(me);
    if (me.ticks < this.polite || !p.onGround) return false;
    const foes = m.inIt.filter((s) => s !== this.seat && s.up && !m.allied(s.id, this.seat.id)).map((s) => m.server.players.get(s.id)).filter((o) => !!o).map((o) => ({ o, d: Math.hypot(o.x - p.x, o.z - p.z) })).filter((q) => Math.abs(q.o.y - p.y) < 3).sort((a, b) => a.d - b.d), q = foes[0];
    if (!q) return false;
    if (q.d < 2.9) {
      this.polite = me.ticks + 12 + Math.floor(Math.random() * 30);
      // Whoever shoves others gets it back, and so does whoever is always first.
      const from = m.seat(q.o.id), wrong = LEARNS[this.level] * (this.notes.rude(q.o.id) * 0.9 + (from && m.round > 2 && m.standings()[0] === from ? 0.5 : 0));
      if (Math.random() > this.w.rude * ((m.mod === 'slap' ? 1 : 0.35) + wrong) * { even: 1, bold: 0.7, rough: 2, clean: 0.25 }[this.race]) return false;
      const s = slotWith(me, 'stick');
      if (s >= 0) me.selectSlot(s);
      me.yaw = Math.atan2(-(q.o.x - p.x), -(q.o.z - p.z)); me.pitch = Math.atan2(q.o.y + 1 - me.eyeY, Math.max(0.4, q.d));
      me.input.attack = true;
      return true;
    }
    const bow = m.mod === 'bow' ? slotWith(me, 'bow') : -1, t = foes.find((f) => f.d > 5 && f.d < 20 && m.farAt(f.o.x, f.o.y, f.o.z) > m.farAt(p.x, p.y, p.z));
    if (bow < 0 || !t || m.beats?.at(Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z)) !== -1 || !me.inventory.slots.some((o) => o?.item === 'blockbound:arrow')) return false;
    this.polite = me.ticks + 60 + Math.floor(Math.random() * 120);
    if (Math.random() > this.w.rude) return false;
    me.selectSlot(bow);
    this.pull = { id: t.o.id, until: me.ticks + 24 };
    return true;
  }
  private polite = 0;
  private pull: { id: string; until: number } | null = null;
  private draw(me: BotClient): boolean {
    const o = this.match.server.players.get(this.pull!.id), p = me.physics, left = this.pull!.until - me.ticks;
    if (!o || left <= -4 || !p.onGround) { this.pull = null; return false; }
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    me.yaw = Math.atan2(-(o.x - p.x), -(o.z - p.z)); me.pitch = Math.atan2(o.y + 1 - me.eyeY + d * d * 0.0029, Math.max(0.4, d));
    me.input.use = left > 0;
    return true;
  }

  /** Is this chicken in reach? Then a tap. */
  private tap(me: BotClient, to: Mark): boolean {
    const p = me.physics, d = Math.hypot(to.x - p.x, to.z - p.z);
    if (d > 2.5 || Math.abs(to.y - p.y) > 2.6) return false;
    me.yaw = Math.atan2(-(to.x - p.x), -(to.z - p.z)); me.pitch = Math.atan2(to.y + 0.35 - me.eyeY, Math.max(0.3, d));
    if (!this.ready) this.ready = me.ticks + 1 + Math.floor(Math.random() * this.w.look * 0.5);
    if (me.ticks >= this.ready) { this.ready = me.ticks + 8; const id = this.match.henAt(to); if (id !== null) me.server.handle(me.player.id, { t: 'attack', id }); }
    return true;
  }

  /** At the other side: to the nearest chicken, and a tap. */
  private hen(me: BotClient): void {
    const m = this.match, p = me.physics;
    let to: Mark | null = null, best = Infinity;
    for (const h of m.places.hens) { const d = Math.hypot(h.x - p.x, h.z - p.z) + Math.abs(h.y - 1 - p.y) + ((h.x * 7 + this.seat.id.length * 3 + this.seat.id.charCodeAt(this.seat.id.length - 1)) % 5) * 0.8; if (d < best) { best = d; to = h; } }
    if (!to) return;
    if (this.tap(me, to)) return;
    this.ready = 0;
    const going = this.legs.go(me, { x: to.x, y: to.y - 1, z: to.z + 1.5 }, this.ways(to), 1);
    this.care(me, going === 'stuck');
  }
}
