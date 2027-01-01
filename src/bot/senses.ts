import { PLAYER_DEAD, PLAYER_ON_GROUND, PLAYER_SNEAKING, PLAYER_SPRINTING, PLAYER_USING, PLAYER_USING_OFF, type PlayerEvent, type PlayerLook } from '../game/protocol';
import { attackStrengthDelay, getItem } from '../inventory/items';
import { PLAYER_WIDTH, poseHeight } from '../player/physics';
import { canSeeBox } from '../server/pvp';
import type { World } from '../world/World';
import type { BotClient, Rival } from './BotClient';

/** One look at the rival, as it was at `tick`. */
interface Glimpse {
  tick: number;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  flags: number;
  look: PlayerLook;
  /** Heard, not seen: only roughly where. */
  heard: boolean;
}

/** What the bot believes about its rival right now. */
export interface Belief {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number; pitch: number;
  height: number;
  onGround: boolean;
  sprinting: boolean;
  /** Holding something up, and for how long as far as it could tell. */
  shieldUp: boolean;
  shieldTicks: number;
  drawing: boolean;
  drawTicks: number;
  /** Pulling back a crossbow: busy, and harmless until it is done. */
  loading: boolean;
  /** Has a loaded crossbow in hand, which can shoot at any moment. */
  armed: boolean;
  /** Or drinking. */
  eating: boolean;
  main: string;
  off: string;
  /** Ticks since it was last seen or heard; 0 while in view. */
  stale: number;
  inView: boolean;
  /** How far the rival's next full-strength hit is, in ticks (from its swings and its weapon). */
  threat: number;
}

/** Half the width of what a person sees at the usual field of view. */
const VIEW = Math.cos(52 * Math.PI / 180);
/** Footsteps carry this far (vanilla sounds: 16 blocks, faint at the end of it). */
export const HEARING = 12;
const KEEP = 24;

/**
 * Eyes and ears. Only what is in front of the bot and not behind a block is
 * seen, only running feet close by are heard, and all of it reaches the bot
 * `reaction` ticks late: there is no other way for it to learn where its
 * rival is.
 */
export class Senses {
  private seen: Glimpse[] = [];
  private events: { tick: number; event: PlayerEvent }[] = [];
  private lastSwing = -100;
  private lastHurt = -100;
  private shieldSince = -1;
  private drawSince = -1;
  private last: Glimpse | null = null;
  /** Blows and cracks the bot has learned of this tick (already delayed). */
  readonly fresh: PlayerEvent[] = [];
  /** Times the rival was really in view, for tests. */
  looks = 0;

  constructor(private world: World, private reaction: number, private foresight: number, private rand: () => number) {}

  reset(): void {
    this.seen = [];
    this.events = [];
    this.lastSwing = this.lastHurt = -100;
    this.shieldSince = this.drawSince = -1;
    this.last = null;
  }

  noticed(tick: number, event: PlayerEvent): void { this.events.push({ tick, event }); }

  /** Is this rival in view from here? */
  sees(me: BotClient, r: Rival, every = 1): boolean {
    const ex = me.physics.x, ey = me.eyeY, ez = me.physics.z, h = poseHeight((r.flags & PLAYER_SNEAKING) !== 0);
    const dx = r.x - ex, dy = r.y + h / 2 - ey, dz = r.z - ez, d = Math.hypot(dx, dy, dz);
    if (d > 1.2) {
      const c = Math.cos(me.pitch);
      if ((-Math.sin(me.yaw) * c * dx + Math.sin(me.pitch) * dy - Math.cos(me.yaw) * c * dz) / d < VIEW) return false;
    }
    // Someone invisible is given away only by what they wear and hold.
    if (r.look.invisible && d > 2 + 4 * r.look.armor.filter(Boolean).length + (r.look.main || r.look.off ? 3 : 0)) return false;
    // (Somebody it has nothing to do with just now: what is between them is looked at only now and then.)
    if (every > 1 && me.ticks - this.clearAt < every) return this.clear;
    this.clearAt = me.ticks;
    return this.clear = canSeeBox(this.world, ex, ey, ez, r.x, r.y, r.z, PLAYER_WIDTH / 2, h, every > 1 && d > 16);
  }

  private clear = false; private clearAt = -99;

  /** Take in this tick. */
  look(me: BotClient, r: Rival | undefined, every = 1): void {
    const now = me.ticks;
    this.fresh.length = 0;
    if (r && !(r.flags & PLAYER_DEAD)) {
      if (this.sees(me, r, every)) {
        this.looks++;
        this.seen.push({ tick: now, x: r.x, y: r.y, z: r.z, yaw: r.yaw, pitch: r.pitch, flags: r.flags, look: r.look, heard: false });
      } else {
        const prev = this.seen[this.seen.length - 1], d = Math.hypot(r.x - me.physics.x, r.z - me.physics.z);
        // Steps on the ground, unless sneaking: about where they come from, once in a while.
        const steps = d < HEARING && r.flags & PLAYER_ON_GROUND && !(r.flags & PLAYER_SNEAKING) && (!prev || now - prev.tick >= 6);
        if (steps && this.moved(r)) {
          const off = d * 0.12 + 0.5, blur = () => (this.rand() * 2 - 1) * off;
          this.seen.push({ tick: now, x: r.x + blur(), y: r.y, z: r.z + blur(), yaw: prev?.yaw ?? 0, pitch: 0, flags: PLAYER_ON_GROUND, look: prev?.look ?? r.look, heard: true });
        }
      }
      this.was = { x: r.x, z: r.z };
    }
    while (this.seen.length > KEEP) this.seen.shift();
    while (this.events.length && this.events[0].tick <= now - this.reaction) {
      const { event, tick } = this.events.shift()!;
      this.fresh.push(event);
      if (event === 'swing') this.lastSwing = tick;
      if (event === 'hurt') this.lastHurt = tick;
    }
  }
  private was: { x: number; z: number } | null = null;
  private moved(r: Rival): boolean { return !!this.was && Math.hypot(r.x - this.was.x, r.z - this.was.z) > 0.05; }

