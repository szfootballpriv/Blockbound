import { AIR, BLOCKS } from '../../world/blocks';
import type { Mob } from './Mob';
import { FloatGoal, LookAtPlayerGoal, StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal } from './monsters';
import { NearestMobTargetGoal } from './tamable';

/**
 * Ravagers (vanilla Ravager): the beasts raiders bring along. They tread
 * down leaves and crops, a blow of theirs throws whoever it hits, and a
 * shield can stun one for two seconds; then it roars, and everything near it
 * is thrown back and hurt.
 */
export interface RavagerData { stun: number; roar: number; bite: number }
export const newRavager = (): RavagerData => ({ stun: 0, roar: 0, bite: 0 });
export const STUN_TICKS = 40;
export const ROAR_TICKS = 20;
const RAIDERS: ReadonlySet<string> = new Set(['pillager', 'vindicator', 'evoker', 'illusioner', 'ravager', 'witch', 'vex']);

/** Is it in no state to do anything (vanilla Ravager.isImmobile)? */
export const reels = (m: Mob): boolean => !!m.ravager && (m.ravager.stun > 0 || m.ravager.roar > 0 || m.ravager.bite > 0);

class TrampleGoal extends MeleeAttackGoal {
  protected hit(p: MobPlayer): void {
    this.m.ravager!.bite = 10;
    this.m.extraVersion++;
    super.hit(p);
  }
}

setMobGoals('ravager', (m, env, goals, targets) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(4, new TrampleGoal(m, env, 1, true));
  goals.add(5, new StrollGoal(m, env, 0.4));
  goals.add(6, new LookAtPlayerGoal(m, env, 6));
  goals.add(10, new LookAtPlayerGoal(m, env, 8));
  targets.add(2, new HurtByTargetGoal(m, env, false));
  targets.add(3, new NearestPlayerTargetGoal(m, env));
  targets.add(4, new NearestMobTargetGoal(m, env, (o) => (o.type === 'villager' && !o.baby) || o.type === 'wandering_trader'));
  targets.add(4, new NearestMobTargetGoal(m, env, (o) => o.type === 'iron_golem'));
});

/** Its blow was caught on a shield: half the time it reels, else the shield's bearer is thrown (vanilla Ravager.blockedByItem). */
export function caught(m: Mob, env: MobEnv): 'reels' | 'throws' {
  if (env.rand() >= 0.5) return 'throws';
  m.ravager!.stun = STUN_TICKS;
  m.stopNavigation();
  m.extraVersion++;
  env.sound(m, 'entity.ravager.stunned', 1, 1);
  return 'reels';
}

/** One tick of it (vanilla Ravager.aiStep). `roar`: what the roar does to everybody near. */
export function tickRavager(m: Mob, env: MobEnv, roar: () => void): void {
  const r = m.ravager!;
  if (r.bite > 0) r.bite--;
  if (r.stun > 0) {
    if (--r.stun === 0) { r.roar = ROAR_TICKS; m.extraVersion++; env.sound(m, 'entity.ravager.roar', 1, 1); }
  } else if (r.roar > 0) {
    if (--r.roar === 10) roar();
    if (r.roar === 0) m.extraVersion++;
  }
  // What grows gives way before it, when it runs into something.
  if (!env.griefing || !m.bumped || reels(m)) return;
  const h = m.width / 2 + 0.2, w = env.world;
  let any = false;
  for (let y = Math.floor(m.y - 0.2); y <= Math.floor(m.y + m.height + 0.2); y++) for (let z = Math.floor(m.z - h); z <= Math.floor(m.z + h); z++) for (let x = Math.floor(m.x - h); x <= Math.floor(m.x + h); x++) {
    const id = w.getBlockOr(x, y, z, AIR);
    if (id === AIR || !/_leaves(_|$)|:(azalea|flowering_azalea)$/.test(BLOCKS[id].name)) continue;
    w.setBlock(x, y, z, AIR);
    env.blockBroken(x, y, z, id);
    any = true;
  }
  if (!any && m.onGround) m.jump();
}

/** Whom its roar spares the harm, though not the shove (vanilla: other raiders). */
export const raids = (type: string): boolean => RAIDERS.has(type);
