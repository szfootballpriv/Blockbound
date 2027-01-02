import type { WildType } from '../../mobs/defs';
import { AIR, ANY_LEAF_KIND, BERRY_AGE, FLUID_KIND, FLUID_WATER, LEAF_KIND } from '../../world/blocks';
import type { World } from '../../world/World';
import { SPRINT, type Mob } from './Mob';
import {
  AvoidEntityGoal, BreedGoal, EatGrassGoal, FloatGoal, Goal, JUMP, LOOK, LookAtPlayerGoal, MOVE, MoveToBlockGoal,
  RandomLookAroundGoal, StrollGoal, TemptGoal, setMobGoals, type GoalSelector, type MobEnv, type MobPlayer,
} from './goals';
import { FAMILY_RANGE, childOf, guardianOf, isParent, isSocial, lead, leaderOf, leads, near as kinNear, tickFamily } from './family';
import { FindLandGoal, FindWaterGoal, SwimStrollGoal } from './frog';
import { LongJumpGoal } from './goat';
import { HurtByTargetGoal, MeleeAttackGoal, NearestPlayerTargetGoal, inMeleeRange, targetOf } from './monsters';
import { randomSwimTarget, randomWalkTarget, treeBy } from './pathfinding';
import { AngryAtPlayerGoal, NearestMobTargetGoal, isMobId } from './tamable';

/**
 * The wildlife of Stage 8.6: wild animals (six more of them in wilder.ts), none of them in Java
 * Edition, each with habits of its own.
 *
 * - Lions (hostile) live in prides, doze by day, and hungry they hunt
 *   together, people too, the farther out by night. Badly hurt they run.
 * - Tigers (hostile) are loners that stalk through the jungle and pounce.
 * - Leopards (hostile when hungry) hunt small game, leap onto trees to
 *   rest, warn whoever comes close and back away from nobody.
 * - Cheetahs (neutral) run down small game by day, faster than anything
 *   else on legs, but only for a few seconds; they hiss at whoever comes
 *   close, and strike back.
 * - Bears (neutral) rear up and growl before they fight, fish and pick
 *   berries; once roused they take on whatever else is near.
 * - Elephants (neutral) keep in herds, trumpet at whoever comes near a
 *   calf, charge, answer for each other, and walk through leaves.
 * - Giraffes (passive) browse the treetops, and kick what hurt them once
 *   before they run; only a mother stands by her calf.
 * - Gorillas (neutral) live in troops round a silverback that beats his
 *   chest first, and defend each other.
 * - Hyenas (neutral) are cowards alone and bold in a pack that is hurt or
 *   crowded, hunt in it, and eat what others leave.
 * - Bison (neutral) graze in herds that stampede or charge as one.
 * - Hippos (neutral ashore) lie in the water by day and suffer nobody in
 *   it or beside it, neither people nor animals; at night they graze.
 *
 * On Peaceful none of them ever turns on a player: whatever would have made
 * it fight makes it run away or do nothing (see mayFight and tickWild; the
 * manager refuses the blow itself as well).
 */

const DEG = Math.PI / 180;

/** Ticks until a hunter is hungry again after a kill or a meal: half a day to a day. */
export const FED_TICKS = [4800, 4800] as const;
const SNACK_TICKS = 1200;
/** Ticks it stands over a meal. */
const MEAL_TICKS = 80;

