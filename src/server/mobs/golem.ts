import { isFoe } from '../../mobs/defs';
import * as B from '../../world/blocks';
import { AIR, COLLISION, FLUID_KIND } from '../../world/blocks';
import type { World } from '../../world/World';
import type { Mob } from './Mob';
import { FloatGoal, Goal, LookAtPlayerGoal, MOVE, RandomLookAroundGoal, StrollGoal, TARGET, setMobGoals, type MobPlayer } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, targetOf } from './monsters';
import { AngryAtPlayerGoal, NearestMobTargetGoal } from './tamable';

/**
 * Iron golems (vanilla IronGolem): the guards of a village. They go for
 * every monster in sight, for whoever has made the villagers hate them, and
 * for those who strike them; their blows throw things into the air. The
 * ones players build never turn on a player.
 */
const dist2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** What one blow of a golem does: from 7 to 21 (vanilla IronGolem.doHurtTarget). */
export const golemBlow = (rand: () => number): number => 7.5 + Math.floor(rand() * 15);
/** How cracked it looks, 0 to 3 (vanilla Crackiness.GOLEM). */
export const golemCracks = (m: Mob): number => { const k = m.health / m.maxHealth; return k < 0.25 ? 3 : k < 0.5 ? 2 : k < 0.75 ? 1 : 0; };
/** Whom a player built one, it leaves players alone (vanilla PlayerCreated). */
export const BUILT = 'built';

class GolemAttackGoal extends MeleeAttackGoal {
  protected hit(p: MobPlayer): void {
    this.m.blow = golemBlow(() => this.env.rand());
    super.hit(p);
    this.m.blow = null;
  }
}

/** Go towards a target that is not near yet, a stretch at a time (vanilla MoveTowardsTargetGoal). */
class TowardsTargetGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    const p = targetOf(this.m, this.env);
    return !!p && dist2(p, this.m) < 32 * 32 && this.m.navigateTo(this.env.world, p.x, p.y, p.z, 0.9);
  }
  canContinue(): boolean { return this.m.navigating && targetOf(this.m, this.env) !== null; }
  stop(): void { this.m.stopNavigation(); }
}

/** One that has strayed from the villagers goes back to them (vanilla MoveBackToVillageGoal and GolemRandomStrollInVillageGoal). */
class BackHomeGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean {
    if (Math.floor(this.env.rand() * 120) !== 0) return false;
    const folk = [...this.env.mobsNear(this.m.x, this.m.y, this.m.z, 40, 12, 40)].filter((o) => o.type === 'villager');
    if (!folk.length) return false;
    const to = folk[Math.floor(this.env.rand() * folk.length)];
    return dist2(to, this.m) > 36 && this.m.navigateTo(this.env.world, to.x, to.y, to.z, 0.6);
  }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Now and then by day, a poppy held out to a child or a villager (vanilla OfferFlowerGoal). */
class FlowerGoal extends Goal {
  readonly flags = MOVE;
  private to: Mob | null = null;
  private left = 0;
  canUse(): boolean {
    if (!this.env.isDay() || Math.floor(this.env.rand() * 8000) !== 0) return false;
    // (vanilla #accepts_iron_golem_gift: a copper golem gets to keep it.)
    this.to = [...this.env.mobsNear(this.m.x, this.m.y, this.m.z, 6, 2, 6)].find((o) => o.type === 'villager' || (o.copper && !o.copper.flower)) ?? null;
    return this.to !== null;
  }
  canContinue(): boolean { return this.left > 0 && !!this.to?.alive; }
  start(): void { this.left = 400; this.m.setEquip('mainhand', { item: 'blockbound:poppy', count: 1 }); }
  stop(): void {
    const c = this.to?.alive && this.left <= 0 ? this.to.copper : null;
    if (c) { c.flower = true; this.to!.extraVersion++; }
    this.to = null; this.m.setEquip('mainhand', null);
  }
  tick(): void { this.left--; if (this.to) this.m.lookAt(this.to.x, this.to.eyeY, this.to.z, Math.PI / 6, Math.PI / 6); }
}

