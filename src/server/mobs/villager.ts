import type { ItemStack } from '../../inventory/Inventory';
import { feared } from './village';
import { getItem } from '../../inventory/items';
import { AIR, BLOCKS, COMPOST_LEVEL, CROPS, CROP_KIND, DOOR_STATE, FARMLAND_MOISTURE } from '../../world/blocks';
import { FACES, JOBS, LEVEL_XP, MAX_LEVEL, jobAt, learnt, levelFor, soldOut, villagerLook, type Job, type Offer } from '../../mobs/trades';
import {
  AvoidEntityGoal, FloatGoal, Goal, JUMP, LOOK, LookAtPlayerGoal, MOVE, PanicGoal, RandomLookAroundGoal, setMobGoals, type MobEnv, type MobPlayer,
} from './goals';
import { randomWalkTarget } from './pathfinding';
import { isHarvest } from '../../world/crops';
import type { Place } from './places';
import type { Mob } from './Mob';

/**
 * Villagers (vanilla Villager and its brain's packages): they keep the hours
 * of the day, take the work of a free work block near by, sleep in a bed of
 * their own, tend fields, share food, have children, and trade.
 */

/** What a villager thinks of a player (vanilla GossipContainer, without passing it on). */
export interface Opinion { cured: number; helped: number; traded: number; hurt: number; killed: number }
const OPINION_MAX: Opinion = { cured: 20, helped: 25, traded: 25, hurt: 200, killed: 100 };
/** What a day takes off each (vanilla GossipType.decayPerDay). */
const OPINION_FADES: Opinion = { cured: 0, helped: 1, traded: 2, hurt: 20, killed: 10 };
export const reputation = (o: Opinion | undefined): number => (o ? o.cured * 5 + o.helped + o.traded - o.hurt - o.killed * 5 : 0);

/** Everything a villager, a zombie villager or a wandering trader carries besides being a mob. */
export interface TraderData {
  job: Job;
  level: number;
  xp: number;
  face: number;
  offers: Offer[];
  /** The player it trades with. */
  customer: string | null;
  /** The last player it traded with, told apart for the thanks after a trade. */
  thank: string | null;
  /** Ticks until it moves up a level. */
  rise: number;
  /** Moves when its offers change, for the open menu. */
  version: number;
  /** Food eaten and saved up (vanilla foodLevel), and what is in its pockets. */
  food: number;
  pockets: ItemStack[];
  bed: Place | null;
  work: Place | null;
  /** How often it restocked today, when last, and on which day. */
  restocks: number;
  restockedAt: number;
  day: number;
  opinions: Record<string, Opinion>;
  /** Zombie villagers: ticks until it is itself again (-1: not being cured), and whom to thank. */
  cure: number;
  curer: string | null;
  /** Until it may look for a bed or work again. */
  bedWait: number;
  workWait: number;
  /** Ticks it still shakes its head. */
  shake: number;
  /** When it last lay down (the time of the world; -1: never yet), and for how long it still hides from the bell. */
  slept: number;
  hide: number;
}

export function newTrader(rand: () => number): TraderData {
  return {
    job: 'none', level: 1, xp: 0, face: Math.floor(rand() * FACES), offers: [], customer: null, thank: null, rise: 0, version: 0, food: 0, pockets: [], bed: null, work: null,
    restocks: 0, restockedAt: 0, day: 0, opinions: {}, cure: -1, curer: null, bedWait: Math.floor(rand() * 40), workWait: Math.floor(rand() * 40), shake: 0, slept: -1, hide: 0,
  };
}

export type SavedTrader = Omit<TraderData, 'customer' | 'thank' | 'version' | 'bedWait' | 'workWait' | 'shake' | 'hide'>;
export function saveTrader(t: TraderData): SavedTrader {
  const { job, level, xp, face, offers, rise, food, pockets, bed, work, restocks, restockedAt, day, opinions, cure, curer, slept } = t;
  return structuredClone({ job, level, xp, face, offers, rise, food, pockets, bed, work, restocks, restockedAt, day, opinions, cure, curer, slept });
}
/** Restore what was saved, taking nothing on trust. */
export function loadTrader(s: Partial<SavedTrader> | undefined, rand: () => number, stack: (v: unknown) => ItemStack | null): TraderData {
  const t = newTrader(rand);
  if (!s || typeof s !== 'object') return t;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const int = (v: unknown, lo: number, hi: number, d: number) => Math.floor(num(v, lo, hi, d));
  const place = (v: unknown): Place | null => { const p = v as Place | null; return p && [p.x, p.y, p.z].every(Number.isInteger) ? { x: p.x, y: p.y, z: p.z } : null; };
  if ((JOBS as readonly string[]).includes(s.job ?? '')) t.job = s.job!;
  t.level = int(s.level, 1, MAX_LEVEL, 1);
  t.xp = int(s.xp, 0, 1e6, 0);
  t.face = int(s.face, 0, FACES - 1, t.face);
  t.rise = int(s.rise, 0, 40, 0);
  t.food = int(s.food, 0, 1000, 0);
  for (const o of Array.isArray(s.offers) ? s.offers.slice(0, 20) : []) {
    const a = stack(o?.a), b = o?.b ? stack(o.b) : null, gives = stack(o?.gives);
    if (!a || !gives || (o.b && !b)) continue;
    t.offers.push({ a, b, gives, uses: int(o.uses, 0, 1000, 0), maxUses: int(o.maxUses, 1, 1000, 12), xp: int(o.xp, 0, 100, 1), mult: num(o.mult, 0, 1, 0.05), demand: int(o.demand, -10000, 10000, 0), special: 0 });
  }
  t.pockets = (Array.isArray(s.pockets) ? s.pockets : []).map(stack).filter((p): p is ItemStack => !!p).slice(0, POCKETS);
  t.bed = place(s.bed); t.work = place(s.work);
  t.restocks = int(s.restocks, 0, 2, 0);
  t.restockedAt = int(s.restockedAt, 0, Infinity, 0);
  t.day = int(s.day, 0, Infinity, 0);
  for (const [id, o] of Object.entries(s.opinions ?? {}).slice(0, 64)) {
    const p = { ...NO_OPINION };
    for (const k of KINDS) p[k] = int(o?.[k], 0, OPINION_MAX[k], 0);
    t.opinions[id] = p;
  }
  t.slept = int(s.slept, -1, Infinity, -1);
  t.cure = int(s.cure, -1, 6000, -1);
  t.curer = typeof s.curer === 'string' ? s.curer : null;
  return t;
}