export const peaceful = (env: Pick<MobEnv, 'difficulty'>): boolean => env.difficulty() === 'peaceful';
/** Whom wildlife may turn on: other animals always, players never on Peaceful. */
export const mayFight = (env: MobEnv, p: MobPlayer): boolean => p.attackable && (!!p.mob || !peaceful(env));
export const dist2 = (m: Mob, p: { x: number; y: number; z: number }): number => (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
export const hungry = (m: Mob): boolean => m.huntWait <= 0;
export const idle = (m: Mob): boolean => m.target === null && m.lastHurtBy === null && !m.fleeing && !m.eating;

/** Those of its kind about it. */
function* kin(m: Mob, env: MobEnv, r: number, young = false): Generator<Mob> {
  for (const o of env.mobsNear(m.x, m.y, m.z, r, 8, r)) if (o !== m && o.alive && o.type === m.type && o.baby === young) yield o;
}
/** Is there a young one about that it would stand by: its own, anyone's in a herd, or one that belongs to nobody yet? */
const minds = (m: Mob, o: Mob): boolean => isParent(m, o) || isSocial(m) || o.mother === '';
export const youngBy = (m: Mob, env: MobEnv, r = 10): boolean => { for (const o of kin(m, env, r, true)) if (minds(m, o)) return true; return false; };
/** Its ground is wherever its young are. */
export const homeOf = (m: Mob, env: MobEnv): Mob | null => childOf(m, env);
export const packSize = (m: Mob, env: MobEnv, r = 16): number => { let n = 1; for (const o of kin(m, env, r)) n += o ? 1 : 0; return n; };

/** Those of its kind about it that can see it: only they come to its help. */
export function* band(m: Mob, env: MobEnv, r: number): Generator<Mob> { for (const o of kin(m, env, r)) if (env.canSee(o, m.x, m.eyeY, m.z)) yield o; }

/** Who stands by the others of their kind, and who runs when the others run. */
const GUARDS: ReadonlySet<string> = new Set(['polar_bear', 'lion', 'elephant', 'gorilla', 'hyena', 'bison', 'orca']);
const HERDS: ReadonlySet<string> = new Set(['bison', 'elephant', 'giraffe', 'gorilla', 'hyena', 'lion', 'orca']);
/** Those of the open sea: nothing on land is any business of theirs. */
const SEA: ReadonlySet<string> = new Set(['shark', 'orca', 'blue_whale']);
/** How far off it minds people, by difficulty. */
const daring = (env: MobEnv): number => (env.difficulty() === 'easy' ? 0.7 : env.difficulty() === 'hard' ? 1.3 : 1);
/** Animals the smaller hunters give way to. */
const MIGHTY: ReadonlySet<string> = new Set(['polar_bear', 'elephant_seal', 'snow_leopard', 'lion', 'tiger', 'bear', 'elephant', 'hippo', 'bison', 'gorilla', 'crocodile', 'rhino', 'jaguar', 'orca', 'blue_whale']);

/** Is it getting the worst of it against `foe`, so that it had better go? What stands its ground to the end never does. */
export function beaten(m: Mob, env: MobEnv, foe: MobPlayer): boolean {
  const left = m.health / m.maxHealth, big = !!foe.mob && MIGHTY.has(foe.mob.type);
  if (foe.mob && m.guarding <= 0) {
    const o = foe.mob;
    // To the death; and whoever is better off than the other, or sees it run, has no reason to go.
    if (toTheDeath(m, o) || o.fleeing?.from === `mob:${m.id}` || o.health / o.maxHealth < left) return false;
    // Two of a kind only find out who is the stronger.
    if (o.type === m.type) return left < 0.5;
  }
  // For its young it fights on long after it would have run for itself.
  if (m.guarding > 0) return left < 0.12 && !!PREY[m.type as Beast];
  switch (m.type) {
    case 'lion': return left < 0.25 || (left < 0.5 && big && foe.mob!.maxHealth > m.maxHealth && packSize(m, env) < 3);
    case 'tiger': return left < 0.25 || (left < 0.5 && big && foe.mob!.maxHealth > m.maxHealth);
    // (The smaller cats are no cowards: they fight like tigers, only that they know when something is far too big for them.)
    case 'jaguar': case 'leopard': case 'snow_leopard': return left < 0.25 || (left < 0.5 && big && foe.mob!.maxHealth > m.maxHealth);
    case 'cheetah': return left < 0.3 || (left < 0.6 && big && foe.mob!.maxHealth > m.maxHealth);
    case 'anaconda': case 'orca': return left < 0.2;
    case 'eagle': return left < 0.4;
    case 'crocodile': return left < 0.2;
    case 'shark': return left < 0.25;
    case 'hyena': return left < 0.34 || (big && left < 0.9 && packSize(m, env) < 5);
    // (Bears, elephants and the like: never from people, but another animal can be too much for them.)
    default: return left < 0.3 && !!foe.mob && spars(m, foe.mob);
  }
}
/** Neither of the two gives way. */
export const toTheDeath = (m: Mob, o: Mob): boolean => m.mortal === `mob:${o.id}` || o.mortal === `mob:${m.id}`;
/** How often a fight is to the death: two in five between two big ones, one in six when they are of a kind. (Never over a troop of gorillas.) */
const mortal = (m: Mob, o: Mob): number => (!MIGHTY.has(m.type) || !MIGHTY.has(o.type) ? 0 : m.type !== o.type ? 0.4 : m.type === 'gorilla' ? 0 : 1 / 6);

/** The wildlife, the polar bear among them (which is of Java Edition, and moves as there). */
type Beast = WildType | 'polar_bear';
/** What each hunter goes after. */
const PREY: Partial<Record<Beast, ReadonlySet<string>>> = {
  lion: new Set(['cow', 'pig', 'sheep', 'goat', 'horse', 'donkey', 'llama', 'giraffe', 'bison']),
  tiger: new Set(['cow', 'pig', 'sheep', 'goat', 'panda', 'horse']),
  leopard: new Set(['pig', 'sheep', 'goat', 'chicken', 'rabbit', 'fox', 'armadillo']),
  cheetah: new Set(['sheep', 'goat', 'chicken', 'rabbit']),
  bear: new Set(['salmon', 'cod', 'rabbit']),
  crocodile: new Set(['cow', 'pig', 'sheep', 'goat', 'chicken', 'horse', 'donkey', 'llama', 'salmon', 'cod', 'frog', 'rabbit']),
  shark: new Set(['cod', 'salmon', 'tropical_fish', 'squid', 'cow', 'pig', 'sheep', 'horse', 'elephant_seal']),
  hyena: new Set(['chicken', 'rabbit', 'sheep', 'pig']),
  polar_bear: new Set(['elephant_seal', 'fox', 'salmon', 'cod']),
  snow_leopard: new Set(['goat', 'sheep', 'rabbit', 'chicken', 'fox', 'llama', 'pig']),
  elephant_seal: new Set(['cod', 'salmon', 'squid']),
  jaguar: new Set(['cow', 'pig', 'sheep', 'goat', 'chicken', 'turtle', 'armadillo', 'salmon', 'cod', 'frog']),
  anaconda: new Set(['pig', 'sheep', 'goat', 'chicken', 'rabbit', 'cow', 'frog', 'salmon', 'cod']),
  orca: new Set(['cod', 'salmon', 'tropical_fish', 'squid', 'dolphin', 'turtle', 'elephant_seal']),
  eagle: new Set(['rabbit', 'chicken', 'salmon', 'cod', 'frog', 'armadillo']),
};
/** Too much for one alone while it is grown and well. */
const GREAT_PREY: ReadonlySet<string> = new Set(['giraffe', 'bison', 'elephant_seal']);
/** Wild prey only: pets, animals on a lead and those with a name are let be, and so is anything too big for one alone. */
export function preysOn(m: Mob, o: Mob): boolean {
  if (!PREY[m.type as Beast]?.has(o.type) || o.owner !== null || o.leash || o.customName || o.isVehicle) return false;
  if (SEA.has(m.type)) return o.inWater && (!GREAT_PREY.has(o.type) || o.baby || m.type === 'orca' || o.health < o.maxHealth * 0.5);
  if (m.type === 'elephant_seal') return o.inWater && m.inWater;
  return !GREAT_PREY.has(o.type) || o.baby || o.health < o.maxHealth * 0.5;
}

/**
 * Who cannot stand whom. Now and then one of them picks a fight: those that
 * are hostile to people often and from afar, and they strike first; the
 * others seldom, and only when a rival comes close.
 */
const RIVALS: Partial<Record<Beast, ReadonlySet<string>>> = {
  lion: new Set(['hyena', 'leopard', 'cheetah', 'tiger', 'crocodile', 'bear', 'elephant', 'giraffe', 'gorilla', 'bison', 'hippo', 'rhino', 'jaguar', 'snow_leopard', 'polar_bear', 'elephant_seal']),
  tiger: new Set(['leopard', 'lion', 'bear', 'crocodile', 'gorilla', 'cheetah', 'elephant', 'giraffe', 'hyena', 'bison', 'hippo', 'jaguar', 'anaconda', 'rhino', 'snow_leopard', 'polar_bear', 'elephant_seal']),
  crocodile: new Set(['lion', 'tiger', 'leopard', 'cheetah', 'hyena', 'bear', 'elephant', 'giraffe', 'gorilla', 'bison', 'hippo', 'jaguar', 'anaconda', 'rhino', 'snow_leopard', 'polar_bear', 'elephant_seal']),
  shark: new Set(['crocodile', 'dolphin', 'orca', 'elephant_seal']),
  leopard: new Set(['cheetah', 'hyena', 'jaguar', 'anaconda', 'gorilla', 'snow_leopard']),
  cheetah: new Set(['hyena', 'leopard', 'snow_leopard']),
  hyena: new Set(['cheetah', 'leopard', 'lion', 'snow_leopard']),
  bear: new Set(['lion', 'tiger', 'leopard', 'cheetah', 'hyena', 'wolf', 'crocodile', 'gorilla', 'bison', 'elephant', 'hippo', 'giraffe', 'jaguar', 'rhino', 'snow_leopard', 'polar_bear', 'elephant_seal']),
  hippo: new Set(['crocodile', 'lion', 'tiger', 'leopard', 'cheetah', 'hyena', 'bear', 'elephant', 'gorilla', 'bison', 'giraffe', 'rhino', 'jaguar', 'snow_leopard', 'polar_bear', 'elephant_seal']),
  gorilla: new Set(['leopard', 'tiger', 'lion', 'cheetah', 'hyena', 'bear', 'crocodile', 'hippo', 'bison', 'elephant', 'jaguar', 'anaconda', 'rhino', 'snow_leopard', 'polar_bear']),
  elephant: new Set(['lion', 'hyena', 'tiger', 'leopard', 'cheetah', 'bear', 'crocodile', 'hippo', 'gorilla', 'bison', 'rhino', 'jaguar', 'snow_leopard', 'polar_bear']),
  bison: new Set(['bear', 'wolf', 'lion', 'tiger', 'leopard', 'cheetah', 'hyena', 'hippo', 'elephant', 'gorilla', 'jaguar', 'rhino', 'snow_leopard', 'polar_bear']),
  rhino: new Set(['elephant', 'hippo', 'lion', 'hyena', 'crocodile', 'tiger', 'bison', 'bear', 'gorilla', 'jaguar', 'snow_leopard', 'polar_bear']),
  jaguar: new Set(['crocodile', 'anaconda', 'leopard', 'tiger', 'gorilla', 'lion', 'bear', 'cheetah', 'hyena', 'snow_leopard']),
  anaconda: new Set(['jaguar', 'crocodile', 'leopard', 'tiger', 'gorilla']),
  orca: new Set(['shark', 'blue_whale', 'elephant_seal']),
  polar_bear: new Set(['bear', 'tiger', 'lion', 'rhino', 'elephant', 'hippo', 'bison', 'gorilla', 'crocodile', 'jaguar', 'leopard', 'snow_leopard', 'hyena', 'wolf', 'elephant_seal']),
  snow_leopard: new Set(['leopard', 'jaguar', 'cheetah', 'hyena', 'wolf', 'tiger', 'lion', 'bear', 'polar_bear', 'gorilla', 'eagle']),
  elephant_seal: new Set(['polar_bear', 'shark', 'orca', 'crocodile', 'hippo', 'lion', 'tiger', 'bear']),
};
/** Those that eat no meat: the hunters mostly let them be, unless they are hungry or somebody set them down together. */
const GRAZERS: ReadonlySet<string> = new Set(['elephant', 'giraffe', 'gorilla', 'bison', 'hippo', 'rhino', 'blue_whale']);
const FIERCE: ReadonlySet<string> = new Set(['lion', 'tiger', 'crocodile', 'shark', 'jaguar', 'anaconda', 'orca']);
/**
 * Ticks until the next: one to two minutes for the fierce ones, two to four for the rest.
 * (A gorilla that would like to lead dares it once in ten to twenty minutes.)
 */
export const rivalPause = (m: Mob, rand: () => number): number => (m.type === 'gorilla' && !leads(m) ? 12000 + Math.floor(rand() * 12000) : FIERCE.has(m.type) ? 1200 + Math.floor(rand() * 1200) : 2400 + Math.floor(rand() * 2400));
/** Whoever sets animals down side by side wants to see something: 2 to 8 seconds, before they have lost sight of each other. */
export const placedPause = (rand: () => number): number => 40 + Math.floor(rand() * 120);
/**
 * How many of the meetings come to blows, once it is in the mood. The fierce
 * ones always go for another kind; two of a kind mostly leave it at rearing
 * up and roaring at each other, and so do the rest half of the time.
 */
export const fights = (m: Mob, o: Mob): number => (m.eager ? 1 : o.type !== m.type ? (GRAZERS.has(o.type) ? 0.3 : FIERCE.has(m.type) ? 1 : 0.5) : m.type === 'gorilla' ? 0.5 : 1 / 3);
/** Two of a kind that measure themselves with each other: the males where one can tell them, and else any two grown ones that are not kin. */
function duel(m: Mob, o: Mob): boolean {
  if (o.type !== m.type || isParent(m, o) || isParent(o, m) || o.health < o.maxHealth * 0.7 || m.health < m.maxHealth * 0.7 || !idle(o) || o.lying) return false;
  switch (m.type) {
    case 'lion': return m.variant === 'male' && o.variant === 'male';
    case 'elephant': case 'elephant_seal': return m.variant === 'bull' && o.variant === 'bull';
    // The males challenge whoever leads, and leaders each other.
    case 'gorilla': return m.variant !== 'black' && leads(o);
    case 'tiger': case 'leopard': case 'bear': case 'bison': case 'hippo': case 'crocodile': case 'shark': case 'rhino': case 'jaguar': case 'cheetah': case 'snow_leopard': case 'polar_bear': return true;
    default: return false;
  }
}
/** Would it pick a fight with that one? Never with somebody's pet, one on a lead or with a name, a young one, or one that is badly hurt already. */
export function rivals(m: Mob, o: Mob, env: MobEnv): boolean {
  if (o === m || !o.alive || o.baby || o.owner !== null || o.leash || o.customName || o.isVehicle || o.inLove > 0 || Math.abs(o.y - m.y) > 4) return false;
  if (o.inWater ? !m.def.swimmer : SEA.has(m.type)) return false;
  if (!(o.type === m.type ? duel(m, o) : RIVALS[m.type as Beast]?.has(o.type) && o.health >= o.maxHealth * 0.5)) return false;
  // Hyenas take a lion on only as a whole pack.
  return m.type !== 'hyena' || o.type !== 'lion' || packSize(m, env) >= 5;
}

/**
 * What their blows do to each other in such a fight: about half (now more, now less: the
 * favourite does not always win), for it is about who
 * is the stronger, and it should not be over before anybody has seen it. On a
 * hunt, and for their young, they do all they can.
 */
export const spars = (m: Mob, o: Mob): boolean => !!m.def.wild && m.guarding <= 0 && o.guarding <= 0 && !m.baby && !o.baby && !preysOn(m, o) && !preysOn(o, m)
  && (o.type === m.type || !!RIVALS[m.type as Beast]?.has(o.type) || !!RIVALS[o.type as Beast]?.has(m.type));

/** Those that eat meat they find lying about. */
const SCAVENGERS: ReadonlySet<string> = new Set(['snow_leopard', 'bear', 'hyena', 'lion', 'tiger', 'leopard', 'cheetah', 'crocodile', 'shark', 'jaguar', 'anaconda', 'orca', 'eagle']);
export const scavenges = (type: string): boolean => SCAVENGERS.has(type);
/** Bears and hyenas never say no; the others when they are hungry or have wounds to mend. */
export const wantsFood = (m: Mob): boolean => m.type === 'bear' || m.type === 'hyena' || hungry(m) || (m.health < m.maxHealth && m.healing <= 0);

/** A meal: it stands and eats, and is not hungry for a long while; what it lost in a fight comes back little by little. */
export function dine(m: Mob, env: Pick<MobEnv, 'rand'>, full = true): void {
  m.huntWait = full ? FED_TICKS[0] + Math.floor(env.rand() * FED_TICKS[1]) : Math.max(m.huntWait, SNACK_TICKS);
  m.eating = true;
  m.munchTime = 0;
  m.lying = false;
  m.eats(full ? 0.6 : 0.25);
}

/** It brought something down: it eats, and its pride or pack with it. How many of them did? (What they leave is there for others.) */
export function killed(m: Mob, prey: Mob, env: MobEnv): number {
  if (!preysOn(m, prey)) return 0;
  dine(m, env);
  let n = 1;
  if (m.type === 'lion' || m.type === 'hyena' || m.type === 'orca') for (const o of kin(m, env, 16)) if (hungry(o)) { o.target = null; dine(o, env); n++; }
  return n;
}

/** Its rival is dead: it stays where it is, and roars. */
export function prevailed(m: Mob): void {
  m.target = m.lastHurtBy = m.angryAt = m.fleeing = m.mortal = null;
  m.angerTime = 0;
  m.aggressive = m.standing = m.crouching = m.sprinting = false;
  m.calm = Math.max(m.calm, 300);
  m.roar = 50;
  m.stopNavigation();
}

/** Food from someone's hand (or off the ground): its temper cools. */
export function soothe(m: Mob): void {
  m.calm = 1200;
  m.standing = m.crouching = false;
  m.huntWait = Math.max(m.huntWait, FED_TICKS[0]);
}

/** Up it gets, for a young one's sake: whoever `foe` is, it goes for them - or away with its young, where no player may be harmed. */
function rise(m: Mob, foe: MobPlayer, env: MobEnv): void {
  m.lying = m.eating = m.crouching = false;
  if (!mayFight(env, foe)) { if (!m.fleeing) m.fleeing = { from: foe.id, ticks: 120 }; return; }
  m.guarding = GUARD_TICKS;
  if (m.target === foe.id) return;
  m.target = foe.id;
  m.calm = m.inLove = 0;
  m.fleeing = null;
  env.event(m, 'warn');
}
const GUARD_TICKS = 400;
/** How far from its young it will chase anyone before it turns back to them. */
const LEASH_RANGE = 18;
/**
 * A young one was hurt and cries: its parents come from wherever they hear
 * it, and in a herd so do all the grown ones that see it.
 */
export function cry(m: Mob, foeId: string, env: MobEnv): void {
  const foe = env.player(foeId);
  if (!foe || foe.mob?.type === m.type) return;
  m.fleeing = { from: foeId, ticks: 160 };
  env.event(m, 'warn');
  for (const o of kinNear(m, env, FAMILY_RANGE)) {
    if (o.baby) { if (!o.fleeing && dist2(m, o) < 100) o.fleeing = { from: foeId, ticks: 120 }; continue; }
    if (o.noAi) continue;
    const parent = isParent(o, m);
    if (parent ? dist2(m, o) < 256 || env.canSee(o, m.x, m.eyeY, m.z) : minds(o, m) && dist2(m, o) < 256 && env.canSee(o, m.x, m.eyeY, m.z)) rise(o, foe, env);
  }
}

/** Does it run rather than fight when it is hurt? */
function runs(m: Mob, env: MobEnv, by: MobPlayer | null): boolean {
  if (m.baby || (by && !mayFight(env, by))) return true;
  if (m.guarding > 0 && by && !beaten(m, env, by)) return false;
  switch (m.type) {
    case 'giraffe': return !youngBy(m, env);
    case 'hyena': return packSize(m, env) < 3 || (!!by && beaten(m, env, by));
    default: return !!by && beaten(m, env, by);
  }
}

// --- Fighting and hunting ----------------------------------------------------------------

/**
 * The special attack: how each of them brings something down in life (the
 * tiger's bite in the neck, the bison's hook and toss). It takes a moment to
 * come down, does twice the damage, and only comes after five or six
 * ordinary blows that landed.
 */
const SPECIAL_WINDUP = 6;
/**
 * A fight between animals is over in a few blows (whoever has had enough
 * runs), so against another animal the first comes after two ordinary
 * blows, or one if the other is the smaller and will not stay for long; from then on it is five or six, as always against people.
 */
export const specialAfter = (m: Mob, p: MobPlayer, env: MobEnv): number => (p.mob && m.bout !== p.id ? (p.mob.maxHealth < m.maxHealth ? 1 : 2) : (m.untilSpecial ||= env.rand() < 0.5 ? 5 : 6));
/** It comes down now, on whoever is still there: step back in time and it misses. */
export function comeDown(m: Mob, p: MobPlayer, env: MobEnv): void {
  if (!inMeleeRange(m, p) || !env.canSee(m, p.x, p.eyeY, p.z)) return;
  m.special = true;
  env.attack(m, p);
  m.special = false;
}
/** Those that hold on, or take the legs away, leave their victim slow for so many ticks. */
export const SPECIAL_HOLD: Partial<Record<Beast, number>> = { lion: 30, tiger: 40, cheetah: 40, gorilla: 30, hyena: 30, crocodile: 40, jaguar: 40, anaconda: 80, snow_leopard: 40 };

/** It has struck: how long until it can again, however it strikes. The young are slower at it. */
export const struck = (m: Mob, more = 0): number => { const wait = more + (m.baby ? Math.max(30, m.def.attackEvery) : m.def.attackEvery); m.blowAt = m.age + wait; return wait; };

/**
 * Run at the target and strike. `pause`: ticks between blows (the heavier,
 * the slower); `wind`: ticks it keeps a chase up without landing one.
 */
export class WildAttackGoal extends MeleeAttackGoal {
  private ran = 0;
  /** Ticks until the special attack it has begun comes down; 0 when there is none. */
  protected windup = 0;
  constructor(m: Mob, env: MobEnv, private wind = 400) { super(m, env, SPRINT, true); }
  canUse(): boolean { return !this.m.baby && !this.m.crouching && super.canUse(); }
  start(): void { this.m.lying = this.m.eating = false; this.ran = this.windup = 0; super.start(); }
  stop(): void {
    // Something came in between before it fell: it has it still.
    if (this.windup > 0) this.m.landed = 6;
    this.m.sprinting = this.m.standing = false;
    super.stop();
  }
  tick(): void {
    const m = this.m, t = targetOf(m, this.env);
    // A pounce or a warning in between does not make the next blow come sooner.
    this.cooldown = Math.max(this.cooldown, m.blowAt - m.age + 1);
    super.tick();
    if (!t) return;
    m.sprinting = m.navigating && !inMeleeRange(m, t);
    if (++this.ran <= this.wind || inMeleeRange(m, t)) return;
    // Out of breath: it lets it go.
    m.target = null;
    m.lastHurtBy = null;
    m.angerTime = 0; m.angryAt = null;
    m.calm = Math.max(m.calm, 200);
    m.huntWait = Math.max(m.huntWait, 600);
  }
  protected hit(p: MobPlayer): void { super.hit(p); this.cooldown = struck(this.m); this.ran = 0; }
  protected strike(p: MobPlayer, sees: boolean, d2: number): void {
    const m = this.m;
    if (this.windup > 0) {
      if (--this.windup > 0) return;
      comeDown(m, p, this.env);
      return;
    }
    if (m.landed >= specialAfter(m, p, this.env) && this.cooldown <= 0 && this.inReach(p) && sees) {
      m.landed = m.untilSpecial = this.ran = 0;
      m.bout = p.id;
      m.standing = false;
      m.swingTime = 6;
      this.windup = SPECIAL_WINDUP;
      this.cooldown = struck(m, SPECIAL_WINDUP);
      this.env.event(m, 'special');
      return;
    }
    this.blow(p, sees, d2);
  }
  /** An ordinary one. */
  protected blow(p: MobPlayer, sees: boolean, d2: number): void { super.strike(p, sees, d2); }
}

/** Bears rear up as the blow comes, like polar bears. */
export class MaulGoal extends WildAttackGoal {
  protected blow(p: MobPlayer, sees: boolean, d2: number): void {
    const m = this.m;
    if (this.cooldown <= 0 && this.inReach(p) && sees) { this.hit(p); m.standing = false; return; }
    m.standing = d2 < (m.width + 2) ** 2 && this.cooldown <= 10;
  }
}

/** Creep up on the target, low, until it is close enough to rush. */
export class StalkGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private time = 0;
  private done: string | null = null;
  constructor(m: Mob, env: MobEnv, private near: number, private far: number) { super(m, env); }
  canUse(): boolean {
    const m = this.m, t = targetOf(m, this.env);
    if (!t) { this.done = null; return false; }
    if (t.id === this.done || m.baby || m.lastHurtBy !== null || m.inWater || (t.mob && !preysOn(m, t.mob))) return false; // a rival it goes for openly
    const d = dist2(m, t);
    return d > this.near ** 2 && d < this.far ** 2;
  }
  canContinue(): boolean {
    const t = targetOf(this.m, this.env);
    return !!t && t.id !== this.done && this.time < 260 && this.m.lastHurtBy === null && dist2(this.m, t) > this.near ** 2;
  }
  start(): void { this.time = 0; this.m.crouching = true; this.m.lying = this.m.sprinting = false; }
  stop(): void { this.m.crouching = false; this.done = this.m.target; this.m.stopNavigation(); }
  tick(): void {
    const t = targetOf(this.m, this.env)!;
    this.m.lookAt(t.x, t.eyeY, t.z, 30 * DEG, 30 * DEG);
    if (this.time++ % 10 === 0) this.m.navigateTo(this.env.world, t.x, t.y, t.z, 0.75);
  }
}

