import { getItem } from '../../inventory/items';
import { potionItem, splashItem, type PotionId } from '../../inventory/potions';
import { FloatGoal, LookAtPlayerGoal, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { SpitGoal } from './llama';
import { HurtByTargetGoal, NearestPlayerTargetGoal, targetOf } from './monsters';
import type { Mob } from './Mob';

/**
 * Witches (vanilla Witch): they throw whatever potion suits the moment every
 * three seconds and drink what they need themselves, standing still for it.
 */

/** Ticks to empty a bottle. */
export const DRINK_TICKS = 32;

/** The potion for a target `d` blocks away (vanilla Witch.performRangedAttack). */
export function chooseThrow(p: MobPlayer, d: number, rand: () => number): PotionId {
  if (d >= 8 && !p.hasEffect?.('slowness')) return 'slowness';
  if ((p.health ?? 20) >= 8 && !p.hasEffect?.('poison')) return 'poison';
  if (d <= 3 && !p.hasEffect?.('weakness') && rand() < 0.25) return 'weakness';
  return 'harming';
}

/** What it wants to drink now, if anything (vanilla Witch.aiStep). */
export function chooseDrink(m: Mob, target: MobPlayer | null, rand: () => number): PotionId | null {
  if (rand() < 0.15 && m.underWater && !m.effects.has('water_breathing')) return 'water_breathing';
  if (rand() < 0.15 && m.fire > 0 && !m.effects.has('fire_resistance')) return 'fire_resistance';
  if (rand() < 0.05 && m.health < m.maxHealth) return 'healing';
  if (rand() < 0.5 && target && !m.effects.has('speed') && (target.x - m.x) ** 2 + (target.y - m.y) ** 2 + (target.z - m.z) ** 2 > 121) return 'swiftness';
  return null;
}

/** Keep within ten blocks and throw every three seconds, but not while drinking. */
class ThrowPotionGoal extends SpitGoal {
  protected fire(p: MobPlayer): void {
    const m = this.m;
    if (m.eating) return;
    this.env.throwPotion(m, p, splashItem(chooseThrow(p, Math.hypot(p.x - m.x, p.z - m.z), () => this.env.rand())));
  }
}

setMobGoals('witch', (m, env, goals, targets) => {
  goals.add(1, new FloatGoal(m, env));
  goals.add(2, new ThrowPotionGoal(m, env, 1, 60, 10));
  goals.add(2, new StrollGoal(m, env, 1));
  goals.add(3, new LookAtPlayerGoal(m, env, 8));
  goals.add(3, new RandomLookAroundGoal(m, env));
  targets.add(1, new HurtByTargetGoal(m, env));
  targets.add(3, new NearestPlayerTargetGoal(m, env));
});

/** Raise a bottle, drink it down, feel what it does. */
export function tickWitch(m: Mob, env: MobEnv): void {
  if (m.eating) {
    if (++m.munchTime < DRINK_TICKS) return;
    const potion = getItem(m.held ?? '')?.potion;
    m.eating = false;
    m.munchTime = 0;
    m.setEquip('mainhand', null);
    if (potion) env.takePotion(m, potion);
    return;
  }
  const drink = chooseDrink(m, targetOf(m, env), () => env.rand());
  if (!drink) return;
  m.setEquip('mainhand', { item: potionItem(drink), count: 1 });
  env.sound(m, 'entity.witch.drink', 1, 0.8 + Math.random() * 0.4);
  m.eating = true;
  m.munchTime = 0;
}
