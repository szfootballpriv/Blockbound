import type { BotClient } from '../../bot/BotClient';
import type { Brain } from '../../bot/Brain';
import type { BattleBox } from '../games/battleBox';
import type { BoxKit, TeamId } from '../games';
import type { Seat } from '../match';
import { LEARNS, Study, Ways, clamp } from '../../bot/study';
import { LOCKED } from '../games/battleBox';
import { findCover, type Cover } from './cover';

/**
 * What a side is doing:
 * - `poke`: behind cover on its own half, shooting at whoever shows;
 * - `gather`: closing up behind the cover nearest the middle;
 * - `push`: all at once, all at the same one;
 * - `hold`: fewer than the others: back, together, and make them come;
 * - `stop`: the others are filling the middle;
 * - `fill`: nobody is left to stop it, or there is no time left for anything else.
 */
export type Call = 'poke' | 'gather' | 'push' | 'hold' | 'stop' | 'fill';
/**
 * How a side means to play a round: shots from cover first; in two halves,
 * left and right; cover as near to the middle as there is; in at once; far
 * back, each on another side, until the others come; two of them round by
 * the wall; or there when the middle opens, one at the wool and the others
 * round it.
 */
export const OPENINGS = ['poke', 'split', 'forward', 'early', 'ambush', 'round', 'wool'] as const;
export type Opening = (typeof OPENINGS)[number];
/** When they go in, in seconds: from, to. */
const GO_IN: Readonly<Record<Opening, readonly [number, number]>> = { poke: [19, 29], split: [17, 26], forward: [13, 21], early: [6, 10], ambush: [30, 38], round: [9, 15], wool: [7.5, 9] };
const blank = (): Lesson => ({ went: null, until: 0, settled: false, wool: null, back: 0, backs: 0, lead: null });
/** How much each is liked, with nothing known of the others. */
const LIKED: Readonly<Record<Opening, number>> = { poke: 1.5, split: 1.1, forward: 0.9, early: 0.6, ambush: 0.6, round: 0.9, wool: 0.7 };

/** What a side remembers of one round of the others (and of the people on its own side); times in seconds. */
interface Lesson {
  /** When most of them came to the middle of their own accord; or else until when it was clear that they had not (then somebody was upon them, or it was over). */
  went: number | null; until: number; settled: boolean;
  /** When they had their first wool there, with somebody left to stop them. */
  wool: number | null;
  /** How far from the middle they were between the eighth second and the twentieth. */
  back: number; backs: number;
  /** When a real player of this side went in. */
  lead: number | null;
}
export interface Member { seat: Seat; me: BotClient; fighter: Brain; /** Listens to the others (the better, the more often). */ listens: boolean }

const covers = new Map<string, { list: Cover[]; look: Generator<void> | null }>();
const SECOND = 20;
/** One more thing said to a side's own people at most this often. */
const TALK = 5 * SECOND;

/**
 * What a side of bots knows together and has agreed on. It is what people
 * say to each other over voice chat: "two at the left wall", "that one is
 * hurt", "push now", "I fill". Nobody in it knows anything that not one of
 * them has seen, heard or been told by the display everybody has.
 */
export class BoxTeam {
  private static all = new WeakMap<BattleBox, Map<TeamId, BoxTeam>>();
  static of(m: BattleBox, team: TeamId): BoxTeam {
    let t = BoxTeam.all.get(m);
    if (!t) BoxTeam.all.set(m, t = new Map());
    let o = t.get(team);
    if (!o) t.set(team, o = new BoxTeam(m, team));
    return o;
  }

  call: Call = 'poke';
  focus: string | null = null;
  /** Where each of the others was last known to be (tick of the round). */
  readonly seen = new Map<string, { x: number; y: number; z: number; at: number }>();
  readonly members = new Map<Seat, Member>();
  /** Who sees to the wool. */
  workers: Seat[] = [];
  private posts = new Map<Seat, { cover: Cover; until: number }>();
  opening: Opening = 'poke';
  /** Opens every round like this and learns nothing, for measuring. */
  always: Opening | null = null;
  /** What they have found out about everybody of the other side, and about how the other side plays. */
  readonly study = new Study();
  readonly ways = new Ways(OPENINGS);
  private readonly lessons: Lesson[] = [];
  private lesson: Lesson = blank();
  /** Where the others like to stand, on each map. */
  private readonly lairs = new Map<string, { x: number; y: number; z: number }[]>();
  /** Those who go round by the wall. */
  readonly goers = new Set<Seat>();
  private pushAt = 0;
  private since = 0;
  private round = -1;
  private thought = -99;
  private side = 1;