/** Spring at a target a few steps away. */
export class PounceGoal extends Goal {
  readonly flags = MOVE | JUMP;
  private wait = 0;
  private air = 0;
  constructor(m: Mob, env: MobEnv, private min: number, private max: number, private up = 0.42, private wet = false) { super(m, env); }
  canUse(): boolean {
    const m = this.m, t = targetOf(m, this.env);
    if (this.wait > 0) { this.wait--; return false; }
    if (!t || m.crouching || m.baby || (this.wet ? !m.inWater : !m.onGround || m.inWater)) return false;
    const d = Math.sqrt(dist2(m, t));
    return d >= this.min && d <= this.max && Math.abs(t.y - m.y) < 2.5 && this.env.rand() < 0.4 && this.env.canSee(m, t.x, t.eyeY, t.z);
  }
  start(): void {
    const m = this.m, t = targetOf(m, this.env)!, dx = t.x - m.x, dz = t.z - m.z, d = Math.hypot(dx, dz) || 1;
    // About seven times its speed is how far a leap carries it, and no leap is faster than its sprint.
    const v = Math.min(m.def.sprint / 20, Math.max(0.2, d - 0.6) / 7.2);
    m.stopNavigation();
    m.vx = dx / d * v; m.vz = dz / d * v; m.vy = this.up + Math.max(0, t.y - m.y) * 0.08;
    m.yaw = m.headYaw = Math.atan2(-dx, -dz);
    m.onGround = false;
    m.pouncing = true;
    this.air = 0;
    this.env.event(m, 'hop');
  }
  canContinue(): boolean { return !this.m.onGround && this.air++ < (this.wet && this.m.inWater ? 12 : 40); }
  stop(): void { this.m.pouncing = false; this.wait = 50; }
}

/** After a target up a tree a leopard goes straight for the trunk, and up. */
export class ClimbAfterGoal extends Goal {
  readonly flags = MOVE | JUMP;
  canUse(): boolean {
    const m = this.m, t = targetOf(m, this.env);
    return !!t && t.y > m.y + 1.5 && t.y < m.y + 12 && Math.hypot(t.x - m.x, t.z - m.z) < 3.5 && (m.climbing || treeBy(this.env.world, m));
  }
  tick(): void { const t = targetOf(this.m, this.env)!; this.m.moveTo(t.x, t.y, t.z, 1.4); }
  stop(): void { this.m.stopNavigation(); }
}

/** One kick or swipe at whoever hurt it and is still within reach, before it runs. */
class LashOutGoal extends Goal {
  readonly flags = LOOK;
  private foe: MobPlayer | null = null;
  private windup = 0;
  protected able(): boolean { return !this.m.baby; }
  constructor(m: Mob, env: MobEnv, private people = true) { super(m, env); }
  canUse(): boolean {
    const m = this.m;
    if (!this.people && !isMobId(m.lastHurtBy ?? '')) return false;
    if (!this.able() || !m.lastHurtBy || m.age < m.blowAt) return false;
    const p = this.env.player(m.lastHurtBy);
    this.foe = p && mayFight(this.env, p) && inMeleeRange(m, p) && this.env.canSee(m, p.x, p.eyeY, p.z) ? p : null;
    return this.foe !== null;
  }
  start(): void {
    const m = this.m, p = this.foe!;
    m.lookAt(p.x, p.eyeY, p.z, Math.PI, Math.PI);
    m.swingTime = 6;
    if (!m.baby && m.landed >= specialAfter(m, p, this.env)) {
      m.landed = m.untilSpecial = 0;
      m.bout = p.id;
      this.windup = SPECIAL_WINDUP;
      struck(m, SPECIAL_WINDUP);
      this.env.event(m, 'special');
      return;
    }
    struck(m);
    this.env.event(m, 'attack');
    this.env.attack(m, p);
  }
  canContinue(): boolean { return this.windup > 0; }
  tick(): void { if (this.windup > 0 && --this.windup === 0) comeDown(this.m, this.foe!, this.env); }
}

/** The young strike back too, with half the strength of their elders, at whoever hurt them and is right there; then they run. */
class NipGoal extends LashOutGoal {
  constructor(m: Mob, env: MobEnv) { super(m, env); }
  protected able(): boolean { return this.m.baby; }
}

