import type { ClientMessage } from '../game/protocol';
import { enchantLevel } from '../inventory/enchantments';
import { fallBy, gravityOf } from '../mobs/effects';
import { carries, glideLimits } from '../player/glide';
import {
  JUMP_VELOCITY, PLAYER_WIDTH, STEP_HEIGHT, STUCK, WOVEN, among, backOf, onSnow, onSoles, snowBoots, collectCollisions, fitsPose, groundSlipperiness, groundSpeed, isClimbing, onSouls, soulFactor, isInLava, isInWater, byHoney, jumpFactor, moveBox, onto, poseHeight, stuckIn,
  type BlockSource,
} from '../player/physics';
import { COBWEB, FLUID_LAVA, FLUID_WATER, POWDER_SNOW, SLIME_BLOCK } from '../world/blocks';
import { currentOn } from '../world/fluids';
import { carryInBubbles } from '../world/bubbles';
import { LIFT, type GliderField, type Gliders } from '../world/gliding';
import { heading, type Moving } from '../world/moving';
import { slide } from '../player/shove';
import { DX, DY, DZ } from '../world/signals';
import type { ServerPlayer } from './GameServer';
import { SPIN_LIFT } from '../inventory/trident';
import { OWN_PUSH } from './wind';

type Move = Extract<ClientMessage, { t: 'move' }>;
type Vec = { vx: number; vy: number; vz: number };

const EPS = 2e-3;
const NOWHERE: never[] = [];
const GRAVITY = 0.08, DRAG = 0.98, RESTING = -GRAVITY * DRAG;
/** Moves a client may be behind by and still have them all count (a stall of the connection, 2 s), and how many come in a second. */
const BURST = 40, RATE = 21;
/** After a longer silence (the line or the server itself stood still) all it held up counts, up to this many seconds of it. */
const SILENCE = 6;
/** A push, or an effect that ended, may still show in moves this much later. */
const LATE_TICKS = 40;
/** The most a charge of wind can add to somebody's speed (see wind.ts). */
const GUST = OWN_PUSH;
const FLY_LIMIT = 0.8, SPECTATOR_LIMIT = 5;

interface Gait { speed: number; strider: number; /** (The least of late.) */ glide: number; leap: number; grace: boolean; weaves: boolean; feather: boolean; soul: boolean; /** Levels of Levitation; wings that carry them. */ lift: number; wings: boolean }

interface State {
  /** The most horizontal and upward speed the next move can start with. */
  vh: number; vv: number;
  /** The fastest they can be falling. */
  low: number;
  /** Stood on something at the end of the last move, and said so. */
  ground: boolean;
  flying: boolean;
  /** How fast it would be falling had none of its moves been refused. */
  fall: number;
  tokens: number; at: number;
  /** Pushes sent, not yet seen in a move; each may explain three, for something else may look like it first. */
  pushes: { v: Vec; add: boolean; until: number; uses: number; /** Riptide lifts them off the ground at once. */ hop?: number }[];
  gaits: [Gait, Gait]; gaitTick: number;
  /** The last tick of pistons that has explained a whole block in one move. */
  lump: number;
  refused: number;
  fresh: boolean;
  own: boolean;
  /** The last charge of wind that has explained a move before it burst. */
  gust: number;
  /** The tick in which they last saw the walls that glide about them. */
  wall: number | null;
}

/**
 * Checks what clients say about where they are. A client simulates its own
 * player and sends one move a tick, so each move is held against what one
 * tick of the same physics could have done at most from where the last one
 * ended: no faster, no higher, not through anything. Only the player's keys
 * are unknown; everything else that moves a body (effects, ice, water,
 * pushes) the server knows too.
 */
export class MoveGuard {
  private states = new Map<string, State>();
  private changes: { x: number; y: number; z: number; tick: number; by: string | null }[] = [];
  /** Whose message is being handled: what they change themselves they already know of. */
  actor: string | null = null;
  total = 0;
  /** What was wrong with the last move refused. */
  why = '';
  private readonly current: [number, number, number] = [0, 0, 0];

