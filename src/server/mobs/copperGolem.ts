import { AIR } from '../../world/blocks';
import type { ItemStack } from '../../inventory/Inventory';
import { FloatGoal, Goal, LOOK, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv } from './goals';
import type { Mob } from './Mob';
import { DoorGoal } from './villager';

/**
 * The copper golem (vanilla CopperGolem, CopperGolemAi and
 * TransportItemsBetweenContainers): it takes up to sixteen of something out
 * of a copper chest and carries it to a chest that is empty or has the same
 * in it. It goes green with the years, and in the end stands still for good.
 */

/** A chest it knows of, double ones as one; which things are in it is the work's to say. */
export interface Store { x: number; y: number; z: number; copper: boolean; key: string }
/** What a golem needs of the world to do its work. */
export interface GolemWork {
  /** Chests within its reach (32 blocks out, 8 up and down), nearest first. */
  stores(m: Mob, copper: boolean): Store[];
  /** Is there something to take; would this stack find room beside its like, or an empty chest? */
  has(at: Store): boolean;
  takes(at: Store, st: ItemStack): boolean;
  take(at: Store, count: number): ItemStack | null;
  /** Put it in; what is left over. */
  put(at: Store, st: ItemStack): ItemStack | null;
  lid(at: Store, open: boolean): void;
  /** It turns into a statue where it stands. */
  statue(m: Mob): void;
}

export const enum Doing { Nothing, Takes, Puts, FindsNothing, CannotPut, Spins }
export interface CopperMind {
  /** 0 bright, 3 green all over. */
  age: number;
  waxed: boolean;
  /** Ticks until it is a stage older. */
  left: number;
  /** A poppy on its antenna, from an iron golem. */
  flower: boolean;
  doing: Doing;
  /** Ticks to the next turn of its head, and of the one that is going on. */
  spin: number;
  turning: number;
  /** Chests it has been to for nothing, and how long it does nothing about it. */
  seen: string[];
  wait: number;
}
/** vanilla: seven to seven and two thirds hours a stage. */
export const agePause = (rand: () => number): number => 504000 + Math.floor(rand() * 48001);
export const newCopper = (rand: () => number, age = 0): CopperMind => ({ age, waxed: false, left: agePause(rand), flower: false, doing: Doing.Nothing, spin: 200 + Math.floor(rand() * 41), turning: 0, seen: [], wait: 0 });
/** What clients are told of it. */
export const copperStage = (c: CopperMind): number => c.age | c.doing << 2 | (c.flower ? 32 : 0) | (c.waxed ? 64 : 0);

export const CARRIES = 16, WORK_TICKS = 60, VISITS = 10, IDLE_TICKS = 140;
/** How far it looks for chests, across and up or down. */
export const OUT = 32, UP_DOWN = 8;
const REACH = 1.75, GIVE_UP = 400;

class CarryGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private at: Store | null = null;
  private busy = -1;
  private open = false;
  private walked = 0;
  private get c(): CopperMind { return this.m.copper!; }
  /** The nearest chest it has not been to; none is left, or it has been to ten: it rests a while and forgets them. */
  private pick(): boolean {
    const c = this.c, w = this.env.golemWork;
    this.at = null;
    if (!w) return false;
    if (c.seen.length < VISITS) for (const s of w.stores(this.m, !this.m.equipment.mainhand)) {
      if (c.seen.includes(s.key)) continue;
      this.walked = 0;
      if (this.near(s) || this.go(s)) { this.at = s; return true; }
      c.seen.push(s.key); // (no way there)
      if (c.seen.length >= VISITS) break;
    }
    c.seen = [];
    c.wait = IDLE_TICKS;
    return false;
  }
  private near(s: Store): boolean { return Math.abs(s.x + 0.5 - this.m.x) <= REACH && Math.abs(s.z + 0.5 - this.m.z) <= REACH && Math.abs(s.y - this.m.y) <= 2; }
  private go(s: Store): boolean {
    const m = this.m, w = this.env.world;
    if (!m.navigateTo(w, s.x + 0.5, s.y, s.z + 0.5, 1)) return false;
    const end = m.path?.[m.path.length - 1];
    return !end || (Math.abs(end.x - s.x) <= 2 && Math.abs(end.z - s.z) <= 2 && Math.abs(end.y - s.y) <= 2);
  }
  /** Another one is at it. */
  private taken(s: Store): boolean {
    for (const o of this.env.mobsNear(s.x + 0.5, s.y, s.z + 0.5, 3, 3, 3)) if (o !== this.m && o.copper && o.alive && o.copper.doing > 0 && o.copper.doing < Doing.Spins) return true;
    return false;
  }
  canUse(): boolean { return this.c.wait <= 0 && this.pick(); }
  canContinue(): boolean { return this.at !== null; }
  stop(): void { this.done(); this.at = null; this.m.stopNavigation(); }
  private done(): void {
    if (this.open && this.at) this.env.golemWork?.lid(this.at, false);
    this.open = false;
    this.busy = -1;
    if (this.c.doing) { this.c.doing = Doing.Nothing; this.m.extraVersion++; }
  }
  tick(): void {
    const m = this.m, c = this.c, s = this.at!, w = this.env.golemWork!;
    if (this.busy < 0) {
      if (!this.near(s)) {
        if (++this.walked > GIVE_UP || (!m.navigating && !this.go(s))) { c.seen.push(s.key); this.pick(); }
        return;
      }
      m.stopNavigation();
      if (this.taken(s)) { m.lookAt(s.x + 0.5, s.y + 0.6, s.z + 0.5); if (++this.walked > GIVE_UP) { c.seen.push(s.key); this.pick(); } return; }
      const st = m.equipment.mainhand;
      this.busy = 0;
      this.open = true;
      w.lid(s, true);
      c.doing = st ? (w.takes(s, st) ? Doing.Puts : Doing.CannotPut) : w.has(s) ? Doing.Takes : Doing.FindsNothing;
      m.extraVersion++;
    }
    m.stopNavigation();
    m.lookAt(s.x + 0.5, s.y + 0.6, s.z + 0.5);
    if (this.busy === 9) this.env.sound(m, c.doing === Doing.Takes ? 'entity.copper_golem.item_get' : c.doing === Doing.Puts ? 'entity.copper_golem.item_drop' : 'entity.copper_golem.no_item_get');
    if (++this.busy < WORK_TICKS) return;
    const st = m.equipment.mainhand;
    let well = false;
    if (!st) { const got = w.take(s, CARRIES); if (got) { m.setEquip('mainhand', got); m.dropChances.mainhand = 2; well = true; } }
    else { const left = w.put(s, st); if (!left || left.count !== st.count) m.setEquip('mainhand', left); m.dropChances.mainhand = 2; well = !left; }
    this.done();
    if (well) c.seen = []; else c.seen.push(s.key);
    this.pick();
  }
}

setMobGoals('copper_golem', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 1.5));
  goals.add(1, new DoorGoal(m, env));
  goals.add(3, new CarryGoal(m, env));
  goals.add(5, new StrollGoal(m, env, 1));
  goals.add(6, new LookAtPlayerGoal(m, env, 6));
  goals.add(7, new RandomLookAroundGoal(m, env));
});

/** The copper on it goes on weathering; every ten seconds or so its head spins; green all over, it stops one day (vanilla CopperGolem.updateWeathering). */
export function tickCopperGolem(m: Mob, env: MobEnv): void {
  const c = m.copper!;
  if (c.wait > 0) c.wait--;
  if (c.turning > 0 && --c.turning === 0 && c.doing === Doing.Spins) { c.doing = Doing.Nothing; m.extraVersion++; }
  if (--c.spin <= 0) {
    c.spin = 200 + Math.floor(env.rand() * 41);
    if (c.doing === Doing.Nothing) { c.doing = Doing.Spins; c.turning = 16; m.extraVersion++; env.sound(m, 'entity.copper_golem.spin'); }
  }
  if (c.waxed) return;
  if (c.age < 3) { if (--c.left <= 0) { c.age++; c.left = agePause(() => env.rand()); m.extraVersion++; } return; }
  if (env.golemWork && !m.leash && !m.vehicle && env.rand() <= 0.0058 && env.world.getBlockOr(Math.floor(m.x), Math.floor(m.y), Math.floor(m.z), 1) === AIR) env.golemWork.statue(m);
}