/** Whoever hurts it (or, in a herd, one of them) has them all against it, unless it is one to run. */
class WildHurtByGoal extends HurtByTargetGoal {
  canUse(): boolean {
    const m = this.m, by = m.lastHurtBy ? this.env.player(m.lastHurtBy) : null;
    return !!by && mayFight(this.env, by) && !runs(m, this.env, by) && super.canUse();
  }
}

/** Hungry, it picks something out; a pride or a pack goes for it together. */
export class HuntGoal extends NearestMobTargetGoal {
  constructor(m: Mob, env: MobEnv, private when: () => boolean = () => true, interval = 60) {
    super(m, env, (o) => preysOn(m, o), { interval, mustSee: true });
  }
  canUse(): boolean { return !this.m.baby && hungry(this.m) && this.m.fleeing === null && !this.m.winded && this.m.health >= this.m.maxHealth * 0.35 && this.when() && super.canUse(); }
  start(): void {
    super.start();
    if (this.m.type === 'lion' || this.m.type === 'hyena' || this.m.type === 'orca') for (const o of band(this.m, this.env, 16)) if (o.target === null && hungry(o)) o.target = this.m.target;
  }
}

/**
 * A fight with a rival: it warns, and goes for them. A lion has two of its
 * pride with it and a hyena the pack; two of a kind settle it alone. It is
 * over when one of them has had enough and runs (see tickWild).
 */
class RivalGoal extends NearestMobTargetGoal {
  constructor(m: Mob, env: MobEnv) {
    const far = FIERCE.has(m.type) ? 576 : 256;
    // (One that was driven out comes back for it from farther off.)
    super(m, env, (o) => dist2(m, o) < (m.outcast ? 900 : far) && rivals(m, o, env), { interval: 40, mustSee: true });
  }
  /** Only where there is somebody to see it. */
  private seen(): boolean { for (const p of this.env.players()) if (dist2(this.m, p) < 4096) return true; return false; }
  canUse(): boolean {
    const m = this.m;
    return m.rivalWait <= 0 && !m.baby && idle(m) && m.calm <= 0 && m.inLove <= 0 && m.guarding <= 0 && !m.winded && !m.leash && m.health >= m.maxHealth * 0.7 && this.seen() && super.canUse() && this.dares();
  }
  /** Or does it only make itself big, and leave it at that for this time? */
  private dares(): boolean {
    const m = this.m, o = this.found;
    if (!o || this.env.rand() < fights(m, o)) return true;
    m.rivalWait = Math.floor(rivalPause(m, () => this.env.rand()) / 2);
    m.lying = false;
    m.roar = 40;
    return false;
  }
  start(): void {
    super.start();
    const m = this.m, foe = this.env.player(m.target!)?.mob;
    m.rivalWait = rivalPause(m, () => this.env.rand());
    m.eager = false;
    m.lying = false;
    this.env.event(m, 'warn');
    if (!foe) return;
    foe.rivalWait = Math.max(foe.rivalWait, 1200);
    m.mortal = this.env.rand() < mortal(m, foe) ? m.target : null;
    if (foe.type === m.type) {
      // Two of a kind square up: either may get the first blow in.
      foe.target = `mob:${m.id}`; foe.lying = foe.eating = false;
      const wait = (o: Mob): number => o.age + 15 + Math.floor(this.env.rand() * 24);
      m.blowAt = Math.max(m.blowAt, wait(m)); foe.blowAt = Math.max(foe.blowAt, wait(foe));
      this.env.event(foe, 'warn');
    }
    let mates = foe.type === m.type ? 0 : m.type === 'lion' ? 2 : m.type === 'hyena' ? 9 : m.type === 'orca' ? 4 : 0;
    for (const o of band(m, this.env, 14)) if (mates > 0 && idle(o) && o.calm <= 0) { o.target = m.target; o.lying = false; o.rivalWait = Math.max(o.rivalWait, 1200); mates--; }
  }
}
/** It stands and roars after whoever it drove off. */
class RoarGoal extends Goal {
  readonly flags = MOVE | LOOK;
  canUse(): boolean { return this.m.roar > 0 && idle(this.m); }
  start(): void { this.m.stopNavigation(); this.m.standing = true; this.env.event(this.m, 'warn'); }
  tick(): void { this.m.roar--; }
  stop(): void { this.m.standing = false; this.m.roar = 0; }
}
/** Has that one had enough of it, and is off? */
const yields = (o: Mob, env: MobEnv, to: Mob): boolean => o.fleeing?.from === `mob:${to.id}` || (o.lastHurtBy === `mob:${to.id}` && runs(o, env, env.view(to)));

/** Players a hostile one goes for: how far off depends on its mood and the difficulty, and is nothing at all on Peaceful. */
export class TerritoryGoal extends NearestPlayerTargetGoal {
  constructor(m: Mob, env: MobEnv, private reach: () => number) { super(m, env); }
  protected get range(): number { return this.reach() * daring(this.env); }
  canUse(): boolean {
    const m = this.m;
    return !peaceful(this.env) && !m.baby && m.calm <= 0 && m.inLove <= 0 && m.target === null && m.fleeing === null && m.health >= m.maxHealth * 0.25 && this.reach() > 0 && super.canUse();
  }
  start(): void {
    super.start();
    this.m.lying = false;
    if (this.m.type === 'lion') for (const o of band(this.m, this.env, 12)) if (o.target === null && o.fleeing === null) o.target = this.m.target;
  }
  canContinue(): boolean { return !peaceful(this.env) && super.canContinue(); }
}

/**
 * An animal that is after it - or, for those that stand by each other, after
 * one of its kind near by, and for all of them after their young - becomes
 * its target in turn. (`self` false: only for its young's sake.)
 */
export class DefendGoal extends NearestMobTargetGoal {
  constructor(m: Mob, env: MobEnv, self = true) {
    super(m, env, (o) => {
      if (o.type === m.type || !o.alive || o.target === null || !isMobId(o.target) || dist2(m, o) > 144) return false;
      const prey = env.player(o.target)?.mob;
      // (One that comes for a fight, and not to hunt, is minded when it is near.)
      return !!prey && ((self && prey === m && (preysOn(o, m) || dist2(m, o) < 36)) || (prey.type === m.type && prey !== m && (prey.baby ? minds(m, prey) : self && GUARDS.has(m.type))));
    }, { interval: 10, mustSee: true });
  }
  canUse(): boolean { return !this.m.baby && this.m.target === null && this.m.fleeing === null && super.canUse(); }
  start(): void {
    super.start();
    this.m.lying = this.m.eating = false;
    const t = this.env.player(this.m.target ?? '')?.mob, prey = t?.target ? this.env.player(t.target)?.mob : null;
    if (prey?.baby && prey.type === this.m.type) { this.m.guarding = GUARD_TICKS; this.env.event(this.m, 'warn'); }
  }
}

/** Is there water within a few steps of it? */
export function byWater(m: Mob, env: MobEnv): boolean {
  if (m.inWater) return true;
  const w = env.world, y = Math.floor(m.y) - 1;
  for (let dz = -6; dz <= 6; dz += 2) for (let dx = -6; dx <= 6; dx += 2) for (let dy = 0; dy < 2; dy++) if (FLUID_KIND[w.getBlockOr(Math.floor(m.x) + dx, y + dy, Math.floor(m.z) + dz, AIR)] === FLUID_WATER) return true;
  return false;
}
/** A hippo's water is no place for others: any sizeable land animal that comes close to it there is driven off. */
class TurfGoal extends NearestMobTargetGoal {
  constructor(m: Mob, env: MobEnv) {
    super(m, env, (o) => o.def.category === 'creature' && o.type !== 'hippo' && o.type !== 'elephant' && !o.def.swimmer && o.def.width >= 0.8 && o.owner === null && !o.leash && !o.customName && o.riders.length === 0 && dist2(m, o) < 16, { interval: 30, mustSee: true });
  }
  canUse(): boolean { return !this.m.baby && this.m.calm <= 0 && this.m.inLove <= 0 && idle(this.m) && byWater(this.m, this.env) && super.canUse(); }
  /** Off its ground is good enough. */
  canContinue(): boolean { const t = targetOf(this.m, this.env); return !!t && dist2(this.m, t) < 81 && super.canContinue(); }
}

/**
 * A charge: a moment to paw the ground, then head down straight at where the
 * target stands and a few steps past it, too heavy to turn. Whoever is in
 * the way is hit; whoever steps aside in time is not.
 */
export class ChargeGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  private time = 0;
  private next = 0;
  private done = false;
  private to = { x: 0, y: 0, z: 0 };
  constructor(m: Mob, env: MobEnv, private paw: number, private pause: number) { super(m, env); }
  canUse(): boolean {
    const m = this.m, t = targetOf(m, this.env);
    if (!t || m.baby || m.age < Math.max(this.next, m.blowAt) || !m.onGround || m.inWater || m.winded) return false;
    const d = Math.sqrt(dist2(m, t));
    return d > m.width + 2.5 && d < 16 && Math.abs(t.y - m.y) < 2 && this.env.canSee(m, t.x, t.eyeY, t.z);
  }
  canContinue(): boolean { return !this.done && targetOf(this.m, this.env) !== null; }
  start(): void {
    this.time = 0; this.done = false;
    this.m.stopNavigation();
    this.m.lying = this.m.eating = false;
    this.m.aggressive = this.m.standing = true;
    this.env.event(this.m, 'warn');
  }
  stop(): void { const m = this.m; m.aggressive = m.standing = m.sprinting = false; m.stopNavigation(); this.next = m.age + this.pause; }
  tick(): void {
    const m = this.m, t = targetOf(m, this.env)!, k = this.time++ - this.paw;
    if (k < 0) { m.lookAt(t.x, t.eyeY, t.z, 30 * DEG, 30 * DEG); m.yaw += Math.atan2(Math.sin(m.headYaw - m.yaw), Math.cos(m.headYaw - m.yaw)) * 0.2; return; }
    if (k === 0) {
      const dx = t.x - m.x, dz = t.z - m.z, l = Math.hypot(dx, dz) || 1;
      this.to = { x: t.x + dx / l * 3, y: t.y, z: t.z + dz / l * 3 };
      m.standing = false; m.sprinting = true;
      if (!m.navigateTo(this.env.world, this.to.x, this.to.y, this.to.z, SPRINT) && !m.navigateTo(this.env.world, t.x, t.y, t.z, SPRINT)) { this.done = true; return; }
    }
    m.lookAt(this.to.x, m.eyeY, this.to.z, 30 * DEG, 30 * DEG);
    if (inMeleeRange(m, t) && this.env.canSee(m, t.x, t.eyeY, t.z)) {
      m.swingTime = 6;
      struck(m);
      this.env.event(m, 'attack');
      this.env.attack(m, t);
      this.done = true;
    } else if (!m.navigating || k > 100) this.done = true;
  }
}

/**
 * A warning first: it faces a player who came close, rears, trumpets, yawns
 * or beats its chest, and goes for them if they come closer still or do not
 * back off in time.
 */