const NO_OPINION: Opinion = { cured: 0, helped: 0, traded: 0, hurt: 0, killed: 0 };
const KINDS = Object.keys(NO_OPINION) as (keyof Opinion)[];
export function think(t: TraderData, player: string, what: keyof Opinion, much: number): void {
  const o = t.opinions[player] ??= { ...NO_OPINION };
  o[what] = Math.min(OPINION_MAX[what], o[what] + much);
}

/** Dress it by its work and level, for clients. */
export function dress(m: Mob): void {
  const t = m.trader!, look = villagerLook(t.job, t.face, t.level);
  if (look !== m.variant) { m.variant = look; m.extraVersion++; }
}

/** A work, with the first things it offers; or none, which loses them all. */
export function takeJob(m: Mob, job: Job, env: MobEnv): void {
  const t = m.trader!;
  t.job = job; t.level = 1; t.xp = 0; t.rise = 0;
  t.offers = learnt(job, 1, [], () => env.rand(), (k) => env.chart?.(m, k) ?? null);
  t.version++;
  dress(m);
}

// --- The day ---------------------------------------------------------------

export type Hour = 'idle' | 'work' | 'meet' | 'rest' | 'play';
/** vanilla Schedule.VILLAGER_DEFAULT and VILLAGER_BABY. */
export function hourOf(day: number, baby: boolean): Hour {
  const t = ((day % 24000) + 24000) % 24000;
  if (t < 10 || t >= 12000) return 'rest';
  if (baby) return (t >= 3000 && t < 6000) || t >= 10000 ? 'play' : 'idle';
  return t < 2000 ? 'idle' : t < 9000 ? 'work' : t < 11000 ? 'meet' : 'idle';
}
const hour = (m: Mob, env: MobEnv): Hour => hourOf(env.dayTime(), m.baby);

// --- Food --------------------------------------------------------------------

export const POCKETS = 8;
/** vanilla Villager.FOOD_POINTS. */
export const FOOD_POINTS: Record<string, number> = { 'blockbound:bread': 4, 'blockbound:potato': 1, 'blockbound:carrot': 1, 'blockbound:beetroot': 1 };
const CROP_OF: Record<string, number> = { 'blockbound:wheat_seeds': 1, 'blockbound:carrot': 2, 'blockbound:potato': 3, 'blockbound:beetroot_seeds': 4, 'blockbound:torchflower_seeds': 5, 'blockbound:pitcher_pod': 6 };
const has = (t: TraderData, item: string) => t.pockets.reduce((n, s) => n + (s.item === item ? s.count : 0), 0);
const foodPoints = (t: TraderData) => t.pockets.reduce((n, s) => n + (FOOD_POINTS[s.item] ?? 0) * s.count, 0);
/** Full enough for a child, wanting more, and with some to give away (vanilla canBreed, wantsMoreFood, hasExcessFood). */
export const wellFed = (t: TraderData): boolean => t.food + foodPoints(t) >= 12;
const spares = (t: TraderData) => foodPoints(t) >= 24;