  private constructor(readonly match: BattleBox, readonly team: TeamId) {}

  /** The southern side looks north; for the other all is turned about the middle. */
  get turn(): 1 | -1 { return this.match.end(this.team) ? -1 : 1; }
  at(x: number, z: number): { x: number; z: number } { const [cx, , cz] = this.match.square[4]; return { x: cx + 0.5 + this.turn * x, z: cz + 0.5 + this.turn * z }; }
  /** How a place looks from this side: right of the middle, and towards the own room. */
  from(x: number, z: number): { x: number; z: number } { const [cx, , cz] = this.match.square[4]; return { x: this.turn * (x - cx - 0.5), z: this.turn * (z - cz - 0.5) }; }

  private get covers(): Cover[] { return covers.get(this.match.map)?.list ?? []; }
  /** Have a look at the arena while everybody still picks a kit: a little each tick, once for a map. */
  survey(all = false): void {
    let c = covers.get(this.match.map);
    if (!c) {
      const [cx, , cz] = this.match.square[4], list: Cover[] = [];
      covers.set(this.match.map, c = { list, look: findCover(this.match.server.world, cx, this.floor, cz, list, this.wide, this.long) });
    }
    while (c.look) { if (c.look.next().done) c.look = null; if (!all) return; }
  }
  private get floor(): number { return this.match.marks('line')[0].y; }
  /** From the middle to the side, and to the glass of one's own room. */
  get wide(): number { const z = this.match.zones('build')[0]; return (z.x1 - z.x0) / 2; }
  get long(): number { const z = this.match.zones('build')[0]; return (z.z1 - z.z0) / 2 + 1; }

  // --- Thinking it over --------------------------------------------------------------------

  /** Everybody tells what they know; four times a second it is made something of. */
  tick(who: Member): void {
    const m = this.match, now = m.played;
    this.members.set(who.seat, who);
    if (this.round !== m.round) this.fresh();
    for (const { r, b } of who.fighter.known(who.me)) {
      const old = this.seen.get(r.playerId), at = now - b.stale;
      if (b.stale < 60 && (!old || at > old.at)) this.seen.set(r.playerId, { x: b.x, y: b.y, z: b.z, at });
    }
    if (now - this.thought >= 5 || now < this.thought) { this.thought = now; this.think(now); }
  }

  /** While they stand behind the glass: a word about what the last rounds were like, and what to do now. */
  prepare(): void { if (this.round !== this.match.round && this.match.timer < 90) { this.fresh(); this.tellPlan(); } }

  /** How much they make of what they know: nothing in the first two rounds, more and more after that. */
  private get sure(): number { return this.always ? 0 : clamp((this.lessons.length - 1) / 3) * LEARNS[this.match.choice.level]; }
  /** What the others are like: do they come at once, or never; do they go for the wool early; and how soon do our own people go in? */
  manner(): { rush: number; slow: number; wool: number; lead: number | null } {
    const l = this.lessons, k = this.long / 20, leads = l.map((o) => o.lead).filter((v): v is number => v !== null);
    // (Half a round of nothing known goes with it: one round is no habit yet.)
    const mean = (f: (o: Lesson) => number | null) => { const v = l.map(f).filter((n): n is number => n !== null); return v.reduce((a, b) => a + b, 0) / (v.length + 0.5); };
    return {
      rush: mean((o) => (o.went !== null ? clamp((20 - o.went) / 6) : o.until >= 17 ? 0 : null)),
      slow: mean((o) => (o.went !== null ? clamp((o.went - 21) / 6) : o.until >= 22 ? 1 : o.backs > 20 ? clamp((o.back / o.backs / k - 9) / 4) * 0.7 : null)),
      wool: mean((o) => clamp((26 - (o.wool ?? 40)) / 10)), lead: leads.length >= Math.max(2, l.length * 0.6) ? leads.reduce((a, b) => a + b, 0) / leads.length : null,
    };
  }
  /** Which of the kits that are left: any, but rather what is good against how the others play. */
  likes(free: readonly BoxKit[]): BoxKit | null {
    const y = this.manner(), k = this.sure, w = free.map((kit) => 1 + k * ({ gadgeteer: y.rush * 1.5, scrapper: y.rush * 0.8, healer: y.rush * 0.3, flanker: y.slow * 1.4 + y.wool * 0.6, sharpshooter: y.slow * 0.8 } as Record<BoxKit, number>)[kit]);
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    return free.find((_, i) => (r -= w[i]) <= 0) ?? free.at(-1) ?? null;
  }
  private suits(o: Opening): number {
    const k = this.sure, y = this.manner(), w = (v: number) => 1 + (v - 1) * k, many = this.match.inIt.filter((s) => s.team === this.team).length, soon = y.lead !== null && y.lead < 13 ? 1 : 0;
    if (many < 2 && (o === 'split' || o === 'round')) return 0;
    // (Measured: tools/boxlearn.tool.ts.)
    const v = { poke: 1 + y.rush * 0.5 - y.slow * 0.2, split: 1 + y.rush * 0.2 + y.slow * 1.6, forward: 1 - y.rush * 0.5 + y.wool * 0.4, early: 1 + y.slow - y.rush * 0.3 + soon * 1.5, ambush: 1 + y.rush * 1.1 - y.slow * 0.4 - soon * 0.9, round: 1 + y.rush * 0.6 + y.slow * 0.7, wool: 1 + y.slow * 1.3 + y.rush * 0.5 }[o];
    return LIKED[o] * Math.max(0.05, w(v));
  }