export class WarnGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private player: MobPlayer | null = null;
  private time = 0;
  constructor(m: Mob, env: MobEnv, private opts: { range: () => number; close: number; patience: number; bold?: () => boolean }) { super(m, env); }
  private young: Mob | null = null;
  /** How near they are to it, or to its young if that is nearer. */
  private off(p: MobPlayer): number { return Math.min(dist2(this.m, p), this.young ? dist2(this.young, p) : Infinity); }
  private find(): MobPlayer | null {
    const m = this.m, r = this.opts.range();
    if (r <= 0) return null;
    this.young = homeOf(m, this.env);
    let best: MobPlayer | null = null, bestD = r * r;
    for (const p of this.env.players()) {
      if (!mayFight(this.env, p)) continue;
      const d = this.off(p);
      if (d < bestD && d < (r * (p.visible ?? 1)) ** 2 && this.env.canSee(m, p.x, p.eyeY, p.z)) { best = p; bestD = d; }
    }
    return best;
  }
  canUse(): boolean {
    const m = this.m;
    if (peaceful(this.env) || m.baby || m.calm > 0 || m.inLove > 0 || m.sleeping || !idle(m) || m.age % 5 !== 0) return false;
    this.player = this.find();
    return this.player !== null;
  }
  canContinue(): boolean {
    const m = this.m, p = this.player ? this.env.player(this.player.id) : null;
    if (!p || !mayFight(this.env, p) || m.target !== null || m.lastHurtBy !== null || m.calm > 0) return false;
    this.player = p;
    if (this.young && !this.young.alive) this.young = null;
    return this.off(p) < (this.opts.range() + 4) ** 2;
  }
  start(): void {
    this.time = 0;
    this.m.stopNavigation();
    this.m.standing = true;
    this.m.lying = this.m.eating = false;
    this.env.event(this.m, 'warn');
  }
  stop(): void { this.m.standing = false; if (this.m.target === null) this.m.calm = Math.max(this.m.calm, 60); }
  tick(): void {
    const m = this.m, p = this.player!;
    m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    this.time++;
    if (this.time % 70 === 0) this.env.event(m, 'warn');
    // It puts itself between them and its young.
    const y = this.young;
    if (y && this.time % 10 === 1) {
      const dx = p.x - y.x, dz = p.z - y.z, l = Math.hypot(dx, dz) || 1, k = Math.min(l / 2, (m.width + y.width) / 2 + 0.6), x = y.x + dx / l * k, z = y.z + dz / l * k;
      if ((x - m.x) ** 2 + (z - m.z) ** 2 > (m.width * 0.6) ** 2 && l > m.width) { m.standing = false; m.navigateTo(this.env.world, x, y.y, z, 1.6); } else { m.standing = true; m.stopNavigation(); }
    }
    const near = this.opts.close > 0 && (dist2(m, p) < (this.opts.close + m.width / 2) ** 2 || (!!y && dist2(y, p) < (1.2 + y.width / 2) ** 2));
    // (It is she who stepped up to them: they get a moment to go.)
    if ((near && this.time >= (y ? 45 : 16)) || (this.time >= this.opts.patience && (this.opts.bold?.() ?? true) && this.off(p) < this.opts.range() ** 2)) {
      m.target = p.id;
      if (y) m.guarding = GUARD_TICKS;
      if (GUARDS.has(m.type)) for (const o of band(m, this.env, 10)) if (o.target === null && !o.eating && o.fleeing === null) o.target = p.id;
    } else if (this.time >= this.opts.patience) m.calm = 300;
  }
}

/** Somewhere in the water that scores high. */
function swimAway(m: Mob, env: MobEnv, score: (x: number, y: number, z: number) => number): { x: number; y: number; z: number } | null {
  let best: { x: number; y: number; z: number } | null = null, most = -1;
  for (let i = 0; i < 8; i++) {
    const t = m.inWater ? randomSwimTarget(env.world, m, () => env.rand(), 12, 5) : null, k = t ? score(t.x, t.y, t.z) : -1;
    if (k > most) { most = k; best = t; }
  }
  return best;
}

/** Away from what hurt it, from a fight on Peaceful, or with the rest of the herd; from fire, anywhere. */
class FleeGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  private from: string | null = null;
  constructor(m: Mob, env: MobEnv) { super(m, env); }
  private threat(): { x: number; y: number; z: number; id: string } | null {
    const m = this.m, by = m.lastHurtBy ? this.env.player(m.lastHurtBy) : null;
    if (by && runs(m, this.env, by)) return by;
    return m.fleeing ? this.env.player(m.fleeing.from) : null;
  }
  canUse(): boolean {
    const m = this.m, t = this.threat();
    if (!t && m.fire <= 0) return false;
    // A young one runs to its mother, and stays behind her.
    const g = t && m.baby && m.fire <= 0 ? guardianOf(m, this.env) : null;
    if (t && g && !g.fleeing) {
      const dx = g.x - t.x, dz = g.z - t.z, l = Math.hypot(dx, dz) || 1, k = (g.width + m.width) / 2 + 0.8;
      this.to = { x: g.x + dx / l * k, y: g.y, z: g.z + dz / l * k };
      return (this.to.x - m.x) ** 2 + (this.to.z - m.z) ** 2 > 2.25;
    }
    const far = t ? (x: number, y: number, z: number) => (x + 0.5 - t.x) ** 2 + (y - t.y) ** 2 + (z + 0.5 - t.z) ** 2 : () => 0;
    if (m.def.swimmer === 'fish') { this.to = swimAway(m, this.env, far); return this.to !== null; }
    this.to = randomWalkTarget(this.env.world, m, () => this.env.rand(), 14, 6, far, m.type !== 'hippo') ?? randomWalkTarget(this.env.world, m, () => this.env.rand(), 5, 4, far, false);
    return this.to !== null;
  }
  start(): void {
    const m = this.m, t = this.to!, from = this.threat()?.id;
    this.from = from ?? null;
    m.lying = m.crouching = m.standing = m.eating = false;
    m.sprinting = true;
    m.navigateTo(this.env.world, t.x, t.y, t.z, SPRINT);
    if (from && HERDS.has(m.type) && this.env.player(from)?.mob?.type !== m.type) for (const young of [false, true]) for (const o of kin(m, this.env, 14, young)) if (o.target === null && !o.fleeing) o.fleeing = { from, ticks: 80 + Math.floor(this.env.rand() * 60) };
  }
  /** (Not from an animal that is dead.) */
  canContinue(): boolean { return this.m.navigating && !(this.from && isMobId(this.from) && !this.env.player(this.from)); }
  stop(): void { this.m.sprinting = false; this.m.stopNavigation(); }
}

// --- Everyday life -------------------------------------------------------------------------

/** Stand over a meal until it is done. */
class DineGoal extends Goal {
  readonly flags = MOVE | JUMP;
  canUse(): boolean { return this.m.eating && this.m.target === null; }
  start(): void { this.m.stopNavigation(); }
  tick(): void { if (this.m.munchTime % 10 === 0) this.env.event(this.m, 'eatItem'); }
}

/** Lie down for a while, the likelier the better the time of day (or a branch) suits it. */
export class RestGoal extends Goal {
  readonly flags = MOVE | JUMP;
  private left = 0;
  constructor(m: Mob, env: MobEnv, private chance: () => number, private shy: number) { super(m, env); }
  private free(): boolean {
    const m = this.m;
    if (!idle(m) || m.inWater || !m.onGround || m.fire > 0 || m.tempted || m.inLove > 0 || m.leash) return false;
    for (const p of this.env.players()) if (dist2(m, p) < this.shy ** 2) return false;
    return true;
  }
  /** The young lie down by their mother when she does, and get up with her. */
  private withHer(): boolean { return this.m.baby && !!guardianOf(this.m, this.env)?.lying; }
  canUse(): boolean { return (this.m.baby ? this.m.age % 20 === 0 && this.withHer() : this.env.rand() < this.chance()) && this.free(); }
  canContinue(): boolean { return --this.left > 0 && this.free() && (!this.m.baby || this.m.age % 20 !== 0 || this.withHer()); }
  start(): void { this.left = 400 + Math.floor(this.env.rand() * 800); this.m.lying = true; this.m.stopNavigation(); }
  stop(): void { this.m.lying = false; }
}

/** The young keep at their mother's heel, and run to catch up when she is far ahead. */
class AtHeelGoal extends Goal {
  readonly flags = MOVE;
  private to: Mob | null = null;
  /** There was no way to her: not to be looked for again before then. */
  private wait = 0;
  constructor(m: Mob, env: MobEnv) { super(m, env); }
  private gap(o: Mob, more = 0): number { return ((o.width + this.m.width) / 2 + 1.8 + more) ** 2; }
  canUse(): boolean {
    const m = this.m;
    if (!m.baby || m.leash || (m.age + m.id) % 5 !== 0) return false;
    this.to = guardianOf(m, this.env);
    return this.to !== null && dist2(m, this.to) > this.gap(this.to, 1.5);
  }
  canContinue(): boolean { const o = this.to!; return this.m.baby && o.alive && dist2(this.m, o) > this.gap(o) && dist2(this.m, o) < 1024; }
  stop(): void { this.m.sprinting = false; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, o = this.to!, far = dist2(m, o) > 81;
    m.lookAt(o.x, o.eyeY, o.z, 10 * DEG, 40 * DEG);
    if (m.age < this.wait || (m.age % 10 !== 0 && m.navigating)) return;
    m.sprinting = far;
    if (!m.navigateTo(this.env.world, o.x, o.y, o.z, far ? 1.7 : 1.2)) this.wait = m.age + 20;
  }
}

/** A mother whose young have strayed goes to them. */
class GatherGoal extends Goal {
  readonly flags = MOVE;
  private to: Mob | null = null;
  canUse(): boolean {
    const m = this.m;
    if (!m.tag || m.baby || m.leash || m.lying || (m.age + m.id) % 40 !== 0 || !idle(m)) return false;
    this.to = childOf(m, this.env, 32);
    return this.to !== null && dist2(m, this.to) > 100;
  }
  canContinue(): boolean { return this.m.navigating && idle(this.m) && this.to!.alive && dist2(this.m, this.to!) > (this.m.width / 2 + 3) ** 2; }
  start(): void { const o = this.to!; this.m.navigateTo(this.env.world, o.x, o.y, o.z, 1.2); }
  stop(): void { this.m.stopNavigation(); }
}

/** The young play: one runs after another, leaps at it, and off they go again. */
class PlayGoal extends Goal {
  readonly flags = MOVE | JUMP;
  private mate: Mob | null = null;
  private left = 0;
  private away = 0;
  private free(): boolean { const m = this.m; return m.baby && idle(m) && !m.leash && !m.inWater && m.onGround && !m.lying && !m.tempted; }
  canUse(): boolean {
    const m = this.m;
    if (!m.baby || this.env.rand() > 1 / 160 || !this.free()) return false;
    this.mate = null;
    for (const o of kin(m, this.env, 8, true)) if (idle(o)) { this.mate = o; break; }
    return this.mate !== null;
  }
  start(): void { this.left = 100 + Math.floor(this.env.rand() * 120); this.away = 0; this.m.lying = false; }
  canContinue(): boolean { return --this.left > 0 && this.mate!.alive && this.m.baby && idle(this.m) && dist2(this.m, this.mate!) < 144; }
  stop(): void { this.m.sprinting = false; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, o = this.mate!;
    if (this.away > 0) { this.away--; return; }
    m.lookAt(o.x, o.eyeY, o.z, 30 * DEG, 30 * DEG);
    if (dist2(m, o) < ((m.width + o.width) / 2 + 0.7) ** 2) {
      // Caught: a hop, and away with it.
      if (m.onGround) { m.vy = 0.3; m.onGround = false; this.env.event(m, 'hop'); }
      const a = this.env.rand() * Math.PI * 2;
      m.sprinting = true;
      m.navigateTo(this.env.world, m.x + Math.cos(a) * 4, m.y, m.z + Math.sin(a) * 4, 1.5);
      this.away = 25;
    } else if (m.age % 5 === 0 || !m.navigating) { m.sprinting = true; m.navigateTo(this.env.world, o.x, o.y, o.z, 1.5); }
  }
}

