import { slimeSize } from '../../mobs/defs';
import { hashInts } from '../../world/gen/random';
import { Goal, JUMP, LOOK, MOVE, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { NearestPlayerTargetGoal, inMeleeRange, targetOf } from './monsters';
import { rotateTowards, yawTowards, type Mob } from './Mob';

/**
 * Slimes (vanilla Slime): they only ever hop, pick a new way to go every few
 * seconds or turn towards a player, hurt whoever they touch unless they are
 * tiny, and fall apart into smaller ones when they die. Magma cubes do the
 * same, but rest longer between higher hops and burn even when tiny. How they move is in
 * Mob.tickSlime; the goals here only choose where to.
 */
export interface SlimeData {
  /** Where it wants to face, and the hop speed asked for this tick (0: rest). */
  dir: number;
  want: number;
  /** Ticks to the next hop, and how long the pause after that one will be. */
  wait: number;
  pause: number;
  /** Sulfur cubes: after whoever holds a slimeball; false once it is there. */
  after?: boolean;
}

/** One chunk in ten is a slime chunk, always the same ones for a seed (vanilla WorldgenRandom.seedSlimeChunk). */
export function isSlimeChunk(seed: number, cx: number, cz: number): boolean {
  return (hashInts(seed, cx, cz, 0x3ad8025f) >>> 0) % 10 === 0;
}

/** vanilla SlimeFloatGoal: it bobs up in water and swims a little faster. */
class SlimeFloatGoal extends Goal {
  readonly flags = JUMP | MOVE;
  canUse(): boolean { return this.m.inWater || this.m.inLava; }
  tick(): void { if (this.env.rand() < 0.8) this.m.jump(); this.m.slime!.want = 1.2; }
}

/** vanilla SlimeAttackGoal: turn towards the target, ten degrees a tick at most. */
class SlimeAttackGoal extends Goal {
  readonly flags = LOOK;
  canUse(): boolean { return targetOf(this.m, this.env) !== null; }
  tick(): void {
    const m = this.m, p = targetOf(m, this.env);
    if (p) m.slime!.dir = rotateTowards(m.yaw, yawTowards(p.x - m.x, p.z - m.z), Math.PI / 18);
  }
}

/** vanilla SlimeRandomDirectionGoal: somewhere else every two to five seconds. */
class SlimeRandomDirectionGoal extends Goal {
  readonly flags = LOOK;
  private next = 0;
  canUse(): boolean { return this.m.target === null && (this.m.onGround || this.m.inWater || this.m.inLava); }
  tick(): void {
    if (--this.next > 0) return;
    this.next = 40 + Math.floor(this.env.rand() * 60);
    this.m.slime!.dir = this.env.rand() * Math.PI * 2;
  }
}

/** vanilla SlimeKeepOnJumpingGoal: a hop every half second to second and a half, three times as often after someone. */
class SlimeHopGoal extends Goal {
  readonly flags = JUMP | MOVE;
  canUse(): boolean { return this.m.vehicle === null; }
  tick(): void {
    const s = this.m.slime!, n = (10 + Math.floor(this.env.rand() * 20)) * (this.m.type === 'magma_cube' ? 4 : 1); // vanilla MagmaCube.getJumpDelay
    s.want = 1;
    s.pause = this.m.target && slimeSize(this.m.variant) > 1 ? Math.floor(n / 3) : n;
  }
}

/** Players no more than four blocks above or below. */
class SlimeTargetGoal extends NearestPlayerTargetGoal {
  protected accepts(p: MobPlayer): boolean { return Math.abs(p.y - this.m.y) <= 4; }
}

for (const t of ['slime', 'magma_cube'] as const) setMobGoals(t, (m, env, goals, targets) => {
  goals.add(1, new SlimeFloatGoal(m, env));
  goals.add(2, new SlimeAttackGoal(m, env));
  goals.add(3, new SlimeRandomDirectionGoal(m, env));
  goals.add(5, new SlimeHopGoal(m, env));
  targets.add(1, new SlimeTargetGoal(m, env));
});

/** vanilla Slime.playerTouch: all but the smallest hurt every player they touch. */
export function touchPlayers(m: Mob, env: MobEnv): void {
  if (slimeSize(m.variant) < 2 && m.type !== 'magma_cube') return;
  for (const p of env.players()) if (p.attackable && inMeleeRange(m, p) && env.canSee(m, p.x, p.eyeY, p.z)) env.attack(m, p);
}
