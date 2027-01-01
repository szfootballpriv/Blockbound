import type { Player } from '../../bot/BotClient';
import type { Inventory } from '../../inventory/Inventory';
import { FLUID_KIND, blockByName } from '../../world/blocks';
import type { Mob } from '../../server/mobs/Mob';
import type { ServerPlayer } from '../../server/GameServer';
import { Beats } from '../beats';
import { TEAMS, type TeamId } from '../games';
import { MccMatch, dress, nth, stack, type Seat } from '../match';
import type { Mark, Zone } from '../maps/Canvas';
import { RACES, type Mod, type RaceInfo } from '../maps/raceKit';
import { RaceBrain } from '../bots/raceBrain';
import { Chart } from '../bots/ground';
import { Ground } from '../bots/legs';
import type { How, MatchViewM } from '../view';

/**
 * What it is worth to get across, as at MCC: 40 for the first and one less
 * for each after that, something on top for the first ten, and the first four
 * sides that are all through share a bonus.
 */
export const RACE_POINTS = { first: 40, bonus: [80, 75, 70, 65, 60, 55, 50, 45, 40, 35], team: [100, 75, 50, 25] } as const;
export const worth = (place: number): number => Math.max(1, RACE_POINTS.first + 1 - place) + (RACE_POINTS.bonus[place - 1] ?? 0);
/** So long is a round, in seconds: with Double Time half of it, with the lights two minutes. */
export const RACE_TIME = { round: 90, double: 45, lights: 120 } as const;
/** Any round may have one of these, by chance; none comes twice in a game. */
export const MODS: Readonly<Record<Mod, { name: string; about: string }>> = {
  double: { name: 'Double Time', about: 'Everybody is very fast, and there is half the time' },
  one_life: { name: 'One Life', about: 'Fall once and you are out of this round' },
  lights: { name: 'Red Light, Green Light', about: 'Move on red and you blow up: back to the start' },
  slap: { name: 'Slapstick', about: 'Everybody gets a stick that hits hard' },
  crumble: { name: 'Crumbling Blocks', about: 'What you build falls apart again' },
  early: { name: 'Early Birds', about: 'Some chickens are out on the way already' },
  bow: { name: 'Crack Shot', about: 'A bow that hits hard, and two arrows that come back' },
  tnt: { name: 'TNT Time', about: 'Lit TNT rains from the sky and breaks the map' },
};
/** Red Light, Green Light in ticks. `grace`: so long after red one may still be moving (somebody far away hears of it later). */
export const LIGHTS = { green: [60, 120], yellow: 24, red: [40, 64], grace: 12 } as const;
export const CRUMBLE = 70;
/** What bots know of each map, for all matches on it. */
const CHARTS = new Map<string, Chart>();
/** Early Birds: one more every so many ticks, and so long it stays. Crack Shot: an arrow comes back after. */
const BIRDS = { every: 90, stays: 400 }, ARROWS = { most: 2, every: 60 } as const;
/** Whoever was hit a lot of late is pushed less, as at MCC: so much less each time, for so many ticks, down to so much. */
export const KARMA = { less: 0.12, ticks: 300, least: 0.4 } as const;
export type Light = 'green' | 'yellow' | 'red';

/** How somebody is doing in this round. */
export interface Race { far: number; done: number | null; place: number; falls: number; out: boolean; /** Where they stood when the light turned red. */ still: [number, number] | null; /** Not thrown again before. */ thrown: number }

/** The speed it takes to come down `dx, dy, dz` further on, in an arc that goes `rise` blocks above the higher end. Starts on the ground. */
export function toss(dx: number, dy: number, dz: number, rise: number): { vx: number; vy: number; vz: number; ticks: number } {
  const top = Math.max(0, dy) + rise;
  for (let vy = 0.3; vy < 6; vy += 0.02) {
    let y = 0, v = vy, most = 0, n = 0;
    while (n < 300) { y += v; v = (v - 0.08) * 0.98; n++; most = Math.max(most, y); if (v < 0 && y <= dy) break; }
    if (most < top) continue;
    const reach = 1 + (0.546 * (1 - 0.91 ** (n - 1))) / 0.09;
    return { vx: dx / reach, vy, vz: dz / reach, ticks: n };
  }
  return { vx: 0, vy: 1, vz: 0, ticks: 40 };
}