/** Keep with the others: back to the nearest of the herd when it has strayed. */
export class HerdGoal extends Goal {
  readonly flags = MOVE;
  private to: Mob | null = null;
  private wait = 0;
  constructor(m: Mob, env: MobEnv, private apart: number, private speed = 1) { super(m, env); }
  canUse(): boolean {
    const m = this.m;
    if (m.baby || m.leash || m.outcast || !idle(m) || Math.floor(this.env.rand() * 40) !== 0 || m.age < this.wait) return false;
    // Everyone gathers about the eldest, so a herd does not fall apart in pairs; gorillas about their silverback, who goes where he likes.
    if (leads(m)) return false;
    let head = leaderOf(m, this.env);
    if (!head) for (const o of kin(m, this.env, 40)) if (o.id < (head?.id ?? m.id)) head = o;
    if (!head || dist2(m, head) < this.apart ** 2) return false;
    this.to = head;
    return true;
  }
  start(): void { const t = this.to!; if (!this.m.navigateTo(this.env.world, t.x, t.y, t.z, this.speed)) this.wait = this.m.age + 200; }
  canContinue(): boolean { return this.m.navigating && this.to!.alive && dist2(this.m, this.to!) > (this.apart * 0.5) ** 2; }
  stop(): void { this.m.stopNavigation(); }
}

/** Show off now and then with nobody to fight: a yawn, a trumpet, a drum on the chest. */
export class DisplayGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private left = 0;
  constructor(m: Mob, env: MobEnv, private interval: number, private ticks: number, private when: () => boolean = () => true) { super(m, env); }
  canUse(): boolean { return Math.floor(this.env.rand() * this.interval) === 0 && !this.m.baby && !this.m.lying && idle(this.m) && this.when(); }
  canContinue(): boolean { return --this.left > 0 && idle(this.m); }
  start(): void { this.left = this.ticks; this.m.stopNavigation(); this.m.standing = true; this.env.event(this.m, 'warn'); }
  stop(): void { this.m.standing = false; }
}

/** Walk under leaves at mouth height and browse. */
class BrowseGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private leaf: { x: number; y: number; z: number } | null = null;
  private wait = 0;
  private time = 0;
  constructor(m: Mob, env: MobEnv, private low: number, private high: number) { super(m, env); }
  canUse(): boolean {
    const m = this.m, w = this.env.world;
    if (this.wait-- > 0 || !idle(m) || m.baby) return false;
    this.wait = 160 + Math.floor(this.env.rand() * 240);
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(m.x + (this.env.rand() * 2 - 1) * 9), z = Math.floor(m.z + (this.env.rand() * 2 - 1) * 9);
      const y = Math.floor(m.y + this.low + this.env.rand() * (this.high - this.low));
      if (!LEAF_KIND[w.getBlockOr(x, y, z, AIR)]) continue;
      this.leaf = { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
      return true;
    }
    return false;
  }
  start(): void { const l = this.leaf!; this.time = 0; this.m.navigateTo(this.env.world, l.x, this.m.y, l.z, 1, undefined, 2); }
  canContinue(): boolean { return this.time < 90 && idle(this.m) && (this.time > 0 || this.m.navigating || this.near()); }
  private near(): boolean { const l = this.leaf!; return Math.hypot(l.x - this.m.x, l.z - this.m.z) < this.m.width / 2 + 2.2; }
  stop(): void { this.m.standing = false; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, l = this.leaf!;
    m.lookAt(l.x, l.y, l.z, 10 * DEG, 40 * DEG);
    if (!this.near()) return;
    if (this.time === 0) { m.stopNavigation(); m.standing = m.type === 'giraffe'; }
    if (this.time++ % 15 === 5) this.env.event(m, 'eatItem');
    if (this.time === 60) m.eats(0.25);
    // An elephant takes the branch with it.
    if (this.time === 60 && m.type === 'elephant' && this.env.griefing) breakLeaf(this.env, Math.floor(l.x), Math.floor(l.y), Math.floor(l.z));
  }
}
function breakLeaf(env: MobEnv, x: number, y: number, z: number): boolean {
  const id = env.world.getBlockOr(x, y, z, AIR);
  if (!LEAF_KIND[id]) return false; // those a player put there stay
  env.blockBroken(x, y, z, id);
  env.world.setBlock(x, y, z, AIR);
  return true;
}

/** A bear strips a berry bush, and eats some of what it finds. */
class BerryGoal extends MoveToBlockGoal {
  protected accepted = 2.4;
  private waited = 0;
  constructor(m: Mob, env: MobEnv) { super(m, env, 1, 12); }
  canUse(): boolean { return idle(this.m) && super.canUse(); }
  canContinue(): boolean { return idle(this.m) && super.canContinue(); }
  start(): void { this.waited = 0; super.start(); }
  protected valid(x: number, y: number, z: number): boolean { return BERRY_AGE[this.env.world.getBlockOr(x, y + 1, z, 0)] >= 2; }
  tick(): void {
    super.tick();
    if (!this.reached || ++this.waited < 40) return;
    const p = this.pos!;
    this.waited = 0;
    this.env.foxPicksBerries(this.m, p.x, p.y + 1, p.z);
    dine(this.m, this.env, false);
  }
}

/** Something to eat is lying about: it goes and has it (see the manager's pickUpLoot). */
class ScavengeGoal extends Goal {
  readonly flags = MOVE;
  private find(): { x: number; y: number; z: number } | null {
    let best: { x: number; y: number; z: number } | null = null;
    for (const e of this.env.itemsNear(this.m.x, this.m.y, this.m.z, 12)) {
      if (!this.m.def.food.includes(e.stack.item) || (best && dist2(this.m, e) >= dist2(this.m, best))) continue;
      if (!SEA.has(this.m.type) || FLUID_KIND[this.env.world.getBlockOr(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z), AIR)] === FLUID_WATER) best = e;
    }
    return best;
  }
  canUse(): boolean { return idle(this.m) && !this.m.baby && (this.m.age + this.m.id) % 20 === 0 && wantsFood(this.m) && this.find() !== null; }
  canContinue(): boolean { return this.m.navigating && idle(this.m); }
  start(): void { this.m.lying = false; this.go(); }
  stop(): void { this.m.stopNavigation(); }
  tick(): void { if (this.m.age % 10 === 0) this.go(); }
  private go(): void { const e = this.find(); if (e) this.m.navigateTo(this.env.world, e.x, e.y, e.z, 1.2); }
}

/** Grazing, for those that live on grass: like sheep. */
export class GrazeGoal extends EatGrassGoal {
  constructor(m: Mob, env: MobEnv, private when: () => boolean = () => true) { super(m, env); }
  canUse(): boolean { return idle(this.m) && !this.m.inWater && this.when() && super.canUse(); }
}

/** Into the water by day, out of it by night (hippos). */
class BathGoal extends FindWaterGoal {
  protected wanted(): boolean { return this.env.isDay() && idle(this.m) && super.wanted(); }
}
class AshoreGoal extends FindLandGoal {
  protected wanted(): boolean { return !this.env.isDay() && idle(this.m) && super.wanted(); }
}

/** What all of them do. */
export function common(m: Mob, env: MobEnv, goals: GoalSelector, targets: GoalSelector, revenge = true): void {
  if (!m.def.swimmer) goals.add(0, new FloatGoal(m, env));
  goals.add(2, new NipGoal(m, env));
  goals.add(3, new FleeGoal(m, env));
  goals.add(4, new DineGoal(m, env));
  goals.add(5, new BreedGoal(m, env, 1, 16));
  if (m.def.tempt.length) goals.add(6, new TemptGoal(m, env, m.def.temptSpeed, m.def.tempt));
  goals.add(7, new AtHeelGoal(m, env));
  goals.add(8, new GatherGoal(m, env));
  goals.add(8, new PlayGoal(m, env));
  goals.add(12, new LookAtPlayerGoal(m, env, 10));
  goals.add(13, new RandomLookAroundGoal(m, env));
  goals.add(4, new RoarGoal(m, env));
  if (m.type !== 'bear' && scavenges(m.type)) goals.add(8, new ScavengeGoal(m, env));
  if (RIVALS[m.type as Beast]) targets.add(5, new RivalGoal(m, env));
  if (!revenge) return;
  targets.add(1, new WildHurtByGoal(m, env, GUARDS.has(m.type)));
  targets.add(2, new AngryAtPlayerGoal(m, env));
}
export const dry = (m: Mob, env: MobEnv, speed = 1, interval = 120): StrollGoal => new class extends StrollGoal { canUse(): boolean { return !this.m.inWater && super.canUse(); } }(m, env, speed, interval);

setMobGoals('lion', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new StalkGoal(m, env, 7, 24));
  goals.add(1, new PounceGoal(m, env, 2, 3.5));
  goals.add(2, new WildAttackGoal(m, env, 260));
  goals.add(8, new HerdGoal(m, env, 9));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 250 : hungry(m) ? 0 : 1 / 900), 5));
  goals.add(10, new StrollGoal(m, env, 0.9, 160));
  // Hungry they hunt people too, by night from far off; fed they only keep them off, farther from the cubs.
  targets.add(3, new TerritoryGoal(m, env, () => (hungry(m) ? (env.isDay() ? 10 : 16) : youngBy(m, env) ? 9 : m.lying ? 3 : 5)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env, () => !env.isDay() || m.health < m.maxHealth));
});

setMobGoals('tiger', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new StalkGoal(m, env, 6, 24));
  goals.add(1, new PounceGoal(m, env, 2, 3.4, 0.46));
  goals.add(2, new WildAttackGoal(m, env, 200));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 900 : 1 / 2400), 8));
  goals.add(10, new StrollGoal(m, env, 0.9, 100));
  targets.add(3, new TerritoryGoal(m, env, () => (hungry(m) ? 14 : youngBy(m, env) ? 9 : 6)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env));
});

export const TREE_LEAP = {
  across: 5, up: 5, pause: (env: Pick<MobEnv, 'rand'>) => 900 + Math.floor(env.rand() * 1200),
  prefer: (w: World, x: number, y: number, z: number) => ANY_LEAF_KIND[w.getBlockOr(x, y - 1, z, AIR)] > 0 && w.getBlockOr(x, y, z, 1) === AIR && w.getBlockOr(x, y + 1, z, 1) === AIR,
};
export const onBranch = (m: Mob, env: MobEnv): boolean => ANY_LEAF_KIND[env.world.getBlockOr(Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z), AIR)] > 0;
setMobGoals('leopard', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new ClimbAfterGoal(m, env));
  goals.add(1, new StalkGoal(m, env, 5, 20));
  goals.add(1, new PounceGoal(m, env, 1.8, 3.2, 0.5));
  goals.add(2, new WildAttackGoal(m, env, 160));
  goals.add(2, new WarnGoal(m, env, { range: () => (homeOf(m, env) ? 8 : 4), close: 1.8, patience: 80, bold: () => youngBy(m, env) }));
  // It gives way to nobody, but for a lion or a tiger while it has its wounds to lick.
  goals.add(8, new AvoidEntityGoal(m, env, function* () {
    if (!idle(m) || (m.lying && onBranch(m, env)) || m.calm > 0 || m.health > m.maxHealth * 0.5) return;
    for (const o of env.mobsNear(m.x, m.y, m.z, 10, 4, 10)) if (o.alive && !o.baby && (o.type === 'lion' || o.type === 'tiger')) yield env.view(o);
  }, 9, 1, SPRINT));
  goals.add(9, new RestGoal(m, env, () => (onBranch(m, env) ? 1 / 30 : env.isDay() ? 1 / 900 : 0), 4));
  goals.add(10, new class extends LongJumpGoal { canUse(): boolean { return idle(this.m) && !this.m.baby && !this.m.lying && super.canUse(); } }(m, env, TREE_LEAP));
  goals.add(11, new StrollGoal(m, env, 0.9, 100));
  targets.add(3, new TerritoryGoal(m, env, () => (hungry(m) ? (env.isDay() ? 7 : 12) : 0)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env));
});

