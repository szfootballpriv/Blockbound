import type { BotClient } from '../../bot/BotClient';
import { tickPhysics, type MoveInput, type PhysicsState } from '../../player/physics';
import { AIR, SLIPPERINESS } from '../../world/blocks';
import { Search, codeOf, nasty, wayKey, type Ground, type Spot, type Step, type WayOptions } from './ground';

export { Ground, codeOf, findWay, flood, wayKey, Far, type Spot, type WayOptions } from './ground';

/**
 * How a bot gets about on courses, islands and ruins. It plans over the
 * places one can stand on (running, hopping up, dropping, jumping gaps,
 * ladders, and bridging where it has blocks), and before a jump it tries
 * out in its head, with the game's own physics, whether jumping right now
 * would land on the other side. Then it presses the same keys as anybody:
 * forward, back, jump, sneak, use.
 */

export type Going = 'going' | 'there' | 'stuck';

export class Legs {
  private path: Step[] = [];
  /** A way still being looked for. */
  private search: Search | null = null;
  private at = 0;
  private whole = false;
  private goal = { x: 0, y: 0, z: 0 };
  private planned = -100;
  private banned = new Set<string>();
  private banAt = 0;
  /** In the air towards this place. */
  private flight: { x: number; y: number; z: number } | null = null;
  /** Going back for a run at a jump: to where, since when. */
  private run: { x: number; z: number; since: number; /** Which step of the way it is for. */ at: number } | null = null;
  private tries = 0;
  private tryFor = '';
  /** How often it went back for a run at each of them. */
  private tried = new Map<string, number>();
  /** The jump it is in the middle of. */
  private leapt = '';
  private pause = 0;
  private hold = 0;
  private wasAt = { x: 0, y: 0, z: 0, tick: 0 };
  private asked = -99;
  private tight = 0;
  /** Is a block to be put down next? */
  get building(): boolean { return this.path[this.at]?.how === 'bridge'; }
  /** Builds without sneaking all the way: only over the edge. */
  quick = false;
  /** How often it goes along in jumps where there is room for them, as people in a hurry do: 0 to 1. */
  bounds = 0;
  /** Keeps its run over steps and small drops, rather than coming down on each of them, for land with hills in it: how much of that in jumps, 0 to 1. */
  flows: number | null = null;
  /** Such a run it is in the middle of: to which step of which way, in jumps or on its feet, and until when at most. */
  private flow: { path: Step[]; to: number; hops: boolean; since: number; /** Where it will be, tick by tick (x, z). */ trace: number[] } | null = null;
  private dull = 0; private settle = 0;
  /** Counted for the tests. */
  bounced = 0; jumps = 0; plans = 0; placed = 0;

  /** `slips`: how often a jump goes wrong as it does for people, 0 to 1. */
  constructor(readonly ground: Ground, public slips = 0, private rand: () => number = Math.random) {}

  reset(): void { this.path = []; this.search = null; this.flight = null; this.run = null; this.flow = null; this.tries = 0; this.planned = -100; this.banned.clear(); this.tried.clear(); this.pause = 0; }
  /** Where its way leads next, for whoever wants to know. */
  get next(): Spot | undefined { return this.path[this.at]; }
  get reachable(): boolean { return this.whole; }
  /** Is a jump not to be made yet (as what it goes to is not there)? `short`: there is little room to stand back. */
  holds: ((from: Step, to: Step) => boolean) | null = null;
  short = false;
  /** What comes next. */
  get ahead(): Step | undefined { return this.path[this.at]; }
  /** As near as one gets, where there is no way all the way. */
  get nearest(): boolean { return !this.whole && this.path.length > 0 && this.at >= this.path.length - 1; }

