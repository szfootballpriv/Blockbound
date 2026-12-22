import type { World } from '../../world/World';
import { IS_FENCE } from '../../world/blocks';
import { Goal, MOVE, type MobEnv } from './goals';
import type { Mob } from './Mob';

/**
 * Leads (vanilla Leashable and LeashFenceKnotEntity): a mob on one keeps
 * within a couple of blocks of whoever holds it, is dragged along past six
 * and breaks free past twelve. The other end is a player, a fence with a
 * knot round it, or another mob; a knot exists only as long as something is
 * tied to it. Llamas fall in behind a leashed llama by themselves.
 */

/** The other end: a player's id, `knot:x,y,z` or `mob:<id>`; `at` finds a saved holder that was a mob. */
export interface Leash {
  holder: string;
  /** Ticks its holder has been missing (still loading, or a player who left). */
  lost: number;
  at?: { x: number; y: number; z: number };
}
export interface SavedLeash { player?: string; knot?: [number, number, number]; mob?: [number, number, number] }

/** vanilla leashElasticDistance and leashSnapDistance. */
export const LEASH_SLACK = 6;
export const LEASH_SNAP = 12;
/** How long a lead waits for a holder who is not there (vanilla: 100 ticks after loading). */
const WAIT = 100;

export const knotId = (x: number, y: number, z: number) => `knot:${x},${y},${z}`;
export function knotAt(holder: string): [number, number, number] | null {
  const m = /^knot:(-?\d+),(-?\d+),(-?\d+)$/.exec(holder);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** vanilla canBeLeashed: no monsters, no angry wolves, and a few that will not have it. */
export function canLeash(m: Mob): boolean {
  return m.alive && m.def.leashable && !(m.type === 'wolf' && m.angry);
}

export interface LeashWorld {
  world: World;
  mobs: ReadonlyMap<number, Mob>;
  /** Where a player is; 'gone' when dead, null when not here. */
  holderPlayer(id: string): { x: number; y: number; z: number; riding: number | null } | 'gone' | null;
}

/** Where the holder of a mob's lead is, 'gone' when it no longer holds, or null while it is not here. */
export function holderOf(m: Mob, w: LeashWorld): { x: number; y: number; z: number; width: number } | 'gone' | null {
  const l = m.leash!;
  const knot = knotAt(l.holder);
  if (knot) {
    if (!w.world.isLoadedAt(knot[0], knot[2])) return null;
    return IS_FENCE[w.world.getBlock(...knot)] ? { x: knot[0] + 0.5, y: knot[1] + 0.375, z: knot[2] + 0.5, width: 0.375 } : 'gone';
  }
  if (l.at) {
    // A saved end that was a mob: whichever stands where it stood.
    for (const o of w.mobs.values()) {
      if (o !== m && o.alive && Math.abs(o.x - l.at.x) < 0.75 && Math.abs(o.y - l.at.y) < 1 && Math.abs(o.z - l.at.z) < 0.75) {
        l.holder = `mob:${o.id}`; l.at = undefined; m.extraVersion++;
        return { x: o.x, y: o.y, z: o.z, width: o.width };
      }
    }
    return null;
  }
  if (l.holder.startsWith('mob:')) {
    const o = w.mobs.get(Number(l.holder.slice(4)));
    return o?.alive ? { x: o.x, y: o.y, z: o.z, width: o.width } : 'gone';
  }
  const p = w.holderPlayer(l.holder);
  if (p && p !== 'gone' && p.riding === m.id) return { x: m.x, y: m.y, z: m.z, width: 0 };
  return p && p !== 'gone' ? { ...p, width: 0.6 } : p;
}

/**
 * One tick on a lead (vanilla Leashable.tickLeash). Returns 'broken' when it
 * comes off, 'taut' when the mob is being dragged (it cannot walk by itself
 * then), else 'slack'.
 */
export function tickLeash(m: Mob, w: LeashWorld, panicking: boolean): 'broken' | 'taut' | 'slack' {
  const l = m.leash!, h = holderOf(m, w);
  if (h === 'gone' || (h === null && ++l.lost > WAIT)) return 'broken';
  if (h === null) return 'slack';
  l.lost = 0;
  const dx = h.x - m.x, dy = h.y - m.y, dz = h.z - m.z, d = Math.hypot(dx, dy, dz);
  if (d > LEASH_SNAP) return 'broken';
  if (d > LEASH_SLACK - h.width - m.width) {
    // A spring: the further out, the harder it pulls, and no swinging back past the holder.
    const over = d - (LEASH_SLACK - h.width - m.width), k = Math.min(0.22, over * 0.075) / d;
    m.vx = m.vx * 0.92 + dx * k; m.vy += dy * k + (m.onGround && over > 1.5 ? 0.06 : 0); m.vz = m.vz * 0.92 + dz * k;
    if (dy > 0) m.fallDistance = 0;
    m.stopNavigation();
    m.yaw = m.headYaw = Math.atan2(-dx, -dz);
    return 'taut';
  }
  // Close by it walks up to within two blocks (vanilla closeRangeLeashBehaviour).
  if (!panicking && !m.sitting && !m.sleeping && d > 2.4 && (!m.navigating || m.age % 10 === 0)) {
    const k = (d - 2) / d;
    m.navigateTo(w.world, m.x + dx * k, m.y + dy * k, m.z + dz * k, m.def.leashSpeed);
  }
  return 'slack';
}

export function saveLeash(m: Mob, mobs: ReadonlyMap<number, Mob> | null): SavedLeash | undefined {
  const l = m.leash;
  if (!l) return undefined;
  const knot = knotAt(l.holder);
  if (knot) return { knot };
  if (l.at) return { mob: [l.at.x, l.at.y, l.at.z] };
  if (l.holder.startsWith('mob:')) {
    const o = mobs?.get(Number(l.holder.slice(4))) ?? m.leashMob;
    return o ? { mob: [o.x, o.y, o.z] } : undefined;
  }
  return { player: l.holder };
}

export function loadLeash(s: SavedLeash | undefined): Leash | null {
  const three = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));
  if (!s || typeof s !== 'object') return null;
  if (typeof s.player === 'string' && !/^(mob|knot):/.test(s.player)) return { holder: s.player, lost: 0 };
  if (three(s.knot)) return { holder: knotId(...(s.knot.map(Math.floor) as [number, number, number])), lost: 0 };
  if (three(s.mob)) return { holder: 'mob:-1', lost: 0, at: { x: s.mob[0], y: s.mob[1], z: s.mob[2] } };
  return null;
}