  /** `crowd`: how many bodies touch this player, each of which nudges it. */
  constructor(private world: BlockSource, private tick: () => number, private crowd: (p: ServerPlayer) => number, private now: () => number = () => performance.now()) {}

  /** The backs near a player that hold them (happy ghasts). */
  backs: (p: ServerPlayer) => { x: number; z: number; top: number; halfWidth: number }[] = () => [];

  /** A charge of wind this player threw that is still under way near them: its burst they may have felt a moment before it happens here. */
  charge: (p: ServerPlayer) => number | null = () => null;

  /** Walls that glide through this world. */
  gliders: Gliders | null = null;
  /** With the walls as they were in the moment the player saw: they push, and hold, and nobody gets through but by a hole. */
  private amongWalls(p: ServerPlayer, m: Move, f: GliderField): { x: number; y: number; z: number } | null {
    const s = this.state(p), t = this.tick(), now = f.tick, was = f.was, late = p.lag ? Math.min(LATE_TICKS, p.lag + 10) : 0;
    // (Time does not go back for them, nor in leaps; who says nothing of it is held against how it is right now.)
    let w = Math.max(t - late, Math.min(t, m.w ?? t));
    if (s.wall !== null) w = Math.max(s.wall, Math.min(w, Math.max(s.wall + 3, t - late)));
    const from = s.wall ?? w - 1;
    s.wall = w;
    f.tick = w; f.was = from;
    try {
      const at = { x: p.x, y: p.y, z: p.z }, goes = f.beside(p.x, p.y, p.z, w, from);
      this.glides = goes === null ? 0 : Math.max(0.52, goes + 0.15);
      this.taken = [];
      if (goes !== null) {
        // To where the walls took them, before they went on by themselves (by the last tick, or all since they were heard of).
        const height = poseHeight(p.sneaking, p.prone);
        for (const since of w - 1 > from ? [from, w - 1] : [from]) {
          f.was = since;
          const b = { ...at, vx: 0, vy: s.vv, vz: 0, onGround: s.ground };
          if (f.shove(b, height, (q, dx, dy, dz) => slide(this.world, q, PLAYER_WIDTH / 2, height, dx, dy, dz))) this.taken.push(b);
        }
        f.was = from;
      }
      const put = this.judge(p, m);
      if (put) return put;
      const height = poseHeight(!!m.sneaking, p.prone);
      // (Moments in between count as well, or a wall could be leapt over in time.)
      for (let u = Math.max(from + 1, w - 3); u <= w; u++) {
        const k = w > from ? (u - from) / (w - from) : 1, x = at.x + (m.x - at.x) * k, y = at.y + (m.y - at.y) * k, z = at.z + (m.z - at.z) * k;
        if (!f.within(x, y, z, height, u, u === w ? 0.06 : 0.2)) continue;
        // In the wall: where it has pushed them, unless they are about there, with nowhere to go.
        const b = { ...at, vx: 0, vy: 0, vz: 0, onGround: m.onGround };
        f.shove(b, height, (q, dx, dy, dz) => slide(this.world, q, PLAYER_WIDTH / 2, height, dx, dy, dz));
        if (Math.hypot(b.x - m.x, b.z - m.z) < 0.4 && Math.abs(b.y - m.y) < 0.6) return null;
        this.why = 'wall'; this.total++; s.refused++; s.vh = 0;
        m.x = b.x; m.y = b.y; m.z = b.z;
        return { x: b.x, y: b.y, z: b.z };
      }
      return null;
    } finally { f.tick = now; f.was = was; this.glides = 0; this.taken = NOWHERE; }
  }
  /** How much farther than by themselves the walls beside them may have taken whoever is looked at. */
  private glides = 0;
  private taken: { x: number; y: number; z: number; vy: number }[] = NOWHERE;

  /** How many rockets may be pushing this player, by a count of theirs that is `late` ticks behind at most. */
  rockets: (p: ServerPlayer, late: number) => number = () => 0;