/** Players the villagers about have reason to hate (vanilla DefendVillageTargetGoal). */
class DefendGoal extends Goal {
  readonly flags = TARGET;
  private who: string | null = null;
  canUse(): boolean {
    if (this.m.tags.has(BUILT) || this.m.age % 20 !== this.m.id % 20) return false;
    this.who = null;
    for (const o of this.env.mobsNear(this.m.x, this.m.y, this.m.z, 10, 8, 10)) {
      if (o.type !== 'villager' || !o.trader) continue;
      for (const p of this.env.players()) if (p.attackable && dist2(p, this.m) < 1024 && this.env.hatedBy?.(o, p.id)) { this.who = p.id; return true; }
    }
    return false;
  }
  start(): void { this.m.target = this.who; }
  canContinue(): boolean { const p = targetOf(this.m, this.env); return !!p && dist2(p, this.m) < 1024; }
  stop(): void { this.m.target = null; }
}

class GolemHurtByGoal extends HurtByTargetGoal {
  canUse(): boolean { return super.canUse() && !(this.m.tags.has(BUILT) && !this.m.lastHurtBy!.startsWith('mob:')); }
}

setMobGoals('iron_golem', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new GolemAttackGoal(m, env, 1, true));
  goals.add(2, new TowardsTargetGoal(m, env));
  goals.add(2, new BackHomeGoal(m, env));
  goals.add(4, new StrollGoal(m, env, 0.6));
  goals.add(5, new FlowerGoal(m, env));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
  targets.add(1, new DefendGoal(m, env));
  targets.add(2, new GolemHurtByGoal(m, env));
  targets.add(3, new AngryAtPlayerGoal(m, env));
  targets.add(3, new NearestMobTargetGoal(m, env, (o) => isFoe(o.def), { interval: 5, mustSee: true }));
});

const IRON = B.blockIdByName('blockbound:iron_block');
const isHead = (id: number): boolean => { const n = B.BLOCKS[id]?.name ?? ''; return n.startsWith('blockbound:carved_pumpkin') || n.startsWith('blockbound:jack_o_lantern'); };

/**
 * A carved pumpkin was set on a T of iron blocks (vanilla
 * CarvedPumpkinBlock.trySpawnGolem): the cells it was made of, or null.
 */
export function golemBody(world: World, x: number, y: number, z: number): { cells: [number, number, number][]; feet: [number, number, number] } | null {
  if (!isHead(world.getBlock(x, y, z)) || world.getBlock(x, y - 1, z) !== IRON || world.getBlock(x, y - 2, z) !== IRON) return null;
  for (const [ax, az] of [[1, 0], [0, 1]] as const) {
    if (world.getBlock(x + ax, y - 1, z + az) !== IRON || world.getBlock(x - ax, y - 1, z - az) !== IRON) continue;
    // Air beside the head and beside the foot.
    if ([[x + ax, y, z + az], [x - ax, y, z - az], [x + ax, y - 2, z + az], [x - ax, y - 2, z - az]].some(([bx, by, bz]) => world.getBlock(bx, by, bz) !== AIR)) continue;
    return { cells: [[x, y, z], [x, y - 1, z], [x + ax, y - 1, z + az], [x - ax, y - 1, z - az], [x, y - 2, z]], feet: [x, y - 2, z] };
  }
  return null;
}

/** Room for a golem to stand near a spot, within `r` blocks and 6 up or down (vanilla SpawnUtil.trySpawnMob). */
export function golemSpot(world: World, x: number, y: number, z: number, r: number, rand: () => number): [number, number, number] | null {
  const free = (id: number) => Number.isNaN(COLLISION[id * 6]) && !FLUID_KIND[id];
  for (let i = 0; i < 10; i++) {
    const bx = x + Math.floor(rand() * (2 * r + 1)) - r, bz = z + Math.floor(rand() * (2 * r + 1)) - r;
    if (!world.isLoadedAt(bx, bz)) continue;
    for (let by = y + 6; by >= y - 6; by--) {
      if (!B.IS_SOLID[world.getBlock(bx, by - 1, bz)] || !B.IS_OPAQUE[world.getBlock(bx, by - 1, bz)]) continue;
      let room = true;
      for (let dx = -1; dx <= 1 && room; dx++) for (let dz = -1; dz <= 1 && room; dz++) for (let dy = 0; dy < 3; dy++) if (!free(world.getBlock(bx + dx, by + dy, bz + dz))) { room = false; break; }
      if (room) return [bx, by, bz];
    }
  }
  return null;
}

/** A blow that throws: straight up (vanilla IronGolem: 0.4 less how steady they stand). */
export const GOLEM_LIFT = 0.4;