  /** Before the glass goes: what are we going to do? */
  private fresh(): void {
    const again = this.round > 0;
    if (again) {
      // How did that go, and what was it like?
      const won = this.match.won.at(-1);
      this.ways.result(won === this.team ? 1 : won === '' ? -0.2 : -1);
      this.lessons.push(this.lesson);
      this.study.round();
    }
    this.lesson = blank();
    this.goers.clear();
    this.round = this.match.round;
    this.seen.clear(); this.posts.clear();
    this.workers = []; this.focus = null; this.thought = -99;
    this.call = 'poke'; this.since = 0;
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.opening = this.always ?? this.ways.pick((o) => this.suits(o), LEARNS[this.match.choice.level]);
    const [a, b] = GO_IN[this.opening], lead = this.manner().lead;
    this.pushAt = (a + Math.random() * (b - a)) * SECOND;
    // A real player of theirs always goes in at about the same time: they go along.
    if (lead !== null && this.sure > 0.15 && this.opening !== 'wool' && lead * SECOND < this.pushAt) this.pushAt = Math.max(4, lead - 1) * SECOND;
    this.survey(true);
  }

  /** Those of the side who are still in it, bots and people, and how many the others have left (it says so on top of the screen). */
  mates(): Seat[] { return this.match.inIt.filter((s) => s.team === this.team && s.up); }
  get foes(): number { return this.match.inIt.filter((s) => s.team !== this.team && s.up).length; }
  health(s: Seat): number { const p = this.match.body(s); return p ? p.stats.health + p.stats.absorption : 0; }
  body(s: Seat): { x: number; y: number; z: number } | null { return this.match.body(s) ?? null; }
  /** Where the others are, as far as anybody knows. */
  spotted(age: number): { id: string; x: number; y: number; z: number }[] {
    const now = this.match.played;
    return [...this.seen].filter(([id, s]) => now - s.at < age && this.match.seat(id)?.up).map(([id, s]) => ({ id, x: s.x, y: s.y, z: s.z }));
  }
  /** How far the nearest of them was last known to be from a place. */
  clear(x: number, z: number, age = 60): number { return Math.min(99, ...this.spotted(age).map((f) => Math.hypot(f.x - x, f.z - z))); }

  /** What the round shows of the others, as far as anybody has seen it. */
  private note(now: number, theirs: number, foes: number, leads: boolean): void {
    const l = this.lesson, s = now / SECOND, all = this.spotted(12).map((f) => ({ f, q: this.from(f.x, f.z) })), k = this.long / 20;
    if (!foes) return;
    if (!l.settled) { l.until = s; if (all.filter(({ q }) => q.z > -3 * k).length >= Math.max(1, Math.ceil(foes / 2))) { l.went = s; l.settled = true; } else if (this.call === 'push' || this.call === 'fill' || foes < 3) l.settled = true; }
    if (l.wool === null && theirs > 0) l.wool = s;
    if (l.lead === null && leads) l.lead = s;
    if (s > 8 && s < 20) for (const { q } of all) { l.back += Math.max(0, -q.z); l.backs++; }
    if (now % 60 < 5 && s > 4 && s < 26) for (const { f, q } of all) if (q.z < -3) { const m = this.match.map; let a = this.lairs.get(m); if (!a) this.lairs.set(m, a = []); a.push({ x: f.x, y: f.y, z: f.z }); if (a.length > 40) a.shift(); }
  }