  private state(p: ServerPlayer): State {
    let s = this.states.get(p.id);
    if (!s) {
      const g = this.gait(p);
      this.states.set(p.id, s = { vh: 0, vv: 0, low: 0, ground: false, flying: false, fall: 0, tokens: BURST, at: this.now(), pushes: [], gaits: [g, g], gaitTick: this.tick(), lump: -1, refused: 0, fresh: true, own: false, gust: -1, wall: null });
    }
    return s;
  }
  forget(id: string): void { this.states.delete(id); }
  refusedOf(id: string): number { return this.states.get(id)?.refused ?? 0; }

  /** What the server tells a player that changes how it moves. */
  told(p: ServerPlayer, msg: { t: string; add?: true; keeps?: true; spin?: true } & Partial<Vec>): void {
    if (msg.t === 'knockback') {
      const s = this.state(p);
      const v = { vx: msg.vx!, vy: msg.vy!, vz: msg.vz! }, until = this.tick() + LATE_TICKS * 1.5, last = s.pushes[s.pushes.length - 1];
      s.pushes.push({ v, add: !!msg.add, until, uses: 3, ...(msg.spin && p.onGround ? { hop: SPIN_LIFT } : {}) });
      // Hit and thrown in one (a bison's horns): both reach them together, and show in one move.
      if (msg.add && last && until - last.until <= 2) s.pushes.push({ v: { vx: last.v.vx + v.vx, vy: last.v.vy + v.vy, vz: last.v.vz + v.vz }, add: last.add, until, uses: 3 });
      while (s.pushes.length > 8) s.pushes.shift();
    } else if (msg.t === 'teleport' || msg.t === 'mount') {
      const s = this.state(p);
      // (A pearl takes nobody's motion away.)
      if (msg.keeps) { s.fresh = true; s.ground = false; if (!s.own) s.fall = 0; return; }
      s.vh = 0; s.vv = 0; s.low = 0; s.ground = false; s.fresh = true; s.pushes.length = 0;
      if (!s.own) s.fall = 0;
    }
  }

  /** A block changed: players near it may stand on, or walk through, what was there until they hear. */
  blockChanged(x: number, y: number, z: number): void {
    this.changes.push({ x, y, z, tick: this.tick(), by: this.actor });
    if (this.changes.length > 2048) this.changes.splice(0, 1024);
  }

  /** What pistons have set going lately: whoever is beside it may be pushed by it, or thrown off. */
  private shoves: { m: Moving; tick: number }[] = [];
  pistons(all: readonly Moving[]): void {
    for (const m of all) this.shoves.push({ m, tick: this.tick() });
    if (this.shoves.length > 1024) this.shoves.splice(0, 512);
  }
  /** How a piston may have moved this player just now: thrown off by slime, one way or more; null: there was none. `lump`: the first that went since the one that last pushed them a whole block in one move. */
  private shovedNear(p: ServerPlayer, s: State): { ways: Vec[]; lump: number } | null {
    const since = this.tick() - (p.lag ? Math.min(LATE_TICKS, 10 + p.lag * 2) : LATE_TICKS);
    let out: Vec[] | null = null, lump = -1;
    for (let i = this.shoves.length - 1; i >= 0 && this.shoves[i].tick >= since; i--) {
      const { m, tick } = this.shoves[i];
      if (Math.abs(m.x + 0.5 - p.x) > 2.5 || Math.abs(m.z + 0.5 - p.z) > 2.5 || m.y > p.y + 3.5 || m.y < p.y - 2.5) continue;
      out ??= [{ vx: 0, vy: 0, vz: 0 }];
      if (tick > s.lump) lump = tick;
      if (m.id === SLIME_BLOCK) { const d = heading(m); if (!out.some((v) => v.vx === DX[d] && v.vy === DY[d] && v.vz === DZ[d])) out.push({ vx: DX[d], vy: DY[d], vz: DZ[d] }); }
    }
    return out && { ways: out, lump };
  }

