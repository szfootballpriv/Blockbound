import type { MobType } from '../../mobs/defs';
import { LOVE_TICKS, type Mob } from './Mob';
import type { MobEnv } from './goals';

/**
 * Families among the wildlife. Each animal that has a mother, a father or
 * young carries a tag of its own that is saved with it, and its young carry
 * those of their parents: so a family knows itself again after a world was
 * closed and opened, when every mob has got another number. The young of a
 * group that comes up together belong to its first female; an orphan of a
 * kind that lives in herds is taken in by another of the herd.
 */

/** The most in one litter; the others have one at a time. */
const LITTER: Partial<Record<MobType, number>> = { lion: 3, tiger: 3, cheetah: 3, leopard: 2, hyena: 2, bear: 2, crocodile: 3, shark: 2, jaguar: 2, anaconda: 4, eagle: 2, snow_leopard: 2, polar_bear: 2 };
/** Lives in a herd, a pride, a troop or a pack: more of a kind in one place, and nobody's young are left alone. */
const SOCIAL: ReadonlySet<string> = new Set(['lion', 'elephant', 'giraffe', 'gorilla', 'hyena', 'bison', 'hippo', 'orca', 'elephant_seal']);
/** How many of a kind there may be about before no more are born by themselves. */
const CROWD = { social: 9, alone: 4 };
/** Ticks before a pair that had young by itself may again: two days at least. */
export const REARING_TICKS = 48000;
/** How far off one of a family is still with it. */
export const FAMILY_RANGE = 24;

export const isSocial = (m: Mob): boolean => SOCIAL.has(m.type);
/** Which it is, where one can tell: a mane, long tusks, a grey back. */
const sexOf = (m: Mob): 'male' | 'female' | null => (m.type === 'lion' ? (m.variant === 'male' ? 'male' : 'female') : m.type === 'gorilla' ? (m.variant === 'black' ? 'female' : 'male') : m.type === 'elephant' || m.type === 'elephant_seal' ? (m.variant === 'bull' ? 'male' : 'female') : null);
/** Does this one lead its troop? The silverback, unless he was driven out of it. */
export const leads = (m: Mob): boolean => m.type === 'gorilla' && m.variant === 'silverback' && !m.outcast && !m.baby;
/** Whom a gorilla keeps to: the nearest silverback that leads. */
export function leaderOf(m: Mob, env: Pick<MobEnv, 'mobsNear'>, r = 40): Mob | null {
  let best: Mob | null = null;
  for (const o of near(m, env, r)) if (leads(o) && (!best || d2(m, o) < d2(m, best))) best = o;
  return best;
}
/** Take over a troop. */
export function lead(m: Mob): void {
  m.outcast = false;
  if (m.variant !== 'silverback') { m.variant = 'silverback'; m.extraVersion++; }
}
/** The leader is dead: the nearest of the males has the troop now. */
export function succeed(dead: Mob, env: Pick<MobEnv, 'mobsNear'>): void {
  if (!leads(dead) || leaderOf(dead, env)) return;
  let heir: Mob | null = null;
  for (const o of near(dead, env, 40)) if (!o.baby && sexOf(o) === 'male' && (!heir || d2(dead, o) < d2(dead, heir))) heir = o;
  if (heir) lead(heir);
}
/** Where one can tell them apart (lions, elephants, gorillas), only a male and a female have young. (The other kinds may, whichever two are fed.) */
export const wrongPair = (a: Mob, b: Mob): boolean => a.type === b.type && sexOf(a) !== null && sexOf(a) === sexOf(b);
const tagOf = (m: Mob): string => m.tag ||= Math.random().toString(36).slice(2, 12) || 'a';

/** Make `child` the young of `a` and, if there is one, `b`. */
export function bond(child: Mob, a: Mob, b: Mob | null): void {
  if (b && sexOf(a) === 'male' && sexOf(b) !== 'male') [a, b] = [b, a];
  child.mother = tagOf(a);
  child.father = b ? tagOf(b) : '';
}
export const isParent = (o: Mob, child: Mob): boolean => o.tag !== '' && (o.tag === child.mother || o.tag === child.father);
const related = (a: Mob, b: Mob): boolean => isParent(a, b) || isParent(b, a) || (a.mother !== '' && a.mother === b.mother);