  private think(now: number): void {
    const m = this.match, mine = this.mates(), foes = this.foes, left = m.timer, [cx, , cz] = m.square[4], mid = { x: cx + 0.5, z: cz + 0.5 };
    const ours = m.holding(this.team), theirs = m.square.length - ours - m.square.filter((_, i) => m.standsOn(i) === 'none' || m.standsOn(i) === 'white').length;
    const ahead = mine.length - foes, near = this.spotted(40).filter((f) => Math.hypot(f.x - mid.x, f.z - mid.z) < 4.6).length, was = this.call;
    // A person of the side who goes for it is not left alone.
    const leads = mine.some((s) => !s.bot && (() => { const p = this.body(s), q = p && this.from(p.x, p.z); return !!q && (q.z < 2.5 || Math.max(Math.abs(q.x), Math.abs(q.z)) < 4.2); })());
    const hurt = this.spotted(50).some((f) => { const s = m.seat(f.id); return !!s && this.health(s) <= 5; }), well = mine.reduce((n, s) => n + this.health(s), 0) / Math.max(1, mine.length);
    let call: Call = this.call;
    this.note(now, theirs, foes, leads);
    const quick = this.sure > 0.2 && this.manner().wool > 0.4, caught = this.opening === 'ambush' && this.spotted(12).filter((f) => this.from(f.x, f.z).z > -2).length >= Math.max(1, Math.ceil(foes / 2));
    if (!foes) call = 'fill';
    else if (m.open && left < 11 * SECOND && ours <= theirs) call = 'fill';
    else if (m.open && (theirs >= (quick ? 3 : 6) || (theirs >= 3 && near && theirs > ours))) call = 'stop';
    else if (this.call === 'poke') {
      if (this.opening === 'round' && !this.goers.size && now >= this.pushAt && mine.length > 1) {
        // Two of them round by the wall; the others go in when those are there.
        const good = { flanker: 0, scrapper: 1, gadgeteer: 2, healer: 3, sharpshooter: 4 } as Record<string, number>;
        for (const s of mine.filter((o) => o.bot).sort((p, q) => (good[p.kit ?? ''] ?? 2) - (good[q.kit ?? ''] ?? 2)).slice(0, mine.length > 3 ? 2 : 1)) this.goers.add(s);
        this.pushAt = now + 4.5 * SECOND;
      } else if (caught) call = 'push';
      else if (now >= this.pushAt || leads || (ahead >= 2 && now > 8 * SECOND) || (ahead >= 1 && now > 12 * SECOND) || (hurt && well > 13 && now > 14 * SECOND)) call = leads || ahead >= 1 || this.opening === 'early' || this.opening === 'round' || this.opening === 'wool' ? 'push' : 'gather';
      else if (ahead <= -1) call = 'hold';
    } else if (this.call === 'gather') {
      const spots = mine.map((s) => this.body(s)).filter((p) => !!p), mx = spots.reduce((n, p) => n + p!.x, 0) / spots.length, mz = spots.reduce((n, p) => n + p!.z, 0) / spots.length;
      const close = spots.filter((p) => Math.hypot(p!.x - mx, p!.z - mz) < 6.5).length;
      if (ahead <= -1 && !leads) call = 'hold'; else if (close >= spots.length - 1 || now - this.since > 4 * SECOND) call = 'push';
    } else if (this.call === 'push') {
      // It went badly: back, while there is still somebody to go back.
      if (ahead <= -2 || (ahead === -1 && well < 9)) { if (now - this.since > 3 * SECOND && left > 16 * SECOND && !leads) call = 'hold'; }
    } else if (this.call === 'hold') {
      if (ahead >= 0 || leads || (well > 17 && ahead === -1 && now - this.since > 9 * SECOND)) call = 'gather';
    } else if (now - this.since > 2.5 * SECOND) call = ahead >= 0 || left < 16 * SECOND ? 'push' : 'hold';
    if (call !== was) { this.call = call; this.since = now; this.posts.clear(); this.tellIt(was); }
    this.pick(mid);
    this.assign(mine, foes, ahead, left, theirs, ours, mid);
  }