  private changedNear(p: ServerPlayer, m: Move): boolean {
    // The farther away they play, the later they hear.
    const since = this.tick() - (p.lag ? Math.min(LATE_TICKS, 10 + p.lag * 2) : LATE_TICKS);
    for (let i = this.changes.length - 1; i >= 0; i--) {
      const c = this.changes[i];
      if (c.tick < since) return false;
      if (c.by === p.id) continue;
      if (Math.abs(c.x + 0.5 - m.x) < 2 && Math.abs(c.z + 0.5 - m.z) < 2 && c.y > m.y - 2.5 && c.y < m.y + 3) return true;
    }
    return false;
  }

  private gait(p: ServerPlayer): Gait {
    const e = p.stats.effects, level = e.get('jump_boost'), strider = Math.min(3, enchantLevel(p.inventory.armor[3], 'depth_strider')), soul = Math.min(3, enchantLevel(p.inventory.armor[3], 'soul_speed'));
    return {
      speed: p.stats.speedFactor() * (soul && onSouls(this.world, p) ? soulFactor(soul) : 1), soul: soul > 0, strider, glide: strider, leap: level ? level.amplifier + 1 : 0,
      grace: e.has('dolphins_grace'), weaves: e.has('weaving'), feather: e.has('slow_falling'),
      lift: e.has('levitation') ? e.get('levitation')!.amplifier + 1 : 0, wings: carries(p.inventory.armor[1]) && p.riding === null && !p.wingless,
    };
  }

  /** The best of now and the last moments, for the client hears of an effect's end late. */
  private recentGait(p: ServerPlayer, s: State): Gait {
    const best = (a: Gait, b: Gait): Gait => ({ speed: Math.max(a.speed, b.speed), strider: Math.max(a.strider, b.strider), glide: Math.min(a.glide, b.glide), leap: Math.max(a.leap, b.leap), grace: a.grace || b.grace, weaves: a.weaves || b.weaves, feather: a.feather || b.feather, soul: a.soul || b.soul, lift: Math.max(a.lift, b.lift), wings: a.wings || b.wings });
    const g = this.gait(p), t = this.tick();
    if (t - s.gaitTick >= LATE_TICKS) { s.gaits = [s.gaits[1], g]; s.gaitTick = t; } else s.gaits[1] = best(s.gaits[1], g);
    return best(s.gaits[0], s.gaits[1]);
  }

  /** Has the one looked at boots that carry over powder snow? */
  private shod = false;
  /** Is there something to stand on within `depth` under the feet? */
  private support(x: number, y: number, z: number, depth = 0): boolean {
    const h = PLAYER_WIDTH / 2 - 1e-6;
    return onSoles(y, () => onSnow(this.shod ? y : null, () => collectCollisions(this.world, { minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h, minY: y - depth - 1e-3, maxY: y + 1e-4 }, []).length > 0));
  }

  private blocked(x: number, y: number, z: number, height: number): boolean {
    const h = PLAYER_WIDTH / 2 - 1e-4;
    // (Backs and decks are where a player has seen them, more or less: they carry, and are in nobody's way.)
    return among([], () => collectCollisions(this.world, { minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h, minY: y + 1e-4, maxY: y + height - 1e-4 }, []).length > 0);
  }