setMobGoals('cheetah', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new StalkGoal(m, env, 12, 32));
  // The dash: ten blocks a second, but only for five seconds.
  goals.add(2, new WildAttackGoal(m, env, 140));
  goals.add(2, new WarnGoal(m, env, { range: () => (homeOf(m, env) ? 7 : 3.5), close: 1.6, patience: 80, bold: () => youngBy(m, env) }));
  targets.add(3, new DefendGoal(m, env));
  goals.add(8, new AvoidEntityGoal(m, env, function* () {
    if (!idle(m) || m.tempted || m.calm > 0 || m.health > m.maxHealth * 0.5) return;
    for (const o of env.mobsNear(m.x, m.y, m.z, 10, 4, 10)) if (o.alive && !o.baby && (o.type === 'lion' || o.type === 'tiger')) yield env.view(o);
  }, 10, 1.1, SPRINT));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 1200 : 1 / 300), 10));
  goals.add(10, new StrollGoal(m, env, 0.9, 120));
  targets.add(4, new HuntGoal(m, env, () => env.isDay()));
});

setMobGoals('bear', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new MaulGoal(m, env, 300));
  goals.add(2, new WarnGoal(m, env, { range: () => (youngBy(m, env) ? 10 : 6.5), close: 2.6, patience: 90, bold: () => youngBy(m, env) }));
  goals.add(8, new ScavengeGoal(m, env));
  goals.add(8, new BerryGoal(m, env));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 0 : 1 / 500), 8));
  goals.add(10, new StrollGoal(m, env, 0.9));
  targets.add(3, new DefendGoal(m, env));
  // Roused, it takes whoever else is right beside it for one of them.
  targets.add(3, new TerritoryGoal(m, env, () => (m.angerTime > 0 ? 4 : 0)));
  targets.add(4, new HuntGoal(m, env));
});

setMobGoals('elephant', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new ChargeGoal(m, env, 24, 120));
  goals.add(2, new WildAttackGoal(m, env, 240));
  goals.add(2, new WarnGoal(m, env, { range: () => (youngBy(m, env, 12) ? 9 : 5), close: 2.2, patience: 80, bold: () => youngBy(m, env, 12) }));
  goals.add(8, new HerdGoal(m, env, 12));
  goals.add(9, new BrowseGoal(m, env, 2, 5));
  goals.add(9, new DisplayGoal(m, env, 2400, 50));
  goals.add(10, new StrollGoal(m, env, 0.9, 140));
  targets.add(3, new DefendGoal(m, env));
});

setMobGoals('giraffe', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new LashOutGoal(m, env));
  goals.add(2, new WildAttackGoal(m, env, 120)); // only a mother with a calf by her
  goals.add(2, new WarnGoal(m, env, { range: () => (homeOf(m, env) ? 5 : 0), close: 0, patience: 80, bold: () => false }));
  targets.add(3, new DefendGoal(m, env, false));
  goals.add(8, new HerdGoal(m, env, 14));
  goals.add(9, new BrowseGoal(m, env, 4, 6.5));
  goals.add(10, new StrollGoal(m, env, 0.9, 130));
});

setMobGoals('gorilla', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new WildAttackGoal(m, env, 200));
  // The silverback stands up to people early; the others only when they are nearly touched.
  goals.add(2, new WarnGoal(m, env, { range: () => (m.variant === 'silverback' ? 7 : homeOf(m, env) ? 5 : 3), close: 2.2, patience: 100, bold: () => youngBy(m, env, 6) }));
  // One that was driven out keeps his distance, until he comes to try again.
  goals.add(7, new AvoidEntityGoal(m, env, function* () { const l = m.outcast && m.rivalWait > 0 && idle(m) ? leaderOf(m, env, 16) : null; if (l) yield env.view(l); }, 14, 1, 1.2));
  goals.add(8, new HerdGoal(m, env, 7));
  goals.add(9, new BrowseGoal(m, env, 0, 2.5));
  goals.add(9, new DisplayGoal(m, env, 1500, 50, () => m.variant === 'silverback'));
  goals.add(9, new RestGoal(m, env, () => 1 / 1200, 4));
  goals.add(10, new StrollGoal(m, env, 0.9));
  targets.add(3, new DefendGoal(m, env));
});

setMobGoals('hyena', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new LashOutGoal(m, env));
  goals.add(2, new WildAttackGoal(m, env, 300));
  // A pack giggles at whoever pushes in on it, and turns on them if they still come on.
  goals.add(3, new WarnGoal(m, env, { range: () => (packSize(m, env) >= 3 ? 4 : 0), close: 1.2, patience: 80, bold: () => false }));
  goals.add(8, new AvoidEntityGoal(m, env, function* () {
    if (m.target !== null || packSize(m, env) >= 4) return;
    for (const o of env.mobsNear(m.x, m.y, m.z, 10, 4, 10)) if (o.alive && !o.baby && (o.type === 'lion' || o.type === 'tiger' || o.type === 'bear')) yield env.view(o);
    if (packSize(m, env) < 3 && m.calm <= 0) yield* env.players();
  }, 7, 1.1, SPRINT));
  goals.add(10, new HerdGoal(m, env, 8));
  goals.add(11, new StrollGoal(m, env, 1, 80));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env, () => packSize(m, env) >= 2));
});

setMobGoals('bison', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new ChargeGoal(m, env, 14, 80));
  goals.add(2, new WildAttackGoal(m, env, 200));
  goals.add(2, new WarnGoal(m, env, { range: () => (youngBy(m, env) ? 6 : 3.2), close: 1.6, patience: 60, bold: () => youngBy(m, env) }));
  goals.add(8, new HerdGoal(m, env, 10));
  goals.add(9, new GrazeGoal(m, env));
  goals.add(9, new RestGoal(m, env, () => (env.isDay() ? 1 / 4000 : 1 / 700), 4));
  goals.add(10, new StrollGoal(m, env, 0.9, 140));
  targets.add(3, new DefendGoal(m, env));
});

setMobGoals('hippo', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new WildAttackGoal(m, env, 240));
  // Its water and its banks are its own: it yawns at whoever comes near, and does not yawn for long. Away from them it wants no trouble.
  goals.add(2, new WarnGoal(m, env, { range: () => (m.inWater ? 8 : youngBy(m, env) ? 7 : byWater(m, env) ? 6 : 0), close: 2.4, patience: 50, bold: () => true }));
  goals.add(8, new BathGoal(m, env, 1, 100));
  goals.add(8, new AshoreGoal(m, env, 0.6, 200));
  goals.add(9, new GrazeGoal(m, env, () => !env.isDay()));
  goals.add(9, new DisplayGoal(m, env, 1600, 50, () => m.inWater));
  goals.add(10, new SwimStrollGoal(m, env, 0.4, 140));
  goals.add(10, dry(m, env, 0.9));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new TurfGoal(m, env));
});

/** Crocodiles lie in the sun for one half of each two minutes of the day, and are in the water for the rest. */
export const basks = (m: Mob, env: MobEnv): boolean => env.isDay() && (Math.floor(m.age / 1200) + m.id) % 2 === 0;
export class SlipInGoal extends FindWaterGoal {
  protected wanted(): boolean { return idle(this.m) && !basks(this.m, this.env) && super.wanted(); }
}
export class HaulOutGoal extends FindLandGoal {
  protected wanted(): boolean { return idle(this.m) && basks(this.m, this.env) && super.wanted(); }
}

setMobGoals('crocodile', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new PounceGoal(m, env, 1.8, 4, 0.34, true)); // out of the water at whoever stands on the bank
  goals.add(2, new WildAttackGoal(m, env, 140));
  goals.add(2, new WarnGoal(m, env, { range: () => (m.inWater ? 0 : youngBy(m, env) ? 7 : 4), close: 2, patience: 60, bold: () => youngBy(m, env) }));
  goals.add(8, new SlipInGoal(m, env, 1, 100));
  goals.add(8, new HaulOutGoal(m, env, 0.7, 160));
  goals.add(9, new RestGoal(m, env, () => (basks(m, env) ? 1 / 100 : 0), 5));
  goals.add(9, new DisplayGoal(m, env, 2400, 40, () => !m.inWater && env.isDay())); // cools itself with its mouth open
  goals.add(10, new SwimStrollGoal(m, env, 0.5, 160));
  goals.add(10, dry(m, env, 0.8, 160));
  // Its water is an ambush: it goes for whoever comes near, from farther when hungry. On land it wants to be let alone.
  targets.add(3, new TerritoryGoal(m, env, () => (m.inWater ? (hungry(m) ? 10 : 5) : youngBy(m, env) ? 6 : 0)));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env, () => byWater(m, env)));
});

/** Blood in the water: a swimmer who is hurt is noticed from far off, and gets no circling first. */
class BloodGoal extends TerritoryGoal {
  protected accepts(p: MobPlayer): boolean { return this.env.inWater(p) && (p.health ?? 20) <= 10; }
}
/** A shark goes round a swimmer, closer each time, before it makes up its mind. */
class CircleGoal extends Goal {
  readonly flags = MOVE;
  private who: string | null = null;
  private left = 0;
  private angle = 0;
  private wait = 0;
  private swimmer(r: number): MobPlayer | null {
    let best: MobPlayer | null = null, d = r * r;
    for (const p of this.env.players()) if (p.attackable && dist2(this.m, p) < d && this.env.inWater(p) && this.env.canSee(this.m, p.x, p.eyeY, p.z)) { best = p; d = dist2(this.m, p); }
    return best;
  }
  canUse(): boolean {
    const m = this.m;
    if (m.baby || !m.inWater || m.age < this.wait || m.calm > 0 || m.inLove > 0 || !idle(m) || Math.floor(this.env.rand() * 10) !== 0) return false;
    const p = this.swimmer(18 * daring(this.env));
    this.who = p?.id ?? null;
    return p !== null;
  }
  canContinue(): boolean { const p = this.env.player(this.who!); return this.left > 0 && idle(this.m) && !!p && p.attackable && this.env.inWater(p) && dist2(this.m, p) < 700; }
  start(): void { const p = this.env.player(this.who!)!; this.left = 100 + Math.floor(this.env.rand() * 80); this.angle = Math.atan2(this.m.z - p.z, this.m.x - p.x); }
  stop(): void { this.m.stopNavigation(); this.wait = this.m.age + 200; }
  tick(): void {
    const m = this.m, p = this.env.player(this.who!)!;
    this.left--;
    if (m.age % 6 === 0) {
      this.angle += 0.45;
      const r = 4.5 + this.left / 45;
      m.navigateTo(this.env.world, p.x + Math.cos(this.angle) * r, p.y, p.z + Math.sin(this.angle) * r, 1.1);
    }
    if (this.left > 0 || peaceful(this.env)) return;
    // Fed and left alone it loses interest; hungry, or crowded, it comes in.
    if (hungry(m) || dist2(m, p) < 30) { m.target = p.id; this.env.event(m, 'warn'); }
  }
}