function take(t: TraderData, item: string, count: number): number {
  let n = count;
  for (const s of t.pockets) {
    if (s.item !== item || n <= 0) continue;
    const k = Math.min(n, s.count);
    s.count -= k; n -= k;
  }
  t.pockets = t.pockets.filter((s) => s.count > 0);
  return count - n;
}
/** Put a stack in its pockets; returns how many fit. */
export function pocket(t: TraderData, st: ItemStack): number {
  const max = getItem(st.item)?.maxStack ?? 64;
  let n = st.count;
  for (const s of t.pockets) if (s.item === st.item && n > 0) { const k = Math.min(max - s.count, n); s.count += k; n -= k; }
  while (n > 0 && t.pockets.length < POCKETS) { const k = Math.min(max, n); t.pockets.push({ item: st.item, count: k }); n -= k; }
  return st.count - n;
}
/** What it picks up off the ground (vanilla Villager.wantsToPickUp): food and seed, and bone meal if it farms. */
export function wantsItem(t: TraderData, item: string): boolean {
  if (item === 'blockbound:bone_meal') return t.job === 'farmer';
  return (item in FOOD_POINTS || item === 'blockbound:wheat' || item === 'blockbound:wheat_seeds') && (t.pockets.length < POCKETS || t.pockets.some((s) => s.item === item && s.count < 64));
}
/** Eat from its pockets until it has had enough (vanilla eatUntilFull), then spend a child's worth. */
export function eatForChild(t: TraderData): void {
  for (const s of t.pockets) while (t.food < 12 && s.count > 0 && FOOD_POINTS[s.item]) { t.food += FOOD_POINTS[s.item]; s.count--; }
  t.pockets = t.pockets.filter((s) => s.count > 0);
  t.food = Math.max(0, t.food - 12);
}

// --- Trading -------------------------------------------------------------------

/** What this customer pays: less for a friend, more for a foe (vanilla updateSpecialPrices). */
export function greet(t: TraderData, player: string): void {
  const r = reputation(t.opinions[player]);
  for (const o of t.offers) o.special = r === 0 ? 0 : -Math.floor(r * o.mult);
  t.version++;
}
export function farewell(t: TraderData): void {
  t.customer = null;
  for (const o of t.offers) o.special = 0;
}
const settleDemand = (t: TraderData) => { for (const o of t.offers) o.demand += o.uses - (o.maxUses - o.uses); };
function restock(m: Mob, env: MobEnv): void {
  const t = m.trader!;
  settleDemand(t);
  for (const o of t.offers) o.uses = 0;
  t.restocks++;
  t.restockedAt = env.gameTime();
  t.version++;
}
/** May it restock now (vanilla shouldRestock): twice a day, the second time at least two minutes after the first, and only if anything was bought. */
function wantsRestock(m: Mob, env: MobEnv): boolean {
  const t = m.trader!;
  if (t.restocks > 0 && !(t.restocks < 2 && env.gameTime() > t.restockedAt + 2400)) return false;
  return t.offers.some((o) => o.uses > 0);
}
/** A new day: the restocks it missed yesterday happen now, and old feelings fade. */
function newDay(t: TraderData): void {
  const missed = 2 - t.restocks;
  for (let i = 0; i < missed; i++) { settleDemand(t); if (i === 0) for (const o of t.offers) o.uses = 0; }
  t.restocks = 0;
  t.version++;
  for (const [id, o] of Object.entries(t.opinions)) {
    for (const k of KINDS) o[k] = Math.max(0, o[k] - OPINION_FADES[k]);
    if (KINDS.every((k) => o[k] === 0)) delete t.opinions[id];
  }
}
/** How far to the next level, 0 to 1. */
export function progress(t: TraderData): number {
  return t.level >= MAX_LEVEL ? 1 : Math.max(0, Math.min(1, (t.xp - LEVEL_XP[t.level]) / (LEVEL_XP[t.level + 1] - LEVEL_XP[t.level])));
}
/** A trade was made (vanilla notifyTrade and rewardTradeXp). */
export function traded(m: Mob, o: Offer, env: MobEnv): void {
  const t = m.trader!;
  t.version++;
  if (m.type === 'villager') env.sound(m, 'entity.villager.yes', 1, 0.9 + Math.random() * 0.2);
  // vanilla rewardTradeXp: 3 to 6 points, and 5 more for the trade that takes a villager up a level.
  let xp = 3 + Math.floor(env.rand() * 4);
  if (m.type !== 'villager') { env.event(m, 'happy'); env.dropXp(m.x, m.y + 0.5, m.z, xp); return; }
  t.xp += o.xp;
  t.thank = t.customer;
  if (levelFor(t.xp) > t.level && t.level < MAX_LEVEL && t.rise === 0) { t.rise = 40; xp += 5; }
  env.dropXp(m.x, m.y + 0.5, m.z, xp);
}

/** One tick of a villager besides its goals. */
export function tickVillager(m: Mob, env: MobEnv): void {
  const t = m.trader!;
  if (t.shake > 0) t.shake--;
  if (t.thank !== null) { think(t, t.thank, 'traded', 2); t.thank = null; env.event(m, 'happy'); }
  if (t.customer === null && t.rise > 0 && --t.rise === 0) {
    t.level = Math.min(MAX_LEVEL, t.level + 1);
    t.offers.push(...learnt(t.job, t.level, t.offers, () => env.rand(), (k) => env.chart?.(m, k) ?? null));
    t.version++;
    dress(m);
    m.addEffect('regeneration', 200, 0);
    env.sound(m, 'entity.villager.celebrate');
    env.event(m, 'happy');
  }
  const day = Math.floor(env.dayTime() / 24000);
  if (day !== t.day) { if (t.day > 0 || t.restocks > 0) newDay(t); t.day = day; }
  if (m.sleeping && (hour(m, env) !== 'rest' || !t.bed || m.lastHurtBy !== null || BLOCKS[env.world.getBlockOr(t.bed.x, t.bed.y, t.bed.z, 0)].bedPart !== 'head')) wakeUp(m, env);
  if ((m.age + m.id) % 20 === 0) checkPlaces(m, env);
}

