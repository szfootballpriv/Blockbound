import { FLUID_KIND, LAVA, COLLISION } from '../../world/blocks';
import { yawTowards, type Mob } from './Mob';
import { PUSH, turn } from './ghastRide';
import { Goal, LOOK, MOVE, setMobGoals, type MobEnv, type MobPlayer } from './goals';

/**
 * Happy ghasts (vanilla HappyGhast): they float about near where they feel
 * at home, come for snowballs and harnesses, and in a harness carry four
 * people through the air. With someone standing on its back one holds
 * still. The young follow whoever is near and grow up in twenty minutes.
 */
const SNOWBALL = 'blockbound:snowball';
/** Ticks it stays put after someone stood on it. */
const STILL = 10;
interface Mind { home: { x: number; y: number; z: number } | null; to: { x: number; y: number; z: number; stop: number } | null; wait: number }
const minds = new WeakMap<Mob, Mind>();
const mindOf = (m: Mob): Mind => { let k = minds.get(m); if (!k) minds.set(m, k = { home: null, to: null, wait: 0 }); return k; };

const isHarness = (item: string | null): boolean => !!item && item.endsWith('_harness');
export const harnessed = (m: Mob): boolean => !!m.steed?.body;
const radius = (m: Mob): number => (m.baby || harnessed(m) ? 32 : 64);

/** Is the way clear for its body, a block at a time (vanilla GhastMoveControl.canReach, careful)? */
function clear(m: Mob, env: MobEnv, dx: number, dy: number, dz: number, steps: number): boolean {
  const h = m.width / 2;
  for (let i = 1; i <= steps; i++) {
    const x = m.x + dx * i, y = m.y + dy * i, z = m.z + dz * i;
    for (let by = Math.floor(y); by <= Math.floor(y + m.height); by++) for (let bz = Math.floor(z - h); bz <= Math.floor(z + h); bz++) for (let bx = Math.floor(x - h); bx <= Math.floor(x + h); bx++) {
      const id = env.world.getBlockOr(bx, by, bz, LAVA);
      if (!Number.isNaN(COLLISION[id * 6]) || (FLUID_KIND[id] && !m.inWater)) return false;
    }
  }
  return true;
}

/** After whoever holds out something it likes, up to a little way off (vanilla TemptGoal.ForNonPathfinders). */
class TemptedGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private who: MobPlayer | null = null;
  private find(): MobPlayer | null {
    const m = this.m;
    let best: MobPlayer | null = null, d2 = 256;
    for (const p of this.env.players()) {
      if (!p.held || !(p.held === SNOWBALL || (!m.baby && !harnessed(m) && isHarness(p.held)))) continue;
      const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
      if (d < d2) { d2 = d; best = p; }
    }
    return best;
  }
  canUse(): boolean { return (this.who = this.find()) !== null; }
  canContinue(): boolean { return this.canUse(); }
  stop(): void { mindOf(this.m).to = null; }
  tick(): void {
    const p = this.who!, m = this.m;
    m.yaw = m.headYaw = turn(m.yaw, yawTowards(p.x - m.x, p.z - m.z), 0.1);
    mindOf(m).to = { x: p.x, y: p.eyeY - m.height / 2, z: p.z, stop: m.baby ? 1.8 : 7 };
  }
}

/** The young stay with a grown one, or with a player (vanilla HappyGhastAi: BabyFollowAdult). */
class FollowGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private at: { x: number; y: number; z: number } | null = null;
  canUse(): boolean {
    const m = this.m;
    if (!m.baby) return false;
    let d2 = 256;
    this.at = null;
    for (const o of this.env.mobsNear(m.x - 16, m.y - 16, m.z - 16, m.x + 16, m.y + 16, m.z + 16)) if (o.type === 'happy_ghast' && !o.baby && o.alive) { const d = (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2; if (d < d2) { d2 = d; this.at = { x: o.x, y: o.y + 1.5, z: o.z }; } }
    if (!this.at) for (const p of this.env.players()) { const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2; if (d < d2) { d2 = d; this.at = { x: p.x, y: p.y + 1.2, z: p.z }; } }
    return this.at !== null && d2 > 12;
  }
  canContinue(): boolean { return this.canUse(); }
  stop(): void { mindOf(this.m).to = null; }
  tick(): void {
    const m = this.m, p = this.at!;
    m.yaw = m.headYaw = turn(m.yaw, yawTowards(p.x - m.x, p.z - m.z), 0.15);
    mindOf(m).to = { ...p, stop: 3 };
  }
}