  /**
   * Something flying at the bot that it has had the time to notice: in how
   * many ticks it arrives, and which way (across its path) is out of it.
   */
  incoming(me: BotClient): { ticks: number; x: number; z: number } | null {
    const { x, y, z } = me.physics, c = Math.cos(me.pitch), fx = -Math.sin(me.yaw) * c, fy = Math.sin(me.pitch), fz = -Math.cos(me.yaw) * c;
    let soonest: { ticks: number; x: number; z: number } | null = null;
    for (const m of me.missiles.values()) {
      if (me.ticks - m.since < this.reaction) continue;
      const v = m.vx * m.vx + m.vz * m.vz, dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz);
      if (v < 0.25 || d > 40) continue;
      const ticks = (dx * m.vx + dz * m.vz) / v;
      if (ticks <= 0 || ticks > 20 || (soonest && soonest.ticks < ticks)) continue;
      // How far off the middle it would pass, and how high.
      const s = Math.sqrt(v), off = (dx * m.vz - dz * m.vx) / s, up = m.y + m.vy * ticks - 0.02 * ticks * ticks - y;
      if (Math.abs(off) > 0.8 || up < -0.6 || up > 2.4) continue;
      // Only what is in front of the eyes and not behind a block.
      if ((-dx * fx + (m.y - me.eyeY) * fy - dz * fz) / Math.max(0.1, Math.hypot(dx, m.y - me.eyeY, dz)) < VIEW) continue;
      if (!canSeeBox(this.world, x, me.eyeY, z, m.x, m.y, m.z, 0.1, 0.2)) continue;
      const way = off >= 0 ? 1 : -1;
      soonest = { ticks, x: m.vz / s * way, z: -m.vx / s * way };
    }
    return soonest;
  }

  /** Ticks since the rival was last known to be hit. */
  sinceHurt(now: number): number { return now - this.lastHurt; }

  /** What the bot makes of it all, or null while it has no idea where its rival is. */
  belief(now: number): Belief | null {
    // The newest look old enough to have sunk in.
    let i = this.seen.length - 1;
    while (i >= 0 && this.seen[i].tick > now - this.reaction) i--;
    if (i >= 0) this.last = this.seen[i];
    const g = this.last;
    if (!g) return null;
    // Speed: over the few ticks before that look.
    let vx = 0, vy = 0, vz = 0;
    for (let k = i - 1; k >= 0 && !g.heard; k--) {
      const o = this.seen[k], dt = g.tick - o.tick;
      if (o.heard || dt > 4) break;
      if (dt >= 2 || k === 0) { vx = (g.x - o.x) / dt; vy = (g.y - o.y) / dt; vz = (g.z - o.z) / dt; break; }
    }
    const age = now - g.tick, stale = Math.max(0, age - this.reaction);
    // Reading ahead only works while it is in view, and never far.
    const ahead = stale === 0 ? Math.min(age, 8) * this.foresight : Math.min(4, age) * this.foresight;
    const using = (g.flags & PLAYER_USING) !== 0, inHand = g.flags & PLAYER_USING_OFF ? g.look.off : g.look.main;
    const shieldUp = using && getItem(inHand)?.use === 'block', drawing = using && inHand === 'blockbound:bow';
    const loading = using && !!getItem(inHand)?.loads;
    this.shieldSince = shieldUp ? (this.shieldSince < 0 ? now : this.shieldSince) : -1;
    this.drawSince = drawing ? (this.drawSince < 0 ? now : this.drawSince) : -1;
    const onGround = (g.flags & PLAYER_ON_GROUND) !== 0;
    return {
      x: g.x + vx * ahead, y: onGround ? g.y : Math.max(g.y - 1.2, g.y + vy * ahead * 0.5), z: g.z + vz * ahead, vx, vy, vz, yaw: g.yaw, pitch: g.pitch,
      height: poseHeight((g.flags & PLAYER_SNEAKING) !== 0), onGround, sprinting: (g.flags & PLAYER_SPRINTING) !== 0,
      shieldUp, shieldTicks: shieldUp ? now - this.shieldSince : 0, drawing, drawTicks: drawing ? now - this.drawSince : 0,
      loading, armed: !!g.look.loaded && !using,
      eating: using && (!!getItem(inHand)?.food || getItem(inHand)?.use === 'drink'), main: g.look.main, off: g.look.off,
      stale, inView: stale === 0 && !g.heard, threat: Math.max(0, attackStrengthDelay(g.look.main || null) - (now - this.lastSwing)),
    };
  }
}
