import type { BotClient, Player } from '../../bot/BotClient';
import type { BotLevel } from '../../pvp/kit';
import { GO_X, GO_Z, placeAt, rowsAt, sideAt, type Glider } from '../../world/gliding';
import type { HoleWall } from '../games/holeWall';
import type { Seat } from '../match';
import { LEARNS, Ways } from '../../bot/study';
import { CELLS, EDGE, FLOOR, HALF, SPAN, passAt, type Seen } from '../walls';

/**
 * How good a bot is at it: how long it takes to notice a wall, how long it
 * thinks one cell of the floor takes it (the more, the sooner it sets off),
 * how often it takes one wall for harmless until it is almost there, how
 * often it is a block off with its holes, how often it misses its jump,
 * whether it runs, and how exactly it stands.
 */
const WITS: Record<BotLevel, { sees: number; pace: number; blind: number; late: number; off: number; miss: number; runs: boolean; near: number }> = {
  easy: { sees: 40, pace: 6, blind: 0.2, late: 1.1, off: 0.2, miss: 0.25, runs: false, near: 0.24 }, normal: { sees: 26, pace: 6, blind: 0.1, late: 1.4, off: 0.09, miss: 0.12, runs: true, near: 0.2 },
  hard: { sees: 15, pace: 6, blind: 0.035, late: 1.9, off: 0.03, miss: 0.04, runs: true, near: 0.15 }, expert: { sees: 8, pace: 5, blind: 0.005, late: 3, off: 0.004, miss: 0.01, runs: true, near: 0.1 },
};
/** So many ticks back it compares to know how fast one goes. */
const PAST = 12;
const STEPS = 30, FULL = (1 << HALF * 2 + 1) - 1;
const NEIGHBOURS = [0, 1, -1, SPAN, -SPAN] as const;

/** Keeps out of the way of walls: looks at where they are and how they go, and walks to where there is a hole. */
export class WallBrain implements Player {
  private readonly w: (typeof WITS)[BotLevel];
  /** What it thinks of each wall: it has not understood it, or will jump too late. */
  private minds = new Map<number, { blind: boolean; off: number; miss: boolean }>();
  /** Where it likes to be when nothing comes: everybody somewhere else. */
  private home = { x: 0, z: 0, until: 0 };
  private jumped = -99;
  /** Where it means to be when nothing comes, one way or another each round. */
  private readonly ways = new Ways(['about', 'middle', 'rim', 'by others'] as const);
  spot: 'about' | 'middle' | 'rim' | 'by others' = 'about';
  private round = 0;
  private lasted = 0;
  /** So many rounds a wall has got it: it looks out better each time. */
  private wiser = 0;
  constructor(private match: HoleWall, private seat: Seat, private level: BotLevel) { this.w = WITS[level]; }
  renewed(): void { this.minds.clear(); this.home.until = 0; }
  private plan(): void {
    const m = this.match, k = LEARNS[this.level];
    if (this.round) { const share = this.lasted / Math.max(1, m.lastPlayed); this.ways.result(share * 2 - 1, this.spot); if (share < 0.98) this.wiser = Math.min(3, this.wiser + 1); }
    this.round = m.round; this.lasted = 0;
    this.spot = this.ways.pick((w) => (w === 'about' ? 1.4 : w === 'rim' ? 0.6 : 1), k);
  }
  private likes(): { x: number; z: number } {
    const m = this.match, a = Math.random() * 6.3, r = this.spot === 'middle' ? Math.random() * 2.2 : this.spot === 'rim' ? 4 + Math.random() * 2 : Math.random() * 5.5;
    if (this.spot === 'by others') { const all = m.inIt.filter((s) => s.up && s !== this.seat), b = all.length ? m.body(all[Math.floor(Math.random() * all.length)]) : undefined; if (b) return { x: Math.max(-FLOOR, Math.min(FLOOR, Math.round(b.x - m.field.x))), z: Math.max(-FLOOR, Math.min(FLOOR, Math.round(b.z - m.field.z))) }; }
    return { x: Math.round(Math.cos(a) * r), z: Math.round(Math.sin(a) * r) };
  }

  /** A wall as it seems to be: here, this fast, on and on. */
  private seem(g: Glider, now: number, off: number): Seen | null {
    const d = placeAt(g, now), side = d === null ? null : sideAt(g, now);
    if (d === null || side === null) return null;
    const t0 = Math.max(g.way[0], now - PAST), before = placeAt(g, t0) ?? d, v = now > t0 && (!g.turn || t0 < g.turn.from || t0 >= g.turn.to) ? (d - before) / (now - t0) : 0.15, rows = rowsAt(g, now).map((r) => (off > 0 ? (r << 1 | 1) & FULL : off < 0 ? r >> 1 | 1 << HALF * 2 : r));
    // One that stands still may go on any moment.
    const still = Math.abs(v) < 0.02, mean = Math.max(0.12, (d - g.way[1]) / Math.max(1, now - g.way[0]));
    return { at: (t) => ({ d: still ? d + Math.max(0, t - now - 16) * mean : d + v * (t - now), side, rows }) };
  }
  private mind(g: Glider): { blind: boolean; off: number; miss: boolean } { const k = 0.8 ** (this.wiser * LEARNS[this.level]); let m = this.minds.get(g.id); if (!m) this.minds.set(g.id, m = { blind: Math.random() < this.w.blind * k, off: Math.random() < this.w.off * k ? (Math.random() < 0.5 ? 1 : -1) : 0, miss: Math.random() < this.w.miss * k }); return m; }