  /** The one to go for: near to most, hurt, or at the wool. */
  private pick(mid: { x: number; z: number }): void {
    let best: string | null = null, least = Infinity;
    const mine = this.mates().map((s) => this.body(s)).filter((p) => !!p);
    for (const f of this.spotted(50)) {
      const s = this.match.seat(f.id)!, d = mine.map((p) => Math.hypot(p!.x - f.x, p!.z - f.z)).sort((a, b) => a - b);
      let w = (d[0] + (d[1] ?? d[0])) / 2 + this.health(s) * 0.45;
      if (this.match.open && Math.hypot(f.x - mid.x, f.z - mid.z) < 3.2) w -= 5;
      if (f.id === this.focus) w -= 3;
      // Whoever has put out most of them so far, rather than somebody else.
      w -= Math.min(2.5, s.kills / Math.max(1, this.lessons.length)) * 2.4 * this.sure;
      if (w < least) { least = w; best = f.id; }
    }
    this.focus = best;
  }

  /** Who sees to the wool: nobody while there is a fight to be won first. */
  private assign(mine: Seat[], foes: number, ahead: number, left: number, theirs: number, ours: number, mid: { x: number; z: number }): void {
    let want = 0;
    const calm = this.clear(mid.x, mid.z) > 7;
    if (!this.match.open) want = 0;
    else if (!foes) want = 4;
    else if (this.call === 'fill') want = Math.max(1, Math.ceil(mine.length / 2));
    // There first: one at the wool, the others round it.
    else if (this.opening === 'wool' && this.call === 'push' && ahead >= 0 && this.match.played < LOCKED + 16 * SECOND && this.clear(mid.x, mid.z, 30) > 4.5) want = calm && mine.length > 2 ? 2 : 1;
    // Their wool must not get there.
    else if (theirs >= 7) want = 2;
    else if (theirs >= 5 && calm) want = 1;
    // More of us than of them: the last ones first (each is worth points), but not for ever. One works, the rest keep watch.
    else if (this.call === 'push' && calm && ((ahead >= 2 && (left < 32 * SECOND || !this.spotted(120).length)) || (ahead >= 1 && left < 26 * SECOND))) want = 1;
    // Late, and nobody has any: a few of one's own win it.
    else if (left < 20 * SECOND && calm && ours <= theirs + 1) want = 1;
    if (!want) { this.workers = []; return; }
    const able = mine.filter((s) => s.bot && this.members.has(s)).map((s) => { const p = this.body(s)!; return { s, w: Math.hypot(p.x - mid.x, p.z - mid.z) + (this.clear(p.x, p.z, 30) < 4 ? 9 : 0) + (this.health(s) < 7 && foes ? 6 : 0) - (this.workers.includes(s) ? 4 : 0) }; });
    this.workers = able.sort((a, b) => a.w - b.w).slice(0, want).map((o) => o.s);
  }

  // --- Where to be -----------------------------------------------------------------------------