  /** Does the game's own way of moving, with its steps up and down, end there? */
  private replays(p: ServerPlayer, dx: number, dy: number, dz: number, height: number, m: Move): boolean {
    const b = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, onGround: true, horizontalCollision: false };
    moveBox(b, PLAYER_WIDTH / 2, height, this.world, dx, dy, dz, true);
    return Math.abs(b.x - m.x) < 0.01 && Math.abs(b.y - m.y) < 0.01 && Math.abs(b.z - m.z) < 0.01;
  }

  /** Can the body get there? Up or down first, then sideways, one way round or the other (as moves are made). */
  private through(p: ServerPlayer, m: Move, height: number, steps: boolean, vv: number): boolean {
    if (this.blocked(m.x, m.y, m.z, height)) return this.blocked(p.x, p.y, p.z, height);
    const dx = m.x - p.x, dy = m.y - p.y, dz = m.z - p.z;
    for (let i = 1, n = Math.ceil(Math.abs(dy)); i < n; i++) if (this.blocked(p.x, p.y + dy * i / n, p.z, height)) return false;
    const far = Math.max(Math.abs(dx), Math.abs(dz)), n = Math.ceil(far / 0.5);
    if (n < 1 || (n === 1 && (dx === 0 || dz === 0))) return true;
    const leg = (xFirst: boolean): boolean => {
      for (let i = 1; i <= n; i++) if (this.blocked(xFirst ? p.x + dx * i / n : p.x, m.y, xFirst ? p.z : p.z + dz * i / n, height)) return false;
      for (let i = 1; i < n; i++) if (this.blocked(xFirst ? m.x : p.x + dx * i / n, m.y, xFirst ? p.z + dz * i / n : m.z, height)) return false;
      return true;
    };
    // (Over a low thing, up and down again in one tick.)
    return leg(true) || leg(false) || (steps && [RESTING, Math.min(vv, dy), dy].some((v) => this.replays(p, dx, v, dz, height, m))) || this.blocked(p.x, p.y, p.z, height);
  }

  /**
   * One move. Null: it is fine, and `msg.onGround` now says what the server
   * found. Otherwise where the player is instead: falling where it was.
   */
  check(p: ServerPlayer, m: Move): { x: number; y: number; z: number } | null {
    const f = this.gliders?.size && p.gameMode !== 'spectator' ? this.gliders.near(p.x, p.z) : null;
    if (f?.all.length) return this.amongWalls(p, m, f);
    const known = this.states.get(p.id);
    if (known) known.wall = null;
    const backs = this.backs(p);
    if (!backs.length) return this.judge(p, m);
    // (They see it a moment late: a little higher or lower than it is now is as good.)
    return among(backs.map((b) => backOf(b.x, Math.max(b.top - 0.8, Math.min(b.top + 0.8, m.y)), b.z, b.halfWidth + 0.3)), () => this.judge(p, m));
  }

  private judge(p: ServerPlayer, m: Move): { x: number; y: number; z: number } | null {
    this.shod = snowBoots(p.inventory.armor[3]?.item);
    const s = this.state(p), at = this.now();
    const passed = (at - s.at) / 1000;
    if (s.tokens < BURST) s.tokens = Math.min(BURST, s.tokens + passed * RATE);
    s.tokens = Math.max(s.tokens, Math.min(passed, SILENCE) * RATE);
    s.at = at;
    let dy = m.y - p.y, d = Math.hypot(m.x - p.x, m.z - p.z);
    if (p.gameMode === 'spectator') return d <= SPECTATOR_LIMIT && Math.abs(dy) <= SPECTATOR_LIMIT ? null : this.refuse(p, m, s, 'far');
    if (s.tokens < 1) return this.refuse(p, m, s, 'often');
    s.tokens--;
    const g = this.recentGait(p, s), t = this.tick();
    const mayFly = p.gameMode === 'creative', flying = mayFly && (m.flying || s.flying);
    const feet = { x: p.x, y: p.y, z: p.z };
    const water = isInWater(this.world, feet, undefined, poseHeight(p.sneaking, p.prone)), lava = !water && isInLava(this.world, feet), climbing = isClimbing(this.world, feet);
    // (Whoever was only just put here is not caught in anything until it has moved.)
    const caught = s.fresh || flying ? -1 : stuckIn(this.world, p.x, p.y, p.z, PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone));
    // On their wings, if they have some and nothing is against it here.
    const glides = !!m.gliding && g.wings && !flying && !water && !lava, wings = glides ? glideLimits(s.vh, s.vv, s.low, m.pitch, gravityOf(GRAVITY, g.feather, s.vv), this.rockets(p, p.lag ? Math.min(LATE_TICKS, 10 + p.lag * 2) : LATE_TICKS)) : null;
    s.fresh = false;
    // (Flat as well where they come down and cannot stand up.)
    const runs = !!m.sprinting && p.stats.canSprint(mayFly), swims = !!m.swimming && water && runs && !flying;
    const height = poseHeight(!!m.sneaking, glides || swims || (!!m.spinning && !!p.spin) || (!flying && !fitsPose(this.world, m, true) && (p.prone || (!fitsPose(this.world, p, true) && fitsPose(this.world, p, false, true)))));
    // The current may carry them along (at least a little, from a standstill).
    const drift = (water || lava) && currentOn(this.world, feet, PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone), water ? FLUID_WATER : FLUID_LAVA, true, this.current) ? Math.max(0.0045, Math.hypot(this.current[0], this.current[2])) : 0;
    const endOn = this.support(m.x, m.y, m.z);
    let landed = dy <= 1e-6 && (endOn || this.support(p.x, m.y, p.z));

    /** How fast they may have gone by themselves, whatever pushed them besides. */
    let own = Infinity, ownUp = Infinity;
    /** Would these starting speeds explain the move? Gives the friction that follows it, or -1. */
    const explains = (vh: number, vv: number, extra: number, room = 0, rise = room): number => {
      let up: number, accel: number, drag: number;
      if (wings) {
        const w = vh === s.vh && vv === s.vv ? wings : glideLimits(vh, vv, Math.min(s.low, vv), m.pitch, GRAVITY, this.rockets(p, LATE_TICKS));
        // (An angle comes in steps, and a fast body goes a little farther for each.)
        vh = w.far + 0.005 + 0.004 * w.far; up = w.up + 0.005 + 0.01 * w.far; accel = 0; drag = 1;
      } else if (flying) { accel = 0.12; drag = 0.91; up = FLY_LIMIT; }
      else if (water) {
        const stride = g.strider / 3;
        // (Who sprints in it, which only swimmers do, keeps nine tenths.)
        const keeps = runs ? 0.9 : 0.8;
        accel = 0.02 + Math.max(0, (runs ? 0.13 : 0.1) * g.speed - 0.02) * stride + drift;
        drag = Math.max(g.grace ? 0.96 : 0, keeps + (0.546 - keeps) * g.glide / 3 * (s.ground ? 1 : 0.5));
        up = Math.max(vv, s.ground ? JUMP_VELOCITY + 0.1 * g.leap : 0.3) + (swims ? 0.1 : 0.04);
        if (s.ground && dy > 0) vh += 0.2;
      } else if (lava) { accel = 0.02 + drift; drag = 0.5; up = Math.max(vv, 0.3) + 0.04; }
      else {
        const slip = s.ground ? groundSlipperiness(this.world, feet) : 1;
        accel = s.ground ? 0.13 * g.speed * 0.21600002 / slip ** 3 : 0.026;
        drag = slip * 0.91;
        up = s.ground ? Math.max(vv, JUMP_VELOCITY * jumpFactor(this.world, feet) + 0.1 * g.leap) : vv;
        if (s.ground && dy > 0) vh += 0.2; // a sprinting jump
        if (climbing) up = Math.max(up, 0.2, JUMP_VELOCITY + 0.1 * g.leap);
        // Honey holds on to whoever goes down along it.
        if (dy < 0 && dy > up && dy < -0.12 && [feet, m].some((at) => byHoney(this.world, at, PLAYER_WIDTH / 2, height))) up = dy;
      }
      let far = vh + accel + extra;
      if (caught === POWDER_SNOW && this.shod) up = Math.max(up, 0.2);
      if (caught === COBWEB && g.weaves) { far *= WOVEN[0]; up *= WOVEN[1]; } else if (caught >= 0) { far *= STUCK[caught * 3]; up *= STUCK[caught * 3 + 1]; }
      own = far; ownUp = up;
      if (d > far + room + EPS) return -1;
      if (dy > up + rise + EPS && !landed) {
        // A ledge: from the ground, or from what it lands on in this very tick.
        const step = dy <= STEP_HEIGHT + EPS && endOn && (s.ground || (this.glides > 0 && dy <= LIFT + EPS) || this.support(p.x, p.y, p.z, water || lava ? 0.5 : Math.max(0, -vv) + EPS));
        if (!step) return -1;
      }
      return caught >= 0 ? 0 : drag;
    };

    const nudge = () => Math.min(4, this.crowd(p)) * 0.075;
    let drag = explains(s.vh, s.vv, 0), most = Infinity, mostUp = Infinity;
    if (drag < 0) {
      const extra = nudge();
      if (extra > 0) drag = explains(s.vh, s.vv, extra);
      if (drag < 0 && this.taken.length) {
        const far = d, up = dy, down = landed;
        for (const b of this.taken) {
          d = Math.hypot(m.x - b.x, m.z - b.z); dy = m.y - b.y; landed = dy <= 1e-6 && (endOn || this.support(b.x, m.y, b.z));
          if ((drag = explains(s.vh, b.vy, extra)) >= 0) break;
        }
        if (drag < 0) { d = far; dy = up; landed = down; }
      }
      if (drag < 0 && this.glides && (drag = explains(s.vh, s.vv, extra, this.glides, this.support(m.x, m.y, m.z, LIFT * 2) ? LIFT : 0)) >= 0) { most = own; mostUp = ownUp; }
      for (let i = 0; drag < 0 && i < s.pushes.length; i++) {
        const { v, until, add, hop = 0 } = s.pushes[i];
        if (until < t) continue;
        drag = explains(Math.hypot(v.vx, v.vz) + (add ? s.vh : 0), v.vy + (add ? Math.max(0, s.vv) : 0), extra, 0, hop);
        if (drag >= 0) { if (hop) { mostUp = ownUp; s.pushes[i].hop = 0; } s.low = Math.min(s.low, v.vy + Math.min(0, s.low)); s.pushes.splice(0, i); if (--s.pushes[0].uses <= 0) s.pushes.shift(); break; }
      }
      const shoved = drag < 0 ? this.shovedNear(p, s) : null;
      for (const v of shoved?.ways ?? []) {
        // Pushed by a block, on top of how they went; slime gives them its own pace as well, which lasts.
        const vh = Math.max(s.vh, Math.hypot(s.vh, Math.hypot(v.vx, v.vz))), vv = Math.max(s.vv, v.vy);
        // (Half a block a tick; but if the way and its end reach them together, all of it at once: that, once for each time a piston goes.)
        if ((drag = explains(vh, vv, extra, 0.52)) < 0 && shoved!.lump >= 0 && (drag = explains(vh, vv, extra, 1.04)) >= 0) { s.lump = shoved!.lump; most = own; mostUp = ownUp; }
        if (drag < 0) continue;
        if (v.vx || v.vy || v.vz) s.pushes.push({ v, add: true, until: t + 5, uses: 3 });
        break;
      }
      const c = drag < 0 ? this.charge(p) : null;
      if (c !== null && c !== s.gust && (drag = explains(s.vh + GUST, Math.max(0, s.vv) + GUST, extra)) >= 0) {
        s.gust = c;
        // (It bursts here only once they are long gone from it; they were carried by it all the same, and land softly.)
        p.liftedFrom = { y: p.y, tick: t };
      }
      if (drag < 0 && this.changedNear(p, m)) {
        // Something under or around them went, or came, that they had not heard of: a web, water, the ground.
        const pushed = s.pushes.reduce((v, q) => (q.until < t ? v : Math.max(v, Math.hypot(q.v.vx, q.v.vz))), s.vh);
        if (d <= pushed + 0.33 * g.speed + extra + EPS && dy <= STEP_HEIGHT + 0.1 * g.leap + EPS) drag = 0.91;
      }
      if (drag < 0) return this.refuse(p, m, s, 'speed');
    }
    // (Walls that glide are looked at by themselves: they come to people, not people to them.)
    const g0 = this.gliders;
    if (g0) g0.off = true;
    let free: boolean;
    try { free = dy >= -4 && (this.through(p, m, height, s.ground || landed, s.vv) || this.changedNear(p, m)); } finally { if (g0) g0.off = false; }
    if (!free) return this.refuse(p, m, s, 'through');

    const onGround = m.onGround && (landed || endOn);
    // (Who runs against a wall that pushes them back gets nowhere, and is as fast as ever the moment it is gone.)
    const against = this.taken.reduce((v, b) => Math.max(v, Math.hypot(m.x - b.x, m.z - b.z)), 0);
    s.vh = Math.max(Math.min(d, most), Math.min(against, own)) * drag * (wings || flying || water || lava ? 1 : groundSpeed(this.world, m, g.soul));
    // Caught in a web, all motion is lost; and slime turns a fall round.
    // (Ducked by a wall under the edge of its hole, one falls no faster for it.)
    const kept = caught >= 0 ? 0 : !onGround ? Math.min(this.glides && dy < 0 ? Math.max(dy, Math.min(0, s.vv)) : dy, mostUp) : !m.sneaking && onto(this.world, m) === SLIME_BLOCK ? Math.max(0, -s.vv, -dy) + 0.01 : 0;
    // How fast they really can be falling, whatever they say: that is what wings turn into speed ahead.
    const sunk = onGround || caught >= 0 ? 0 : flying || water || lava ? Math.min(0, dy) : Math.max(Math.min(0, dy), wings ? wings.low : s.low) - 1e-3;
    s.low = wings || onGround ? sunk : (sunk - GRAVITY) * DRAG;
    if (wings) s.vv = kept;
    else if (water || lava) s.vv = Math.max(kept * 0.8, 0.3);
    else {
      s.vv = Math.max((kept - gravityOf(GRAVITY, g.feather, kept)) * DRAG, g.lift ? fallBy(kept, GRAVITY, false, g.lift) * DRAG : -Infinity);
      if (g.feather && kept > 0) s.vv = Math.max(s.vv, -0.01 * DRAG); // (it may have bumped its head)
      if (climbing) s.vv = Math.max(s.vv, (0.2 - GRAVITY) * DRAG);
    }
    if (!flying) {
      // What a bubble column adds counts from the next move on.
      const b = { x: m.x, y: m.y, z: m.z, vy: s.vv };
      carryInBubbles(this.world, b, PLAYER_WIDTH / 2, height);
      s.vv = Math.max(s.vv, b.vy);
    }
    s.ground = onGround;
    s.flying = mayFly && m.flying;
    s.fall = onGround || flying || water || lava || climbing || caught >= 0 ? 0 : Math.min(0, s.vv);
    // Standing on something is for the server to say: a fall ends where there is ground (or where there is none, in nobody's word).
    m.onGround = landed || endOn;
    return null;
  }

  private refuse(p: ServerPlayer, m: Move, s: State, why: string): { x: number; y: number; z: number } {
    s.refused++;
    this.why = why;
    this.total++;
    const body = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, onGround: false, horizontalCollision: false };
    const floats = p.flying || p.gameMode === 'spectator' || isInWater(this.world, body) || isInLava(this.world, body) || isClimbing(this.world, body);
    if (floats) s.fall = 0;
    else {
      s.fall = fallBy(s.fall, GRAVITY, p.stats.effects.has('slow_falling'), p.stats.effects.has('levitation') ? p.stats.effects.get('levitation')!.amplifier + 1 : 0) * DRAG;
      moveBox(body, PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone), this.world, 0, s.fall, 0, false);
      if (body.onGround) s.fall = 0;
    }
    m.x = body.x; m.y = body.y; m.z = body.z;
    m.onGround = body.onGround || this.support(body.x, body.y, body.z);
    return { x: body.x, y: body.y, z: body.z };
  }

  /** Put a player back without taking it for a fresh start. */
  settle(p: ServerPlayer, put: () => void): void {
    const s = this.state(p), fallen = p.stats.fallDistance;
    s.own = true;
    try { put(); } finally { s.own = false; }
    p.stats.fallDistance = fallen;
  }
}
