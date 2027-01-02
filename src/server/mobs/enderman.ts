import { NearestMobTargetGoal } from './tamable';
import { AIR, BLOCKS, COLLISION, DOOR_STATE, FLUID_KIND, IS_SOLID, blockIdByName } from '../../world/blocks';
import { rayBox } from '../../interaction/raycast';
import type { Mob } from './Mob';
import { FloatGoal, Goal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, JUMP, MOVE, TARGET, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, targetOf } from './monsters';

/**
 * Endermen (vanilla EnderMan): calm until someone looks them in the eye,
 * gone in a blink from arrows, rain and sunlight, and forever carrying
 * blocks about.
 */

/** Does this player look it in the eye (vanilla LivingEntity.isLookingAtMe: the finer the farther off)? */
export function stares(m: Mob, p: MobPlayer, env: MobEnv): boolean {
  if (p.yaw === undefined || p.pitch === undefined || p.masked || !p.attackable) return false;
  const dx = m.x - p.x, dy = m.eyeY - p.eyeY, dz = m.z - p.z, d = Math.hypot(dx, dy, dz);
  if (d < 1e-6 || d > 64) return false;
  const c = Math.cos(p.pitch), dot = (-Math.sin(p.yaw) * c * dx + Math.sin(p.pitch) * dy - Math.cos(p.yaw) * c * dz) / d;
  return dot > 1 - 0.025 / d && env.canSee(m, p.x, p.eyeY, p.z);
}

/**
 * Blink to a spot at or under (x, y, z) that has ground and room for it and
 * is dry (vanilla EnderMan.teleport and randomTeleport). False: it stays.
 */
export function blinkTo(m: Mob, env: MobEnv, x: number, y: number, z: number): boolean {
  const w = env.world, bx = Math.floor(x), bz = Math.floor(z);
  if (!w.isLoadedAt(x, z)) return false;
  let by = Math.floor(y);
  while (by > w.minY && !IS_SOLID[w.getBlockOr(bx, by, bz, AIR)]) by--;
  if (by <= w.minY || Number.isNaN(COLLISION[w.getBlockOr(bx, by, bz, AIR) * 6])) return false;
  const feet = by + COLLISION[w.getBlockOr(bx, by, bz, AIR) * 6 + 4], h = m.width / 2;
  for (let cy = Math.floor(feet); cy <= Math.floor(feet + m.height); cy++) for (let cz = Math.floor(z - h); cz <= Math.floor(z + h); cz++) for (let cx = Math.floor(x - h); cx <= Math.floor(x + h); cx++) {
    const id = w.getBlockOr(cx, cy, cz, AIR);
    if (FLUID_KIND[id] || (cy >= feet && !Number.isNaN(COLLISION[id * 6])) || DOOR_STATE[id]) return false;
  }
  const from = { x: m.x, y: m.y, z: m.z };
  m.dismount();
  m.x = x; m.y = feet; m.z = z;
  m.vx = m.vy = m.vz = 0;
  m.fallDistance = 0;
  m.stopNavigation();
  env.blinked(m, from);
  return true;
}
/** Anywhere within 32 blocks (vanilla teleport). */
export function blink(m: Mob, env: MobEnv, tries = 1): boolean {
  for (let i = 0; i < tries; i++) if (blinkTo(m, env, m.x + (env.rand() - 0.5) * 64, m.y + Math.floor(env.rand() * 64) - 32, m.z + (env.rand() - 0.5) * 64)) return true;
  return false;
}
/** A leap of 16 blocks towards someone (vanilla teleportTowards). */
function blinkTowards(m: Mob, env: MobEnv, p: MobPlayer): boolean {
  let dx = m.x - p.x, dy = m.y + m.height / 2 - p.eyeY, dz = m.z - p.z;
  const d = Math.hypot(dx, dy, dz) || 1;
  dx /= d; dy /= d; dz /= d;
  return blinkTo(m, env, m.x + (env.rand() - 0.5) * 8 - dx * 16, m.y + Math.floor(env.rand() * 16) - 8 - dy * 16, m.z + (env.rand() - 0.5) * 8 - dz * 16);
}