export function wakeUp(m: Mob, env: MobEnv): void {
  if (!m.sleeping) return;
  m.sleeping = false;
  const b = m.trader?.bed, at = b ? env.bedside(b.x, b.y, b.z) : null;
  if (at) { m.x = at.x; m.y = at.y; m.z = at.z; }
}

/** Its bed or work block may be gone (vanilla ValidateNearbyPoi and ResetProfession). */
function checkPlaces(m: Mob, env: MobEnv): void {
  const t = m.trader!, w = env.world;
  const near = (p: Place) => (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2 < 256 && w.isLoadedAt(p.x, p.z);
  if (t.bed && near(t.bed) && BLOCKS[w.getBlock(t.bed.x, t.bed.y, t.bed.z)].bedPart !== 'head') t.bed = null;
  if (t.bed && env.claimed('bed', t.bed, m, true)) t.bed = null;
  if (t.work && env.claimed('work', t.work, m, true)) t.work = null;
  if (t.work && near(t.work)) {
    const job = jobAt(w.getBlock(t.work.x, t.work.y, t.work.z));
    if (!job || (t.job !== 'none' && job !== t.job)) t.work = null;
  }
  if (!t.work && t.job !== 'none' && t.job !== 'nitwit' && t.xp === 0 && t.level <= 1 && t.customer === null) takeJob(m, 'none', env);
}

// --- Goals ---------------------------------------------------------------------

/** Stand still and look at whoever it trades with. */
export class TradeGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP;
  canUse(): boolean { return this.m.trader!.customer !== null && this.m.onGround && !this.m.inWater; }
  start(): void { this.m.stopNavigation(); }
  tick(): void { const p = this.env.player(this.m.trader!.customer!); if (p) this.m.lookAt(p.x, p.eyeY, p.z); }
}

/** What frightens villagers and traders: the undead that hunt them (vanilla VillagerHostilesSensor). */
export function* hunters(m: Mob, env: MobEnv): Generator<MobPlayer> {
  for (const o of env.mobsNear(m.x, m.y, m.z, 15, 5, 15)) { const r = feared(o); if (r && (o.x - m.x) ** 2 + (o.z - m.z) ** 2 < r * r) yield env.view(o); }
}

/** Open the doors on its way, and shut them behind it (vanilla InteractWithDoor). */
export class DoorGoal extends Goal {
  readonly flags = 0;
  private opened: Place[] = [];
  canUse(): boolean { return true; }
  tick(): void {
    const m = this.m, w = this.env.world;
    if (m.path) for (const n of [m.path[m.pathIndex - 1], m.path[m.pathIndex]]) {
      if (!n || Math.abs(n.x + 0.5 - m.x) > 2 || Math.abs(n.z + 0.5 - m.z) > 2) continue;
      const d = DOOR_STATE[w.getBlockOr(n.x, n.y, n.z, 0)];
      if (!d || d.half !== 'lower' || d.kind === 'iron') continue;
      if (!d.open) this.env.toggleDoor(n.x, n.y, n.z);
      if (!this.opened.some((p) => p.x === n.x && p.y === n.y && p.z === n.z)) this.opened.push({ x: n.x, y: n.y, z: n.z });
    }
    if (!this.opened.length) return;
    this.opened = this.opened.filter((p) => {
      const d2 = (p.x + 0.5 - m.x) ** 2 + (p.z + 0.5 - m.z) ** 2;
      if (d2 < 1.6 || (m.path && m.path.slice(m.pathIndex, m.pathIndex + 3).some((n) => n.x === p.x && n.z === p.z))) return true;
      // Left open for anyone still coming through.
      for (const o of this.env.mobsNear(p.x + 0.5, p.y, p.z + 0.5, 2, 2, 2)) if (o !== m && o.type === 'villager' && o.path?.some((n) => n.x === p.x && n.z === p.z)) return d2 < 16;
      if (DOOR_STATE[w.getBlockOr(p.x, p.y, p.z, 0)]?.open) this.env.toggleDoor(p.x, p.y, p.z);
      return false;
    });
  }
}

const dist2 = (m: Mob, p: Place) => (p.x + 0.5 - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z + 0.5 - m.z) ** 2;
/** Looks at a place are a little above its middle. */
const lookAtPlace = (m: Mob, p: Place) => m.lookAt(p.x + 0.5, p.y + 0.6, p.z + 0.5);

