/**
 * Experience as Java Edition counts it (vanilla Player and ExperienceOrb):
 * what each level costs, how points turn into levels, and how an amount
 * splits into orbs. Shared by the server, the screens and the tests.
 */
export interface XpState {
  /** Whole levels: what enchanting and anvils spend. */
  level: number;
  /** How far to the next level, 0 up to (not reaching) 1. */
  progress: number;
  /** Points ever collected in this life (vanilla totalExperience, the score on the death screen). */
  total: number;
}

/** Most levels anyone can have (kept well inside whole numbers). */
export const MAX_LEVEL = 21_863;

/** Points from `level` to the next (vanilla Player.getXpNeededForNextLevel). */
export function xpForNext(level: number): number {
  return level >= 30 ? 112 + (level - 30) * 9 : level >= 15 ? 37 + (level - 15) * 5 : 7 + level * 2;
}

/** Points it takes to reach `level` from nothing. */
export function xpToReach(level: number): number {
  let n = 0;
  for (let l = 0; l < level; l++) n += xpForNext(l);
  return n;
}

/** Add (or take) whole levels, keeping the progress (vanilla giveExperienceLevels). */
export function addLevels(s: XpState, levels: number): void {
  s.level = Math.min(MAX_LEVEL, s.level + levels);
  if (s.level < 0) { s.level = 0; s.progress = 0; s.total = 0; }
}

/** Add (or take) points (vanilla Player.giveExperiencePoints). Returns the levels gained. */
export function addPoints(s: XpState, points: number): number {
  const before = s.level;
  s.progress += points / xpForNext(s.level);
  s.total = Math.max(0, Math.min(2147483647, s.total + points));
  while (s.progress < 0) {
    const back = s.progress * xpForNext(s.level);
    if (s.level > 0) {
      addLevels(s, -1);
      s.progress = 1 + back / xpForNext(s.level);
    } else {
      addLevels(s, -1);
      s.progress = 0;
    }
  }
  // (A hair under a whole level is one: the last point must not be lost to rounding.)
  while (s.progress >= 1 - 1e-9) {
    const over = Math.max(0, s.progress - 1) * xpForNext(s.level);
    addLevels(s, 1);
    s.progress = over / xpForNext(s.level);
    if (s.level >= MAX_LEVEL) { s.progress = 0; break; }
  }
  return s.level - before;
}

/** What someone leaves behind when they die (vanilla getExperienceReward): 7 points a level, 100 at most. */
export const deathXp = (level: number): number => Math.min(level * 7, 100);

/** Orb sizes, largest first (vanilla ExperienceOrb.getExperienceValue). */
export const ORB_SIZES = [2477, 1237, 617, 307, 149, 73, 37, 17, 7, 3, 1] as const;

/** The largest orb an amount makes. */
export function orbValue(amount: number): number {
  for (const v of ORB_SIZES) if (amount >= v) return v;
  return 1;
}

/** Which of the eleven pictures an orb of this value has, 0 (smallest) to 10 (vanilla getIcon). */
export function orbIcon(value: number): number {
  for (let i = 0; i < ORB_SIZES.length; i++) if (value >= ORB_SIZES[i]) return 10 - i;
  return 0;
}

/** Split an amount into orbs (vanilla ExperienceOrb.award). */
export function splitXp(amount: number): number[] {
  const out: number[] = [];
  let n = Math.floor(amount);
  while (n > 0) { const v = orbValue(n); out.push(v); n -= v; }
  return out;
}