  play(me: BotClient): void {
    const m = this.match, p = me.physics, now = m.tick, f = m.field;
    me.input.releaseAll();
    if (m.phase !== 'play' || !this.seat.up || p.y < f.y - 1.5) return;
    if (this.round !== m.round) this.plan();
    this.lasted = m.played;
    const along = (side: 0 | 1 | 2 | 3) => (side % 2 === 0 ? (p.z - f.z) * GO_Z[side] : (p.x - f.x) * GO_X[side]), lat = (side: number) => (side % 2 === 0 ? p.x - f.x : p.z - f.z);
    // --- What it sees
    const seen: Seen[] = [], names: string[] = [];
    let close: { g: Glider; side: 0 | 1 | 2 | 3; gap: number; v: number; rows: readonly number[] } | null = null;
    for (const g of f.all) {
      const d = placeAt(g, now), side = d === null ? null : sideAt(g, now);
      if (d === null || side === null || now - g.way[0] < this.w.sees) continue;
      const before = placeAt(g, now - 3) ?? d, v = (d - before) / 3, a = along(side), gap = v < 0 ? d - a : a - d, mind = this.mind(g);
      // (One that is past, and does not look as if it came back.)
      if (gap > 0.2 && (!close || gap < close.gap)) close = { g, side, gap, v: Math.abs(v), rows: rowsAt(g, now) };
      if (mind.blind && gap > this.w.late) continue;
      const off = gap > this.w.late ? mind.off : 0, s = this.seem(g, now, off);
      if (s && (Math.abs(d) < EDGE || d < 0 || v < 0)) { seen.push(s); names.push(`${g.id}${off > 0 ? '+' : off < 0 ? '-' : ''}`); }
    }
    const yaw = (x: number, z: number) => Math.atan2(-x, -z);
    // --- Where to
    const x = Math.round(p.x - f.x), z = Math.round(p.z - f.z), cx = Math.max(-FLOOR, Math.min(FLOOR, x)), cz = Math.max(-FLOOR, Math.min(FLOOR, z)), c = (cz + FLOOR) * SPAN + cx + FLOOR;
    let to = { x: cx, z: cz }, hurry = false;
    const plan = m.ahead(seen, names.join(), this.w.pace, STEPS), n = Math.min(STEPS - 2, Math.floor((now - plan.at) / this.w.pace)), last = plan.look.last, shut = plan.look.shut;
    const press = close && close.gap < 1.15 && !passAt(close.rows, Math.round(lat(close.side)) + HALF) ? close : null;
    if (press) {
      // It has them already: along the wall to the next hole, and away from it as fast as they can.
      const i = Math.round(lat(press.side)), free = (k: number) => Math.abs(k) <= FLOOR && passAt(press.rows, k + HALF) !== 0;
      let best = 99;
      for (let k = -FLOOR; k <= FLOOR; k++) if (free(k) && Math.abs(k - lat(press.side)) < Math.abs(best - lat(press.side))) best = k;
      if (best !== 99) { const sx = GO_X[press.side], sz = GO_Z[press.side], on = Math.abs(best - i) > 0 ? 0.7 : 0; to = press.side % 2 === 0 ? { x: best, z: p.z - f.z + sz * on } : { x: p.x - f.x + sx * on, z: best }; hurry = true; }
    } else {
      const good = (q: number) => (shut[n][q] ? -1 : last[n][q]), here = good(c), full = plan.steps - n;
      if (here >= full) {
        // Nothing to fear where it is: over to where it likes to be (or was told to be), as long as that stays so.
        const told = this.told();
        if (told) this.home = { ...told, until: now + 20 };
        else if (now > this.home.until) this.home = { ...this.likes(), until: now + 50 + Math.random() * 90 };
        let best = c, far = Math.hypot(cx - this.home.x, cz - this.home.z);
        for (const k of NEIGHBOURS) {
          const q = this.step(c, k);
          if (q < 0 || good(q) < full || (last[Math.min(STEPS - 1, n + 2)][q] < full - 2)) continue;
          const d = Math.hypot(q % SPAN - FLOOR - this.home.x, Math.floor(q / SPAN) - FLOOR - this.home.z);
          if (d < far - 0.3 && this.calm(q, last, n, full)) { best = q; far = d; }
        }
        to = { x: best % SPAN - FLOOR, z: Math.floor(best / SPAN) - FLOOR };
        // (Well before it has to, it goes on towards the way out.)
        if (best === c) { const k = this.better(c, good, last, n); if (k >= 0) to = { x: k % SPAN - FLOOR, z: Math.floor(k / SPAN) - FLOOR }; }
      } else {
        // (Of several ways out it takes the one towards where it likes to be: not everybody the same.)
        let best = c, top = here + 0.5;
        for (const k of NEIGHBOURS) { const q = this.step(c, k); if (q < 0 || good(q) <= here) continue; const v = good(q) - 0.06 * Math.hypot(q % SPAN - FLOOR - this.home.x, Math.floor(q / SPAN) - FLOOR - this.home.z); if (v > top || best === c) { best = q; top = v; } }
        top = good(best);
        if (best === c && top <= 0) for (let q = 0, d = 99; q < CELLS; q++) { const e = Math.abs(q % SPAN - FLOOR - cx) + Math.abs(Math.floor(q / SPAN) - FLOOR - cz); if (good(q) > 3 && e < d) { d = e; best = q; } }
        to = { x: best % SPAN - FLOOR, z: Math.floor(best / SPAN) - FLOOR }; hurry = true;
      }
    }
    // --- Going there
    const dx = to.x + f.x - p.x, dz = to.z + f.z - p.z, d = Math.hypot(dx, dz);
    // Its eyes are on what comes next.
    const look = close && close.gap < 14 ? yaw(-GO_X[close.side], -GO_Z[close.side]) : hurry || d > 1.2 ? yaw(dx, dz) : me.yaw, turn = Math.atan2(Math.sin(look - me.yaw), Math.cos(look - me.yaw));
    me.yaw += Math.max(-0.35, Math.min(0.35, turn)); me.pitch += (-0.05 - me.pitch) * 0.2;
    const ahead = { x: dx - p.vx * 1.6, z: dz - p.vz * 1.6 }, off = Math.hypot(ahead.x, ahead.z);
    if (off > this.w.near) {
      const s = Math.sin(me.yaw), k = Math.cos(me.yaw), q = Math.min(1, off * 2.2);
      const fw = (-s * ahead.x - k * ahead.z) / off, st = (s * ahead.z - k * ahead.x) / off;
      me.input.forward = fw * q; me.input.strafe = st * q;
      me.input.sprint = this.w.runs && hurry && fw > 0.7 && d > 0.8;
    }
    // --- Over what is low
    if (close && p.onGround && now - this.jumped > 8) {
      const i = Math.round(lat(close.side)) + HALF, reach = close.v * 3.4 + 0.25;
      if (passAt(close.rows, i) === 2 && close.gap - 0.8 <= reach && close.gap > 0.5 && !(this.mind(close.g).miss && close.gap > 1)) { me.input.jump = true; this.jumped = now; }
    }
  }
  /** Where its side wants it. */
  private told(): { x: number; z: number } | null {
    const m = this.match, o = m.orderOf(this.seat);
    if (!o) return null;
    const f = m.field, with_ = m.seat(o.with), q = o.do === 'stay' ? o.at : o.do === 'middle' ? f : with_?.up ? m.body(with_) : undefined;
    if (!q) return null;
    // (Beside them, and not all in one place.)
    const i = m.inIt.indexOf(this.seat), by = o.do === 'stay' ? [0, 0] : [[1, 0], [-1, 0], [0, 1], [0, -1]][i % 4], at = (v: number) => Math.max(-FLOOR, Math.min(FLOOR, Math.round(v)));
    return { x: at(q.x - f.x + by[0]), z: at(q.z - f.z + by[1]) };
  }
  private step(c: number, k: number): number { const x = c % SPAN, q = c + k; return q < 0 || q >= CELLS || (k === 1 && x === SPAN - 1) || (k === -1 && x === 0) ? -1 : q; }
  /** Will it still be all right to have gone there a little later? */
  private calm(q: number, last: readonly Uint8Array[], n: number, full: number): boolean { for (let i = 1; i < 5 && n + i < last.length; i++) if (last[n + i][q] < full - i) return false; return true; }
  /** It can stay for now, but not for long: the neighbour that stays good longest. */
  private better(c: number, good: (q: number) => number, last: readonly Uint8Array[], n: number): number {
    const until = (q: number) => { let i = 0; while (i < 9 && n + i < last.length && last[n + i][q] >= last.length - n - i) i++; return i; }, mine = until(c);
    if (mine >= 9) return -1;
    let best = -1, top = mine;
    for (const k of NEIGHBOURS) { const q = this.step(c, k); if (q < 0 || q === c || good(q) < last.length - n) continue; const u = until(q); if (u > top) { top = u; best = q; } }
    return best;
  }
}