/** Walk up to a block and stay with it while there is a reason to. */
abstract class AtPlaceGoal extends Goal {
  readonly flags: number = MOVE | LOOK;
  protected tries = 0;
  protected abstract place(): Place | null;
  protected near = 4;
  constructor(m: Mob, env: MobEnv, protected speed = WALK) { super(m, env); }
  start(): void { this.tries = 0; this.go(); }
  stop(): void { this.m.stopNavigation(); }
  private go(): void { const p = this.place()!; this.m.navigateTo(this.env.world, p.x + 0.5, p.y, p.z + 0.5, this.speed, 768, 1); }
  tick(): void {
    const p = this.place();
    if (!p) return;
    if (dist2(this.m, p) <= this.near) { if (this.m.navigating) this.m.stopNavigation(); this.arrived(p); return; }
    if (!this.m.navigating && ++this.tries % 20 === 0) this.go();
  }
  protected abstract arrived(p: Place): void;
}

/** vanilla walks its villagers at half their speed of 0.5. */
const WALK = 0.5;

/** To bed at nightfall, and asleep until morning (vanilla SleepInBed); without one it looks for a free one. */
class BedGoal extends AtPlaceGoal {
  readonly flags = MOVE | LOOK | JUMP;
  protected near = 4;
  protected place(): Place | null { return this.m.trader!.bed; }
  private free(p: Place): boolean { return !this.env.bedTaken(p.x, p.y, p.z, this.m); }
  canUse(): boolean {
    const m = this.m, t = m.trader!;
    if (!t.bed && --t.bedWait <= 0) {
      t.bedWait = 100 + Math.floor(this.env.rand() * 100);
      const p = this.env.freeBed(m);
      if (p) { t.bed = p; this.env.event(m, 'happy'); }
    }
    return !!t.bed && hour(m, this.env) === 'rest' && m.lastHurtBy === null && dist2(m, t.bed) < 64 * 64 && this.free(t.bed);
  }
  canContinue(): boolean { const b = this.m.trader!.bed; return !!b && hour(this.m, this.env) === 'rest' && (this.m.sleeping || (this.tries < 400 && this.m.lastHurtBy === null && this.free(b))); }
  tick(): void { if (!this.m.sleeping) super.tick(); }
  stop(): void { super.stop(); wakeUp(this.m, this.env); }
  protected arrived(p: Place): void {
    const m = this.m, d = BLOCKS[this.env.world.getBlockOr(p.x, p.y, p.z, 0)];
    if (d.bedPart !== 'head') return;
    // Head on the pillow, feet to the foot (vanilla setPosToBed).
    m.x = p.x + 0.5; m.y = p.y + 0.5625; m.z = p.z + 0.5;
    m.vx = m.vy = m.vz = 0;
    m.yaw = m.headYaw = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 }[d.facing ?? 'north'];
    m.pitch = 0;
    m.sleeping = true;
    m.trader!.slept = this.env.dayTime();
  }
}

/** The bell was rung: home, to its bed or its work, and stay there a while (vanilla SetHiddenState). */
class HideGoal extends AtPlaceGoal {
  readonly flags = MOVE | LOOK | JUMP;
  protected near = 2;
  protected place(): Place | null { return this.m.trader!.bed ?? this.m.trader!.work; }
  canUse(): boolean { const p = this.place(); return this.m.trader!.hide > 0 && !this.m.sleeping && !!p && dist2(this.m, p) < 64 * 64; }
  canContinue(): boolean { return this.m.trader!.hide > 0 && this.place() !== null; }
  protected arrived(): void { this.m.stopNavigation(); }
}

/** Without work, go to a free work block and take it up (vanilla AcquirePoi and AssignProfessionFromJobSite); with it but no block, find another of its kind. */
class JobGoal extends AtPlaceGoal {
  private at: Place | null = null;
  protected place(): Place | null { return this.at; }
  canUse(): boolean {
    const m = this.m, t = m.trader!;
    if (m.baby || t.work || hour(m, this.env) === 'rest' || --t.workWait > 0) return false;
    t.workWait = 60 + Math.floor(this.env.rand() * 60);
    this.at = this.env.freeWork(m, t.job);
    return this.at !== null;
  }
  canContinue(): boolean {
    const t = this.m.trader!, p = this.at!;
    if (t.work || this.tries > 200 || !this.env.world.isLoadedAt(p.x, p.z)) return false;
    const job = jobAt(this.env.world.getBlock(p.x, p.y, p.z));
    return !!job && (t.job === 'none' || t.job === job);
  }
  protected arrived(p: Place): void {
    const t = this.m.trader!, job = jobAt(this.env.world.getBlock(p.x, p.y, p.z));
    if (!job || this.env.claimed('work', p, this.m)) { this.tries = 1000; return; }
    t.work = p;
    if (t.job === 'none') takeJob(this.m, job, this.env);
    this.env.event(this.m, 'happy');
  }
}