/** From one spot to another, near home and not far above the ground (vanilla RandomFloatAroundGoal with a distance to blocks of 16). */
class FloatAboutGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const to = mindOf(this.m).to;
    return !to || (to.x - this.m.x) ** 2 + (to.y - this.m.y) ** 2 + (to.z - this.m.z) ** 2 < 1;
  }
  canContinue(): boolean { return false; }
  start(): void {
    const m = this.m, mind = mindOf(m), home = (mind.home ??= { x: m.x, y: m.y, z: m.z }), far = radius(m), w = this.env.world, r = () => (this.env.rand() * 2 - 1) * (m.baby ? 8 : 16);
    let x = m.x + r(), y = m.y + r(), z = m.z + r();
    const off = Math.hypot(x - home.x, y - home.y, z - home.z);
    if (off > far) { x = m.x + (home.x - m.x) * 0.3; y = m.y + (home.y - m.y) * 0.3; z = m.z + (home.z - m.z) * 0.3; }
    const ground = w.isLoadedAt(x, z) && !w.dimension.hasCeiling ? w.getHeight(Math.floor(x), Math.floor(z)) : null;
    mind.to = { x, y: Math.max((ground ?? 0) + 1, Math.min(w.dimension.hasCeiling ? 118 : 250, ground === null ? y : Math.min(y, ground + 16))), z, stop: 0 };
  }
}

/** It faces the way it drifts. */
class FaceGoal extends Goal {
  readonly flags = LOOK;
  canUse(): boolean { return true; }
  tick(): void { const m = this.m; if (m.vx * m.vx + m.vz * m.vz > 1e-5) m.yaw = m.headYaw = turn(m.yaw, yawTowards(m.vx, m.vz), 0.06); }
}

setMobGoals('happy_ghast', (m, env, goals) => {
  goals.add(4, new TemptedGoal(m, env));
  goals.add(5, new FollowGoal(m, env));
  goals.add(6, new FloatAboutGoal(m, env));
  goals.add(7, new FaceGoal(m, env));
});

/** Is anyone standing on it (vanilla scanPlayerAboveGhast)? */
function stoodOn(m: Mob, env: MobEnv): boolean {
  const top = m.y + m.height, h = m.width / 2 + 0.3;
  for (const p of env.players()) if (Math.abs(p.x - m.x) < h && Math.abs(p.z - m.z) < h && p.y > top - 0.3 && p.y < top + 1.5 && !m.riders.includes(p.id)) return true;
  return false;
}

export function tickHappyGhast(m: Mob, env: MobEnv): void {
  const mind = mindOf(m);
  // It mends: a point every half minute, or every second in the rain and up among the clouds.
  const cloudy = m.y + m.height >= 192 && m.y <= 196;
  if (m.age % (cloudy || env.rainingAt(Math.floor(m.x), Math.floor(m.y + m.height), Math.floor(m.z)) ? 20 : 600) === 0 && m.health < m.maxHealth) { m.health = Math.min(m.maxHealth, m.health + 1); m.extraVersion++; }
  if (m.still > 0) m.still--;
  if (!m.baby && stoodOn(m, env)) m.still = STILL;
  // (Whoever holds the reins waits as well, until everybody has sat down or got off.)
  if (m.still > 0) { m.vx = m.vy = m.vz = 0; return; }
  if (m.riders.length) { mind.to = null; mind.home = null; return; }
  const to = mind.to;
  if (!to || mind.wait-- > 0) return;
  mind.wait = 2 + Math.floor(env.rand() * 5);
  const dx = to.x - m.x, dy = to.y - m.y, dz = to.z - m.z, d = Math.hypot(dx, dy, dz);
  if (d < Math.max(0.5, to.stop)) { if (!to.stop) mind.to = null; return; }
  if (!clear(m, env, dx / d, dy / d, dz / d, Math.min(8, Math.ceil(d)))) { mind.to = null; mind.wait = 0; return; }
  m.vx += dx / d * PUSH; m.vy += dy / d * PUSH; m.vz += dz / d * PUSH;
}

/** A player's hand on one: snowballs for the young, a harness, or up they get. */
export function useOnHappyGhast(m: Mob, item: string | null, sneaking: boolean, grow: () => void): 'used' | 'ride' | false {
  if (!m.alive) return false;
  if (m.baby) { if (item !== SNOWBALL) return false; grow(); return 'used'; }
  if (isHarness(item) && !m.steed!.body) { m.steed!.body = { item: item!, count: 1 }; m.steed!.version++; m.extraVersion++; return 'used'; }
  return harnessed(m) && !sneaking && m.riders.length < 4 ? 'ride' : false;
}