setMobGoals('shark', (m, env, goals, targets) => {
  common(m, env, goals, targets);
  goals.add(1, new PounceGoal(m, env, 1.8, 4.5, 0.16, true));
  goals.add(2, new WildAttackGoal(m, env, 300));
  goals.add(5, new CircleGoal(m, env));
  goals.add(10, new SwimStrollGoal(m, env, 1, 20));
  targets.add(3, new BloodGoal(m, env, () => 22));
  targets.add(3, new DefendGoal(m, env));
  targets.add(4, new HuntGoal(m, env));
});

/** A shark lets go of what has got out of the water, and a crocodile of what has led it away from there. */
function outOfReach(m: Mob, env: MobEnv): void {
  const t = targetOf(m, env);
  if (!t || (SEA.has(m.type) ? env.inWater(t) : (m.age + m.id) % 10 !== 0 ? m.outOfReach === 0 : byWater(m, env))) { m.outOfReach = 0; return; }
  if (++m.outOfReach < (SEA.has(m.type) ? 40 : 120)) return;
  m.target = m.lastHurtBy = m.angryAt = null;
  m.angerTime = m.outOfReach = 0;
  m.calm = Math.max(m.calm, 100);
}

/** Two of a kind are done with it. Among gorillas it was about the troop: who beats the leader is the leader, and the old one has to go. */
function decided(won: Mob, lost: Mob): void {
  if (won.type !== 'gorilla' || lost.type !== 'gorilla') return;
  lost.rivalWait = 24000;
  if (leads(won) || !leads(lost)) return;
  lead(won);
  lost.outcast = true;
}

// --- Each tick ------------------------------------------------------------------------------

/** What does not hang on a goal: Peaceful first of all, meals, letting go of those who got away, and what an elephant walks through. */
export function tickWild(m: Mob, env: MobEnv): void {
  if (SEA.has(m.type) || m.type === 'crocodile') outOfReach(m, env);
  if (peaceful(env)) {
    if (m.target !== null && !m.target.startsWith('mob:')) { m.target = null; m.aggressive = false; m.standing = m.crouching = false; }
    if (m.angryAt !== null && !m.angryAt.startsWith('mob:')) { m.angryAt = null; m.angerTime = 0; }
  }
  tickFamily(m, env);
  // Driven out, and nobody leads here: these are his now.
  if (m.outcast && (m.age + m.id) % 200 === 0 && !leaderOf(m, env, 48)) for (const o of kin(m, env, 24)) if (o.variant === 'black') { lead(m); break; }
  if (m.guarding > 0) {
    m.guarding--;
    if (m.target === null) m.guarding = Math.min(m.guarding, 40);
    else if (m.age % 10 === 0) {
      // Driven off is good enough: back to the young.
      const t = env.player(m.target), y = homeOf(m, env);
      if (t && y && dist2(y, t) > LEASH_RANGE ** 2) { m.target = m.lastHurtBy = m.angryAt = null; m.angerTime = 0; m.guarding = 0; m.calm = Math.max(m.calm, 100); m.aggressive = m.standing = false; }
    }
  }
  // A young one that something is after makes for its mother before it is caught.
  if (m.baby && !m.fleeing && (m.age + m.id) % 10 === 0) for (const o of env.mobsNear(m.x, m.y, m.z, 12, 6, 12)) if (o.alive && o.target === `mob:${m.id}`) { m.fleeing = { from: `mob:${o.id}`, ticks: 80 }; break; }
  if (m.jumpWait > 0) m.jumpWait--;
  if (m.bout !== null && m.target === null && m.lastHurtBy === null) m.bout = null;
  if (m.mortal !== null && m.target !== m.mortal && m.lastHurtBy === null) m.mortal = null;
  if (m.eating && (++m.munchTime > MEAL_TICKS || m.target !== null)) { m.eating = false; m.munchTime = 0; }
  if (m.target !== null) {
    m.lying = false;
    const t = env.player(m.target);
    if (!t || !t.attackable || dist2(m, t) > (m.followRange * 1.3) ** 2) m.target = null;
    else if (t.mob && m.guarding <= 0 && !preysOn(m, t.mob) && yields(t.mob, env, m) && (t.mob.health < t.mob.maxHealth * 0.5 || dist2(m, t) > (t.mob.lastHurtBy === `mob:${m.id}` ? 36 : 196))) {
      // A rival that runs, and has felt it or got away, has lost: it lets it go, and says so.
      m.target = m.lastHurtBy = m.angryAt = null;
      m.angerTime = 0;
      m.aggressive = m.standing = m.crouching = m.sprinting = false;
      m.calm = Math.max(m.calm, 300);
      m.roar = 50;
      m.stopNavigation();
      decided(m, t.mob);
    }
    else if (beaten(m, env, t)) {
      // It has had enough, and is off.
      m.target = null; m.angryAt = null; m.angerTime = 0;
      m.aggressive = m.standing = m.crouching = false;
      m.calm = Math.max(m.calm, 400); m.huntWait = Math.max(m.huntWait, 600);
      m.fleeing = { from: t.id, ticks: 160 };
    } else if (m.age % 5 === 0) {
      // Behind a hill or a wall it soon loses whoever it was after.
      m.blind = env.canSee(m, t.x, t.eyeY, t.z) ? 0 : m.blind + 5;
      if (m.blind > 100) { m.target = null; m.lastHurtBy = null; m.blind = 0; }
    }
  }
  if (m.type === 'elephant' && !m.baby && m.horizontalCollision && env.griefing && m.navigating) {
    const r = m.width / 2 + 0.35;
    let broken = 0;
    for (let y = Math.floor(m.y + 0.5); y <= Math.floor(m.y + m.height) && broken < 3; y++) {
      for (let z = Math.floor(m.z - r); z <= Math.floor(m.z + r) && broken < 3; z++) for (let x = Math.floor(m.x - r); x <= Math.floor(m.x + r) && broken < 3; x++) if (breakLeaf(env, x, y, z)) broken++;
    }
  }
}

/** How a blow from a big animal sends its victim flying: out by the first, up by the second, in blocks a tick. */
const THROW: Partial<Record<Beast, readonly [number, number]>> = { elephant: [0.9, 0.5], bison: [0.7, 0.35], giraffe: [0.7, 0.3], gorilla: [0.55, 0.25], hippo: [0.4, 0.15], bear: [0.3, 0.1], crocodile: [0.3, 0.1], shark: [0.25, 0.2], rhino: [0.85, 0.45], orca: [0.3, 0.45], blue_whale: [1.3, 0.75], polar_bear: [0.5, 0.2], elephant_seal: [0.6, 0.25] };
/** The same for a special attack, as a multiple of that. */
const SPECIAL_THROW: Partial<Record<Beast, readonly [number, number]>> = { bison: [0.6, 2.4], giraffe: [1.7, 1.4], bear: [1.6, 1.5], elephant: [0.7, 0.4], gorilla: [0, 0], hippo: [0.5, 1], crocodile: [-1.5, 1], shark: [0.8, 3], rhino: [0.9, 1.9], orca: [0.5, 2.6], blue_whale: [1.3, 1.4], polar_bear: [1.5, 1.6], elephant_seal: [1.4, 1.3] };
export function wildThrow(m: Mob, x: number, z: number, steady: number): [number, number, number] | null {
  const t = THROW[m.type as Beast], k = 1 - steady;
  if (!t || m.baby || k <= 0) return null;
  const dx = x - m.x, dz = z - m.z, l = Math.hypot(dx, dz) || 1;
  // Special: a crocodile drags its victim to it, a shark and a bison toss it up, a giraffe kicks it away, those that hold on do neither.
  const sp = m.special ? SPECIAL_THROW[m.type as Beast] ?? [1, 1] : [1, 1];
  return [dx / l * t[0] * k * sp[0], t[1] * k * sp[1], dz / l * t[0] * k * sp[0]];
}

// --- Where they come up ------------------------------------------------------------------------

/** One look for each: the first of a pride has a mane, the second is a lioness, and of the others one in five has one; the first of a troop of gorillas is its silverback, the second a mother, and of the others a third are young males. */
export function wildVariant(type: string, nth: number, rand: () => number): string {
  if (type === 'lion') return nth === 0 || (nth > 1 && rand() < 0.2) ? 'male' : 'female';
  if (type === 'gorilla') return nth === 0 ? 'silverback' : nth === 1 || rand() < 0.65 ? 'black' : 'blackback';
  if (type === 'elephant') return nth !== 0 && rand() < 0.4 ? 'bull' : 'cow';
  if (type === 'elephant_seal') return nth === 0 || (nth > 1 && rand() < 0.15) ? 'bull' : 'cow'; // one to a beach and his cows, and now and then one who would like to be him
  if (type === 'jaguar') return rand() < BLACK_JAGUAR ? 'black' : 'spotted';
  return '';
}

/** One jaguar in fifty is born black. */
export const BLACK_JAGUAR = 1 / 50;
/** What a young one of these two looks like. (With a black jaguar for a parent every other cub is black too.) */
export const wildYoungOf = (a: Mob, b: Mob, rand: () => number): string => ((a.variant === 'black' || b.variant === 'black') && a.type === 'jaguar' && rand() < 0.5 ? 'black' : wildVariant(a.type, 2, rand));

/** How likely each after the first of a group is young: of those that live alone, only a mother has company. */
export const WILD_YOUNG: Partial<Record<string, number>> = { lion: 0.25, elephant: 0.3, giraffe: 0.25, gorilla: 0.25, bison: 0.2, hippo: 0.25, hyena: 0.2, crocodile: 0.3, shark: 0.3, bear: 1, tiger: 1, leopard: 1, cheetah: 0.8, rhino: 0.6, jaguar: 1, anaconda: 0.4, orca: 0.25, eagle: 0.3, blue_whale: 1, snow_leopard: 1, elephant_seal: 0.3 };

const WARM = /savanna|jungle|swamp|desert/;
/**
 * Is this a place for one of the wildlife, over and above its biome and the
 * ground? Hippos and elephant seals want water within a few steps, and in rivers only where
 * they run through warm country; the seals on sandy beaches only where no
 * warm country is near.
 */
export function wildPlace(type: string, w: World, x: number, y: number, z: number, biomeAt: (x: number, z: number) => string | null): boolean {
  if (type !== 'hippo' && type !== 'crocodile' && type !== 'anaconda' && type !== 'elephant_seal') return true;
  let wet = false;
  for (let dz = -6; dz <= 6 && !wet; dz += 2) for (let dx = -6; dx <= 6 && !wet; dx += 2) for (let dy = -1; dy <= 1; dy++) if (FLUID_KIND[w.getBlockOr(x + dx, y + dy, z + dz, AIR)] === FLUID_WATER) { wet = true; break; }
  if (!wet) return false;
  const beach = type === 'elephant_seal';
  if (biomeAt(x, z) !== (beach ? 'beach' : 'river')) return true;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, r = i % 2 ? 24 : 44, b = biomeAt(Math.floor(x + Math.cos(a) * r), Math.floor(z + Math.sin(a) * r));
    if (b && WARM.test(b)) return !beach;
  }
  return beach;
}