/**
 * To Get to the Other Side, as MCC plays it: everybody starts at once, and
 * who is first at the chickens on the other side and gives one a tap gets
 * most. Falling means back to the start. Every round is on another map, and
 * from the second on something may be different about it.
 */
export class Tgttos extends MccMatch {
  get info_(): RaceInfo { return RACES[this.map]; }
  get roundTicks(): number { return (this.mod === 'double' ? RACE_TIME.double : this.mod === 'lights' ? RACE_TIME.lights : RACE_TIME.round) * 20; }
  protected override get manyMaps(): boolean { return true; }
  override get least(): number { return 1; }
  override hurts(): boolean { return this.phase === 'play'; }
  override get unhurt(): boolean { return true; }
  /** TNT takes the map apart, but neither where one starts nor the other side. */
  override mayBlast(x: number, _y: number, z: number): boolean { const k = z - this.oz; return this.mod === 'tnt' && Math.abs(k) < 50 && Math.abs(x - this.ox) < 40; }
  override get spills(): boolean { return false; }
  private karma = new Map<string, number[]>();
  override shoved(s: Seat): void { const l = (this.karma.get(s.id) ?? []).filter((t) => this.played - t < KARMA.ticks); if (l.at(-1) !== this.played) l.push(this.played); this.karma.set(s.id, l); }
  /** (The blow that is landing counts already: it is not to be weaker for that.) */
  override sway(s: Seat): number { const n = (this.karma.get(s.id) ?? []).filter((t) => this.played - t < KARMA.ticks && t < this.played).length; return Math.max(KARMA.least, 1 - n * KARMA.less); }
  override mayBreak(x: number, y: number, z: number): boolean { return !!this.info_.wool && super.mayBreak(x, y, z); }
  override mayPlace(x: number, y: number, z: number): boolean { return !!this.info_.wool && super.mayPlace(x, y, z); }

  mod: Mod | null = null;
  /** For the tests: what every round after this is played with (nothing: as it comes). */
  force: Mod | 'none' | null = null;
  readonly races = new Map<string, Race>();
  raceOf(s: Seat): Race { let r = this.races.get(s.id); if (!r) this.races.set(s.id, r = { far: 0, done: null, place: 0, falls: 0, out: false, still: null, thrown: 0 }); return r; }
  private through_: Seat[] = [];
  private gained = new Map<Seat, number>();
  /** Sides that are all through, in order. */
  private whole: TeamId[] = [];
  private hens = new Map<number, Mark>();
  private crumbs: { x: number; y: number; z: number; at: number }[] = [];
  private used_: Mod[] = [];

  // --- The map ------------------------------------------------------------------------------------

  private known: { map: string; start: Mark[]; hens: Mark[]; track: Mark[]; lanes: Mark[][]; pads: { zone: Zone; to: Mark }[]; fast: Zone[]; pits: Zone[]; bows: Mark[] } | null = null;
  get places() {
    if (this.known?.map === this.map) return this.known;
    const lanes: Mark[][] = [], to = this.marks('land');
    for (const v of this.marks('via')) (lanes[v.of ?? 0] ??= []).push(v);
    return (this.known = { map: this.map, start: this.marks('start'), hens: this.marks('hen'), track: this.marks('track'), lanes, pads: this.zones('pad').map((zone) => ({ zone, to: to.find((m) => m.of === zone.of)! })), fast: this.zones('fast'), pits: this.zones('pit'), bows: this.marks('bow') });
  }
  private land: Ground | null = null;
  /** Where its bots can go. */
  get ground(): Ground {
    if (this.land) return this.land;
    let of = CHARTS.get(this.map);
    if (!of) CHARTS.set(this.map, of = new Chart(false));
    const g = this.land = new Ground(this.server.world, this.plan.kill, this.info_.high, 16, true, { of, x: this.ox, z: this.oz }), r = 34;
    g.pace = 500;
    // (All of it as it is at the start, with whatever comes and goes in its place: nobody has to look again later.)
    if (this.info_.wool || !of.done) g.learn(this.ox - r, this.oz - 70, this.ox + r, this.oz + 70);
    return g;
  }
  /** Its bots look the map over while everybody waits for the start: a little in every tick, and once for all matches on it. */
  private study(): void { if (!this.inIt.some((s) => s.bot)) return; const p = this.places; this.ground.warm(() => [...p.start, ...p.lanes.flat()].map((m) => this.ground.under(m.x, m.y, m.z)), 4, false); }
  override noteBlock(x: number, y: number, z: number, was: number): void { super.noteBlock(x, y, z, was); if (!this.quiet) this.land?.forget(x, z); }
  /** What comes and goes by itself is no news to anybody's feet. */
  private quiet = false;
  beats: Beats | null = null;
  /** The time by which floors and gates come and go. */
  clock = 0;