/** At its work during working hours: a look, a sound, and goods back on the shelves (vanilla WorkAtPoi). */
class WorkGoal extends AtPlaceGoal {
  private left = 0;
  private wait = 0;
  protected place(): Place | null { return this.m.trader!.work; }
  canUse(): boolean {
    const m = this.m, t = m.trader!;
    if (m.baby || !t.work || t.job === 'none' || --this.wait > 0 || dist2(m, t.work) > 48 * 48) return false;
    const h = hour(m, this.env);
    if (h !== 'work' && !(h === 'idle' && this.env.dayTime() % 24000 < 2000)) return false;
    this.left = 100 + Math.floor(this.env.rand() * 200);
    return true;
  }
  canContinue(): boolean { return !!this.m.trader!.work && this.left > 0 && this.tries < 300 && hour(this.m, this.env) !== 'rest'; }
  stop(): void { super.stop(); this.wait = 100 + Math.floor(this.env.rand() * 300); this.worked = false; }
  private worked = false;
  protected arrived(p: Place): void {
    const m = this.m;
    lookAtPlace(m, p);
    this.left--;
    if (this.worked || this.left > 90) return;
    this.worked = true;
    this.env.event(m, 'work');
    if (wantsRestock(m, this.env)) restock(m, this.env);
    if (m.trader!.job === 'farmer') this.farmhand(p);
  }
  /** A farmer bakes its wheat into bread and composts the seed it does not need (vanilla WorkAtComposter). */
  private farmhand(p: Place): void {
    const t = this.m.trader!;
    if (has(t, 'blockbound:bread') <= 36) {
      const n = Math.min(3, Math.floor(has(t, 'blockbound:wheat') / 3));
      if (n > 0) { take(t, 'blockbound:wheat', n * 3); const over = n - pocket(t, { item: 'blockbound:bread', count: n }); for (let i = 0; i < over; i++) this.env.drop(this.m, 'blockbound:bread'); }
    }
    if (COMPOST_LEVEL[this.env.world.getBlockOr(p.x, p.y, p.z, 0)] < 0) return;
    this.env.composterTaken(p.x, p.y, p.z);
    let spare = Math.min(20, has(t, 'blockbound:wheat_seeds') - 10);
    while (spare-- > 0 && this.env.compost(p.x, p.y, p.z, 'blockbound:wheat_seeds')) take(t, 'blockbound:wheat_seeds', 1);
  }
}

/** Farmers bring in what is ripe, sow what is bare and feed what grows (vanilla HarvestFarmland and UseBonemeal). */
class FarmGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private at: Place | null = null;
  private wait = 0;
  private tries = 0;
  /** What there is to do at a crop's cell. */
  private chore(x: number, y: number, z: number): 'reap' | 'sow' | 'feed' | null {
    const w = this.env.world, t = this.m.trader!, id = w.getBlockOr(x, y, z, -1);
    if (id < 0 || FARMLAND_MOISTURE[w.getBlockOr(x, y - 1, z, 0)] < 0) return null;
    if (isHarvest(id)) return 'reap';
    if (id === AIR) return t.pockets.some((s) => CROP_OF[s.item]) ? 'sow' : null;
    return CROP_KIND[id] > 0 && CROP_KIND[id] < 6 && has(t, 'blockbound:bone_meal') > 0 ? 'feed' : null;
  }
  private find(): Place | null {
    const m = this.m, x = Math.floor(m.x), y = Math.floor(m.y + 0.1), z = Math.floor(m.z);
    let best: Place | null = null, bestD = Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -9; dx <= 9; dx++) for (let dz = -9; dz <= 9; dz++) {
      const d = dx * dx + dz * dz + dy * dy * 4 + this.env.rand() * 4;
      if (d < bestD && this.chore(x + dx, y + dy, z + dz)) { best = { x: x + dx, y: y + dy, z: z + dz }; bestD = d; }
    }
    return best;
  }
  canUse(): boolean {
    const t = this.m.trader!;
    if (t.job !== 'farmer' || !this.env.griefing || --this.wait > 0) return false;
    this.wait = 60;
    if (hour(this.m, this.env) !== 'work') return false;
    return (this.at = this.find()) !== null;
  }
  canContinue(): boolean { return this.at !== null && this.tries < 200 && hour(this.m, this.env) === 'work'; }
  start(): void { this.tries = 0; this.go(); }
  stop(): void { this.m.stopNavigation(); this.at = null; }
  private go(): void { const p = this.at!; this.m.navigateTo(this.env.world, p.x + 0.5, p.y, p.z + 0.5, WALK, 512, 1); }
  tick(): void {
    const p = this.at!, m = this.m, w = this.env.world, t = m.trader!;
    m.lookAt(p.x + 0.5, p.y, p.z + 0.5);
    if (dist2(m, p) > 4) { if (++this.tries % 40 === 0 && !m.navigating) this.go(); return; }
    if (++this.tries % 10 !== 0) return;
    const chore = this.chore(p.x, p.y, p.z);
    if (chore === 'reap') w.setBlock(p.x, p.y, p.z, AIR); // the crop drops what it gives
    if (chore === 'reap' || chore === 'sow') {
      const seed = t.pockets.find((s) => CROP_OF[s.item]);
      if (seed) { w.setBlock(p.x, p.y, p.z, CROPS[CROP_OF[seed.item]][0]); take(t, seed.item, 1); }
    } else if (chore === 'feed' && this.env.growCrop(p.x, p.y, p.z)) take(t, 'blockbound:bone_meal', 1);
    if (this.chore(p.x, p.y, p.z) === 'feed' && CROP_KIND[w.getBlock(p.x, p.y, p.z)]) return;
    this.at = this.find();
    this.tries = 0;
    if (this.at) this.go();
  }
}

