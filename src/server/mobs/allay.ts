import type { ItemStack } from '../../inventory/Inventory';
import { maxStack } from '../../inventory/Inventory';
import { Goal, LOOK, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, setMobGoals, type MobEnv } from './goals';
import type { Mob } from './Mob';
import { FlyWanderGoal } from './parrot';

/**
 * The allay (vanilla Allay and AllayAi): given something, it follows whoever
 * gave it, looks for more of the same lying about, and throws it to them, or
 * to a note block it heard. Near a jukebox that plays it dances, and an
 * amethyst shard given to it then makes two of it.
 */
export interface AllayMind {
  /** Who gave it what it holds. */
  liked: string | null;
  /** The note block it heard, and for how much longer it goes there (30 seconds). */
  note: { x: number; y: number; z: number; left: number } | null;
  /** Ticks before it picks things up again, and before there can be two of it. */
  wait: number;
  twin: number;
  dancing: boolean;
}
export const newAllay = (): AllayMind => ({ liked: null, note: null, wait: 0, twin: 0, dancing: false });
export const TWIN_TICKS = 6000, NOTE_TICKS = 600, EARS = 16, MUSIC = 10, SEEKS = 32, AFTER_THROW = 60;

/** Where it takes things (vanilla AllayAi.getItemDepositPosition). */
export function deposit(m: Mob, env: MobEnv): { x: number; y: number; z: number } | null {
  const a = m.allay!, n = a.note;
  if (n) return { x: n.x + 0.5, y: n.y + 1.25, z: n.z + 0.5 };
  const p = a.liked ? env.player(a.liked) : null;
  return p && (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 < 64 * 64 ? { x: p.x, y: p.eyeY - 0.3, z: p.z } : null;
}
/** How many of a stack it would still carry. */
export function allayRoom(m: Mob, st: ItemStack): number {
  const held = m.equipment.mainhand, got = m.pockets[0];
  if (!held || m.allay!.wait > 0 || st.item !== held.item || (st.data ?? 0) !== (held.data ?? 0)) return 0;
  return Math.max(0, maxStack(st.item) - (got?.count ?? 0));
}
const d2 = (m: Mob, p: { x: number; y: number; z: number }) => (p.x - m.x) ** 2 + (p.y - m.y - 0.3) ** 2 + (p.z - m.z) ** 2;

/** After more of what it holds (vanilla GoToWantedItem). */
class FetchGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  private look(): boolean {
    const m = this.m, home = deposit(m, this.env);
    this.to = null;
    if (!home) return false;
    let best = Infinity;
    for (const e of this.env.itemsNear(m.x, m.y, m.z, SEEKS, m.held!)) {
      const d = d2(m, e);
      if (d >= best || allayRoom(m, e.stack) <= 0 || d2({ ...home } as Mob, e) > SEEKS * SEEKS) continue;
      best = d; this.to = e;
    }
    return !!this.to;
  }
  canUse(): boolean { const m = this.m; return !!m.held && m.allay!.wait <= 0 && (m.age + m.id) % 10 === 0 && this.look(); }
  canContinue(): boolean { return this.to !== null && !!this.m.held && this.m.allay!.wait <= 0; }
  tick(): void {
    const m = this.m;
    if ((m.age + m.id) % 10 === 0 && !this.look()) return;
    if (this.to && (!m.navigating || m.age % 10 === 0)) m.navigateTo(this.env.world, this.to.x, this.to.y, this.to.z, 1.75);
  }
  stop(): void { this.to = null; this.m.stopNavigation(); }
}

/** With something in its pocket: to whom it is for, and throw it to them, one at a time (vanilla GoAndGiveItemsToTarget). */
class GiveGoal extends Goal {
  readonly flags = MOVE | LOOK;
  canUse(): boolean { return this.m.pockets.length > 0 && this.m.allay!.wait <= 0 && deposit(this.m, this.env) !== null; }
  canContinue(): boolean { return this.m.pockets.length > 0 && deposit(this.m, this.env) !== null; }
  tick(): void {
    const m = this.m, to = deposit(m, this.env)!;
    m.lookAt(to.x, to.y, to.z);
    if (d2(m, to) > 9 || !this.env.canSee(m, to.x, to.y, to.z)) { if (!m.navigating || m.age % 10 === 0) m.navigateTo(this.env.world, to.x, to.y, to.z, 2.25); return; }
    m.stopNavigation();
    const st = m.pockets[0];
    this.env.throwAt(m, to.x, to.y + 0.2, to.z, { ...st, count: 1 });
    if (--st.count <= 0) m.pockets.shift();
    this.env.sound(m, 'entity.allay.item_thrown', 0.6);
    m.allay!.wait = AFTER_THROW;
  }
  stop(): void { this.m.stopNavigation(); }
}

/** Never far from whoever it works for (vanilla StayCloseToTarget: from 16 blocks off to within 4). */
class StayCloseGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  canUse(): boolean { this.to = this.m.held ? deposit(this.m, this.env) : null; return !!this.to && d2(this.m, this.to) > 256; }
  canContinue(): boolean { this.to = deposit(this.m, this.env); return !!this.to && d2(this.m, this.to) > 16; }
  tick(): void { const m = this.m; if (!m.navigating || m.age % 10 === 0) m.navigateTo(this.env.world, this.to!.x, this.to!.y + 0.5, this.to!.z, 2.25); }
  stop(): void { this.m.stopNavigation(); }
}

setMobGoals('allay', (m, env, goals) => {
  goals.add(1, new PanicGoal(m, env, 2.5));
  goals.add(2, new GiveGoal(m, env));
  goals.add(3, new FetchGoal(m, env));
  goals.add(4, new StayCloseGoal(m, env));
  goals.add(6, new FlyWanderGoal(m, env, 1, false));
  goals.add(7, new LookAtPlayerGoal(m, env, 6));
  goals.add(8, new RandomLookAroundGoal(m, env));
});

/** Its clocks, its wounds (a point every half second), and whether there is music (vanilla Allay.aiStep). */
export function tickAllay(m: Mob, music: (x: number, y: number, z: number, r: number) => boolean, noteThere: (x: number, y: number, z: number) => boolean): void {
  const a = m.allay!;
  if (a.wait > 0) a.wait--;
  if (a.twin > 0) a.twin--;
  if (a.note && (--a.note.left <= 0 || !noteThere(a.note.x, a.note.y, a.note.z))) a.note = null;
  if (m.age % 10 === 0 && m.health < m.maxHealth) m.health = Math.min(m.maxHealth, m.health + 1);
  if ((m.age + m.id) % 20 === 0) { const on = music(m.x, m.y, m.z, MUSIC); if (on !== a.dancing) { a.dancing = on; m.extraVersion++; } }
}
/** A note block sounded within its hearing (vanilla AllayVibrationUser): it takes things there for the next half minute. */
export function hearsNote(m: Mob, x: number, y: number, z: number): void {
  const a = m.allay!;
  if ((x + 0.5 - m.x) ** 2 + (y + 0.5 - m.y) ** 2 + (z + 0.5 - m.z) ** 2 > EARS * EARS) return;
  if (a.note && (a.note.x !== x || a.note.y !== y || a.note.z !== z)) return;
  a.note = { x, y, z, left: NOTE_TICKS };
}