  protected place(_s: Seat, i: number): { x: number; y: number; z: number; yaw: number } { const at = this.places.start, m = at[i % at.length]; return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 }; }
  protected equip(s: Seat, inv: Inventory): void {
    dress(inv, s.team, 1);
    let i = 0;
    if (this.info_.wool) { inv.slots[i++] = stack(TEAMS[s.team].wool, 64); inv.slots[i++] = stack('shears', 1); }
    if (this.mod === 'slap') inv.slots[i++] = stack('stick', 1, { name: 'Slapstick', ench: { knockback: 3 } });
    if (this.mod === 'bow') { inv.slots[i++] = stack('bow', 1, { name: 'Crack Shot', ench: { punch: 3 } }); inv.slots[8] = stack('arrow', ARROWS.most); }
    if (this.info_.snow) inv.slots[i++] = stack('snowball', 16);
  }

  protected override onRound(): void {
    this.races.clear(); this.through_ = []; this.whole = []; this.hens.clear(); this.crumbs = []; this.missiles = [];
    this.gained = new Map(this.inIt.map((s) => [s, s.score]));
    this.known = null; this.land = null;
    const may = this.info_.mods.filter((m) => !this.used_.includes(m));
    this.mod = this.force === 'none' ? null : this.force ?? (may.length && this.rand() < 0.5 ? may[Math.floor(this.rand() * may.length)] : null);
    if (this.mod) this.used_.push(this.mod);
    this.karma.clear(); this.birds = []; this.clock = 0;
    this.light = { is: 'green', until: 0, since: 0 };
    this.beats = new Beats(this.server.world, (x, y, z, id) => { this.quiet = true; this.server.setQuietly(x, y, z, id); this.quiet = false; }, this.zones('beat'), this.zones('shut'));
    void this.ground;
    for (const h of this.places.hens) {
      const m = this.server.spawnMob('chicken', h.x, h.y, h.z, h.yaw ?? Math.PI);
      m.noAi = m.sacred = true;
      this.hens.set(m.id, h);
    }
  }
  protected override opening(): [string, string] { return this.mod ? [MODS[this.mod].name, MODS[this.mod].about] : [this.mapName, `Round ${this.round} of ${this.rounds}`]; }
  protected override get countTicks(): number { return this.mod ? 120 : super.countTicks; }
  protected override onPlay(): void {
    if (this.mod === 'lights') this.turnLight('green');
    for (const s of this.inIt) this.hasten(s);
  }
  private hasten(s: Seat): void { const p = this.body(s); if (p && this.mod === 'double') p.stats.addEffect('speed', 20 * 400, 2); }

  // --- The race -----------------------------------------------------------------------------------------

  private static has(q: Zone, x: number, y: number, z: number): boolean { return x >= q.x0 && x < q.x1 + 1 && z >= q.z0 && z < q.z1 + 1 && y >= q.y0 - 0.1 && y < q.y1 + 1; }
  /** How far along the way a place is, 0 to 1. */
  farAt(x: number, y: number, z: number): number {
    const t = this.places.track;
    let best = Infinity, far = 0, sum = 0;
    const len = t.slice(1).map((b, i) => Math.hypot(b.x - t[i].x, b.y - t[i].y, b.z - t[i].z)), all = len.reduce((a, b) => a + b, 0) || 1;
    for (let i = 0; i + 1 < t.length; i++) {
      const a = t[i], dx = t[i + 1].x - a.x, dy = t[i + 1].y - a.y, dz = t[i + 1].z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / (len[i] * len[i] || 1)));
      const d = Math.hypot(x - a.x - dx * k, y - a.y - dy * k, z - a.z - dz * k);
      if (d < best) { best = d; far = (sum + len[i] * k) / all; }
      sum += len[i];
    }
    return far;
  }

  protected override onCount(): void { this.study(); }
  protected override onTick(): void {
    const t = this.played;
    // (What comes and goes waits while the light is red: nobody is to lose the floor under them for standing still.)
    if (!(this.mod === 'lights' && this.light.is === 'red')) this.clock++;
    if (this.beats?.any) this.beats.tick(this.clock, (q) => this.inIt.some((s) => { const p = s.up ? this.body(s) : undefined; return !!p && p.x > q.x0 - 0.3 && p.x < q.x1 + 1.3 && p.z > q.z0 - 0.3 && p.z < q.z1 + 1.3 && p.y > q.y0 - 1.8 && p.y < q.y1 + 1; }));
    if (this.mod === 'lights' && t >= this.light.until) this.turnLight(this.light.is === 'green' ? 'yellow' : this.light.is === 'yellow' ? 'red' : 'green');
    if (this.mod === 'tnt' && t % 30 === 13) this.rain();
    if (this.mod === 'early') this.early(t);
    this.crumble();
    this.shots(t);
    const w = this.server.world, at = this.places, stock = this.info_.wool || this.info_.snow || this.mod === 'bow';
    for (const s of this.inIt) {
      const p = this.body(s);
      if (!p || !s.up) continue;
      p.stats.health = p.stats.maxHealth; p.stats.food = 20; p.stats.fallDistance = 0;
      const r = this.raceOf(s);
      // Into the water, into lava, down a gap: all the same.
      if (FLUID_KIND[w.getBlockOr(Math.floor(p.x), Math.floor(p.y + 0.15), Math.floor(p.z), 0)] || at.pits.some((q) => Tgttos.has(q, p.x, p.y, p.z))) { s.deaths++; this.fell(s); continue; }
      if (t % 5 === 0) r.far = Math.max(0, Math.min(0.99, this.farAt(p.x, p.y, p.z)));
      if (stock) this.refill(s, p);
      if (!p.onGround) continue;
      if (this.mod === 'lights' && this.light.is === 'red' && t >= this.light.since + LIGHTS.grace) {
        if (!r.still) r.still = [p.x, p.z]; else if (Math.hypot(p.x - r.still[0], p.z - r.still[1]) > 0.35) { this.server.told({ t: 'explosion', x: p.x, y: p.y + 0.8, z: p.z, power: 2 }, p.x, p.z, 64); this.fell(s, 'You moved on red!'); continue; }
      }
      if (t >= r.thrown) for (const q of at.pads) if (q.to && Tgttos.has(q.zone, p.x, p.y, p.z)) { this.throw_(p, q.to); r.thrown = t + 12; break; }
      if (t % 4 === 0 && at.fast.some((q) => Tgttos.has(q, p.x, p.y, p.z))) { p.stats.addEffect('speed', 50, 3); }
    }
    if (t % 5 === 0) this.host.changed();
    const left = this.inIt.filter((s) => s.up);
    if (!left.length) this.over();
    // Nobody but bots on the way any more: half a minute for them.
    else if (this.timer > 600 && left.every((s) => s.bot) && this.inIt.some((s) => !s.bot)) this.timer = 600;
  }
  private throw_(p: ServerPlayer, to: Mark): void {
    const v = toss(to.x - p.x, to.y - p.y, to.z - p.z, Number(to.tag ?? 3));
    p.send({ t: 'knockback', vx: v.vx, vy: v.vy, vz: v.vz });
    this.server.fxAt('puff', p.x, p.y + 0.2, p.z, 14); this.server.sound('block.slime_block.fall', p.x, p.y, p.z, 1, 1.2);
  }
  /** Wool and snowballs do not run out. */
  private refill(s: Seat, p: ServerPlayer): void {
    const inv = p.inventory; let did = false;
    for (const o of inv.slots) {
      if (!o) continue;
      if (o.item.endsWith('_wool') && o.count < 64) { o.count = 64; did = true; } else if (o.item === 'blockbound:snowball' && o.count < 16 && this.played % 16 === 0) { o.count++; did = true; }
    }
    if (this.info_.wool && !inv.slots.some((o) => o?.item.endsWith('_wool'))) { const i = inv.slots.findIndex((o) => !o); if (i >= 0) { inv.slots[i] = stack(TEAMS[s.team].wool, 64); did = true; } }
    if (this.mod === 'bow') {
      const has = inv.slots.reduce((n, o) => n + (o?.item === 'blockbound:arrow' ? o.count : 0), 0);
      if (has < ARROWS.most && this.played % ARROWS.every === 0) { const i = inv.slots.findIndex((o) => o?.item === 'blockbound:arrow'), at = i >= 0 ? i : inv.slots[8] ? inv.slots.findIndex((o) => !o) : 8; if (at >= 0) { inv.slots[at] = stack('arrow', has + 1); did = true; } }
    }
    if (did) this.server.markInv(p);
  }

  /** The chicken that stands there. */
  henAt(h: Mark): number | null { for (const [id, o] of this.hens) if (o === h) return id; return null; }
  /** Early Birds: chickens that are out on the way already, here and there, for a while. Whoever hits one is through, and it is gone. */
  private birds: { id: number; until: number }[] = [];
  private early(t: number): void {
    while (this.birds.length && this.birds[0].until <= t) this.flyOff(this.birds.shift()!.id);
    if (t % BIRDS.every !== 40) return;
    const all = this.places.lanes.flat().filter((v) => { const f = this.farAt(v.x, v.y, v.z); return f > 0.3 && f < 0.92 && ![...this.hens.values()].some((h) => Math.hypot(h.x - v.x, h.z - v.z) < 3); });
    const v = all[Math.floor(this.rand() * all.length)];
    if (!v) return;
    const m = this.server.spawnMob('chicken', v.x, v.y, v.z, Math.PI);
    m.noAi = m.sacred = true;
    this.hens.set(m.id, { ...v, y: v.y });
    this.birds.push({ id: m.id, until: t + BIRDS.stays });
    this.server.fxAt('puff', v.x, v.y + 0.4, v.z, 12); this.server.sound('entity.chicken.ambient', v.x, v.y, v.z, 1.6, 1);
  }
  private flyOff(id: number): void { const m = this.server.mobs.mobs.get(id); this.hens.delete(id); if (m) { this.server.fxAt('puff', m.x, m.y + 0.4, m.z, 12); this.server.mobs.remove(m); } }
  /** Those that are out on the way. */
  get loose(): Mark[] { return this.birds.map((b) => this.hens.get(b.id)).filter((h): h is Mark => !!h); }
  /** They hit something alive: on the other side that is the finish. */
  struckMob(s: Seat, m: Mob): boolean {
    if (!this.hens.has(m.id)) return false;
    if (this.phase === 'play' && s.up) {
      this.server.sound('entity.chicken.hurt', m.x, m.y, m.z, 1, 1);
      this.server.fxAt('bonemeal', m.x, m.y + 0.6, m.z, 5);
      this.finished(s);
      const b = this.birds.findIndex((o) => o.id === m.id);
      if (b >= 0) { this.birds.splice(b, 1); this.flyOff(m.id); }
    }
    return true;
  }
  private finished(s: Seat): void {
    const r = this.raceOf(s), p = this.body(s);
    r.done = this.played; r.far = 1;
    this.through_.push(s);
    r.place = this.through_.length;
    s.finishes++;
    s.times[this.map] = Math.min(s.times[this.map] ?? Infinity, r.done);
    this.through(s, r.place, r.done, worth(r.place));
    if (p) { this.server.fxAt('koRing', p.x, p.y, p.z, undefined, TEAMS[s.team].css.slice(1)); this.server.sound('entity.firework_rocket.launch', p.x, p.y, p.z, 1, 1); }
    if (this.sided && this.mode.size > 1) {
      const own = this.inIt.filter((o) => o.team === s.team);
      if (own.every((o) => this.raceOf(o).done !== null)) {
        const pts = RACE_POINTS.team[this.whole.push(s.team) - 1] ?? 0;
        this.big(`${TEAMS[s.team].name} team is through`, pts ? `+${pts}` : '', s.team);
        if (pts) this.split(own, pts, 'Whole team through');
      }
    }
    this.stop(s);
  }
  private stop(s: Seat): void { s.up = false; const p = this.body(s); if (p) this.lookOn(p); this.host.changed(); }

  protected override putOut(s: Seat, by: Seat | undefined, how: How): void { if (this.mod === 'one_life') super.putOut(s, by, how); }
  protected override onDown(s: Seat): void { this.fell(s); }
  /** Back to the start; with one life only, out. */
  private fell(s: Seat, why = ''): void {
    const p = this.body(s), r = this.raceOf(s);
    r.falls++;
    if (!p) return;
    if (this.mod === 'one_life' && this.phase === 'play') {
      if (p.y >= this.plan.kill) this.putOut(s, undefined, 'fell');
      r.out = true;
      this.stop(s);
      return;
    }
    const b = this.place(s, this.inIt.indexOf(s));
    r.still = null; r.far = 0;
    this.server.renew(p, b.x, b.y, b.z, b.yaw);
    this.hasten(s);
    this.server.sound('entity.enderman.teleport', b.x, b.y, b.z, 0.35, 1.5);
    if (why && !s.bot) this.news({ what: 'line', text: why }, s);
  }

  // --- What is different about a round ----------------------------------------------------------------------

  light: { is: Light; until: number; since: number } = { is: 'green', until: 0, since: 0 };
  private turnLight(is: Light): void {
    const span = LIGHTS[is], n = typeof span === 'number' ? span : span[0] + Math.floor(this.rand() * (span[1] - span[0]));
    this.light = { is, since: this.played, until: this.played + n };
    for (const r of this.races.values()) r.still = null;
    this.host.changed();
  }
  override placed(_s: Seat, x: number, y: number, z: number, _id: number): void { if (this.mod === 'crumble') this.crumbs.push({ x, y, z, at: this.played + CRUMBLE }); }
  private crumble(): void {
    while (this.crumbs.length && this.crumbs[0].at <= this.played) {
      const c = this.crumbs.shift()!;
      if (!this.wasPlaced(c.x, c.y, c.z)) continue;
      this.server.setQuietly(c.x, c.y, c.z, 0);
      this.server.fxAt('puff', c.x + 0.5, c.y + 0.5, c.z + 0.5, 5);
    }
  }
  /** TNT from above, a few steps ahead of somebody. */
  private rain(): void {
    const all = this.inIt.filter((s) => s.up && this.body(s)), s = all[Math.floor(this.rand() * all.length)], p = s && this.body(s);
    if (!p) return;
    const far = 2 + this.rand() * 6, x = Math.floor(p.x + (this.rand() - 0.5) * 5), z = Math.floor(p.z - far);
    this.server.entities.lightTnt(x, Math.floor(p.y) + 13, z, blockByName('blockbound:tnt')!.id, 46);
    this.server.sound('entity.tnt.primed', x, p.y + 10, z);
  }
  private missiles: { id: number; until: number }[] = [];
  /** Arrows out of the walls, by the clock. They push; they do not hurt. */
  private shots(t: number): void {
    for (const b of this.places.bows) {
      const [every, speed] = (b.tag ?? '60,1.1').split(',').map(Number);
      if ((t + (b.of ?? 0)) % every) continue;
      const a = this.server.entities.spawnArrow(b.x, b.y, b.z), yaw = b.yaw ?? 0;
      a.shoot(-Math.sin(yaw), 0.08, -Math.cos(yaw), speed, 2, () => this.rand());
      a.punch = 1;
      this.server.sound('entity.arrow.shoot', b.x, b.y, b.z, 0.7, 1);
      this.missiles.push({ id: a.id, until: t + 50 });
    }
    while (this.missiles.length && this.missiles[0].until <= t) { const a = this.server.entities.arrows.get(this.missiles.shift()!.id); if (a) this.server.entities.remove(a); }
  }

  // --- The end of a round ------------------------------------------------------------------------------------

  protected onTime(): void { this.over(); }
  private over(): void {
    if (this.phase !== 'play') return;
    for (const s of this.inIt) if (this.raceOf(s).done === null) { s.missed++; if (!s.bot) this.news({ what: 'line', text: this.raceOf(s).out ? 'No points for this round' : 'Time is up! No points for this round' }, s); }
    const sides = [...new Set(this.inIt.map((s) => s.team))], n = (t: TeamId) => this.inIt.filter((s) => s.team === t).reduce((a, s) => a + s.score - (this.gained.get(s) ?? 0), 0);
    const most = Math.max(...sides.map(n)), first = most > 0 ? sides.filter((t) => n(t) === most) : [];
    this.endRound(first.length === 1 ? first : [], 0);
  }
  protected override onOut(): void { if (!this.inIt.some((s) => s.up)) this.over(); }
  override sideScore(t: TeamId): number { return this.inIt.filter((s) => s.team === t).reduce((a, s) => a + s.score, 0); }
  /** More points first; then whoever got across more often, and then faster. */
  protected override rank(a: Seat, b: Seat): number { const best = (s: Seat) => Math.min(Infinity, ...Object.values(s.times)); return b.score - a.score || b.finishes - a.finishes || (best(a) === best(b) ? 0 : best(a) - best(b)); }
  /** Who is ahead right now: those who are through by place, then by how far they are. */
  order(): Seat[] { return [...this.inIt].sort((a, b) => { const p = this.raceOf(a), q = this.raceOf(b); return (p.place || 99) - (q.place || 99) || q.far - p.far || 0; }); }
  protected override lined(): Seat[] { return this.phase === 'play' ? this.order() : this.sided ? this.inIt : this.standings(); }

  // --- What is shown ---------------------------------------------------------------------------------------------

  task(s: Seat | undefined): string {
    if (this.phase === 'count') return this.mod ? `${MODS[this.mod].name}: ${MODS[this.mod].about}` : this.info_.wool ? 'Get to the other side. You have wool to build with' : 'Get to the other side. Falling means back to the start';
    const r = s && this.raceOf(s);
    if (!r) return 'Race to the other side';
    if (r.done !== null) return `You are through as ${nth(r.place)}!`;
    if (!s.up) return 'You are out of this round';
    if (r.far > 0.95) return 'Hit a chicken!';
    return this.info_.hint;
  }
  protected override note(s: Seat): string | undefined {
    if (this.phase === 'done') return `${s.finishes} of ${this.rounds} through`;
    const r = this.races.get(s.id);
    if (!r || this.phase === 'count' || this.phase === 'ready') return undefined;
    return r.done !== null ? `${(r.done / 20).toFixed(1)}s` : r.out ? 'out' : this.phase === 'over' ? 'not through' : `${Math.round(r.far * 100)}%`;
  }
  protected override extra(s: Seat | undefined): Partial<MatchViewM> {
    if (this.phase !== 'play' && this.phase !== 'count') return {};
    const r = s && this.races.get(s.id), mod = this.mod ? { mod: MODS[this.mod].name } : {};
    return {
      race: { ticks: this.phase === 'count' ? 0 : r?.done ?? this.played, of: this.inIt.length, place: s && this.phase === 'play' ? r?.place || this.order().indexOf(s) + 1 : 0, all: this.inIt.map((o) => ({ id: o.id, far: Math.round(this.raceOf(o).far * 100), ...(this.raceOf(o).done !== null ? { done: true as const } : {}), ...(this.raceOf(o).out ? { out: true as const } : {}) })), ...mod, ...(this.mod === 'lights' && this.phase === 'play' ? { light: this.light.is } : {}), ...(r?.done != null ? { done: true as const } : {}) },
    };
  }
  brain(s: Seat): Player { return new RaceBrain(this, s, this.choice.level); }
}