  /** In a run it has tried out to its end. */
  get sure(): boolean { return this.flow !== null; }
  /** In the air in such a run: to where that comes down, before anything else. */
  leapOn(me: BotClient): boolean { const p = me.physics; return this.flow !== null && !p.onGround && !p.inWater && !p.climbing && this.stream(me); }
  /** In the air, thrown by something else than its own legs: towards where that comes down. */
  fly(me: BotClient, to: { x: number; y: number; z: number }): void { this.flight = null; this.path = []; this.air(me, to); }
  /** Press what it takes to get to a place. `near`: how close is close enough. */
  go(me: BotClient, to: { x: number; y: number; z: number }, o: WayOptions, near = 0.75): Going {
    const r = this.move(me, to, o, near), how = this.path[this.at]?.how;
    // Whatever it does: not over an edge with the speed that is left, unless down is where it wants to go.
    if ((this.bounds || me.ticks < this.settle) && r !== 'there' && !this.flow && how !== 'drop' && how !== 'climb' && !me.input.jump) this.cling(me);
    return r;
  }
  private move(me: BotClient, to: { x: number; y: number; z: number }, o: WayOptions, near: number): Going {
    const p = me.physics, i = me.input, now = me.ticks, w = this.ground.world;
    i.forward = i.strafe = 0; i.jump = i.sneak = i.sprint = false; i.use = false;
    // (Time it spent on something else, at a chest or in a fight, is not time it got nowhere.)
    if (now - this.asked > 3) this.wasAt = { x: p.x, y: p.y, z: p.z, tick: now };
    this.asked = now;
    if (now - this.banAt > 300 && this.banned.size) { this.banned.clear(); this.tried.clear(); this.banAt = now; }
    if (Math.hypot(p.x - to.x, p.z - to.z) <= near && Math.abs(p.y - to.y) < 1.1 && (p.onGround || p.climbing || (this.ground.swims && p.inWater))) { this.flight = this.flow = null; return 'there'; }
    if (this.flow && (p.climbing || p.inWater)) this.flow = null;
    if (this.flow && !p.onGround && this.stream(me)) return 'going';
    if (!p.onGround && !p.climbing && !(this.ground.swims && p.inWater)) {
      const t = this.flight ?? this.nextInAir(p), rung = this.path[this.at];
      if (!this.flight && rung?.kind === 'ladder') this.climb(me, rung);
      else if (t) this.air(me, t); else this.steer(me, to.x, to.z, false);
      // Slid off before a jump: not that one again.
      if (!this.flight && rung?.how === 'jump' && this.at > 0 && p.y < this.path[this.at - 1].h - 0.4) this.ban();
      return 'going';
    }
    if (this.flight) {
      // Came down somewhere else than it wanted to: another way, not the same jump over and over.
      if (this.leapt && Math.abs(p.y - this.flight.y) > 0.7) { this.banned.add(this.leapt); if (this.banned.size === 1) this.banAt = now; this.path = []; }
      this.flight = null; this.run = null; this.leapt = '';
    }
    // Not a step further for a long while: think anew, and not of the same way.
    if (Math.hypot(p.x - this.wasAt.x, p.z - this.wasAt.z) + Math.abs(p.y - this.wasAt.y) > 0.8) this.wasAt = { x: p.x, y: p.y, z: p.z, tick: now };
    else if (now - this.wasAt.tick > (this.bounds ? 32 : 70)) { this.ban(); this.wasAt.tick = now; this.path = []; }
    // Off the edge a moment ago, for the longest of jumps: now.
    if (this.ground.swims && p.inWater) { this.flight = null; this.run = null; }
    if (this.dare === now - 1 && p.onGround && this.path[this.at]?.how === 'jump') { this.leap(me, this.path[this.at - 1], this.path[this.at]); return 'going'; }
    const here = this.ground.under(p.x, p.y, p.z);
    if (!here && this.flow && this.stream(me)) return 'going';
    if (!here) { // on the very rim of something: towards the middle of whatever is next
      const n = this.path[this.at] ?? { x: Math.floor(p.x), z: Math.floor(p.z) };
      this.steer(me, n.x + 0.5, n.z + 0.5, false);
      if (p.horizontalCollision || p.inWater) i.jump = true;
      return 'going';
    }
    // One foot on it already, at the top of a ladder or beside a block: the rest of the way.
    if (here.kind === 'floor' && here.x === Math.floor(to.x) && here.z === Math.floor(to.z) && Math.abs(here.h - to.y) < 0.3) {
      this.steer(me, to.x, to.z, false);
      if (p.climbing || p.horizontalCollision || p.inWater) i.jump = to.y > p.y + 0.02;
      return 'going';
    }
    const moved = Math.hypot(to.x - this.goal.x, to.z - this.goal.z) + Math.abs(to.y - this.goal.y);
    let k = this.find(here);
    // (In full run it cuts corners: that is not off the way.)
    if (this.flow && k < 0) k = this.at - 1;
    // In the middle of a run-up: that is part of the way, wherever it leads back to.
    if (this.run && this.path[this.run.at] && moved <= 1.5) k = this.run.at - 1;
    // Past the place to jump from without having jumped, as there is ground beyond it too: back for a run at it, or that is no jump for it.
    else if (this.bounds && k >= 0 && moved <= 1.5 && this.at > 1 && k === this.at - 2 && this.path[this.at]?.how === 'jump') { k = this.at - 1; if (!this.again(me, this.path[k], this.path[this.at])) return 'going'; }
    // All but there: the last step is none of the way any more.
    if (this.path.length === 1 && this.whole && k === 0 && moved <= 1.5) { this.steer(me, to.x, to.z, false); if (this.ground.swims && p.inWater && to.y > p.y + 0.02) i.jump = true; return 'going'; }
    if (!this.path.length || k < 0 || moved > 1.5 || (k >= this.path.length - 1 && now - this.planned > 8)) {
      if (now - this.planned < 4 && this.planned >= 0) { if (!this.flow || !this.stream(me)) { i.forward = 0; if (this.flows !== null) this.cling(me); } return 'going'; }
      const left = this.ground.left(me.server.tickCount), s = this.search;
      if (!s || codeOf(s.from) !== codeOf(here) || Math.hypot(to.x - s.to.x, to.z - s.to.z) + Math.abs(to.y - s.to.y) > 1.5) this.search = new Search(this.ground, here, { ...to }, { ...o, banned: this.banned }, near);
      if (left <= 0 || !this.search!.run(left)) { if (!this.flow || !this.stream(me)) { i.forward = 0; if (this.flows !== null) this.cling(me); } return 'going'; }
      const r = this.search!.found();
      this.search = null;
      this.path = r.steps; this.whole = r.whole; this.goal = { ...to }; this.planned = now; this.plans++; this.run = null;
      k = this.at = 0;
      if (this.path.length < 2) { return 'stuck'; }
    }
    this.at = Math.min(k + 1, this.path.length - 1);
    if (this.pause > 0) { this.pause--; this.halt(me); return 'going'; }
    // Something has been built there in the meantime: another way, at once.
    if (p.horizontalCollision && this.path[this.at].kind === 'floor' && !this.ground.free(this.path[this.at].x + 0.5, this.path[this.at].h, this.path[this.at].z + 0.5)) { this.path = []; return 'going'; }
    const n = this.path[this.at], key = wayKey(this.path[Math.max(0, this.at - 1)], n);
    if (key !== this.tryFor) { this.tryFor = key; this.tries = this.tried.get(key) ?? 0; this.run = null; }
    // In the water: towards it, and up, until there is ground that high.
    if (this.ground.swims && p.inWater && n.how !== 'climb') { this.steer(me, n.x + 0.5, n.z + 0.5, false); i.jump = n.kind === 'water' || n.h > p.y + 0.02 || this.path.slice(this.at, this.at + 3).some((s) => s.kind === 'water'); return 'going'; }
    if (this.flows !== null && !this.run && this.stream(me)) return 'going';
    switch (n.how) {
      case 'swim': this.steer(me, n.x + 0.5, n.z + 0.5, false); break;
      case 'jump': this.leap(me, this.path[this.at - 1], n); break;
      case 'climb': this.climb(me, n); break;
      case 'bridge': if (n.kind === 'gap' && w.getBlock(n.x, Math.round(n.h) - 1, n.z) === AIR) this.bridge(me, this.path[this.at - 1], n); else this.walk(me); break;
      // Over the edge at a run, if that comes down where it should.
      case 'drop': this.steer(me, n.x + 0.5, n.z + 0.5, this.lands(me, { x: n.x + 0.5, y: n.h, z: n.z + 0.5 }, 0.75, false)); break;
      case 'hop': {
        this.steer(me, n.x + 0.5, n.z + 0.5, true);
        const d = Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z);
        // On the run if that brings it up there, or else from right in front of it.
        const t = this.aim(n);
        if (p.onGround && (p.horizontalCollision || (d < 2.4 && this.lands(me, t, 0.6)))) { i.jump = true; this.flight = t; }
        break;
      }
      // (Slid into a hole with a ladder in it: up first.)
      default: this.walk(me); if (p.climbing && n.h > p.y + 0.02) i.jump = true;
    }
    return 'going';
  }

  /** Where on the way it stands. */
  private find(here: Spot): number {
    const same = (s: Spot) => s.x === here.x && s.z === here.z && Math.abs(s.h - here.h) < 0.3;
    for (let k = Math.min(this.path.length - 1, this.at + 11); k >= Math.max(0, this.at - 2); k--) if (same(this.path[k])) return k;
    // On the ladder already that the way goes down by, a rung above where it gets on.
    if (here.kind === 'ladder') for (let k = Math.min(this.path.length - 1, this.at + 2); k >= Math.max(1, this.at - 1); k--) { const s = this.path[k]; if (s.kind === 'ladder' && s.x === here.x && s.z === here.z && here.h > s.h && here.h < s.h + 1.4) return k - 1; }
    // At the foot of the ladder that comes next, or between two rungs.
    for (let k = Math.min(this.path.length - 1, this.at + 2); k >= Math.max(1, this.at - 1); k--) { const s = this.path[k]; if (s.kind === 'ladder' && s.x === here.x && s.z === here.z && here.h <= s.h + 0.3 && here.h > s.h - 1.4) return k - 1; }
    // A step beside the way, as when cutting a corner.
    for (let k = Math.min(this.path.length - 1, this.at + 8); k >= Math.max(0, this.at - 1); k--) { const s = this.path[k]; if (s.how === 'walk' && Math.abs(s.x - here.x) <= 1 && Math.abs(s.z - here.z) <= 1 && Math.abs(s.h - here.h) < 0.6) return Math.max(0, k - 1); }
    return -1;
  }
  private ban(): void {
    const a = this.path[this.at - 1], b = this.path[this.at];
    if (!a || !b) return;
    if (!this.banned.size) this.banAt = this.wasAt.tick;
    this.banned.add(wayKey(a, b));
    // A jump that does not work out from here does not from right beside it either.
    if (b.how === 'jump' && this.bounds) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const s of this.ground.spots(a.x + dx, a.z + dz)) if (Math.abs(s.h - a.h) < 0.6) for (const e of this.ground.ways(s).edges) if (e.how === 'jump' && Math.hypot(e.to.x - b.x, e.to.z - b.z) < 1.6 && Math.abs(e.to.h - b.h) < 1.1) this.banned.add(wayKey(s, e.to));
  }
  private nextInAir(p: PhysicsState): { x: number; y: number; z: number } | null {
    const n = this.path[this.at];
    return n && Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z) < 6 ? { x: n.x + 0.5, y: n.h, z: n.z + 0.5 } : null;
  }

  // --- Keys ----------------------------------------------------------------------------------

  private turn(me: BotClient, yaw: number, most = 0.7): void { let d = (yaw - me.yaw + Math.PI) % (Math.PI * 2); if (d < 0) d += Math.PI * 2; d -= Math.PI; me.yaw += Math.max(-most, Math.min(most, d)); }
  private grip(p: PhysicsState): number { return SLIPPERINESS[this.ground.world.getBlockOr(Math.floor(p.x), Math.floor(p.y - 0.5000001), Math.floor(p.z), 0)] * 0.91; }

  /** Run towards a place; where it is slippery, against what one slides aside. */
  private steer(me: BotClient, x: number, z: number, sprint: boolean): void {
    const p = me.physics, f = this.grip(p), k = f / (1 - f), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const side = p.vx * -uz + p.vz * ux, along = p.vx * ux + p.vz * uz, brake = !sprint && along * k > d ? along * k - d : 0;
    const ax = dx - side * -uz * k - ux * brake * 1.5, az = dz - side * ux * k - uz * brake * 1.5;
    if (Math.hypot(ax, az) < 0.06) return;
    const want = Math.atan2(-ax, -az);
    this.turn(me, want);
    me.pitch += (-0.12 - me.pitch) * 0.2;
    let off = (want - me.yaw) % (Math.PI * 2); if (off > Math.PI) off -= Math.PI * 2; if (off < -Math.PI) off += Math.PI * 2;
    if (Math.abs(off) > 1.2) return;
    me.input.forward = 1;
    me.input.sprint = sprint && Math.abs(off) < 0.6;
  }
  private halt(me: BotClient): void {
    const p = me.physics, v = Math.hypot(p.vx, p.vz);
    if (v > 0.03 && this.grip(p) > 0.8) { this.turn(me, Math.atan2(p.vx, p.vz)); me.input.forward = 1; }
  }

  /** Straight to the farthest place of the way that has ground all along. */
  private walk(me: BotClient): void {
    const p = me.physics;
    let k = this.at;
    while (k + 1 < this.path.length && this.path[k + 1].how === 'walk' && k < this.at + 11 && this.solid(p, this.path[k + 1])) k++;
    const n = this.path[k], after = this.path[k + 1];
    // Slow down before what needs care.
    const d = Math.hypot(n.x + 0.5 - p.x, n.z + 0.5 - p.z), careful = (!after || ((after.how === 'drop' || after.how === 'climb') && !this.bounds) || after.how === 'bridge') && d < (this.flows !== null && !after ? 0.7 : 1.6);
    // Room enough for a jump on the run, and facing that way already: that is faster than running.
    if (this.bounds && d > 3.4 && p.onGround && me.ticks >= this.nextBound && Math.hypot(p.vx, p.vz) > 0.11 && (p.vx * (n.x + 0.5 - p.x) + p.vz * (n.z + 0.5 - p.z)) / d > 0.1 && this.ground.free(p.x, p.y + 0.01, p.z, 3.05)) {
      if (this.rand() < this.bounds) {
        me.yaw = Math.atan2(-(n.x + 0.5 - p.x), -(n.z + 0.5 - p.z)); me.input.forward = 1; me.input.sprint = true; me.input.jump = true;
        this.flight = { x: n.x + 0.5, y: n.h, z: n.z + 0.5 }; this.bounced++;
        return;
      }
      this.nextBound = me.ticks + 12;
    }
    this.steer(me, n.x + 0.5, n.z + 0.5, !careful);
  }
  private nextBound = 0;
  private solid(p: PhysicsState, to: Spot): boolean {
    const dx = to.x + 0.5 - p.x, dz = to.z + 0.5 - p.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.3), sx = -dz / d * 0.25, sz = dx / d * 0.25;
    let h = p.y;
    for (let i = 1; i <= n; i++) {
      const x = p.x + dx * i / n, z = p.z + dz * i / n;
      for (const s of [-1, 1]) { const q = this.ground.spots(Math.floor(x + sx * s), Math.floor(z + sz * s)).find((t) => t.kind === 'floor' && (Math.abs(t.h - h) <= 0.6 || (Math.abs(t.h - h) < 1.05 && (this.ground.steps(t, dx, dz) || this.ground.steps(t, -dx, -dz))))); if (!q) return false; if (s === 1) h = q.h; }
      if (!this.ground.free(x, h + 0.01, z)) return false;
    }
    return Math.abs(h - to.h) < 0.6;
  }

  // --- In full run ------------------------------------------------------------------------------

  /** On in full run, as far along the way as that goes well. False: here it takes more care than that. */
  private stream(me: BotClient): boolean {
    const p = me.physics, i = me.input;
    let f = this.flow;
    // Pushed aside, or off to somewhere else: what was tried out does not hold any more. (In the air towards it all the same, if it may.)
    const k = f ? (me.ticks - f.since) * 2 - 2 : 0;
    if (f && (me.ticks <= f.since || (k < f.trace.length ? Math.hypot(f.trace[k] - p.x, f.trace[k + 1] - p.z) > 0.12 : me.ticks > f.since + f.trace.length / 2 + 4) || (f.path !== this.path && p.onGround && this.stops(me)))) { f = null; this.dull = 0; }
    if (f && this.by(p, f.path[f.to])) { if (f.path === this.path) this.at = Math.max(this.at, f.to); if (!p.onGround) { const t = f.path[f.to]; this.flight = { x: t.x + 0.5, y: t.h, z: t.z + 0.5 }; } f = null; }
    if (!f) f = this.plot(me);
    if (this.flow && !f) this.settle = me.ticks + 10;
    this.flow = f;
    if (!f) return false;
    this.flight = null;
    const t = f.path[f.to];
    i.jump = p.onGround && (f.hops || p.horizontalCollision);
    this.turn(me, Math.atan2(-(t.x + 0.5 - p.x), -(t.z + 0.5 - p.z)));
    me.pitch += (-0.12 - me.pitch) * 0.2;
    i.forward = 1; i.sprint = true;
    if (i.jump) this.bounced++;
    return true;
  }
  /** Would it come to a stand on the ground, if it let go of the keys now? */
  private stops(me: BotClient): boolean {
    const s: PhysicsState = { ...me.physics };
    for (let n = 0; n < 8; n++) tickPhysics(s, this.input(me, me.yaw, 0, false, false), this.ground.world);
    return s.onGround && s.y > me.physics.y - 1.1;
  }
  /** At a step of the way, or over it. */
  private by(p: PhysicsState, t: Spot): boolean { return Math.hypot(t.x + 0.5 - p.x, t.z + 0.5 - p.z) < 0.75 && p.y > t.h - 0.3 && p.y < t.h + 1.4; }
  /** How far along the way one can go in one run, tried out with the game's own physics: the farthest place first. */
  private plot(me: BotClient): Legs['flow'] {
    const p = me.physics, way = this.path, easy = (k: number) => { const s = way[k], b = way[k - 1]; return !!s && s.kind === 'floor' && (s.how === 'walk' || s.how === 'hop' || (s.how === 'drop' && !!b && b.h - s.h < 3.01)); };
    if (me.ticks < this.dull || !easy(this.at)) return null;
    let last = this.at;
    while (last < this.at + 10 && easy(last + 1)) last++;
    // (Not at full speed to where the ground ends and it has to build.)
    if (way[last + 1]?.how === 'bridge') last -= 2;
    if (last < this.at) return null;
    const hops = this.rand() < (this.flows ?? 0);
    for (const k of new Set([last, Math.ceil((this.at + last * 2) / 3), Math.ceil((this.at * 2 + last) / 3), this.at])) {
      const d = Math.hypot(way[k].x + 0.5 - p.x, way[k].z + 0.5 - p.z);
      if (d < 1.3) break;
      for (const h of hops ? [true, false] : [false, true]) { const trace = this.rolls(me, k, h), n = trace.length / 2; if (n && d / n > 0.17) return { path: way, to: k, hops: h, since: me.ticks, trace }; }
    }
    this.dull = me.ticks + 5;
    return null;
  }
  /** Where it is tick by tick when it runs straight to a step of the way: nothing if that does not work out, hurts, or cannot be stopped there. */
  private rolls(me: BotClient, k: number, hops: boolean): number[] {
    const trace: number[] = [];
    const s: PhysicsState = { ...me.physics }, t = this.path[k], w = this.ground.world, c = { x: t.x + 0.5, y: t.h, z: t.z + 0.5 };
    let yaw = me.yaw, low = t.h, top = s.y, struck = 0, hit = s.horizontalCollision;
    for (let i = Math.max(0, this.at - 1); i < k; i++) low = Math.min(low, this.path[i].h);
    const ok = (): boolean => {
      if (s.y < low - 0.6 || s.inWater || s.inLava || s.climbing) return false;
      if (s.onGround) { if (top - s.y > 3.01) return false; top = s.y; } else top = Math.max(top, s.y);
      const x = Math.floor(s.x), y = Math.floor(s.y + 0.01), z = Math.floor(s.z);
      return !nasty(w.getBlockOr(x, y, z, AIR)) && !(s.onGround && nasty(w.getBlockOr(x, y - 1, z, AIR))) && s.stuck === undefined || (s.stuck ?? -1) < 0;
    };
    const most = Math.min(44, Math.ceil(Math.hypot(c.x - s.x, c.z - s.z) / 0.17) + 2);
    for (let n = 1; n <= most; n++) {
      let d = (Math.atan2(-(c.x - s.x), -(c.z - s.z)) - yaw + Math.PI) % (Math.PI * 2); if (d < 0) d += Math.PI * 2; d -= Math.PI;
      yaw += Math.max(-0.7, Math.min(0.7, d));
      tickPhysics(s, this.input(me, yaw, 1, true, s.onGround && (hops || hit)), w);
      hit = s.horizontalCollision; trace.push(s.x, s.z);
      if (!ok() || (hit && ++struck > 4)) return [];
      if (!this.by(s, t)) continue;
      // And there, or a little farther, one could stop.
      for (let m = 0; m < 26 && !s.onGround; m++) { const a = this.airKeys(s, c); tickPhysics(s, this.input(me, a.yaw, a.forward, a.sprint, false), w); if (!ok()) return []; }
      for (let m = 0; m < 8; m++) { tickPhysics(s, this.input(me, yaw, 0, false, false), w); if (!ok()) return []; }
      return s.onGround ? trace : [];
    }
    return [];
  }

  /** What to press in the air to come down on a place: forward while it would fall short, back when it would go past. */
  private airKeys(p: PhysicsState, t: { x: number; y: number; z: number }): { yaw: number; forward: number; sprint: boolean } {
    let y = p.y, vy = p.vy, n = 0;
    while (n < 60 && !(vy <= 0 && y <= t.y + 0.001)) { y += vy; vy = (vy - 0.08) * 0.98; n++; if (y < t.y - 3 && vy < 0) break; }
    const far = (1 - 0.91 ** n) / 0.09, dx = t.x - (p.x + p.vx * far), dz = t.z - (p.z + p.vz * far);
    const d = Math.hypot(dx, dz), rx = t.x - p.x, rz = t.z - p.z, r = Math.hypot(rx, rz) || 1, ahead = (dx * rx + dz * rz) / r;
    if (d < 0.08) return { yaw: Math.atan2(-rx, -rz), forward: 0, sprint: false };
    // Too far already: facing it, pull back.
    if (ahead < 0) return { yaw: Math.atan2(dx, dz), forward: -1, sprint: false };
    return { yaw: Math.atan2(-dx, -dz), forward: 1, sprint: d > 0.35 };
  }
  private air(me: BotClient, t: { x: number; y: number; z: number }): void {
    const a = this.airKeys(me.physics, t);
    me.yaw = a.yaw; me.input.forward = a.forward; me.input.sprint = a.sprint;
  }
  private input(me: BotClient, yaw: number, forward: number, sprint: boolean, jump: boolean): MoveInput {
    return { forward, strafe: 0, jump, descend: false, sneak: false, sprint, sprintOn: sprint, yaw, speed: me.stats.speed ?? 1, leap: me.level('jump_boost'), slowFalling: me.level('slow_falling') > 0 };
  }

  /** Would a jump in this very tick come down on `t`? */
  private lands(me: BotClient, t: { x: number; y: number; z: number }, half = 0.62, jump = true, now: PhysicsState = me.physics): boolean {
    const s: PhysicsState = { ...now }, w = this.ground.world;
    const first = { yaw: Math.atan2(-(t.x - s.x), -(t.z - s.z)), forward: 1, sprint: true };
    tickPhysics(s, this.input(me, first.yaw, 1, true, jump), w);
    if (jump && !s.jumped) return false;
    // (Without a jump: first to the edge.)
    for (let n = 0; !jump && s.onGround && n < 6; n++) tickPhysics(s, this.input(me, first.yaw, 1, true, false), w);
    if (!jump && s.onGround) return true;
    for (let n = 0; n < 45; n++) {
      const a = this.airKeys(s, t);
      tickPhysics(s, this.input(me, a.yaw, a.forward, a.sprint, false), w);
      if (s.onGround) return Math.abs(s.y - t.y) < 0.12 && Math.abs(s.x - t.x) < half && Math.abs(s.z - t.z) < half;
      if (s.y < t.y - 1.2) return false;
    }
    return false;
  }

  /** Would a run from here end in a jump that comes down on the other side? */
  private rehearse(me: BotClient, t: { x: number; y: number; z: number }, to: Spot, h: number): boolean {
    const s: PhysicsState = { ...me.physics }, w = this.ground.world, c = { x: to.x + 0.5, y: to.h, z: to.z + 0.5 };
    for (let n = 0; n < 18; n++) {
      const yaw = Math.atan2(-(t.x - s.x), -(t.z - s.z));
      tickPhysics(s, this.input(me, yaw, 1, true, false), w);
      if (!s.onGround || Math.abs(s.y - h) > 0.3) return false;
      const f = { ...s }; tickPhysics(f, this.input(me, yaw, 1, true, false), w);
      const last = this.ground.free(f.x, h - 0.2, f.z, 0.18);
      if (n > 2 && this.lands(me, t, 0.5, true, s)) return true;
      if (last && this.lands(me, c, 0.76, true, s)) return true;
    }
    return false;
  }

  /** Where on a block to come down: on the side where the way goes on, so as not to stop on it. */
  private aim(n: Step): { x: number; y: number; z: number } {
    const a = this.bounds ? this.path[this.at + 1] : undefined, dx = a ? a.x - n.x : 0, dz = a ? a.z - n.z : 0, d = Math.hypot(dx, dz);
    const f = a && d && a.kind === 'floor' && (a.how === 'jump' || a.how === 'walk' || a.how === 'hop') ? 0.26 / d : 0;
    return { x: n.x + 0.5 + dx * f, y: n.h, z: n.z + 0.5 + dz * f };
  }
  private leap(me: BotClient, from: Step, to: Step): void {
    const p = me.physics, t = this.aim(to), dx = t.x - from.x - 0.5, dz = t.z - from.z - 0.5, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
    if (this.holds?.(from, to) && p.onGround) {
      // Not yet: a few steps back, and ready to run.
      const q = this.runUp(from, ux, uz, this.short ? 4 : 2), rx = q.x - p.x, rz = q.z - p.z, r = Math.hypot(rx, rz), back = rx * ux + rz * uz < 0;
      this.run = { ...q, since: me.ticks, at: this.at }; this.wasAt.tick = me.ticks;
      this.turn(me, r < 0.15 ? Math.atan2(-dx, -dz) : back ? Math.atan2(rx, rz) : Math.atan2(-rx, -rz), 1.2);
      if (r > 0.15) { me.input.forward = back ? -1 : 1; me.input.sneak = r < 0.4; }
      return;
    }
    if (this.run) {
      // Backwards, with the eyes on the other side, until running from here would work out.
      const rx = this.run.x - p.x, rz = this.run.z - p.z, r = Math.hypot(rx, rz), n = me.ticks - this.run.since;
      if (!(r < 1 && this.rehearse(me, t, to, from.h))) {
        // It does not work out from anywhere here: another way.
        if (n > (this.bounds ? 26 : 34)) { this.ban(); this.path = []; this.run = null; return; }
        if (r < 0.12) { const k = n % 2 ? 0.16 : -0.1; this.run.x -= ux * k; this.run.z -= uz * k; }
        const back = (rx * ux + rz * uz) < 0;
        this.turn(me, back ? Math.atan2(rx, rz) : Math.atan2(-rx, -rz), 1.2);
        me.input.forward = r > 0.05 ? (back ? -1 : 1) : 0;
        if (me.ticks < this.hold) me.input.sneak = true;
        return;
      }
      this.run = null;
    }
    const s: PhysicsState = { ...p }, yaw0 = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    tickPhysics(s, this.input(me, yaw0, 1, true, false), this.ground.world);
    // Is there nothing under the feet at this height any more? (Steps down count as nothing: from there it would be too low.)
    const last = this.ground.free(s.x, from.h - 0.2, s.z, 0.18);
    if (p.y < from.h - 0.3) { this.ban(); this.path = []; return; }
    // (At the very last moment a foot on the other side is enough.)
    if (p.onGround && (this.lands(me, t, this.bounds ? 0.5 : 0.62) || (last && this.bounds && this.lands(me, { x: to.x + 0.5, y: to.h, z: to.z + 0.5 }, 0.76)))) {
      const yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z));
      me.yaw = yaw; me.input.forward = 1; me.input.sprint = true; me.input.jump = true;
      this.jumps++; this.leapt = this.tryFor;
      // Now and then it goes wrong, the farther the sooner, as it does for people.
      const slip = this.rand() < this.slips * (0.35 + d * 0.22), off = (this.rand() < 0.5 ? -1 : 1) * (0.9 + this.rand() * 0.7);
      this.flight = slip ? { x: t.x - uz * off - ux * 0.5, y: t.y, z: t.z + ux * off - uz * 0.5 } : t;
      return;
    }
    // A run-up along the line to it. One more step and there is nothing under the feet: back, and once more.
    // (The farthest ones go off the very edge: one may still jump in the tick after the last foot left it.)
    if (last && !p.horizontalCollision && p.onGround && s.onGround && this.lands(me, { x: to.x + 0.5, y: to.h, z: to.z + 0.5 }, 0.76, true, s)) { me.yaw = yaw0; me.input.forward = 1; me.input.sprint = true; this.dare = me.ticks; return; }
    if (last || p.horizontalCollision) {
      if (!this.again(me, from, to)) return;
      // Holding on to the edge meanwhile.
      this.turn(me, yaw0, 1.2); me.input.forward = -1; me.input.sneak = true; this.hold = me.ticks + 3;
      return;
    }
    this.steer(me, t.x, t.z, true);
  }
  /** Back for another run at a jump. False: it has had its tries. */
  private again(me: BotClient, from: Step, to: Step): boolean {
    const t = this.aim(to), dx = t.x - from.x - 0.5, dz = t.z - from.z - 0.5, d = Math.hypot(dx, dz), key = wayKey(from, to);
    if (key !== this.tryFor) { this.tryFor = key; this.tries = this.tried.get(key) ?? 0; }
    this.tried.set(key, ++this.tries);
    if (this.tries > (this.bounds ? 2 : 4)) { this.ban(); this.path = []; this.run = null; this.tries = 0; this.tried.delete(key); return false; }
    this.run = { ...this.runUp(from, dx / d, dz / d, this.tries), since: me.ticks, at: this.at };
    return true;
  }
  /** When it ran off an edge to jump in the very next tick. */
  private dare = -1;
  /** Not over the edge with whatever speed is left: hold on to it. */
  cling(me: BotClient): void {
    const p = me.physics, s: PhysicsState = { ...p };
    if (!p.onGround || this.dare === me.ticks) return;
    tickPhysics(s, this.input(me, me.yaw, me.input.forward, me.input.sprint, false), this.ground.world);
    if (this.over(s)) { me.input.sneak = true; me.input.sprint = false; }
  }
  /** Is there nothing under the feet soon? (`onGround` only says so a tick later.) */
  private over(s: PhysicsState): boolean { return this.ground.free(s.x, s.y - 0.6, s.z, 0.59); }
  /** As far back as there is ground in line with a jump; a little less each time it did not work. */
  private runUp(from: Spot, ux: number, uz: number, tries: number): { x: number; z: number } {
    const most = [3.2, 2, 4.4, 1.2][(tries - 1) % 4];
    let x = from.x + 0.5, z = from.z + 0.5, h = from.h;
    for (let d = 0.25; d <= most; d += 0.25) {
      const nx = from.x + 0.5 - ux * d, nz = from.z + 0.5 - uz * d, q = this.ground.spots(Math.floor(nx), Math.floor(nz)).find((t) => t.kind === 'floor' && Math.abs(t.h - h) <= 0.6);
      if (!q || !this.ground.free(nx, q.h + 0.01, nz)) {
        // On the last block with nothing behind it: right to its rim.
        if (d <= 0.75 && this.ground.free(nx, h + 0.01, nz)) { x = from.x + 0.5 - ux * 0.62; z = from.z + 0.5 - uz * 0.62; }
        break;
      }
      x = nx; z = nz; h = q.h;
    }
    return { x, z };
  }

  private climb(me: BotClient, n: Step): void {
    const p = me.physics, i = me.input;
    if (n.kind === 'ladder') {
      // Clear of the ladder itself, which is as thick as a hand: on top of it one would stand.
      // (Down through a hole just wide enough: in the middle of it, or one is left hanging on its rim.)
      const f = this.ground.faces(n), down = n.h < p.y - 0.05, off = down ? 0.09 : 0.12, x = n.x + 0.5 + f[0] * off, z = n.z + 0.5 + f[1] * off, d = Math.hypot(x - p.x, z - p.z);
      if (d > (down ? 0.07 : 0.1)) this.steer(me, x, z, false);
      const higher = this.path.slice(this.at).find((s) => s.kind === 'floor' || s.h !== n.h), up = n.h > p.y + 0.05 || (higher && higher.h > p.y + 0.05);
      // Up only with nothing over the head, and with a jump only to one that begins higher up.
      if (p.climbing) i.jump = !!up && (d < 0.25 || this.ground.free(p.x, p.y + 0.4, p.z)); else if (d < 1.2 && n.h > p.y + 0.3 && !this.ground.spots(n.x, n.z).some((q) => q.kind === 'ladder' && Math.abs(q.h - p.y) < 0.6)) i.jump = true;
      return;
    }
    this.steer(me, n.x + 0.5, n.z + 0.5, false);
    if (n.h > p.y + 0.05) i.jump = true;
  }

  // --- Bridges ----------------------------------------------------------------------------------

  /** Backwards over the edge, sneaking, looking at the side of the block one stands on, and a block against it. */
  private bridge(me: BotClient, from: Step, to: Step): void {
    const p = me.physics, i = me.input, dx = to.x - from.x, dz = to.z - from.z, y = Math.round(to.h) - 1;
    const slot = blockSlot(me);
    if (slot < 0) { this.ban(); this.path = []; return; }
    me.selectSlot(slot);
    // The line between the two blocks, and a little beyond it.
    const ex = from.x + 0.5 + dx * 0.5, ez = from.z + 0.5 + dz * 0.5, over = (p.x - ex) * dx + (p.z - ez) * dz, side = dx ? p.z - ez : p.x - ex;
    const back = Math.atan2(dx, dz); // facing away from where it goes
    i.sneak = !this.quick || over > -0.35 || Math.abs(side) > 0.3;
    // (Something stands beside the bridge: along the middle of it, then.)
    if (p.horizontalCollision) this.tight = me.ticks + 30;
    if (Math.abs(side) > (me.ticks < this.tight ? 0.1 : 0.3) && over < -0.05) { this.steer(me, from.x + 0.5, from.z + 0.5, false); i.sneak = true; return; }
    this.turn(me, back, 1.2);
    let off = (back - me.yaw) % (Math.PI * 2); if (off > Math.PI) off -= Math.PI * 2; if (off < -Math.PI) off += Math.PI * 2;
    if (Math.abs(off) > 0.3) return;
    if (over < 0.2) i.forward = -1;
    if (over > 0.06) {
      const eye = me.eyeY, hx = (dx ? ex : p.x) - p.x, hz = (dz ? ez : p.z) - p.z;
      me.pitch = Math.atan2(y + 0.55 - eye, Math.max(0.02, Math.hypot(hx, hz)));
      if (me.ticks >= this.nextPlace) { i.press('use'); this.nextPlace = me.ticks + 4; this.placed++; }
    } else me.pitch = -1.3;
  }
  private nextPlace = 0;
}

/** A place in the hotbar with blocks to build with. */
export function blockSlot(me: BotClient): number { return me.inventory.slots.findIndex((s, i) => i < 9 && !!s && BUILDS.test(s.item)); }
export const BUILDS = /(_concrete|_wool|_planks|cobblestone|_terracotta|stone_bricks|:stone)$/;
export function blocksOf(me: BotClient): number { return me.inventory.slots.reduce((n, s, i) => n + (i < 9 && s && BUILDS.test(s.item) ? s.count : 0), 0); }