/** Whoever looks at it, five ticks later, is its enemy; and it keeps up with them in leaps (vanilla EndermanLookForPlayerGoal). */
class StaredAtGoal extends Goal {
  readonly flags = TARGET;
  private who: string | null = null;
  private pending = 0;
  private blinkIn = 0;
  canUse(): boolean {
    const r = this.m.followRange;
    for (const p of this.env.players()) {
      if ((p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 > r * r || !stares(this.m, p, this.env)) continue;
      this.who = p.id;
      return true;
    }
    return false;
  }
  start(): void { this.pending = 5; this.blinkIn = 0; this.m.staredAt = true; this.env.sound(this.m, 'entity.enderman.stare', 2.5); }
  stop(): void { this.who = null; this.m.staredAt = false; this.m.target = null; }
  canContinue(): boolean {
    const p = this.who ? this.env.player(this.who) : null;
    if (!p?.attackable) return false;
    if (this.pending > 0) return stares(this.m, p, this.env);
    return this.m.target === this.who && (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 < this.m.followRange ** 2;
  }
  tick(): void {
    const m = this.m, p = this.env.player(this.who!);
    if (!p) return;
    if (this.pending > 0) { if (--this.pending === 0) { m.target = this.who; m.targetSince = m.age; } return; }
    if (m.vehicle) return;
    const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
    if (stares(m, p, this.env)) { if (d2 < 16) blink(m, this.env); this.blinkIn = 0; } else if (d2 > 256 && this.blinkIn++ >= 30 && blinkTowards(m, this.env, p)) this.blinkIn = 0;
  }
}

/** Under the eyes of its enemy it stands still (vanilla EndermanFreezeWhenLookedAt). */
class FreezeGoal extends Goal {
  readonly flags = JUMP | MOVE;
  private p: MobPlayer | null = null;
  canUse(): boolean {
    const p = targetOf(this.m, this.env);
    this.p = p;
    return !!p && !p.mob && (p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 <= 256 && stares(this.m, p, this.env);
  }
  start(): void { this.m.stopNavigation(); }
  tick(): void { const p = this.p; if (p) this.m.lookAt(p.x, p.eyeY, p.z); }
}

/** vanilla #enderman_holdable, of the blocks there are. */
export const HOLDABLE: ReadonlySet<number> = new Set(BLOCKS.filter((b) => /^blockbound:(dandelion|poppy|blue_orchid|allium|azure_bluet|(red|orange|white|pink)_tulip|oxeye_daisy|cornflower|lily_of_the_valley|dirt|(?:\w+_)?grass_block|podzol|coarse_dirt|mycelium|rooted_dirt|moss_block|mud|sand|red_sand|gravel|brown_mushroom|red_mushroom|tnt|cactus|clay|pumpkin|carved_pumpkin|melon|crimson_fungus|crimson_nylium|crimson_roots|warped_fungus|warped_nylium|warped_roots)$/.test(b.name)).map((b) => b.id));

/** One time in 20 a tick it looks at a block close by, and takes it if it is of the kind (vanilla EndermanTakeBlockGoal). */
class TakeBlockGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean { return this.m.carried === null && this.env.griefing && Math.floor(this.env.rand() * 20) === 0; }
  canContinue(): boolean { return false; }
  start(): void {
    const m = this.m, r = () => this.env.rand(), w = this.env.world;
    const x = Math.floor(m.x - 2 + r() * 4), y = Math.floor(m.y + r() * 3), z = Math.floor(m.z - 2 + r() * 4), id = w.getBlockOr(x, y, z, AIR);
    if (!HOLDABLE.has(id)) return;
    // Only one it can get at (vanilla: the line from its middle to the block meets nothing else first).
    const sx = Math.floor(m.x) + 0.5, sy = y + 0.5, sz = Math.floor(m.z) + 0.5, dx = x + 0.5 - sx, dz = z + 0.5 - sz, n = Math.ceil(Math.hypot(dx, dz) * 4);
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(sx + dx * i / n), cz = Math.floor(sz + dz * i / n);
      if ((cx !== x || cz !== z) && !Number.isNaN(COLLISION[w.getBlockOr(cx, y, cz, AIR) * 6]) && rayBox(sx, sy, sz, dx, 0, dz, cx, y, cz, cx + 1, y + 1, cz + 1)) return;
    }
    w.setBlock(x, y, z, AIR);
    m.carried = BLOCKS[id].name;
    m.persistent = true;
    m.extraVersion++;
  }
}
/** And one time in 2000 it sets it down again (vanilla EndermanLeaveBlockGoal). */
class LeaveBlockGoal extends Goal {
  readonly flags = 0;
  canUse(): boolean { return this.m.carried !== null && this.env.griefing && Math.floor(this.env.rand() * 2000) === 0; }
  canContinue(): boolean { return false; }
  start(): void {
    const m = this.m, r = () => this.env.rand(), w = this.env.world, id = blockIdByName(m.carried!);
    const x = Math.floor(m.x - 1 + r() * 2), y = Math.floor(m.y + r() * 2), z = Math.floor(m.z - 1 + r() * 2);
    const below = w.getBlockOr(x, y - 1, z, AIR), o = below * 6;
    if (w.getBlockOr(x, y, z, 1) !== AIR || Number.isNaN(COLLISION[o]) || COLLISION[o + 4] !== 1 || !this.env.fits(id, x, y, z)) return;
    if (Math.abs(x + 0.5 - m.x) < 0.5 + m.width / 2 && Math.abs(z + 0.5 - m.z) < 0.5 + m.width / 2 && y < m.y + m.height) return;
    w.setBlock(x, y, z, id);
    m.carried = null;
    m.persistent = false;
    m.extraVersion++;
  }
}

setMobGoals('enderman', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new FreezeGoal(m, env));
  goals.add(2, new MeleeAttackGoal(m, env, 1, false));
  goals.add(7, new StrollGoal(m, env, 1));
  goals.add(8, new LookAtPlayerGoal(m, env, 8));
  goals.add(8, new RandomLookAroundGoal(m, env));
  goals.add(10, new LeaveBlockGoal(m, env));
  goals.add(11, new TakeBlockGoal(m, env));
  targets.add(1, new StaredAtGoal(m, env));
  targets.add(2, new HurtByTargetGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => o.type === 'endermite', { mustSee: true }));
});

/** vanilla EnderMan.customServerAiStep: daylight sends it elsewhere, and makes it forget. */
export function tickEnderman(m: Mob, env: MobEnv): void {
  if (!env.isDay() || !env.world.dimension.hasSkyLight || m.age < m.targetSince + 600) return;
  const x = Math.floor(m.x), y = Math.floor(m.eyeY), z = Math.floor(m.z), b = env.brightness(x, y, z);
  if (b > 0.5 && env.seesSky(x, y, z) && env.rand() * 30 < (b - 0.4) * 2) { m.target = null; blink(m, env); }
}