  /** The cover for one of the side, by what they are good for and what is agreed. No two behind the same. */
  post(s: Seat): { x: number; y: number; z: number; px: number; pz: number } | null {
    const now = this.match.played, old = this.posts.get(s), [cx, , cz] = this.match.square[4], t = this.turn;
    let cover = old && old.until > now ? old.cover : null;
    if (!cover) {
      const p = this.body(s);
      if (!p || !this.covers.length) return null;
      const here = this.from(p.x, p.z), kit = s.kit, i = this.mates().indexOf(s);
      // (All of it for an arena of 15 by 20; in a longer one farther apart.)
      const k = this.long / 20, kx = this.wide / 15;
      let z = { scrapper: 6.5, flanker: 6.5, gadgeteer: 7.5, healer: 10.5, sharpshooter: 10 }[kit as string] ?? 8, x = 0, loose = 1;
      if (this.opening === 'forward' && this.call === 'poke') z -= 1.5;
      if (this.opening === 'split' && this.call === 'poke') x = (i % 2 ? -1 : 1) * 7;
      if (this.opening === 'ambush' && this.call === 'poke') { z += 3; x = (i % 2 ? -1 : 1) * (i > 1 ? 10 : 5); loose = 1.3; }
      if (this.call === 'gather') { z = 5.5; x = this.side * 5; loose = 1.6; }
      if (this.call === 'hold') { z = 12; x = here.x * 0.5; loose = 1.3; }
      if (kit === 'flanker' && this.call === 'poke' && this.opening !== 'ambush') x = this.side * 11;
      z *= k; x *= kx;
      const others = [...this.posts].filter(([o, q]) => o !== s && o.up && q.until > now).map(([, q]) => q.cover);
      let least = Infinity;
      for (const c of this.covers) {
        const w = Math.abs(c.z - z) + Math.abs(c.x - x) * 0.35 * loose + Math.hypot(c.x - here.x, c.z - here.z) * 0.3 + (c.y > 2 ? (kit === 'sharpshooter' ? -1.5 : 3) : 0) + (others.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 2.4) ? 9 : 0) + (old && c === old.cover ? 4 : 0) + Math.random() * 3.5;
        if (w < least) { least = w; cover = c; }
      }
      // People do not stay behind the same wall for a whole round.
      this.posts.set(s, { cover: cover!, until: now + (6 + Math.random() * 7) * SECOND });
    }
    const at = (n: number, c: number) => c + 0.5 + t * n;
    return { x: at(cover!.x, cx), y: this.floor + cover!.y, z: at(cover!.z, cz), px: at(cover!.px, cx), pz: at(cover!.pz, cz) };
  }
  /** Where to look for those nobody has seen for a while: behind the cover on their half. */
  haunt(): { x: number; z: number; y?: number } {
    const known = this.spotted(160);
    if (known.length && Math.random() < 0.7) { const f = known[Math.floor(Math.random() * known.length)]; return { x: f.x, z: f.z, y: f.y }; }
    const lairs = this.sure > 0.2 ? this.lairs.get(this.match.map) : undefined;
    if (lairs?.length && Math.random() < 0.6) return lairs[Math.floor(Math.random() * lairs.length)];
    const all = this.covers, c = all[Math.floor(Math.random() * all.length)];
    return c ? { ...this.at(-c.x, -c.z), y: this.floor + c.y } : this.at(0, -8);
  }
  /** The way round: along the wall, past the middle, and at them from the side. */
  get flank(): 1 | -1 { return this.side < 0 ? -1 : 1; }

  // --- What is said ------------------------------------------------------------------------------

  /** What they make of the last rounds, said once by one of them, and not before every round. */
  private tellPlan(): void {
    const m = this.match, by = this.mates().find((s) => s.bot && this.members.has(s)), y = this.manner(), o = this.opening;
    if (this.sure < 0.2 || !by || !this.mates().some((s) => !s.bot) || this.round - this.told < 2) return;
    const words = o === 'ambush' && y.rush > 0.4 ? 'They rush us every time. Stay back and let them come' : o === 'wool' && y.slow > 0.4 ? 'They always sit back. Let us take the wool right away' : o === 'round' && y.slow > 0.4 ? 'They hide behind cover. Two of us go round' : y.wool > 0.5 ? 'They go for the wool early. Watch the middle'
      : this.ways.worth(o) > 0.5 ? 'That worked well, same again' : this.ways.past.length > 1 && !m.won.includes(this.team) ? 'This is not working. We try something else' : null;
    if (!words) return;
    this.told = this.round;
    m.toSide(this.team, by, words);
  }
  private told = -9;
  private said = -999;
  private tellIt(was: Call): void {
    const now = this.match.server.tickCount, by = this.mates().find((s) => s.bot);
    if (!by || now - this.said < TALK || !this.mates().some((s) => !s.bot) || !this.foes) return;
    const words = ({ poke: null, gather: 'Get together, we push in a moment', push: was === 'gather' || was === 'poke' ? 'Push! All together' : 'Go, go!', hold: 'Back! Stay together behind cover', stop: 'They are filling the middle, stop them!', fill: 'Fill the middle now, no time left!' } as const)[this.call];
    if (!words) return;
    this.said = now;
    // (Not into what somebody is saying just now.)
    if (this.match.tick - (this.match.spoke.get(this.team)?.at ?? -99) >= 30) this.match.toSide(this.team, by, words);
  }
}
