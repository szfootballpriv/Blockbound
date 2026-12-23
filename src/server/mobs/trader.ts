import { WORLD_HEIGHT } from '../../world/constants';
import { potionItem } from '../../inventory/potions';
import { traderOffers } from '../../mobs/trades';
import { AvoidEntityGoal, FloatGoal, Goal, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, StrollGoal, setMobGoals, type MobEnv } from './goals';
import { TradeGoal, hunters } from './villager';
import { randomWalkTarget } from './pathfinding';
import type { Mob } from './Mob';

/**
 * Wandering traders (vanilla WanderingTrader and WanderingTraderSpawner):
 * now and then one comes by with two llamas, looks around for two days, and
 * is gone. At dusk it drinks itself invisible, and at dawn drinks milk.
 */

/** How long it stays (vanilla despawnDelay). */
export const VISIT_TICKS = 48000;
const DRINK_TICKS = 32;

/** Make for the player it came to see (vanilla WanderToPositionGoal). */
class VisitGoal extends Goal {
  readonly flags = MOVE;
  canUse(): boolean { const h = this.m.home; return !!h && (h.x - this.m.x) ** 2 + (h.y - this.m.y) ** 2 + (h.z - this.m.z) ** 2 > 4; }
  stop(): void { this.m.home = null; this.m.stopNavigation(); }
  tick(): void {
    const m = this.m, h = m.home!;
    if (m.navigating) return;
    const d = Math.hypot(h.x - m.x, h.z - m.z);
    // Far off, a stretch at a time.
    if (d > 10) m.navigateTo(this.env.world, m.x + (h.x - m.x) / d * 10, m.y, m.z + (h.z - m.z) / d * 10, 0.35);
    else m.navigateTo(this.env.world, h.x, h.y, h.z, 0.35);
    if (m.navigating) return;
    if (++this.stuck > 40) { m.home = null; this.stuck = 0; }
  }
  private stuck = 0;
}

setMobGoals('wandering_trader', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 0.5));
  goals.add(1, new AvoidEntityGoal(m, env, () => hunters(m, env), 8, 0.5, 0.5));
  goals.add(1, new TradeGoal(m, env));
  goals.add(2, new VisitGoal(m, env));
  goals.add(8, new StrollGoal(m, env, 0.35));
  goals.add(9, new LookAtPlayerGoal(m, env, 8, 0.05));
  goals.add(10, new RandomLookAroundGoal(m, env));
});

/** Lay out its goods the first time someone looks. */
export function stockUp(m: Mob, env: MobEnv): void {
  const t = m.trader!;
  if (m.type !== 'wandering_trader' || t.offers.length) return;
  t.offers = traderOffers(() => env.rand());
  t.version++;
}

/** Bottle and milk (vanilla's two UseItemGoals). */
export function tickTrader(m: Mob, env: MobEnv): void {
  if (m.eating) {
    if (++m.munchTime < DRINK_TICKS) return;
    m.eating = false;
    m.munchTime = 0;
    if (m.held === 'blockbound:milk_bucket') { m.effects.clear(); m.extraVersion++; } else env.takePotion(m, 'invisibility');
    env.sound(m, m.held === 'blockbound:milk_bucket' ? 'entity.wandering_trader.reappeared' : 'entity.wandering_trader.disappeared');
    m.setEquip('mainhand', null);
    return;
  }
  if (m.trader!.customer !== null) return;
  const hidden = m.effects.has('invisibility'), day = env.isDay();
  if (day === hidden) {
    m.setEquip('mainhand', { item: day ? 'blockbound:milk_bucket' : potionItem('invisibility'), count: 1 });
    m.eating = true;
    m.munchTime = 0;
    env.sound(m, 'entity.wandering_trader.drink_potion');
  }
}

/** What the spawner remembers between sessions. */
export interface TraderClock { delay: number; chance: number }
export const newTraderClock = (): TraderClock => ({ delay: 24000, chance: 25 });

export interface TraderWorld {
  rand(): number;
  players(): { x: number; y: number; z: number }[];
  /** The feet height of the open ground in a column, or null. */
  ground(x: number, z: number): number | null;
  room(x: number, y: number, z: number): boolean;
  bring(x: number, y: number, z: number, to: { x: number; y: number; z: number }): boolean;
}

/** vanilla WanderingTraderSpawner: a look once a minute, a chance once a day, likelier each day none came. */
export class TraderSpawner {
  private wait = 1200;
  constructor(readonly clock: TraderClock, private w: TraderWorld) {}

  tick(): void {
    if (--this.wait > 0) return;
    this.wait = 1200;
    this.clock.delay -= 1200;
    if (this.clock.delay > 0) return;
    this.clock.delay = 24000;
    const chance = this.clock.chance;
    this.clock.chance = Math.min(75, Math.max(25, chance + 25));
    if (Math.floor(this.w.rand() * 100) <= chance && this.visit()) this.clock.chance = 25;
  }

  private visit(): boolean {
    const players = this.w.players();
    if (!players.length || Math.floor(this.w.rand() * 10) !== 0) return false;
    return this.arrive(players[Math.floor(this.w.rand() * players.length)]);
  }
  /** Ten tries at a spot within 48 blocks. */
  arrive(p: { x: number; y: number; z: number }): boolean {
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(p.x) + Math.floor(this.w.rand() * 96) - 48, z = Math.floor(p.z) + Math.floor(this.w.rand() * 96) - 48, y = this.w.ground(x, z);
      if (y === null || y <= 0 || y >= WORLD_HEIGHT - 3 || !this.w.room(x, y, z)) continue;
      return this.w.bring(x + 0.5, y, z + 0.5, { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
    }
    return false;
  }
}

/** Is there somewhere to stand near a cell (for its llamas)? */
export function besideCell(m: Mob, env: MobEnv): { x: number; y: number; z: number } | null {
  return randomWalkTarget(env.world, m, () => env.rand(), 3, 2, () => env.rand(), true);
}