/** Two well-fed villagers court, and have a child if there is a bed for it (vanilla VillagerMakeLove). */
class CourtGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private mate: Mob | null = null;
  private left = 0;
  private wait = 0;
  private ready(o: Mob): boolean { return o.alive && !o.baby && o.growAge === 0 && !o.sleeping && !!o.trader && o.trader.customer === null && wellFed(o.trader); }
  canUse(): boolean {
    if (--this.wait > 0) return false;
    this.wait = 20;
    const m = this.m, h = hour(m, this.env);
    if ((h !== 'idle' && h !== 'meet') || !this.ready(m)) return false;
    this.mate = null;
    let best = 64;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, 8, 4, 8)) {
      const d = (o.x - m.x) ** 2 + (o.z - m.z) ** 2;
      if (o === m || o.type !== 'villager' || d >= best || !this.ready(o) || !this.env.canSee(m, o.x, o.eyeY, o.z)) continue;
      this.mate = o; best = d;
    }
    return this.mate !== null;
  }
  canContinue(): boolean { return this.left > 0 && this.mate !== null && this.ready(this.mate) && this.ready(this.m) && (this.mate.x - this.m.x) ** 2 + (this.mate.z - this.m.z) ** 2 < 144; }
  start(): void { this.left = 275 + Math.floor(this.env.rand() * 50); }
  stop(): void { this.mate = null; this.m.stopNavigation(); this.wait = 20; }
  tick(): void {
    const m = this.m, o = this.mate!, d2 = (o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2;
    this.left--;
    m.lookAt(o.x, o.eyeY, o.z);
    if (d2 > 4) { if (this.left % 10 === 0) m.navigateTo(this.env.world, o.x, o.y, o.z, WALK); } else {
      m.stopNavigation();
      if (Math.floor(this.env.rand() * 35) === 0) this.env.event(m, 'heart');
    }
    // One of the two settles it for both.
    if (this.left > 0 || d2 > 5 || m.id > o.id) return;
    const child = this.env.villagerChild(m, o);
    this.wait = 200;
    if (child) this.env.event(m, 'love');
    else { this.env.event(m, 'angry'); this.env.event(o, 'angry'); m.setGrowAge(200); o.setGrowAge(200); }
  }
}

/** Throw some of its food to a hungry neighbour (vanilla TradeWithVillager). */
class ShareGoal extends Goal {
  readonly flags = MOVE | LOOK;
  private to: Mob | null = null;
  private wait = 0;
  private left = 0;
  private gift(): string | null {
    const t = this.m.trader!;
    if (spares(t)) { const s = t.pockets.filter((p) => FOOD_POINTS[p.item]).sort((a, b) => FOOD_POINTS[b.item] * b.count - FOOD_POINTS[a.item] * a.count)[0]; if (s) return s.item; }
    return null;
  }
  canUse(): boolean {
    if (--this.wait > 0) return false;
    this.wait = 40;
    const m = this.m;
    if (hour(m, this.env) === 'rest' || !this.gift()) return false;
    this.to = null;
    for (const o of this.env.mobsNear(m.x, m.y, m.z, 8, 4, 8)) if (o !== m && o.type === 'villager' && !o.sleeping && o.trader && !wellFed(o.trader)) { this.to = o; break; }
    return this.to !== null;
  }
  start(): void { this.left = 200; }
  canContinue(): boolean { return this.left > 0 && !!this.to?.alive; }
  stop(): void { this.to = null; this.m.stopNavigation(); this.wait = 100; }
  tick(): void {
    const m = this.m, o = this.to!;
    m.lookAt(o.x, o.eyeY, o.z);
    if (this.left-- % 10 === 0 && (o.x - m.x) ** 2 + (o.z - m.z) ** 2 > 5) m.navigateTo(this.env.world, o.x, o.y, o.z, WALK);
    if ((o.x - m.x) ** 2 + (o.y - m.y) ** 2 + (o.z - m.z) ** 2 > 5) return;
    const item = this.gift(), t = m.trader!;
    this.left = 0;
    if (!item) return;
    // Half of what it has, over 24 of them left for itself (vanilla throwHalfStack).
    const n = has(t, item), count = take(t, item, Math.min(64, Math.ceil(n / 2)));
    if (count > 0) this.env.throwTo(m, o, { item, count });
  }
}