/** The young of a group that came up together get parents out of it. */
export function settle(group: readonly Mob[]): void {
  const grown = group.filter((m) => !m.baby);
  if (!grown.length) return;
  const mother = grown.find((m) => sexOf(m) !== 'male') ?? grown[0], father = grown.find((m) => m !== mother && sexOf(m) === 'male') ?? null;
  for (const m of group) if (m.baby) bond(m, mother, father);
}

export function* near(m: Mob, env: Pick<MobEnv, 'mobsNear'>, r: number): Generator<Mob> {
  for (const o of env.mobsNear(m.x, m.y, m.z, r, 10, r)) if (o !== m && o.alive && o.type === m.type) yield o;
}
const d2 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** Whom a young one keeps to: its mother, else its father, else the nearest grown one. */
export function guardianOf(m: Mob, env: Pick<MobEnv, 'mobsNear'>): Mob | null {
  let best: Mob | null = null, score = Infinity;
  for (const o of near(m, env, FAMILY_RANGE)) {
    if (o.baby) continue;
    const s = d2(m, o) + (m.mother && o.tag === m.mother ? 0 : m.father && o.tag === m.father ? 1e4 : 2e4);
    if (s < score) { score = s; best = o; }
  }
  return best;
}
/** The nearest of its own young. */
export function childOf(m: Mob, env: Pick<MobEnv, 'mobsNear'>, r = FAMILY_RANGE): Mob | null {
  if (!m.tag || m.baby) return null;
  let best: Mob | null = null, bestD = Infinity;
  for (const o of near(m, env, r)) if (o.baby && isParent(m, o) && d2(m, o) < bestD) { best = o; bestD = d2(m, o); }
  return best;
}

/** Now and then: one without parents is taken in, by whoever of its kind is about. */
export function tickFamily(m: Mob, env: MobEnv): void {
  if (!m.baby || (m.age + m.id) % 40 !== 0) return;
  let other: Mob | null = null;
  for (const o of near(m, env, FAMILY_RANGE)) {
    if (o.baby) continue;
    if (isParent(o, m)) return;
    if (!other || (sexOf(o) !== 'male' && sexOf(other) === 'male') || (sexOf(o) === sexOf(other) && d2(m, o) < d2(m, other))) other = o;
  }
  if (other && (m.mother === '' || isSocial(m))) bond(m, other, null);
}

/** Is it in a state to look for a mate? Fed, well, at peace, without young of its own at heel. */
function fit(m: Mob, env: MobEnv): boolean {
  // (In a troop of gorillas only the leader has young.)
  return m.alive && !m.baby && !m.noAi && (m.type !== 'gorilla' || m.variant === 'black' || leads(m)) && m.growAge === 0 && m.inLove <= 0 && m.target === null && m.lastHurtBy === null && !m.fleeing && !m.leash && !m.vehicle && m.fire <= 0
    && m.health >= m.maxHealth * 0.8 && childOf(m, env) === null;
}
/**
 * Left to themselves they pair off too, now and then, where there is room
 * for more of them. True when these two have found each other.
 */
export function court(m: Mob, env: MobEnv, chance = 1 / 45): boolean {
  if ((m.age + m.id) % 200 !== 0 || env.rand() >= chance || !fit(m, env)) return false;
  let kin = 1, mate: Mob | null = null;
  for (const o of near(m, env, 40)) {
    kin++;
    if (d2(m, o) > 15 * 15 || related(m, o) || (sexOf(m) !== null && sexOf(m) === sexOf(o)) || !fit(o, env)) continue;
    if (!mate || d2(m, o) < d2(m, mate)) mate = o;
  }
  if (!mate || kin >= (isSocial(m) ? CROWD.social : CROWD.alone)) return false;
  for (const o of [m, mate]) { o.inLove = LOVE_TICKS; o.loveCause = null; o.lying = false; env.event(o, 'love'); }
  return true;
}
/** How many are born at once. */
export const litter = (type: MobType, rand: () => number): number => 1 + Math.floor(rand() * (LITTER[type] ?? 1));

/** A troop without a silverback gets one when a young one grows up. */
export function comeOfAge(m: Mob, env: MobEnv): void {
  if (m.type !== 'gorilla' || m.variant === 'silverback') return;
  if (!leaderOf(m, env)) lead(m);
}
