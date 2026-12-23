import { COLLISION, FLUID_KIND } from '../../world/blocks';
import { SEA_LEVEL } from '../../world/constants';
import type { World } from '../../world/World';
import type { MobType } from '../../mobs/defs';
import type { Mob } from './Mob';
import { Goal, MOVE, TARGET, setMobGoals, type MobPlayer } from './goals';
import { targetOf } from './monsters';

/**
 * Phantoms (vanilla Phantom and PhantomSpawner): they come at night for
 * whoever has not lain in a bed for three days, wheel high above them,
 * swoop down to bite and climb away again. Cats scare them off, and the
 * morning sun sets them alight.
 */
const TURN = Math.PI / 180, wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const approach = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
/** Three days without rest, in ticks. */
export const SLEEPLESS = 72000;

interface Mind { anchor: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; swoops: boolean; speed: number }
const minds = new WeakMap<Mob, Mind>();
const mindOf = (m: Mob): Mind => {
  let k = minds.get(m);
  if (!k) minds.set(m, k = { anchor: { x: Math.floor(m.x), y: Math.floor(m.y) + 5, z: Math.floor(m.z) }, to: { x: m.x, y: m.y, z: m.z }, swoops: false, speed: 0.1 });
  return k;
};
/** Is it on its way down at somebody? */
export const swooping = (m: Mob): boolean => mindOf(m).swoops;

class WheelGoal extends Goal {
  readonly flags = MOVE;
  private angle = 0; private distance = 5; private height = 0; private way = 1;
  canUse(): boolean { return !targetOf(this.m, this.env) || !mindOf(this.m).swoops; }
  start(): void {
    this.distance = 5 + this.env.rand() * 10;
    this.height = -4 + this.env.rand() * 9;
    this.way = this.env.rand() < 0.5 ? 1 : -1;
    this.next();
  }
  tick(): void {
    // (vanilla adjustedTickDelay: thought about every other tick there, every tick here.)
    const m = this.m, k = mindOf(m), odds = (n: number) => Math.floor(this.env.rand() * n) === 0, free = (y: number) => Number.isNaN(COLLISION[this.env.world.getBlockOr(Math.floor(m.x), y, Math.floor(m.z), 0) * 6]);
    if (odds(350)) this.height = -4 + this.env.rand() * 9;
    if (odds(250) && ++this.distance > 15) { this.distance = 5; this.way = -this.way; }
    if (odds(450)) { this.angle = this.env.rand() * Math.PI * 2; this.next(); }
    if ((k.to.x - m.x) ** 2 + (k.to.y - m.y) ** 2 + (k.to.z - m.z) ** 2 < 4) this.next();
    if (k.to.y < m.y && !free(Math.floor(m.y) - 1)) { this.height = Math.max(1, this.height); this.next(); }
    if (k.to.y > m.y && !free(Math.floor(m.y) + 1)) { this.height = Math.min(-1, this.height); this.next(); }
  }
  private next(): void {
    const k = mindOf(this.m);
    this.angle += this.way * 15 * TURN;
    k.to = { x: k.anchor.x + this.distance * Math.cos(this.angle), y: k.anchor.y - 4 + this.height, z: k.anchor.z + this.distance * Math.sin(this.angle) };
  }
}

/** vanilla PhantomAttackStrategyGoal: half a second overhead, then down; every eight to eleven seconds again. */
class StrategyGoal extends Goal {
  readonly flags = 0;
  private wait = 0;
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  start(): void { this.wait = 10; mindOf(this.m).swoops = false; this.above(); }
  stop(): void {
    const k = mindOf(this.m), w = this.env.world;
    k.anchor.y = w.getHeight(k.anchor.x, k.anchor.z) + 10 + Math.floor(this.env.rand() * 20);
  }
  tick(): void {
    const k = mindOf(this.m);
    if (k.swoops || --this.wait > 0) return;
    k.swoops = true;
    this.above();
    this.wait = (8 + Math.floor(this.env.rand() * 4)) * 20;
    this.env.event(this.m, 'swoop');
  }
  private above(): void {
    const p = targetOf(this.m, this.env);
    if (p) mindOf(this.m).anchor = { x: Math.floor(p.x), y: Math.max(SEA_LEVEL + 1, Math.floor(p.y) + 20 + Math.floor(this.env.rand() * 20)), z: Math.floor(p.z) };
  }
}

class SwoopGoal extends Goal {
  readonly flags = MOVE;
  private look = 0;
  canUse(): boolean { return targetOf(this.m, this.env) !== null && mindOf(this.m).swoops; }
  canContinue(): boolean {
    if (!this.canUse()) return false;
    if (this.m.age < this.look) return true;
    this.look = this.m.age + 20;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 16, 16, 16)) if (o.type === 'cat') return false;
    return true;
  }
  stop(): void { this.m.target = null; mindOf(this.m).swoops = false; }
  tick(): void {
    const m = this.m, k = mindOf(m), p = targetOf(m, this.env);
    if (!p) return;
    const ph = p.halfWidth ?? 0.3, pt = p.height ?? 1.8, h = m.width / 2 + 0.2;
    k.to = { x: p.x, y: p.y + pt / 2, z: p.z };
    if (Math.abs(p.x - m.x) < h + ph && Math.abs(p.z - m.z) < h + ph && p.y < m.y + m.height + 0.2 && p.y + pt > m.y - 0.2) { this.env.event(m, 'attack'); this.env.attack(m, p); k.swoops = false; } else if (m.horizontalCollision || m.hurtTime > 0) k.swoops = false;
  }
}