/** Children chase each other about (vanilla PlayTagWithOtherKids). */
class PlayGoal extends Goal {
  readonly flags = MOVE;
  private wait = 0;
  canUse(): boolean {
    const m = this.m;
    if (!m.baby || --this.wait > 0) return false;
    this.wait = 10 + Math.floor(this.env.rand() * 30);
    if (hour(m, this.env) !== 'play') return false;
    const friends = [...this.env.mobsNear(m.x, m.y, m.z, 16, 6, 16)].filter((o) => o !== m && o.type === 'villager' && o.baby);
    const o = friends.length ? friends[Math.floor(this.env.rand() * friends.length)] : null;
    // One runs after the other, who runs away; alone it just runs about.
    if (o && m.id > o.id) return m.navigateTo(this.env.world, o.x, o.y, o.z, 0.7);
    const p = randomWalkTarget(this.env.world, m, () => this.env.rand(), 10, 5, (x, _y, z) => (o ? (x - o.x) ** 2 + (z - o.z) ** 2 : 0), true);
    return !!p && m.navigateTo(this.env.world, p.x, p.y, p.z, 0.6);
  }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Wander, but never far from its bed and its work (vanilla VillageBoundRandomStroll, StrollAroundPoi). */
class WanderGoal extends Goal {
  readonly flags = MOVE;
  private to: { x: number; y: number; z: number } | null = null;
  canUse(): boolean {
    const m = this.m, t = m.trader!, h = hour(m, this.env);
    if (Math.floor(this.env.rand() * (h === 'rest' ? 200 : 70)) !== 0) return false;
    const home = h === 'work' ? t.work ?? t.bed : t.bed ?? t.work, far = home ? dist2(m, home) : 0;
    const value = (x: number, _y: number, z: number) => (home && far > 256 ? -((x - home.x) ** 2 + (z - home.z) ** 2) : this.env.rand());
    this.to = randomWalkTarget(this.env.world, m, () => this.env.rand(), 10, 7, value, true);
    return this.to !== null;
  }
  start(): void { const p = this.to!; this.m.navigateTo(this.env.world, p.x, p.y, p.z, WALK); }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Fetch what it wants off the ground (vanilla GoToWantedItem). */
class FetchGoal extends Goal {
  readonly flags = MOVE;
  private wait = 0;
  canUse(): boolean {
    const m = this.m;
    if (--this.wait > 0 || m.sleeping) return false;
    this.wait = 20;
    for (const e of this.env.itemsNear(m.x, m.y, m.z, 4)) {
      const item = (e as { stack?: ItemStack }).stack?.item;
      if (item && wantsItem(m.trader!, item) && m.navigateTo(this.env.world, e.x, e.y, e.z, WALK)) return true;
    }
    return false;
  }
  canContinue(): boolean { return this.m.navigating; }
  stop(): void { this.m.stopNavigation(); }
}

/** Hold out the goods to a player who holds what it asks for (vanilla ShowTradesToPlayer). */
class ShowGoal extends Goal {
  readonly flags = LOOK;
  private to: string | null = null;
  private wait = 0;
  private time = 0;
  private wares(held: string | null): Offer[] { return held ? this.m.trader!.offers.filter((o) => !soldOut(o) && (o.a.item === held || o.b?.item === held)) : []; }
  private customer(): MobPlayer | null {
    for (const p of this.env.players()) if ((p.x - this.m.x) ** 2 + (p.y - this.m.y) ** 2 + (p.z - this.m.z) ** 2 <= 17 && this.wares(p.held).length) return p;
    return null;
  }
  canUse(): boolean {
    if (--this.wait > 0 || this.m.baby || this.m.sleeping || !this.m.trader!.offers.length) return false;
    this.wait = 10;
    const p = this.customer();
    this.to = p?.id ?? null;
    return p !== null;
  }
  canContinue(): boolean { const p = this.to && this.env.player(this.to); return !!p && !this.m.sleeping && (p.x - this.m.x) ** 2 + (p.z - this.m.z) ** 2 <= 17 && this.wares(p.held).length > 0; }
  start(): void { this.time = 0; }
  stop(): void { this.to = null; this.m.setEquip('mainhand', null); }
  tick(): void {
    const p = this.env.player(this.to!)!, wares = this.wares(p.held);
    this.m.lookAt(p.x, p.eyeY, p.z);
    // Each in turn, for two seconds.
    const o = wares[Math.floor(this.time++ / 40) % wares.length];
    if (this.m.held !== o.gives.item) this.m.setEquip('mainhand', { ...o.gives, count: 1 });
  }
}

setMobGoals('villager', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(0, new DoorGoal(m, env));
  goals.add(1, new PanicGoal(m, env, 0.75));
  goals.add(1, new AvoidEntityGoal(m, env, () => hunters(m, env), 15, 0.75, 0.75));
  goals.add(1, new HideGoal(m, env));
  goals.add(2, new TradeGoal(m, env));
  goals.add(3, new BedGoal(m, env));
  goals.add(4, new CourtGoal(m, env));
  goals.add(5, new FetchGoal(m, env));
  goals.add(5, new JobGoal(m, env));
  goals.add(6, new ShowGoal(m, env));
  goals.add(6, new FarmGoal(m, env));
  goals.add(7, new WorkGoal(m, env));
  goals.add(7, new ShareGoal(m, env));
  goals.add(7, new PlayGoal(m, env));
  goals.add(8, new WanderGoal(m, env));
  goals.add(9, new LookAtPlayerGoal(m, env, 8, 0.05));
  goals.add(10, new RandomLookAroundGoal(m, env));
});