// --- Caravans ---------------------------------------------------------------------

/** Does the llama at the front of this line hang on a lead (vanilla firstIsLeashed)? */
function ledFrom(m: Mob, n = 0): boolean {
  if (n > 8) return false;
  const head = m.caravanHead;
  return !!head && (head.leash !== null || ledFrom(head, n + 1));
}

export function leaveCaravan(m: Mob): void {
  if (m.caravanHead) { m.caravanHead.caravanTail = null; m.caravanHead = null; }
}

/** Fall in behind a leashed llama, or behind the last of its line (vanilla LlamaFollowCaravanGoal). */
export class CaravanGoal extends Goal {
  readonly flags = MOVE;
  private hurry = 1;
  private late = 0;
  constructor(m: Mob, env: MobEnv, private speed: number) { super(m, env); }

  canUse(): boolean {
    const m = this.m;
    if (m.leash || m.caravanHead || (m.age + m.id) % 5 !== 0) return false;
    let best: Mob | null = null, bestD = Infinity;
    const near = [...this.env.mobsNear(m.x, m.y, m.z, 9, 4, 9)].filter((o) => o !== m && o.alive && o.steed?.strength && !o.caravanTail);
    for (const joined of [true, false]) {
      for (const o of near) {
        if (joined ? !o.caravanHead : !o.leash) continue;
        const d = (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2;
        if (d < bestD) { bestD = d; best = o; }
      }
      if (best) break;
    }
    if (!best || bestD < 4 || (!best.leash && !ledFrom(best))) return false;
    // Never behind one of its own followers.
    for (let o: Mob | null = best, n = 0; o && n < 10; o = o.caravanHead, n++) if (o === m) return false;
    m.caravanHead = best;
    best.caravanTail = m;
    return true;
  }

  canContinue(): boolean {
    const m = this.m, head = m.caravanHead;
    if (!head?.alive || m.leash || !ledFrom(m)) return false;
    if ((head.x - m.x) ** 2 + (head.y - m.y) ** 2 + (head.z - m.z) ** 2 > 676) {
      if (this.hurry <= 1.5) { this.hurry *= 1.2; this.late = 40; return true; }
      if (this.late === 0) return false;
    }
    if (this.late > 0) this.late--;
    return true;
  }

  start(): void { this.hurry = 1; this.late = 0; }
  stop(): void { leaveCaravan(this.m); this.m.stopNavigation(); }

  tick(): void {
    const m = this.m, head = m.caravanHead;
    if (!head || (m.navigating && m.age % 5 !== 0)) return;
    const dx = head.x - m.x, dy = head.y - m.y, dz = head.z - m.z, d = Math.hypot(dx, dy, dz);
    if (d <= 2.2) { m.stopNavigation(); return; }
    const k = (d - 2) / d;
    m.navigateTo(this.env.world, m.x + dx * k, m.y + dy * k, m.z + dz * k, this.speed * this.hurry);
  }
}