/** The highest player within 16 blocks, 64 up or down (vanilla PhantomAttackPlayerTargetGoal). */
class PreyGoal extends Goal {
  readonly flags = TARGET;
  private wait = 20;
  private found: MobPlayer | null = null;
  canUse(): boolean {
    if (--this.wait > 0) return false;
    this.wait = 60;
    this.found = null;
    const m = this.m;
    for (const p of this.env.players()) {
      if (!p.attackable || Math.abs(p.x - m.x) > 16.5 || Math.abs(p.z - m.z) > 16.5 || Math.abs(p.y - m.y) > 64) continue;
      if (this.env.canSee(m, p.x, p.eyeY, p.z) && (!this.found || p.y > this.found.y)) this.found = p;
    }
    return this.found !== null;
  }
  start(): void { this.m.target = this.found!.id; }
  canContinue(): boolean { return targetOf(this.m, this.env) !== null; }
  stop(): void { this.m.target = null; }
}

setMobGoals('phantom', (m, env, goals, targets) => {
  goals.add(1, new StrategyGoal(m, env));
  goals.add(2, new SwoopGoal(m, env));
  goals.add(3, new WheelGoal(m, env));
  targets.add(1, new PreyGoal(m, env));
});

/** vanilla PhantomMoveControl: it banks round by at most four degrees a tick, and gathers speed as long as it flies straight. */
export function tickPhantom(m: Mob): void {
  const k = mindOf(m);
  if (m.horizontalCollision) { m.yaw = wrap(m.yaw + Math.PI); k.speed = 0.1; }
  let dx = k.to.x - m.x, dz = k.to.z - m.z;
  const dy = k.to.y - m.y, flat = Math.hypot(dx, dz);
  if (flat < 1e-5) return;
  const s = 1 - Math.abs(dy * 0.7) / flat;
  dx *= s; dz *= s;
  const sd = Math.hypot(dx, dz), all = Math.hypot(dx, dy, dz) || 1, old = m.yaw, off = wrap(Math.atan2(-dx, -dz) - m.yaw);
  m.yaw = m.headYaw = wrap(m.yaw + Math.max(-4 * TURN, Math.min(4 * TURN, off)));
  k.speed = Math.abs(wrap(m.yaw - old)) < 3 * TURN ? approach(k.speed, 1.8, 0.005 * (1.8 / k.speed)) : approach(k.speed, 0.2, 0.025);
  m.pitch = -Math.atan2(dy, sd);
  m.vx += (-Math.sin(m.yaw) * k.speed * Math.abs(dx / all) - m.vx) * 0.2;
  m.vy += (Math.sin(-m.pitch) * k.speed * Math.abs(dy / all) - m.vy) * 0.2;
  m.vz += (-Math.cos(m.yaw) * k.speed * Math.abs(dz / all) - m.vz) * 0.2;
}

interface Sky {
  world: World;
  rand(): number;
  skyDarken(): number;
  players(): Iterable<MobPlayer>;
  localDifficulty(x: number, y: number, z: number): number;
  seesSky(x: number, y: number, z: number): boolean;
  /** 1 on Easy to 3 on Hard. */
  level(): number;
  bring(type: MobType, x: number, y: number, z: number): void;
}

/** A look at the sleepless every minute or two of the night (vanilla PhantomSpawner). */
export class PhantomSpawner {
  wait = 0;
  constructor(private s: Sky) {}
  tick(): void {
    const { rand, world } = this.s, r = (n: number) => Math.floor(rand() * n);
    if (--this.wait > 0) return;
    this.wait += (60 + r(60)) * 20;
    if (this.s.skyDarken() < 5 && world.dimension.hasSkyLight) return;
    for (const p of [...this.s.players()]) {
      const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z);
      if (y < SEA_LEVEL || !this.s.seesSky(x, y, z) || this.s.localDifficulty(x, y, z) <= rand() * 3) continue;
      if (r(Math.max(1, p.rest ?? 0)) < SLEEPLESS) continue;
      const at = { x: x - 10 + r(21), y: y + 20 + r(15), z: z - 10 + r(21) };
      if (!world.isLoadedAt(at.x, at.z)) continue;
      const id = world.getBlockOr(at.x, at.y, at.z, 0);
      if (!Number.isNaN(COLLISION[id * 6]) || FLUID_KIND[id]) continue;
      for (let i = 1 + r(this.s.level() + 1); i > 0; i--) this.s.bring('phantom', at.x + 0.5, at.y, at.z + 0.5);
    }
  }
}
