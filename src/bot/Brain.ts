import { enchantLevel, loadTicks } from '../inventory/enchantments';
import { PLAYER_DEAD, type PlayerEvent } from '../game/protocol';
import { CROSSBOW_SPEED, SPEAR_REACH, attackStrengthDelay, getItem, type EffectId } from '../inventory/items';
import { potionItem } from '../inventory/potions';
import { BUFF_POTIONS, HEAL_POTION, type BotLevel } from '../pvp/kit';
import { OFFHAND_SLOT } from '../inventory/Inventory';
import { AIR, COBWEB, COLLISION, FIRE_AGE, FLUID_KIND, FLUID_LAVA, IS_OPAQUE, IS_REPLACEABLE } from '../world/blocks';
import { FOOD_SPRINT_MIN } from './numbers';
import type { BotClient, Player, Rival } from './BotClient';
import { bodyFooting, clearRun, footing, Navigator, singes } from './nav';
import { Senses, type Belief } from './senses';
import { SKILLS, type Skill } from './skill';
import { LEARNS, Study, TACTICS, Ways, against, suits, withTactic, type Tactic } from './study';

/** What the bot is busy with (one thing at a time, as with hands). */
export type Doing = 'wait' | 'search' | 'post' | 'approach' | 'fight' | 'retreat' | 'eat' | 'shoot' | 'throw' | 'trick' | 'rescue' | 'potion' | 'restock' | 'pearl';

/** What its side has agreed on, where there is one that does. It still fights by its own lights. */
export interface Orders {
  /** Where to be while nobody is nearer than `leash`: behind something at (x, z), with a view of the others from (px, pz) beside it. */
  post: { x: number; y: number; z: number; px: number; pz: number } | null;
  leash: number;
  /** Whom they are all after, by player id. */
  focus: string | null;
  /** Hurt: to the post first, whoever is near. */
  back: boolean;
}

/** Every habit it can show, counted as it is used (the tests and the measuring tool read these). */
export interface Habits {
  hits: number; sprintHits: number; critTries: number; wTaps: number; sTaps: number; jumpResets: number; shields: number; axeSwaps: number; charges: number; jabs: number;
  dives: number; smashes: number; totems: number; swaps: number; lunges: number; pearls: number; escapes: number;
  cocoons: number; meals: number; shots: number; webs: number; lavas: number; waters: number; fires: number; strafeTurns: number; dodges: number; searches: number;
  loads: number; bolts: number; snowballs: number; sneaks: number; sidesteps: number;
  drinks: number; healsThrown: number; buffsThrown: number; potionsThrown: number; restocks: number;
}
const noHabits = (): Habits => ({ cocoons: 0, hits: 0, sprintHits: 0, critTries: 0, wTaps: 0, sTaps: 0, jumpResets: 0, shields: 0, axeSwaps: 0, charges: 0, jabs: 0, dives: 0, pearls: 0, totems: 0, escapes: 0, smashes: 0, swaps: 0, lunges: 0, meals: 0, shots: 0, webs: 0, lavas: 0, waters: 0, fires: 0, strafeTurns: 0, dodges: 0, searches: 0, loads: 0, bolts: 0, snowballs: 0, sneaks: 0, sidesteps: 0, drinks: 0, healsThrown: 0, buffsThrown: 0, potionsThrown: 0, restocks: 0 });

const DEG = Math.PI / 180;
/** Reach of a hand to another player (vanilla entity_interaction_range). */
const REACH = 3;
const PEARL = 'blockbound:ender_pearl', TOTEM = 'blockbound:totem_of_undying';
const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const id = (s: string) => `blockbound:${s}`;
type Trick = 'webs' | 'lava' | 'flint' | 'water';
const TRICK_ITEM: Record<Trick, string> = { webs: id('cobweb'), lava: id('lava_bucket'), flint: id('flint_and_steel'), water: id('water_bucket') };

/** What it may have to drink, and what each is for. */
const DRINK: [item: string, effect: EffectId][] = [[potionItem('strong_swiftness'), 'speed'], [potionItem('strong_strength'), 'strength'], [potionItem('fire_resistance'), 'fire_resistance']];
const FIREPROOF = DRINK[2][0];
/** The same to throw at its own feet: quicker, so these come first. */
const BUFF: [item: string, effect: EffectId][] = [[BUFF_POTIONS.strengths, 'strength'], [BUFF_POTIONS.speeds, 'speed'], [BUFF_POTIONS.fires, 'fire_resistance']];
const BOOSTS = [...BUFF, ...DRINK];
/** What helps when hurt, the best first: thrown at one's own feet, or drunk. */
const CURES: [item: string, how: 'self' | 'drink'][] = [[HEAL_POTION, 'self'], [potionItem('healing', 'splash'), 'self'], [potionItem('strong_healing'), 'drink'], [potionItem('healing'), 'drink'], [potionItem('regeneration', 'splash'), 'self'], [potionItem('regeneration'), 'drink']];
/** The plain ones, for before a fight. */
const PLAIN: [item: string, effect: EffectId][] = [[potionItem('swiftness'), 'speed'], [potionItem('strength'), 'strength']];
const HARMING = potionItem('harming', 'splash'), POISON = potionItem('poison', 'splash'), SLOWNESS = potionItem('slowness', 'splash'), WEAKNESS = potionItem('weakness', 'splash');
const isPotion = (item: string) => !!getItem(item)?.potion;
/** What it carries more of than the hotbar holds. */
const fetched = (item: string) => isPotion(item) || item === PEARL;
/** What gives up its place in the hotbar for a potion, the least useful first. */
const SPARE = ['glass_bottle', 'bucket', 'snowball', 'crossbow'].map(id);

/** How to aim something shot or thrown at `speed` that drops by `gravity` a tick: the pitch that hits something `d` away and `dy` up, and the ticks it takes. */
export function bowAim(d: number, dy: number, speed = 3, gravity = 0.05): { pitch: number; ticks: number } {
  let pitch = Math.atan2(dy, d), ticks = d / speed;
  for (let k = 0; k < 6; k++) {
    let x = 0, y = 0, vx = Math.cos(pitch) * speed, vy = Math.sin(pitch) * speed, t = 0;
    while (x < d && t < 80) { const f = Math.min(1, (d - x) / Math.max(1e-6, vx)); x += vx * f; y += vy * f; t += f; if (f < 1) break; vx *= 0.99; vy = vy * 0.99 - gravity; }
    pitch += Math.atan2(dy - y, d) * 0.95;
    ticks = t;
  }
  return { pitch: Math.max(-1.4, Math.min(1.4, pitch)), ticks };
}

/**
 * The same from someone on the move: what is thrown keeps the thrower's own
 * motion (a tick's worth, `with`), so it is aimed as much to the other side.
 */
export function throwAim(dx: number, dy: number, dz: number, speed: number, gravity: number, own: { x: number; y: number; z: number }): { yaw: number; pitch: number; ticks: number } {
  let x = dx, y = dy, z = dz, aim = { pitch: 0, ticks: 0 };
  for (let k = 0; k < 4; k++) {
    aim = bowAim(Math.max(0.1, Math.hypot(x, z)), y, speed, gravity);
    const far = (1 - 0.99 ** aim.ticks) / 0.01;
    x = dx - own.x * far; y = dy - own.y * far; z = dz - own.z * far;
  }
  return { yaw: Math.atan2(-x, -z), ...aim };
}

/**
 * The bot's mind. Each tick it takes in what its senses pass on, picks what
 * to be busy with, and presses the keys and moves the mouse for it. The
 * habits of good players (resetting a sprint between hits, jumping into a
 * blow, critical hits, a shield up only when a blow is due) are used when
 * the moment calls for them; the skill says how reliably.
 */
export class Brain implements Player {
  doing: Doing = 'wait';
  habits = noHabits();
  /** What it knows of the one it is fighting; of each of several it keeps its own picture. */
  senses: Senses;
  private minds = new Map<number, Senses>();
  private nextPick = 0;
  /** How it finds its way; an arena with several floors brings its own. */
  nav: Navigator;
  /** What its side wants of it (null: it is on its own). */
  orders: Orders | null = null;
  /** Where it goes to look for somebody it has lost, one place after the other. */
  haunt: (() => { x: number; z: number; y?: number }) | null = null;
  /** Where it is looking, and the drift of an unsteady hand. */
  private drift = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, until: 0 };
  private side = 1;
  private sideUntil = 0;
  private strafing = false;
  /** Keys let go or pressed until a tick, for the resets. */
  private letGoUntil = -1;
  private backUntil = -1;
  private linedUp = 0;
  private hitAt = -100;
  private hurtAt = -100;
  private hurtTimes: number[] = [];
  private critUntil = -1;
  private noCritUntil = -1;
  private jumpResetAt = -1;
  private guardUntil = -1;
  private guardAgain = -1;
  private retreatSince = -1;
  private fightOnUntil = -1;
  private prepared = false;
  private nextThought = 0;
  private trick: { kind: Trick; x: number; y: number; z: number; until: number; self: boolean } | null = null;
  private nextTrick = 0;
  /** Water it put down itself and will want back. */
  private poured: { x: number; y: number; z: number; until: number } | null = null;
  /** Caught in a web: is it to be washed away? Null when in none. */
  private washing: boolean | null = null;
  /** Shut in between two webs of its own, where no blow gets through, for as long as it needs to eat. */
  private cocoon: { x: number; y: number; z: number; since: number; put: number } | null = null;
  private noCocoonUntil = 0;
  private volley = 0;
  private noBowUntil = 0;
  /** Since when it has been trying to line up a loaded crossbow. */
  private aimSince = -1;
  private throws = 0;
  private nextThrow = 0;
  private noThrowUntil = 0;
  /** Out of the way of something flying: which way, and until when. */
  private aside: { x: number; z: number; until: number } | null = null;
  private noAsideUntil = 0;
  private low = false;
  private stuckFor = 0;
  private wasAt = { x: 0, z: 0 };
  private searchAt: { x: number; z: number } | null = null;
  private patience = 1;
  /** The potion it is busy with: at its own feet, at the rival, or to drink. */
  private potion: { item: string; how: 'self' | 'rival' | 'drink' | 'mate'; since: number; until: number; begun: boolean; at?: () => { x: number; y: number; z: number } | null } | null = null;
  private noPotionUntil = 0;
  private bag: { next: number; put: number; clicks: number[] } | null = null;
  private noBagUntil = 0;

  /** What it can do at its best, by its level; and what it does of it just now (see `study`). */
  skill: Skill;
  constructor(private me0: { world: BotClient['server']['world'] }, readonly base: Skill, private rand: () => number = Math.random) {
    this.skill = base;
    const level = (Object.keys(SKILLS) as BotLevel[]).find((l) => SKILLS[l] === base);
    this.learns = LEARNS[level ?? 'hard'];
    this.ways = new Ways(TACTICS, rand);
    this.senses = this.eyes();
    this.nav = new Navigator(me0.world);
    this.patience = base.patience;
  }

  // --- Getting to know the other one, and trying things (see study.ts) ------------------------------

  /** What it has found out in this match; those of a side share theirs (`share`). */
  study = new Study();
  /** Somebody else says when a round is over. */
  private shared = false;
  share(s: Study): void { this.study = s; this.shared = true; }
  /** Plays every round the same, for measuring. */
  fixed = false;
  readonly learns: number;
  readonly ways: Ways<Tactic>;
  private began = -1;
  private mine = 20;
  private theirs = 20;
  private got = 0;
  private gave = 0;
  private since = 0;

  /** The round is over for it: how did that go? */
  private judge(): void {
    if (this.began < 0) return;
    this.began = -1;
    this.ways.result(this.mine <= 0 ? -1 : this.theirs <= 0 ? 1 : (this.mine - this.theirs) / 12);
    if (!this.shared) this.study.round();
  }
  /** How to go about it: by what is in the bag, by what the other one does, and by what has worked. */
  private decide(me: BotClient): void {
    this.got = this.gave = 0;
    this.since = me.ticks;
    if (this.fixed) return;
    const rival = this.rivalId(me), y = rival ? this.study.style(rival) : null, k = rival ? this.study.sure(rival) * this.learns : 0;
    const bow = this.unloaded(me) >= 0 || this.loaded(me) >= 0 || (this.has(me, id('bow')) && this.arrowsLeft(me)), bag = Object.values(TRICK_ITEM).some((i) => this.has(me, i)), high = this.slot(me, (i) => getItem(i)?.tool?.kind === 'mace' || getItem(i)?.tool?.kind === 'spear') >= 0;
    this.ways.pick((t) => (t === 'afar' ? bow : t === 'tricks' ? bag : t === 'above' ? high : true) ? (y ? suits(t, y, k) : 1) * (t === 'even' ? 1.3 : 1) : 0, this.learns);
    this.adapt(me);
  }
  private knows = '';
  /** The habits of the moment: those of its level, turned a little by what it is trying and by whom it has before it. */
  private adapt(me: BotClient): void {
    const rival = this.knows = this.rivalId(me);
    if (this.fixed) return;
    const sure = rival ? this.study.sure(rival) : 0, s = withTactic(this.base, this.ways.now, this.learns, sure);
    this.skill = rival ? against(s, this.study.style(rival), sure * this.learns) : s;
    for (const m of this.minds.values()) m.foresight = this.skill.foresight;
  }
  private rivalId(me: BotClient): string { return (me.fighting !== null && me.rivals.get(me.fighting)?.playerId) || me.foes()[0]?.playerId || ''; }

  /** Where it knows or thinks the others are. */
  known(me: BotClient): { r: Rival; b: Belief }[] {
    const out: { r: Rival; b: Belief }[] = [];
    for (const r of me.foes()) { const b = r.flags & PLAYER_DEAD ? null : this.minds.get(r.id)?.belief(me.ticks); if (b) out.push({ r, b }); }
    return out;
  }

  private eyes(): Senses { return new Senses(this.me0.world, this.skill.reaction, this.skill.foresight, this.rand); }
  private get world() { return this.me0.world; }
  private chance(p: number): boolean { return this.rand() < p; }

  noticed(id: number, event: PlayerEvent): void { this.pending.push({ id, event }); }
  private pending: { id: number; event: PlayerEvent }[] = [];
  private hurtNow = 0;
  hurt(amount: number): void { this.hurtNow += amount; this.got++; this.mine -= amount; }

  renewed(): void {
    this.judge();
    for (const m of this.minds.values()) m.reset();
    this.senses.reset();
    this.nextPick = 0;
    this.nav.reset();
    this.pending = [];
    this.trick = this.poured = this.searchAt = this.aside = this.potion = this.bag = this.cocoon = this.washing = null;
    this.noCocoonUntil = this.noPotionUntil = this.noBagUntil = 0;
    this.letGoUntil = this.backUntil = this.critUntil = this.jumpResetAt = this.guardUntil = this.guardAgain = this.retreatSince = this.fightOnUntil = this.noCritUntil = this.aimSince = -1;
    this.hitAt = this.hurtAt = -100;
    this.hurtTimes = [];
    this.lanceFrom = -1;
    this.lanceAgain = 0;
    this.dive = this.pearl = null;
    this.noPearlUntil = 0;
    this.diveAgain = this.lungeAgain = 0;
    this.linedUp = this.nextThought = this.nextTrick = this.volley = this.noBowUntil = this.stuckFor = this.hurtNow = this.throws = this.nextThrow = this.noThrowUntil = this.noAsideUntil = 0;
    this.prepared = this.outNow = false;
    this.stepAt = 0;
    this.orders = null;
    this.doing = 'wait';
  }

  // --- What is in the bags --------------------------------------------------------

  /** The hotbar slot holding something, or -1. */
  private slot(me: BotClient, want: (item: string) => boolean): number {
    const inv = me.inventory;
    const s = inv.slots[inv.selected];
    if (s && want(s.item)) return inv.selected;
    for (let i = 0; i < 9; i++) { const st = inv.slots[i]; if (st && want(st.item)) return i; }
    return -1;
  }
  private has(me: BotClient, item: string): boolean { return this.slot(me, (i) => i === item) >= 0; }
  private offItem(me: BotClient): string | null { return me.inventory.offhand?.item ?? null; }
  private get arrowsLeft() { return (me: BotClient) => [...me.inventory.slots, me.inventory.offhand ?? null].some((s) => s?.item === id('arrow')); }

  /** The best weapon to fight with: damage over time, or an axe against a raised shield. */
  weapon(me: BotClient, againstShield: boolean): number {
    if (againstShield) { const a = this.slot(me, (i) => getItem(i)?.tool?.kind === 'axe'); if (a >= 0) return a; }
    let best = -1, most = 0;
    for (let i = 0; i < 9; i++) {
      const t = me.inventory.slots[i] && getItem(me.inventory.slots[i]!.item)?.tool;
      if (!t || (t.kind !== 'sword' && t.kind !== 'axe' && t.kind !== 'mace')) continue;
      // Hits closer together than the half second of immunity are lost.
      const sharp = enchantLevel(me.inventory.slots[i], 'sharpness');
      const rate = (t.attackDamage + (sharp ? 0.5 + 0.5 * sharp : 0)) * Math.min(t.attackSpeed, 2);
      if (rate > most) { most = rate; best = i; }
    }
    return best;
  }

  // --- One tick --------------------------------------------------------------------

  play(me: BotClient): void {
    const now = me.ticks, s = this.skill, input = me.input;
    if (this.hurtNow > 0) { this.hurtAt = now; this.hurtTimes.push(now); this.hurtNow = 0; }
    while (this.hurtTimes.length && this.hurtTimes[0] < now - 60) this.hurtTimes.shift();
    this.look(me);
    const b = this.senses.belief(now);
    if (this.began < 0) { this.began = now; this.decide(me); } else if (this.rivalId(me) !== this.knows) this.adapt(me);
    // It gets the worst of it: something else.
    else if (this.got - this.gave >= 5 && now - this.since > 240 && this.chance(0.02 + 0.06 * this.learns)) { this.ways.result(-0.6); this.decide(me); }
    this.mine = me.stats.health + (me.stats.absorption ?? 0); this.theirs = me.rivalHealth ?? 20;
    if (b?.inView && me.fighting !== null) this.study.watch(this.knows, b, Math.hypot(b.x - me.physics.x, b.z - me.physics.z), b.x - me.physics.x, b.z - me.physics.z, now, now - this.began);
    input.forward = input.strafe = 0;
    input.jump = input.sneak = input.attack = false;
    input.sprint = false;
    let use = false;
    this.wander(now);

    const p = me.physics;
    const gap = b ? Math.hypot(b.x - p.x, b.z - p.z) : Infinity;
    if (b && b.stale > 0 && gap < 1.5 && !b.inView) this.searchAt = null;

    if (now >= this.nextThought) { this.nextThought = now + s.think; this.think(me, b, gap); }
    if (this.bag) { this.rummage(me, b, gap); if (this.bag) return; }
    if (this.minds.size && this.keepTotem(me)) return;
    if (this.cocoon) { input.use = this.sitTight(me, b); if (this.cocoon) return; input.use = false; }
    if (this.pearl) { this.playPearl(me, b); if (this.pearl) return; }
    if (this.rescue(me, b, gap)) { this.potion = null; return; }
    if (this.dive) { if (b && this.plunge(me, b)) return; this.dive = null; this.diveAgain = now + 25 + Math.floor(this.rand() * 60); }
    if (this.potion) { input.use = this.playPotion(me, b, gap); this.unstick(me); return; }
    if (this.trick) { this.playTrick(me, b); return; }
    this.heed(me);

    switch (this.doing) {
      case 'wait': case 'search': use = this.search(me, b); break;
      case 'post': use = this.keepPost(me, b, gap); break;
      case 'shoot': if (b) { this.shoot(me, b, gap); this.stepAside(me); return; } break;
      case 'throw': if (b) this.throwAt(me, b, gap); break;
      case 'eat': case 'retreat': if (b) use = this.heal(me, b, gap); break;
      default: if (b) use = this.fight(me, b, gap);
    }
    this.stepAside(me);
    // Low and quiet behind cover: no steps to be heard, no name to be seen over the wall.
    if (input.sneak !== this.low) { this.low = input.sneak; if (this.low) this.habits.sneaks++; }
    input.use = use;
  }

  /** Eyes and ears on everyone of the other side, then: whom to fight. */
  private look(me: BotClient): void {
    // (Where there are many others it gives its mind to those who are not far off.)
    const now = me.ticks, all = me.foes(), q = me.physics, foes = all.length > 6 ? all.filter((r) => r.id === me.fighting || Math.hypot(r.x - q.x, r.z - q.z) < 52) : all;
    for (const r of foes) if (!this.minds.has(r.id)) this.minds.set(r.id, this.minds.size ? this.eyes() : this.senses);
    for (const { id, event } of this.pending) if (me.isFoe(id)) {
      this.minds.get(id)?.noticed(now, event);
      const r = me.rivals.get(id);
      if (event === 'swing' && r && Math.hypot(r.x - q.x, r.z - q.z) < 6) this.study.swung(r.playerId, r.look.main, now);
      if (event === 'hurt' && id === me.fighting) this.gave++;
    }
    this.pending = [];
    // (Making something of each look also counts how long shields and bows have been up.)
    for (const r of foes) { const m = this.minds.get(r.id)!; m.look(me, r, foes.length > 3 && r.id !== me.fighting && Math.hypot(r.x - q.x, r.z - q.z) > 8 ? 4 : 1); if (foes.length > 1) m.belief(now); }
    if (!foes.length) this.senses.look(me, undefined);
    const r = foes.length > 1 ? this.choose(me, foes) : foes[0];
    if (!r) return;
    if (r.id !== me.fighting) {
      const mind = this.minds.get(r.id)!;
      if (mind !== this.senses) {
        // Someone else: what was meant for the last one is off.
        this.senses = mind;
        if (!this.trick?.self) this.trick = null;
        if (this.potion?.how === 'rival') this.potion = null;
        this.searchAt = null;
        this.linedUp = this.volley = this.throws = 0;
        this.guardUntil = this.aimSince = this.critUntil = -1;
        this.lanceFrom = -1;
        this.nextThought = now;
      }
      me.fighting = r.id;
    }
    if (me.bars) me.rivalHealth = me.bars(r.playerId);
  }

  /**
   * One of several: who is near and in view, not whom a partner has taken
   * on, and for good players whoever is nearly beaten. Running away, only
   * the nearest counts. It goes by what it has seen, like everything else.
   */
  private choose(me: BotClient, foes: Rival[]): Rival | undefined {
    const now = me.ticks, cur = foes.find((r) => r.id === me.fighting), up = (r: Rival) => !(r.flags & PLAYER_DEAD);
    if (cur && up(cur) && (now < this.nextPick || this.trick || this.potion?.how === 'rival')) return cur;
    this.nextPick = now + 10;
    const p = me.physics, fleeing = this.doing === 'retreat' || this.doing === 'eat';
    let best: Rival | undefined, least = Infinity;
    for (const r of foes) {
      if (!up(r)) continue;
      const b = this.minds.get(r.id)!.belief(now), d = b && b.stale < 100 ? Math.hypot(b.x - p.x, b.z - p.z) + (b.inView ? 0 : 3 + b.stale * 0.15) : 40;
      let w = d;
      if (!fleeing) {
        // (With a side that picks one together, that one; else not whom a partner has.)
        if (this.orders?.focus) { if (r.playerId === this.orders.focus) w -= 6; }
        else w += 3.5 * me.partners.filter((o) => !o.dead && o.fighting === r.id).length;
        if (this.skill.think <= 6 && me.bars) w -= Math.max(0, 1 - me.bars(r.playerId) / 20) * 4;
      }
      if (r === cur) w -= 2;
      if (w < least) { least = w; best = r; }
    }
    return best ?? cur ?? foes[0];
  }

  /** Something is flying at it: get out of its line, if this level thinks of it. */
  private heed(me: BotClient): void {
    const now = me.ticks;
    if (now < this.noAsideUntil) return;
    const m = this.senses.incoming(me);
    if (!m) return;
    this.noAsideUntil = now + 12;
    // Behind a raised shield there is nothing to fear.
    if (me.interaction.usingItem === id('shield') || !this.chance(this.skill.sidestep)) return;
    const p = me.physics, free = (k: number) => bodyFooting(this.world, p.x + m.x * k, p.y, p.z + m.z * k) === 'free';
    const k = free(1) ? 1 : free(-1) ? -1 : 0;
    if (!k) return;
    this.aside = { x: m.x * k, z: m.z * k, until: now + Math.min(8, Math.ceil(m.ticks) + 1) };
    this.habits.sidesteps++;
  }
  private stepAside(me: BotClient): void {
    if (!this.aside || me.ticks > this.aside.until || me.interaction.eating !== null) { this.aside = null; return; }
    this.go(me, this.aside.x, this.aside.z, true);
  }

  /** What to be busy with: a second look every few ticks. */
  private think(me: BotClient, b: Belief | null, gap: number): void {
    const now = me.ticks, s = this.skill;
    if (this.potion || this.bag) return;
    if (this.wantsPotion(me, b, gap)) return;
    const o = this.orders;
    // Falling back, unless somebody is at its throat and there is no getting away.
    if (o?.back && o.post && !(gap < 2.4 && this.hurtTimes.length >= 3)) { this.doing = 'post'; return; }
    if (!b || b.stale > 25) { this.doing = o?.post ? 'post' : 'search'; return; }
    const { health, food } = me.stats, absorb = me.stats.absorption ?? 0;
    const gaps = this.has(me, id('golden_apple')), steak = this.has(me, id('cooked_beef')) && food < 20;
    const hurting = health + absorb <= s.healAt, hungry = steak && (food <= 6 || (food < 18 && health < 18));
    const canHeal = (hurting && (gaps || (steak && food < 18))) || hungry;
    // Before the first blow a golden apple is worth its hearts.
    const early = s.prepares && !this.prepared && gaps && absorb === 0 && gap > 11 && b.inView && me.inventory.slots.some((x) => x?.item === id('golden_apple') && x.count >= 5);
    if (this.doing === 'eat' && chewing(me)) return; // see it through
    if (early) { this.prepared = true; this.doing = 'eat'; this.retreatSince = now; return; }
    if (hurting && b.inView && this.wantsPearl(me, b, gap, 'away')) return;
    if (canHeal && now > this.fightOnUntil) {
      if (this.doing !== 'retreat' && this.doing !== 'eat') this.retreatSince = now;
      // Good players do not run from someone nearly dead when a hit would end it.
      const finish = rivalNearlyDead(me) && health > 5 && s.think <= 6;
      if (!finish) {
        this.doing = 'retreat';
        if (hurting && gaps && this.wantsCocoon(me, gap)) return;
        if (gap < 6) this.plan(me, b, gap, true);
        if (!this.trick && this.wantsThrow(me, b, gap, true)) this.doing = 'throw';
        return;
      }
    }
    if (this.wantsPearl(me, b, gap, 'near')) return;
    if (this.wantsBow(me, b, gap)) { if (this.doing !== 'shoot') this.volley = 2 + Math.floor(this.rand() * 4); this.doing = 'shoot'; return; }
    if (this.doing === 'throw' && this.throws > 0) return;
    if (o?.post && gap > o.leash) { this.doing = 'post'; return; }
    if (this.wantsThrow(me, b, gap, false)) { this.doing = 'throw'; return; }
    this.doing = gap > 6 ? 'approach' : 'fight';
    this.plan(me, b, gap, false);
    // Strafing: change sides now and then, sooner after being hit.
    if (now >= this.sideUntil) {
      this.strafing = this.chance(s.strafe);
      if (this.chance(0.5) || now - this.hurtAt < 12) { this.side = -this.side; this.habits.strafeTurns++; }
      this.sideUntil = now + 10 + Math.floor(this.rand() * 22);
      this.heedful = this.chance(s.footwork);
      this.pressing = false;
    }
    if (this.heedful) this.mindTheGround(me, b);
  }

  // --- Hands -----------------------------------------------------------------------

  /** A slow drift of the aim, a new one every few ticks. */
  private wander(now: number): void {
    const d = this.drift, w = this.skill.wander * DEG;
    if (now >= d.until) {
      const g = () => (this.rand() + this.rand() + this.rand() - 1.5) / 0.75;
      d.toYaw = g() * w; d.toPitch = g() * w * 0.7;
      d.until = now + 5 + Math.floor(this.rand() * 9);
    }
    d.yaw += (d.toYaw - d.yaw) * 0.25;
    d.pitch += (d.toPitch - d.pitch) * 0.25;
  }

  /** Turn the view towards a direction: part of the way each tick and never faster than the wrist goes. */
  private turn(me: BotClient, yaw: number, pitch: number, steady = false): void {
    const s = this.skill, k = steady ? 0.3 : 1;
    const dy = wrap(yaw + this.drift.yaw * k - me.yaw), dp = pitch + this.drift.pitch * k - me.pitch;
    // (Two thoughts in one tick still have only one wrist.)
    if (this.wrist.at !== me.ticks) this.wrist = { at: me.ticks, went: 0 };
    const cap = Math.max(0, s.turn * DEG - this.wrist.went), dist = Math.hypot(dy, dp);
    const step = Math.min(cap, dist * s.settle + Math.min(dist, 0.4 * DEG)), f = dist > 1e-6 ? step / dist : 0;
    this.wrist.went += step;
    me.yaw = wrap(me.yaw + dy * f);
    me.pitch = Math.max(-1.56, Math.min(1.56, me.pitch + dp * f));
  }
  private wrist = { at: -1, went: 0 };

  private lookAt(me: BotClient, x: number, y: number, z: number, steady = false): void {
    const dx = x - me.physics.x, dz = z - me.physics.z;
    this.turn(me, Math.atan2(-dx, -dz), Math.atan2(y - me.eyeY, Math.max(0.05, Math.hypot(dx, dz))), steady);
  }
  /** The part of the rival nearest its own eye level, where a hit reaches farthest. */
  private faceRival(me: BotClient, b: Belief): void {
    const eye = me.eyeY;
    this.lookAt(me, b.x, Math.max(b.y + 0.35, Math.min(b.y + b.height - 0.25, eye - 0.12)), b.z);
  }

  /**
   * Walk in a world direction with the keys: the nearest of the eight a
   * keyboard has, turned away from walls, drops, fire, lava and webs. A
   * block in the way is jumped.
   */
  private go(me: BotClient, dx: number, dz: number, sprint: boolean): boolean {
    const p = me.physics, l = Math.hypot(dx, dz), input = me.input;
    if (l < 1e-4) return false;
    const want = Math.atan2(-dx, -dz), speed = Math.hypot(p.vx, p.vz);
    const look = 0.7 + speed * 4;
    let heading: number | null = null, hop = false, spare: number | null = null;
    for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.7, -1.7, 2.3, -2.3]) {
      const a = want + off * this.side, ux = -Math.sin(a), uz = -Math.cos(a), falls = this.nav.falls,
              near = bodyFooting(this.world, p.x + ux * 0.55, p.y, p.z + uz * 0.55, falls), far = bodyFooting(this.world, p.x + ux * look, p.y, p.z + uz * look, falls);
      const ok = (f: string) => f === 'free' || f === 'step';
      if (ok(near) && (ok(far) || (far === 'wall' && Math.abs(off) > 0.5))) { heading = a; hop = near === 'step' || (far === 'step' && speed > 0.15); break; }
      if (spare === null && ok(near)) { spare = a; }
    }
    heading ??= spare;
    // Already standing in something nasty: any way out will do.
    if (heading === null) heading = want;
    const rel = wrap(heading - me.yaw);
    let eighth = Math.round(rel / (Math.PI / 4));
    // (The keys only go eight ways: not the one of them that ends in the fire beside the way.)
    if (!singes(this.world, p.x, p.y, p.z)) {
      const hot = (k: number) => { const a = me.yaw + k * Math.PI / 4, ux = -Math.sin(a), uz = -Math.cos(a); return singes(this.world, p.x + ux * 0.4, p.y, p.z + uz * 0.4) || singes(this.world, p.x + ux * look, p.y, p.z + uz * look); };
      if (hot(eighth)) { const lean = rel > eighth * Math.PI / 4 ? 1 : -1, other = [1, -1, 2, -2, 3, -3, 4].map((k) => eighth + k * lean).find((k) => !hot(k)); if (other !== undefined) eighth = other; }
    }
    const f = Math.cos(eighth * Math.PI / 4), st = Math.sin(eighth * Math.PI / 4);
    input.forward = Math.abs(f) < 0.3 ? 0 : Math.sign(f);
    input.strafe = Math.abs(st) < 0.3 ? 0 : Math.sign(st);
    input.sprint = sprint && input.forward > 0;
    if (hop && p.onGround) input.jump = true;
    return true;
  }

  /** Jump out of what one is stuck against. */
  private unstick(me: BotClient): void {
    const p = me.physics, moved = Math.hypot(p.x - this.wasAt.x, p.z - this.wasAt.z);
    const pushing = me.input.forward !== 0 || me.input.strafe !== 0;
    this.stuckFor = pushing && moved < 0.03 && !(p.stuck !== undefined && p.stuck >= 0) ? this.stuckFor + 1 : 0;
    if (this.stuckFor > 6) { me.input.jump = true; if (this.stuckFor % 14 === 13) this.side = -this.side; }
    this.wasAt = { x: p.x, z: p.z };
  }

  // --- Holding a place ------------------------------------------------------------------

  private outNow = false;
  private stepAt = 0;
  /**
   * Behind cover, and now and then a step out of it to look and shoot. True:
   * the button stays down (a crossbow is being pulled back meanwhile).
   */
  private keepPost(me: BotClient, b: Belief | null, gap: number): boolean {
    const o = this.orders!, t = o.post, p = me.physics, now = me.ticks, it = me.interaction;
    if (!t) { this.doing = b ? 'fight' : 'search'; return false; }
    const far = Math.hypot(t.x - p.x, t.z - p.z), armed = this.loaded(me) >= 0 || (this.has(me, id('bow')) && this.arrowsLeft(me));
    if (now >= this.stepAt) {
      this.outNow = !this.outNow && far < 1.6 && !o.back;
      // Out for as long as it takes to find somebody; behind it for as long as that takes to be forgotten.
      this.stepAt = now + (this.outNow ? 24 + this.rand() * 26 : (armed ? 14 : 30) + this.rand() * 34);
    }
    // Hit, or about to be shot at with nothing to answer: back in.
    if (this.outNow && (now - this.hurtAt < 3 || (b?.inView && b.drawing && b.drawTicks > 6 && now < this.noBowUntil && this.skill.dodge > 0.3))) { this.outNow = false; this.stepAt = now + 30 + this.rand() * 24; }
    const x = this.outNow ? t.px : t.x, z = this.outNow ? t.pz : t.z, d = Math.hypot(x - p.x, z - p.z);
    if (d > 0.3) {
      const way = d > 1.5 ? this.nav.toward(now, p.x, p.y, p.z, x, t.y, z) : { x, z };
      // On the way there it looks where it runs; near it, where the others are.
      if (d > 3 || !b) this.turn(me, Math.atan2(-(way.x - p.x), -(way.z - p.z)), 0, true); else this.faceRival(me, b);
      this.go(me, way.x - p.x, way.z - p.z, d > 3);
      if (o.back && d > 5 && p.onGround && p.sprinting && this.skill.think <= 9) me.input.jump = true;
      this.unstick(me);
    } else this.stuckFor = 0;
    if (d <= 3 && b) this.faceRival(me, b);
    else if (d <= 3) { const w = this.haunt?.(); if (w) this.lookAt(me, w.x, p.y + 1.4, w.z, true); }
    if (d < 0.6 && !this.outNow && this.keepsLow(now)) me.input.sneak = true;
    const xb = this.unloaded(me);
    if (xb >= 0 && !(b && b.inView && gap < 6) && (it.eating === null || it.usingItem === id('crossbow'))) {
      if (it.eating === null) { me.selectSlot(xb); return true; }
      return this.pullBack(me);
    }
    if (it.eating === null && !armed) this.takeWeapon(me, false);
    if (b?.inView) this.nextThought = Math.min(this.nextThought, now + 1);
    return false;
  }

  /** Throw something good at one of its own side (`at`: where they are). */
  aid(me: BotClient, item: string, at: () => { x: number; y: number; z: number } | null): boolean {
    if (this.potion || this.bag || this.trick || me.interaction.eating !== null || !this.has(me, item)) return false;
    this.potion = { item, how: 'mate', since: me.ticks, until: me.ticks + 24, begun: false, at };
    this.doing = 'potion';
    return true;
  }
  /** At its own feet, or drunk. */
  take(me: BotClient, item: string, how: 'self' | 'drink'): boolean {
    if (this.potion || this.bag || this.trick || me.interaction.eating !== null || !this.has(me, item)) return false;
    this.potion = { item, how, since: me.ticks, until: me.ticks + (how === 'self' ? 16 : 60), begun: false };
    this.doing = 'potion';
    return true;
  }

  // --- Finding the rival ---------------------------------------------------------------

  private search(me: BotClient, b: Belief | null): boolean {
    const p = me.physics;
    if (this.doing !== 'search') { this.doing = 'search'; this.habits.searches++; }
    // To where it was last seen; from there, from place to place.
    let to = b && b.stale < 200 && !(Math.hypot(b.x - p.x, b.z - p.z) < 2.5 && !b.inView) ? { x: b.x, z: b.z, y: b.y } : this.searchAt;
    if (!to || Math.hypot(to.x - p.x, to.z - p.z) < 2) {
      const a = this.rand() * Math.PI * 2, r = 5 + this.rand() * 12;
      to = this.searchAt = this.haunt?.() ?? { x: Math.sin(a) * r, z: Math.cos(a) * r };
    }
    const way = this.nav.toward(me.ticks, p.x, p.y, p.z, to.x, (to as { y?: number }).y ?? b?.y ?? p.y, to.z);
    // Look about while walking.
    const sweep = Math.sin(me.ticks * 0.09) * 1.1;
    this.turn(me, Math.atan2(-(way.x - p.x), -(way.z - p.z)) + sweep, 0, true);
    this.go(me, way.x - p.x, way.z - p.z, Math.abs(sweep) < 0.5);
    this.unstick(me);
    if (b?.inView) this.nextThought = me.ticks;
    // Nobody about: the time to load, quietly.
    const it = me.interaction, xb = this.unloaded(me);
    if (xb >= 0 && !b?.inView && (!b || b.stale > 12) && (it.eating !== null || this.readies(me.ticks))) {
      if (it.eating === null) { me.selectSlot(xb); me.input.sneak = this.keepsLow(me.ticks); return true; }
      if (it.usingItem === id('crossbow')) { me.input.sneak = this.keepsLow(me.ticks); return this.pullBack(me); }
    }
    this.takeWeapon(me, false);
    return false;
  }

  /** A crossbow within reach that is loaded, or one that could be; -1 without. */
  private loaded(me: BotClient): number { return me.inventory.slots.findIndex((s, i) => i < 9 && !!s?.loaded); }
  private unloaded(me: BotClient): number {
    return this.loaded(me) >= 0 || !this.arrowsLeft(me) ? -1 : this.slot(me, (i) => !!getItem(i)?.loads);
  }
  /** Keep pulling until the string is back, then let go: true while the button stays down. */
  private pullBack(me: BotClient): boolean {
    if ((me.interaction.eating ?? 0) < loadTicks(me.interaction.usingHand === 'off' ? me.inventory.offhand : me.inventory.slots[me.inventory.selected]) + 1) return true;
    this.habits.loads++;
    return false;
  }
  private readyRoll = { until: 0, on: true };
  private readies(now: number): boolean {
    if (now >= this.readyRoll.until) this.readyRoll = { until: now + 60, on: this.chance(this.skill.bow) };
    return this.readyRoll.on;
  }

  private takeWeapon(me: BotClient, axe: boolean): void {
    const w = this.weapon(me, axe);
    if (w >= 0 && me.interaction.eating === null) me.selectSlot(w);
  }

  // --- Fighting ------------------------------------------------------------------------

  private fight(me: BotClient, b: Belief, gap: number): boolean {
    const now = me.ticks, s = this.skill, p = me.physics, input = me.input, it = me.interaction;
    const reach = REACH - s.reachShort;
    const spear = this.slot(me, (i) => getItem(i)?.tool?.kind === 'spear'), lance = spear >= 0 ? this.lance(me, b, gap, spear) : null;
    if (lance !== null) return lance;
    if (this.goesUp(me, b, gap)) return false;
    if (this.lungesIn(me, b, gap)) return false;
    // How far the rival's body really is from the eye.
    const near = Math.max(0, gap - 0.3);
    const seen = b.inView;

    // A shield in the way calls for the axe; without one, for patience and going round.
    const guarded = b.shieldUp && b.shieldTicks >= 1;
    const wantAxe = guarded && b.shieldTicks >= s.axeSwap && this.slot(me, (i) => getItem(i)?.tool?.kind === 'axe') >= 0 && gap < 5;
    const before = me.inventory.selected;
    this.takeWeapon(me, wantAxe);
    if (wantAxe && me.inventory.selected !== before) this.habits.axeSwaps++;
    const axe = getItem(me.inventory.slots[me.inventory.selected]?.item ?? '')?.tool?.kind === 'axe';

    this.faceRival(me, b);
    const strength = it.attackStrength(0.5), delay = attackStrengthDelay(me.inventory.slots[me.inventory.selected]?.item, me.level('haste'), me.level('mining_fatigue')), left = delay * (1 - strength);
    const comboing = now - this.hitAt < 25 && this.hurtAt < this.hitAt;
    const threatened = seen && near < 3.6 && b.threat <= s.reaction + 2 && !b.eating && !b.drawing && !b.loading && !b.shieldUp && facing(b, p.x, p.z) > 0.6;

    // --- Shield -----------------------------------------------------------------
    let use = false;
    const shield = this.offItem(me) === id('shield') && me.coolingDown(id('shield')) <= 0 && !mainHandUses(me);
    const rivalAxe = getItem(b.main)?.tool?.kind === 'axe';
    const free = it.eating === null || it.usingItem === id('shield');
    if (shield && free && now > this.guardUntil && now > this.guardAgain) {
      // A bow being drawn, or a loaded crossbow pointed this way: that one gives no other warning.
      const bolt = b.armed && seen && gap > 3.5 && facing(b, p.x, p.z) > 0.95, arrow = bolt || (b.drawing && b.drawTicks > 3 && gap > 3.5);
      // Up as soon as one's own hit is spent, since it takes a quarter second to count, if the rival's
      // next blow falls while one recovers; an axe makes it a liability.
      const blow = seen && near < 4 && left > 6 && b.threat <= left + 2 && !b.eating && !b.drawing && !b.loading && !b.shieldUp && facing(b, p.x, p.z) > 0.6;
      if ((arrow || blow) && !(rivalAxe && this.chance(s.axeWary))) {
        if (this.chance(s.shield)) { this.guardUntil = now + (arrow ? 16 : Math.ceil(left) + 5); this.habits.shields++; }
        // Whoever only aims must not keep it standing there.
        this.guardAgain = now + (bolt ? 45 : arrow ? 20 : 11);
      } else if ((arrow || blow) && rivalAxe) this.guardAgain = now + 10;
    }
    // Down once there is something better to do: a hit is ready, the rival within it, and its own blow just spent (or never coming).
    if (now <= this.guardUntil && shield && free) {
      const spent = b.threat > 4 || now >= this.guardUntil - 1;
      if ((left <= 1 && near < reach && !b.drawing && spent) || (near > 4.5 && !b.drawing && !b.armed)) this.guardUntil = now - 1; else use = true;
    }

    // --- Critical hits: start the jump so as to come down as the weapon is ready ------
    // Where the two will be when it comes down, some eight ticks from now.
    const closing = -((b.x - p.x) * (b.vx - p.vx) + (b.z - p.z) * (b.vz - p.vz)) / Math.max(gap, 0.1);
    const then = near - Math.max(-0.1, Math.min(0.3, closing)) * 8;
    if (p.onGround && it.eating === null && !use && seen && !guarded && now > this.noCritUntil && left <= 7.5 && then < reach - 0.3 && then > -1.2 && near > 0.6 && this.clearAbove(me)) {
      this.noCritUntil = now + 11;
      // A rival being juggled is kept running from hit to hit now and then; mostly the heavier blow is worth more.
      if (this.chance(s.crit * (comboing ? 0.7 : 1))) { input.jump = true; this.critUntil = now + 13; this.habits.critTries++; }
    }
    const critting = now <= this.critUntil && !(p.onGround && now > this.critUntil - 11);
    if (!critting) this.critUntil = -1;

    // --- The hit --------------------------------------------------------------------
    const e = it.entityTarget;
    // (A partner in between: round them.)
    const between = !!e && !me.isFoe(e.id);
    const lined = !!e && !between && e.distance <= reach;
    this.linedUp = lined ? this.linedUp + 1 : 0;
    // Spamming clicks is a habit too, a bad one.
    const ready = strength >= Math.min(this.patience, 0.999) || (guarded && axe);
    const falling = p.vy < -0.08 && !p.onGround;
    // With a critical coming, wait for the fall (but not for ever).
    const hold = critting && !falling && now < this.critUntil - 1;
    if (lined && ready && !hold && !use && it.eating === null && this.linedUp > s.clickDelay && (!guarded || axe || this.behind(b, p.x, p.z))) {
      // The mace with Breach for just this blow: the damage and the speed are still those of the weapon before.
      const breach = guarded ? -1 : this.enchanted(me, 'mace', 'breach');
      if (breach >= 0 && breach !== me.inventory.selected && this.chance(s.swap)) { me.selectSlot(breach); this.habits.swaps++; }
      input.press('attack');
      this.linedUp = 0;
      this.hitAt = now;
      this.habits.hits++;
      if (p.sprinting && !critting) this.habits.sprintHits++;
      this.patience = this.chance(s.impatience) ? 0.35 + this.rand() * 0.4 : s.patience;
      // Stop the run for a moment, or step back out of reach, so the next hit is a running one too.
      if (this.chance(s.sTap) && near < 2.4) { this.backUntil = now + 4; this.habits.sTaps++; }
      else if (this.chance(s.wTap)) { this.letGoUntil = now + 2; this.habits.wTaps++; }
    }

    // Shut in behind webs: cut those first.
    if (!e && it.target?.block === COBWEB && it.target.distance <= reach && near < 4 && !use && it.eating === null) input.attack = true;

    // --- Jumping into a blow ---------------------------------------------------------
    if (threatened && p.onGround && b.threat <= 1.5 && near < 3 && now > this.jumpResetAt + 14 && !use && !critting && left > 3) {
      this.jumpResetAt = now;
      if (this.chance(s.jumpReset)) { input.jump = true; this.habits.jumpResets++; }
    }

    // --- Feet ------------------------------------------------------------------------
    const ux = (b.x - p.x) / Math.max(gap, 1e-3), uz = (b.z - p.z) / Math.max(gap, 1e-3);
    if (!clearRun(this.world, p.x, p.y, p.z, b.x, b.z) && gap > 2) {
      const way = this.nav.toward(now, p.x, p.y, p.z, b.x, b.y, b.z);
      this.go(me, way.x - p.x, way.z - p.z, true);
      this.unstick(me);
      return use;
    }
    // Come in for a hit when it will be ready on arrival; hang back out of reach while the rival's is ready and one's own is not.
    const arrive = Math.max(0, near - reach) / 0.28;
    let fwd = 1;
    if (now <= this.backUntil) fwd = -1;
    else if (gap < 1.1 && !critting) fwd = this.chance(0.5) ? -1 : 0;
    // With fire, lava or a web right behind the rival, every step and every hit goes that way.
    else if (this.pressing) fwd = 1;
    else if (near < 3.4 && !comboing && threatened && left > arrive + 3 && this.spacing(now)) { fwd = -1; }
    const side = between ? this.side : this.strafing && gap < 7 ? this.side * (gap < 4 ? 0.9 : 0.45) : (b.drawing || b.armed) && s.dodge > 0.3 ? this.side * 0.9 : 0;
    // Left of the way to the rival.
    const lx = uz, lz = -ux;
    let dx = ux * fwd + lx * side, dz = uz * fwd + lz * side;
    // Keep off the wall: with one's back to it there is no room to give.
    if (fwd < 0) { const back = bodyFooting(this.world, p.x - ux * 1.6, p.y, p.z - uz * 1.6); if (back !== 'free') { dx = lx * this.side; dz = lz * this.side; } }
    // Falling onto the rival for a critical: not sprinting. Otherwise run in, as often as this level remembers to.
    const run = fwd > 0 && now > this.letGoUntil && !critting && me.stats.food > FOOD_SPRINT_MIN && (gap > 4.5 || this.runs(now));
    if (now <= this.letGoUntil && fwd > 0) { dx = lx * side; dz = lz * side; }
    this.go(me, dx, dz, run);
    // Long runs are quicker jumped.
    if (run && gap > 8 && p.onGround && s.think <= 9 && Math.abs(wrap(Math.atan2(-ux, -uz) - me.yaw)) < 0.3 && footing(this.world, p.x + ux * 3, p.y, p.z + uz * 3) === 'free') input.jump = true;
    this.unstick(me);
    return use;
  }

  /** Since when the spear is lowered (-1: it is not), and when to think of it again. */
  private lanceFrom = -1;
  private lanceAgain = 0;
  /**
   * With a spear: lowered and carried into the rival at a run while there is
   * room for it, then on with the other weapon. Without another one, jabs
   * from where the rival's hand does not reach. Null: fight as usual.
   */
  private lance(me: BotClient, b: Belief, gap: number, slot: number): boolean | null {
    const now = me.ticks, s = this.skill, p = me.physics, it = me.interaction, info = getItem(me.inventory.slots[slot]!.item)!.tool!.charge!;
    const ux = (b.x - p.x) / Math.max(gap, 1e-3), uz = (b.z - p.z) / Math.max(gap, 1e-3), open = clearRun(this.world, p.x, p.y, p.z, b.x, b.z);
    const guarded = b.shieldUp && b.shieldTicks >= s.reaction;
    if (this.lanceFrom >= 0) {
      // Too close for its point, round a corner, or a run that never got there.
      if (gap < 1.9 || !open || guarded || now - this.lanceFrom > info.delay + 70 || (it.eating !== null && it.useKind !== 'spear')) { this.lanceFrom = -1; this.lanceAgain = now + 25; return false; }
    } else if (now >= this.lanceAgain && b.inView && open && !guarded && it.eating === null && me.stats.food > FOOD_SPRINT_MIN && gap > 3.1 + info.delay * 0.28 && gap < 20) {
      if (this.chance(s.spear)) { this.lanceFrom = now; this.habits.charges++; } else this.lanceAgain = now + 40;
    }
    if (this.lanceFrom >= 0) {
      me.selectSlot(slot);
      this.faceRival(me, b);
      this.go(me, ux, uz, true);
      this.unstick(me);
      return true;
    }
    if (this.weapon(me, false) >= 0) return null;

    // Nothing but the spear.
    if (it.eating === null) me.selectSlot(slot);
    this.faceRival(me, b);
    const off = Math.abs(wrap(Math.atan2(-(b.x - p.x), -(b.z - p.z)) - me.yaw)) * gap, ready = it.attackStrength(0) >= 1;
    this.linedUp = b.inView && off < 0.35 && gap > 2.1 && gap < SPEAR_REACH + 0.2 - s.reachShort ? this.linedUp + 1 : 0;
    if (ready && it.eating === null && this.linedUp > s.clickDelay) { me.input.press('attack'); this.linedUp = 0; this.hitAt = now; this.habits.jabs++; }
    if (!open && gap > 2) {
      const way = this.nav.toward(now, p.x, p.y, p.z, b.x, b.y, b.z);
      this.go(me, way.x - p.x, way.z - p.z, true);
      this.unstick(me);
      return false;
    }
    let fwd = gap < 3.4 ? -1 : gap > 4.1 ? 1 : 0;
    const side = this.strafing || gap < 2.1 ? this.side * 0.8 : 0;
    if (fwd < 0 && bodyFooting(this.world, p.x - ux * 1.6, p.y, p.z - uz * 1.6) !== 'free') fwd = 0;
    // (With one's back to the wall, along it.)
    const along = fwd === 0 && gap < 3.4 ? this.side : side;
    this.go(me, ux * fwd + uz * along, uz * fwd - ux * along, fwd > 0 && gap > 5);
    this.unstick(me);
    return false;
  }

  /** The slot of a weapon of a kind with an enchantment on it, or -1. */
  private enchanted(me: BotClient, kind: string, ench: 'breach' | 'lunge'): number {
    for (let i = 0; i < 9; i++) { const st = me.inventory.slots[i]; if (st && getItem(st.item)?.tool?.kind === kind && enchantLevel(st, ench)) return i; }
    return -1;
  }

  private lungeAgain = 0;
  /** From some way off: the ready weapon changed for a spear with Lunge in the moment of the jab, which carries one there at once. */
  private lungesIn(me: BotClient, b: Belief, gap: number): boolean {
    const now = me.ticks, p = me.physics, it = me.interaction;
    if (now < this.lungeAgain || gap < 4 || gap > 11 || !b.inView || it.eating !== null || it.attackStrength(0) < 1 || me.stats.food < 7 || p.inWater) return false;
    const spear = this.enchanted(me, 'spear', 'lunge');
    if (spear < 0 || spear === me.inventory.selected || !clearRun(this.world, p.x, p.y, p.z, b.x, b.z)) return false;
    this.faceRival(me, b);
    if (Math.abs(wrap(Math.atan2(-(b.x - p.x), -(b.z - p.z)) - me.yaw)) > 0.12) return false;
    this.lungeAgain = now + 30 + Math.floor(this.rand() * 30);
    if (!this.chance(this.skill.swap)) return false;
    me.selectSlot(spear);
    me.input.press('attack');
    this.habits.lunges++;
    this.go(me, b.x - p.x, b.z - p.z, true);
    return true;
  }

  /** On the way up on a wind charge, and down again with the mace. */
  private dive: { since: number; up: boolean; top: number; still: number; stunned: number } | null = null;
  private diveAgain = 0;
  /** Is there a mace, a wind charge, room above and somebody to land on? */
  private goesUp(me: BotClient, b: Belief, gap: number): boolean {
    const now = me.ticks, p = me.physics;
    if (now < this.diveAgain || !p.onGround || p.inWater || gap > 7 || !b.inView || me.interaction.eating !== null || me.coolingDown(id('wind_charge')) > 0) return false;
    if (!this.has(me, id('wind_charge')) || this.diver(me) < 0) return false;
    this.diveAgain = now + 40;
    for (let y = 2; y <= 10; y++) if (!Number.isNaN(COLLISION[this.world.getBlock(Math.floor(p.x), Math.floor(p.y + y), Math.floor(p.z)) * 6])) return false;
    if (!this.chance(this.skill.mace)) return false;
    this.dive = { since: now, up: false, top: p.y, still: 0, stunned: -100 };
    this.habits.dives++;
    return this.plunge(me, b);
  }
  /** The mace to come down with: rather the one made for it. */
  private diver(me: BotClient): number {
    let best = -1, most = -1;
    for (let i = 0; i < 9; i++) {
      const st = me.inventory.slots[i];
      if (!st || getItem(st.item)?.tool?.kind !== 'mace') continue;
      const worth = 1 + enchantLevel(st, 'density') + enchantLevel(st, 'wind_burst');
      if (worth > most) { most = worth; best = i; }
    }
    return best;
  }

  /** One tick of it; false once it is over. */
  private plunge(me: BotClient, b: Belief): boolean {
    const d = this.dive!, now = me.ticks, s = this.skill, p = me.physics, it = me.interaction, mace = this.diver(me);
    if (mace < 0) return false;
    if (!d.up) {
      // A wind charge at one's own feet, and a jump with it.
      const winds = this.slot(me, (i) => i === id('wind_charge'));
      if (winds < 0 || now - d.since > 14 || it.eating !== null) return false;
      me.selectSlot(winds);
      this.turn(me, Math.atan2(-(b.x - p.x), -(b.z - p.z)), -1.55, true);
      if (me.pitch < -1.35 && p.onGround) { me.input.press('use'); me.input.jump = true; d.up = true; d.since = now; d.top = p.y; }
      return true;
    }
    if (p.vy > 0) d.top = p.y; else d.top = Math.max(d.top, p.y);
    d.still = p.onGround ? d.still + 1 : 0;
    if (now - d.since > 6 && d.still > 1) return false; // down again
    if (now - d.since > 160 || p.inWater) return false;
    // Over to where they will be.
    const lead = Math.min(8, 2 + Math.max(0, p.y - b.y)), x = b.x + b.vx * lead * s.foresight, z = b.z + b.vz * lead * s.foresight, dx = x - p.x, dz = z - p.z;
    this.faceRival(me, b);
    const over = Math.hypot(dx, dz);
    // Out of reach of a glide: a pearl from up here, and down on them after all.
    if (over > 8 && p.vy < 0.1 && p.y - b.y > 2 && it.eating === null && this.wantsPearl(me, b, over, 'near')) { this.playPearl(me, b); return true; }
    if (over > 0.8) this.steer(me, dx, dz); else if (Math.hypot(p.vx, p.vz) > 0.12) this.steer(me, -p.vx, -p.vz);
    const fell = d.top - p.y, guarded = b.shieldUp && b.shieldTicks >= s.reaction && facing(b, p.x, p.z) > 0, axe = this.slot(me, (i) => getItem(i)?.tool?.kind === 'axe');
    // Good fighters keep the harder weapon in hand till the last moment.
    const swaps = s.swap >= 0.5, hard = swaps ? (axe >= 0 ? axe : this.weapon(me, false)) : mace;
    if (it.eating === null) me.selectSlot(hard >= 0 ? hard : mace);
    const e = it.entityTarget;
    if (!e || !me.isFoe(e.id) || e.distance > REACH - s.reachShort * 0.5 || p.vy >= 0 || fell < 1.7 || it.eating !== null) return true;
    if (guarded && now - d.stunned > 20) {
      // A shield takes even this: the axe first, and the mace right after it.
      if (axe >= 0 && swaps) { me.selectSlot(axe); me.input.press('attack'); d.stunned = now; this.habits.axeSwaps++; }
      return true;
    }
    if (me.inventory.selected !== mace) { me.selectSlot(mace); this.habits.swaps++; }
    me.input.press('attack');
    this.hitAt = now;
    this.habits.smashes++;
    return true;
  }
  /** The pearl it is about to throw: to land here. */
  private pearl: { x: number; y: number; z: number; near: boolean; until: number } | null = null;
  private noPearlUntil = 0;
  /**
   * Is a pearl worth what it hurts now, and is there a clear
   * throw? `near`: to the rival across a gap, at once if it eats or draws a
   * bow there. `away`: far from it, to heal in peace or out of a web.
   */
  private wantsPearl(me: BotClient, b: Belief, gap: number, why: 'near' | 'away'): boolean {
    const now = me.ticks, s = this.skill, p = me.physics, near = why === 'near', it = me.interaction;
    if (now < this.noPearlUntil || p.inWater || (it.eating !== null && it.usingItem !== id('shield')) || me.coolingDown(PEARL) > 0 || !this.has(me, PEARL)) return false;
    const all = me.stats.health + (me.stats.absorption ?? 0), busy = b.eating || b.drawing || b.armed;
    // (It costs up to 5.)
    if (all <= (near ? s.healAt + 1 : 5) || (near ? !b.inView || gap < (busy ? 7 : 11) : gap > 7)) return false;
    // Away only for something: to eat or to drink there.
    if (!near && !this.has(me, id('golden_apple')) && !this.has(me, HEAL_POTION) && !me.inventory.slots.some((x) => x?.item === HEAL_POTION)) return false;
    this.noPearlUntil = now + (near ? 40 : 25);
    if (!this.chance(s.pearls)) return false;
    const ux = (b.x - p.x) / Math.max(0.1, gap), uz = (b.z - p.z) / Math.max(0.1, gap), spots: { x: number; y: number; z: number }[] = [];
    if (near) {
      // Just short of where they will be: within a blow or two, and not into them.
      const lead = Math.min(20, gap) * s.foresight, x = b.x + b.vx * lead, z = b.z + b.vz * lead;
      for (const [out, side] of [[2.2, 0], [2.2, 1.5], [2.2, -1.5], [3.5, 0]]) spots.push({ x: x - ux * out - uz * side, y: b.y, z: z - uz * out + ux * side });
    } else {
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8, x = Math.sin(a), z = Math.cos(a);
        for (const far of [22, 17, 13]) spots.push({ x: p.x + x * far, y: p.y, z: p.z + z * far });
      }
      const d = (q: { x: number; z: number }) => Math.hypot(q.x - b.x, q.z - b.z);
      spots.sort((q, r) => d(r) - d(q));
      spots.length = 14;
    }
    for (const at of spots) {
      const end = this.pearlEnds(me, at);
      if (!end || Math.hypot(end.x - at.x, end.z - at.z) > (near ? 1.6 : 4) || Math.abs(end.y - at.y) > 2 || !this.safeAt(end)) continue;
      this.pearl = { ...at, near, until: now + 16 };
      this.potion = null;
      this.doing = 'pearl';
      return true;
    }
    return false;
  }
  /** Where a pearl thrown for a place would really come down, with what is in its way. */
  private pearlEnds(me: BotClient, at: { x: number; y: number; z: number }): { x: number; y: number; z: number } | null {
    const p = me.physics, aim = throwAim(at.x - p.x, at.y - me.eyeY, at.z - p.z, 1.5, 0.03, me.moved), c = Math.cos(aim.pitch);
    let x = p.x, y = me.eyeY, z = p.z, vx = -Math.sin(aim.yaw) * c * 1.5 + me.moved.x, vy = Math.sin(aim.pitch) * 1.5 + me.moved.y, vz = -Math.cos(aim.yaw) * c * 1.5 + me.moved.z;
    for (let t = 0; t < 70; t++) {
      for (let k = 1; k <= 3; k++) if (!Number.isNaN(COLLISION[this.world.getBlock(Math.floor(x + vx * k / 3), Math.floor(y + vy * k / 3), Math.floor(z + vz * k / 3)) * 6])) return { x, y, z };
      x += vx; y += vy; z += vz;
      vx *= 0.99; vy = vy * 0.99 - 0.03; vz *= 0.99;
    }
    return null;
  }
  /** Is there nothing hot, sticky or bottomless where it would stand? */
  private safeAt(at: { x: number; y: number; z: number }): boolean {
    const x = Math.floor(at.x), z = Math.floor(at.z);
    for (let y = Math.floor(at.y) + 1; y > at.y - 4; y--) {
      const s = this.world.getBlock(x, y, z);
      if (s === COBWEB || FLUID_KIND[s] === FLUID_LAVA || FIRE_AGE[s] >= 0) return false;
      if (!Number.isNaN(COLLISION[s * 6])) return true;
    }
    return false;
  }
  /** Aim it, for all the motion one has oneself, and let go. */
  private playPearl(me: BotClient, b: Belief | null): void {
    const t = this.pearl!, now = me.ticks, s = this.skill, p = me.physics, slot = this.slot(me, (i) => i === PEARL);
    me.input.use = false;
    if (slot < 0 || now > t.until) { this.pearl = null; this.doing = b ? 'fight' : 'search'; this.nextThought = now + 1; return; }
    if (me.interaction.eating !== null) return;
    me.selectSlot(slot);
    const aim = throwAim(t.x - p.x, t.y - me.eyeY, t.z - p.z, 1.5, 0.03, me.moved), slack = 2 * DEG + s.wander * DEG * 0.4;
    this.turn(me, aim.yaw, aim.pitch, true);
    if (Math.abs(wrap(aim.yaw - me.yaw)) > slack || Math.abs(aim.pitch - me.pitch) > slack) return;
    me.input.press('use');
    this.habits.pearls++;
    if (!t.near) { this.habits.escapes++; this.retreatSince = now; }
    // Once there: up on the wind again as soon as it likes, and the mace after it.
    else if (this.dive === null) this.diveAgain = Math.min(this.diveAgain, now + 12);
    this.pearl = null;
    this.noPearlUntil = now + 30 + Math.floor(this.rand() * 60);
    this.doing = t.near ? 'approach' : 'retreat';
    this.nextThought = now + 2;
  }
  /** Keys for a direction, in the air: there is nothing to walk round. */
  private steer(me: BotClient, dx: number, dz: number): void {
    const eighth = Math.round(wrap(Math.atan2(-dx, -dz) - me.yaw) / (Math.PI / 4)), f = Math.cos(eighth * Math.PI / 4), st = Math.sin(eighth * Math.PI / 4);
    me.input.forward = Math.abs(f) < 0.3 ? 0 : Math.sign(f);
    me.input.strafe = Math.abs(st) < 0.3 ? 0 : Math.sign(st);
    me.input.sprint = me.input.forward > 0;
  }

  private runRoll = { until: 0, on: true };
  private runs(now: number): boolean {
    if (now >= this.runRoll.until) this.runRoll = { until: now + 15, on: this.chance(this.skill.sprintHit) };
    return this.runRoll.on;
  }
  private spaceRoll = { until: 0, on: true };
  private spacing(now: number): boolean {
    if (now >= this.spaceRoll.until) { this.spaceRoll = { until: now + 14, on: this.chance(this.skill.dodge) }; if (this.spaceRoll.on) this.habits.dodges++; }
    return this.spaceRoll.on;
  }
  /** Lava, fire or a web within a few steps of a place in a direction. */
  private harmAlong(x: number, y: number, z: number, ux: number, uz: number, far: number): boolean {
    for (let d = 0.8; d <= far; d += 0.8) {
      const f = footing(this.world, x + ux * d, y, z + uz * d);
      if (f === 'harm' || f === 'web') return true;
      if (f === 'wall') return false;
    }
    return false;
  }
  private pressing = false;
  /** Has an eye on the ground till it next changes sides. */
  private heedful = false;
  /** Circle so that what burns is behind the rival and not behind oneself. */
  private mindTheGround(me: BotClient, b: Belief): void {
    this.pressing = false;
    const p = me.physics, d = Math.max(0.1, Math.hypot(b.x - p.x, b.z - p.z)), ux = (b.x - p.x) / d, uz = (b.z - p.z) / d;
    this.pressing = this.harmAlong(b.x, b.y, b.z, ux, uz, 3.2);
    if (this.pressing || !this.harmAlong(p.x, p.y, p.z, -ux, -uz, 3.6)) return;
    // Which way round is it clear behind?
    for (const turn of [0.9, 1.6]) for (const side of [this.side, -this.side]) {
      const a = turn * side, vx = ux * Math.cos(a) - uz * Math.sin(a), vz = uz * Math.cos(a) + ux * Math.sin(a);
      const x = b.x - vx * d, z = b.z - vz * d;
      if (bodyFooting(this.world, x, p.y, z) === 'free' && !this.harmAlong(x, p.y, z, -vx, -vz, 3)) { this.side = side; this.strafing = true; return; }
    }
  }

  /** Out of the arc a raised shield covers. */
  private behind(b: Belief, x: number, z: number): boolean { return facing(b, x, z) < -0.05; }
  private clearAbove(me: BotClient): boolean {
    const p = me.physics;
    return Number.isNaN(COLLISION[this.world.getBlock(Math.floor(p.x), Math.floor(p.y + 2.3), Math.floor(p.z)) * 6]);
  }

  // --- Healing ---------------------------------------------------------------------------

  private heal(me: BotClient, b: Belief, gap: number): boolean {
    const now = me.ticks, s = this.skill, p = me.physics, it = me.interaction;
    const food = me.stats.food, gaps = this.slot(me, (i) => i === id('golden_apple'));
    const meal = gaps >= 0 ? gaps : this.slot(me, (i) => i === id('cooked_beef') && food < 20);
    if (meal < 0) { this.doing = 'fight'; this.nextThought = now; return this.fight(me, b, gap); }
    const ran = now - this.retreatSince, low = me.stats.health <= 5;
    // Still holding something else up (a drawn bow, a shield): let go of it first.
    if (it.eating !== null && !chewing(me)) return false;
    const room = gap > s.healRoom || (b.eating && gap > 3) || (b.stale > 10 && !b.inView) || (this.senses.sinceHurt(now) < 8 && gap > 3.6);
    if (it.eating !== null) {
      this.doing = 'eat';
      if (it.eating === 1) this.habits.meals++;
      // Keep the eyes on the rival and the feet going backwards.
      this.faceRival(me, b);
      this.go(me, p.x - b.x, p.z - b.z, false);
      if (!b.inView && gap > 3 && this.keepsLow(now)) { me.input.sneak = true; me.input.forward = me.input.strafe = 0; }
      // Better to hit back than be cut down chewing, if there is any health to do it with.
      if (this.hurtTimes.length >= 3 && !low && it.eating < 16) { this.fightOnUntil = now + 50; this.doing = 'fight'; return false; }
      return true;
    }
    if (this.doing === 'eat' && ran > 40 && !(me.stats.health + (me.stats.absorption ?? 0) <= s.healAt)) { this.doing = 'fight'; this.nextThought = now; return false; }
    if (room || this.doing === 'eat' || ran > (low ? 45 : 90)) {
      me.selectSlot(meal);
      this.doing = 'eat';
      this.faceRival(me, b);
      return true;
    }
    // Run: face the way out, round whatever is there, and not into a corner.
    this.takeWeapon(me, false);
    const away = this.wayOut(me, b);
    this.turn(me, Math.atan2(-away.x, -away.z), 0, true);
    this.go(me, away.x, away.z, true);
    if (p.onGround && p.sprinting && s.think <= 9) me.input.jump = true;
    this.unstick(me);
    return false;
  }

  /** The open direction that gains the most room: away from the rival, but along the wall rather than against it. */
  private wayOut(me: BotClient, b: Belief): { x: number; z: number } {
    const p = me.physics;
    let best = { x: p.x - b.x, z: p.z - b.z }, most = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, x = Math.sin(a), z = Math.cos(a);
      let far = 0;
      while (far < 9 && bodyFooting(this.world, p.x + x * (far + 1), p.y, p.z + z * (far + 1)) === 'free') far++;
      if (far < 1) continue;
      const end = Math.hypot(p.x + x * far - b.x, p.z + z * far - b.z);
      const past = ((b.x - p.x) * x + (b.z - p.z) * z) / Math.max(0.1, Math.hypot(b.x - p.x, b.z - p.z));
      const score = end + far * 0.4 - Math.max(0, past) * 9 + (this.lastOut && this.lastOut.x * x + this.lastOut.z * z > 0.9 ? 1.5 : 0);
      if (score > most) { most = score; best = { x, z }; }
    }
    this.lastOut = best;
    return best;
  }
  private lastOut: { x: number; z: number } | null = null;
  private lowRoll = { until: 0, on: false };
  /** Keeps low where the rival cannot see it: no steps to be heard, no name over the wall. */
  private keepsLow(now: number): boolean {
    if (now >= this.lowRoll.until) this.lowRoll = { until: now + 60, on: this.chance(this.skill.footwork) };
    return this.lowRoll.on;
  }

  // --- The bow ------------------------------------------------------------------------------

  private wantsBow(me: BotClient, b: Belief, gap: number): boolean {
    if (me.ticks < this.noBowUntil || !b.inView) return false;
    // No arrow for a raised shield: a loaded crossbow can wait for it to come down.
    if (b.shieldUp && facing(b, me.physics.x, me.physics.z) > 0) return false;
    const p = me.physics, shooting = this.doing === 'shoot';
    if (this.loaded(me) >= 0) {
      // At once from afar; from close by only at someone who is busy or running away.
      const away = ((b.x - p.x) * b.vx + (b.z - p.z) * b.vz) / Math.max(gap, 0.1);
      if (gap < (shooting ? 2.6 : b.eating || b.loading || away > 0.12 ? 3.2 : 5)) return false;
    } else {
      const load = this.unloaded(me) >= 0, bow = this.has(me, id('bow')) && this.arrowsLeft(me);
      if (!load && !bow) return false;
      if (shooting) return gap > 5;
      if (gap < (load && b.eating ? 5 : this.orders?.post ? 6.5 : 8)) return false;
    }
    if (this.chance(this.skill.bow)) return true;
    this.noBowUntil = me.ticks + 60;
    return false;
  }

  private shoot(me: BotClient, b: Belief, gap: number): void {
    const s = this.skill, p = me.physics, it = me.interaction, bolt = this.loaded(me), xb = this.unloaded(me);
    if (bolt >= 0) { this.shootBolt(me, b, gap, bolt); return; }
    this.aimSince = -1;
    // Hit while drawing out of cover: back behind it, for those who know when to.
    if (this.orders?.post && me.ticks - this.hurtAt < 3 && (it.eating ?? 0) < 14 && this.chance(s.footwork)) {
      me.input.use = false; this.noBowUntil = me.ticks + 24; this.outNow = false; this.stepAt = me.ticks + 34 + this.rand() * 30; this.doing = 'post';
      return;
    }
    // Of the two, the bow is the quicker; the crossbow is for when it is all there is.
    if (xb >= 0 && (!this.has(me, id('bow')) || it.usingItem === id('crossbow'))) { this.load(me, b, gap, xb); return; }
    const bow = this.slot(me, (i) => i === id('bow'));
    if (bow < 0) { this.doing = 'fight'; me.input.use = false; return; }
    // (A shield still up, or a bite half taken, comes down first.)
    if (it.eating !== null && it.usingItem !== id('bow')) { me.input.use = false; return; }
    if (it.eating === null) me.selectSlot(bow);
    // Lead it by the time the arrow takes, as well as this level can.
    let aim = bowAim(gap, b.y + 1.1 - me.eyeY + 0.1);
    const lead = aim.ticks * s.foresight, x = b.x + b.vx * lead, z = b.z + b.vz * lead;
    const shot = throwAim(x - p.x, b.y + 1.1 - me.eyeY + 0.1, z - p.z, 3, 0.05, me.moved), yaw = shot.yaw;
    aim = shot;
    this.turn(me, yaw, aim.pitch, true);
    const drawn = it.eating ?? 0, on = Math.abs(wrap(yaw - me.yaw)) < 1.6 * DEG + s.wander * DEG * 0.4 && Math.abs(aim.pitch - me.pitch) < 2.5 * DEG + s.wander * DEG * 0.4;
    me.input.use = !(drawn >= s.draw && (on || drawn > s.draw + 25) && b.inView);
    if (!me.input.use && it.eating !== null) {
      this.habits.shots++;
      // From a post: back behind it, and out again in a moment.
      if (this.orders?.post) { this.noBowUntil = me.ticks + 8; this.outNow = false; this.stepAt = me.ticks + 16 + this.rand() * 26; this.doing = 'post'; }
      else if (--this.volley <= 0) { this.noBowUntil = me.ticks + 70; this.doing = 'approach'; }
    }
    if (gap < 5 || b.stale > 15) { me.input.use = false; this.doing = 'fight'; this.noBowUntil = me.ticks + 40; }
    // Never quite still: the rival may have a bow too. (From a post, to and fro at the edge of it.)
    const post = this.orders?.post;
    if (post && Math.hypot(post.px - p.x, post.pz - p.z) > 0.7) this.go(me, post.px - p.x, post.pz - p.z, false);
    else this.go(me, (b.z - p.z) * this.side, -(b.x - p.x) * this.side, false);
  }

  /** Draw the crossbow, moving across the rival's line; given up when it gets too close before half-way. */
  private load(me: BotClient, b: Belief, gap: number, slot: number): void {
    const p = me.physics, it = me.interaction, drawn = it.eating ?? 0;
    if (it.eating !== null && it.usingItem !== id('crossbow')) { me.input.use = false; return; }
    if (it.eating === null) me.selectSlot(slot);
    this.faceRival(me, b);
    me.input.use = this.pullBack(me);
    if (gap < 4 && drawn < 15) { me.input.use = false; this.doing = 'fight'; this.noBowUntil = me.ticks + 60; }
    this.go(me, (b.z - p.z) * this.side, -(b.x - p.x) * this.side, false);
  }

  /** Aim the loaded crossbow and shoot: there is nothing to draw, so it only has to be on target. */
  private shootBolt(me: BotClient, b: Belief, gap: number, slot: number): void {
    const s = this.skill, p = me.physics, now = me.ticks;
    me.input.use = false;
    if (me.interaction.eating !== null) return;
    me.selectSlot(slot);
    if (this.aimSince < 0) this.aimSince = now;
    let aim = bowAim(gap, b.y + 1.2 - me.eyeY, CROSSBOW_SPEED);
    const lead = aim.ticks * s.foresight, x = b.x + b.vx * lead, z = b.z + b.vz * lead, d = Math.hypot(x - p.x, z - p.z);
    aim = bowAim(d, b.y + 1.2 - me.eyeY, CROSSBOW_SPEED);
    const yaw = Math.atan2(-(x - p.x), -(z - p.z)), slack = 1.6 * DEG + s.wander * DEG * 0.4;
    this.turn(me, yaw, aim.pitch, true);
    const on = Math.abs(wrap(yaw - me.yaw)) < Math.max(slack, Math.atan(0.22 / d)) && Math.abs(aim.pitch - me.pitch) < Math.max(slack, Math.atan(0.5 / d));
    if (on && b.inView && now - this.aimSince > s.clickDelay) {
      me.input.press('use');
      this.habits.bolts++;
      this.aimSince = -1;
      this.noBowUntil = now + (gap > 12 ? 4 : 40);
      this.doing = 'approach';
      this.nextThought = now + 1;
    } else if (now - this.aimSince > 30 || b.stale > 10) { this.aimSince = -1; this.noBowUntil = now + 40; this.doing = 'fight'; }
    this.go(me, (b.z - p.z) * this.side + (b.x - p.x) * 0.6, -(b.x - p.x) * this.side + (b.z - p.z) * 0.6, false);
  }

  // --- Snowballs ------------------------------------------------------------------------------

  /**
   * They do no damage, they push: to win a few steps when running, to send
   * someone into what burns behind them, or to spoil a shot being lined up.
   */
  private wantsThrow(me: BotClient, b: Belief, gap: number, fleeing: boolean): boolean {
    const now = me.ticks, p = me.physics, s = this.skill;
    // (Someone running has them at its back: it knows about where, and turns round.)
    if (now < this.noThrowUntil || !(b.inView || (fleeing && b.stale < 15)) || gap < 2.8 || gap > 12 || me.interaction.eating !== null || !this.has(me, id('snowball'))) return false;
    if (b.shieldUp && facing(b, p.x, p.z) > 0) return false;
    const ux = (b.x - p.x) / gap, uz = (b.z - p.z) / gap, closing = -(ux * b.vx + uz * b.vz) > 0.1;
    const want = fleeing ? (gap < 7 && (closing || !b.inView) ? 1 : 0)
      : gap < 8 && this.harmAlong(b.x, b.y, b.z, ux, uz, 2.6) ? 1 : (b.drawing || b.armed) && gap > 4 ? 0.8 : closing && gap > 4.5 && gap < 9 ? 0.3 : 0;
    if (!want) return false;
    this.noThrowUntil = now + 30;
    if (!this.chance(want * s.tricks)) return false;
    this.throws = (fleeing ? 2 : 1) + Math.floor(this.rand() * 3);
    this.aimSince = now;
    return true;
  }

  private throwAt(me: BotClient, b: Belief, gap: number): void {
    const s = this.skill, p = me.physics, now = me.ticks, slot = this.slot(me, (i) => i === id('snowball'));
    if (slot < 0 || this.throws <= 0 || (!b.inView && now - this.aimSince > s.reaction + 8) || gap < 2.2 || now - this.aimSince > 28) {
      this.throws = 0; this.aimSince = -1; this.noThrowUntil = now + 50 + Math.floor(this.rand() * 50); this.doing = 'fight'; this.nextThought = now + 1;
      return;
    }
    if (me.interaction.eating !== null) return;
    me.selectSlot(slot);
    let aim = bowAim(gap, b.y + 1 - me.eyeY, 1.5, 0.03);
    const lead = aim.ticks * s.foresight, x = b.x + b.vx * lead, z = b.z + b.vz * lead, d = Math.max(0.5, Math.hypot(x - p.x, z - p.z));
    const thrown = throwAim(x - p.x, b.y + 1 - me.eyeY, z - p.z, 1.5, 0.03, me.moved), yaw = thrown.yaw;
    aim = thrown;
    const slack = 2.2 * DEG + s.wander * DEG * 0.4;
    this.turn(me, yaw, aim.pitch, true);
    if (b.inView && now >= this.nextThrow && Math.abs(wrap(yaw - me.yaw)) < Math.max(slack, Math.atan(0.25 / d)) && Math.abs(aim.pitch - me.pitch) < Math.max(slack, Math.atan(0.5 / d))) {
      me.input.press('use');
      this.throws--;
      this.nextThrow = now + 5 + s.clickDelay;
      this.habits.snowballs++;
    }
    // Backwards when in need of room, otherwise on towards them.
    const back = me.stats.health + (me.stats.absorption ?? 0) <= s.healAt ? -1 : 1;
    this.go(me, (b.x - p.x) * back, (b.z - p.z) * back, back > 0);
    this.unstick(me);
  }

  // --- Potions ----------------------------------------------------------------------------------

  private inBag(me: BotClient, item: string): number { return me.inventory.slots.findIndex((s, i) => i >= 9 && s?.item === item); }

  /**
   * A use for one of the potions it was given: healing when hurt, a drink
   * before it comes to blows, and something nasty for a rival within a
   * throw. Whatever is not in the hotbar has to be got out of the bag first,
   * which takes a quiet moment.
   */
  private wantsPotion(me: BotClient, b: Belief | null, gap: number): boolean {
    const now = me.ticks, s = this.skill, it = me.interaction, { health, onFire } = me.stats, all = health + (me.stats.absorption ?? 0);
    if (now < this.noPotionUntil || !me.inventory.slots.some((x) => x && fetched(x.item)) || (it.eating !== null && it.usingItem !== id('shield'))) return false;
    const quiet = !b || (b.stale > 8 && !b.inView) || gap > 9;
    const start = (item: string, how: 'self' | 'rival' | 'drink', ticks: number): boolean => {
      // (A level that does not think of it now may in a second.)
      if (!this.chance(how === 'rival' ? s.potions * s.tricks : s.potions)) { this.noPotionUntil = now + 20; return false; }
      this.potion = { item, how, since: now, until: now + ticks, begun: false };
      this.doing = 'potion';
      return true;
    };
    const fetch = (item: string): boolean => {
      if (now < this.noBagUntil || this.inBag(me, item) < 0) return false;
      const to = this.roomFor(me);
      if (to < 0) return false;
      this.bag = { next: now + 4, put: to, clicks: [] };
      this.doing = 'restock';
      this.habits.restocks++;
      me.openBag();
      return true;
    };
    if (all <= s.healAt) {
      for (const [item, how] of CURES) {
        if (!this.has(me, item) || (item.includes('regeneration') && me.stats.effects.includes('regeneration')) || (how === 'drink' && !quiet && gap < 5)) continue;
        return start(item, how, how === 'self' ? 16 : 60);
      }
      if ((quiet || gap > 6) && fetch(HEAL_POTION)) return true;
    }
    for (const [item, effect] of BUFF) {
      // A burst helps everyone near it: not with the rival close by.
      if (me.stats.effects.includes(effect) || (!quiet && gap < 5)) continue;
      if (this.has(me, item)) return start(item, 'self', 16);
      if (quiet && fetch(item)) return true;
    }
    for (const [item, effect] of DRINK) {
      if (me.stats.effects.includes(effect)) continue;
      // Against fire: when burning, or beforehand by those who think ahead and see what is in their own bag.
      if (item === FIREPROOF && !onFire && !(s.prepares && (this.has(me, id('lava_bucket')) || this.has(me, id('flint_and_steel'))))) continue;
      if (!quiet && !(item === FIREPROOF && onFire && gap > 4)) continue;
      if (this.has(me, item)) return start(item, 'drink', 60);
      if (fetch(item)) return true;
    }
    if (quiet && gap < 26) for (const [item, effect] of PLAIN) if (!me.stats.effects.includes(effect) && this.has(me, item)) return start(item, 'drink', 60);
    if (b?.inView && b.onGround && gap > 3 && gap < 5.6 && Math.abs(b.y - me.physics.y) < 1.5) {
      const away = ((b.x - me.physics.x) * b.vx + (b.z - me.physics.z) * b.vz) / Math.max(gap, 0.1);
      const pick = this.has(me, HARMING) ? HARMING : (me.rivalHealth ?? 20) > 6 && this.has(me, POISON) ? POISON : (away > 0.12 || all <= s.healAt) && this.has(me, SLOWNESS) ? SLOWNESS : away < 0.05 && this.has(me, WEAKNESS) ? WEAKNESS : null;
      if (pick && !me.mateNear(b.x, b.z, 4.2)) return start(pick, 'rival', 18);
    }
    // Get the next ones ready while there is time.
    if (quiet && gap > 12) for (const item of [HEAL_POTION, PEARL, ...BUFF.map(([i]) => i), POISON, SLOWNESS, WEAKNESS]) if (!this.has(me, item) && this.chance(item === PEARL ? s.pearls : s.potions) && fetch(item)) return true;
    return false;
  }

  /** The hotbar slot to put a potion in: a free one, or what it needs least. */
  private roomFor(me: BotClient): number {
    const slots = me.inventory.slots;
    for (let i = 8; i >= 0; i--) if (!slots[i]) return i;
    for (const item of SPARE) {
      if (item === id('bucket') && this.poured) continue;
      if (item === id('crossbow') && !this.has(me, id('bow'))) continue;
      const i = slots.findIndex((s, k) => k < 9 && s?.item === item && !s.loaded);
      if (i >= 0) return i;
    }
    return -1;
  }

  /**
   * A totem belongs in the offhand: always when that is empty, and in place of the shield once
   * the next blows may kill. It takes a moment to think of it, and longer to fetch one from the bag.
   */
  private keepTotem(me: BotClient): boolean {
    const now = me.ticks, off = this.offItem(me), all = me.stats.health + (me.stats.absorption ?? 0), slots = me.inventory.slots;
    const at = slots.findIndex((s) => s?.item === TOTEM), wants = at >= 0 && off !== TOTEM && (!off || all <= this.skill.healAt + 1);
    // None left: the shield goes back where it was.
    const shield = at < 0 && !off ? slots.findIndex((s, i) => i < 9 && s?.item === id('shield')) : -1;
    if (!wants && shield < 0) { this.totemAt = 0; return false; }
    if (!this.totemAt) { this.totemAt = now + this.skill.reaction + 2 + Math.floor(this.rand() * 6); return false; }
    if (now < this.totemAt || me.interaction.eating !== null || this.potion) return false;
    this.totemAt = 0;
    const slot = wants ? at : shield;
    if (slot < 9) {
      me.selectSlot(slot);
      me.server.handle(me.player.id, { t: 'swapHands' });
      if (wants) this.habits.totems++;
      return true;
    }
    if (now < this.noBagUntil) return false;
    me.openBag();
    this.bag = { next: now + 3 + Math.ceil(this.skill.reaction / 2), put: OFFHAND_SLOT, clicks: off ? [slot, OFFHAND_SLOT, slot] : [slot, OFFHAND_SLOT] };
    this.doing = 'restock';
    this.habits.totems++;
    return true;
  }
  private totemAt = 0;

  /** In the bag, standing still like anyone with that screen open: one click every few ticks. */
  private rummage(me: BotClient, b: Belief | null, gap: number): void {
    const bag = this.bag!, now = me.ticks;
    me.input.use = false;
    const done = () => { me.closeBag(); this.bag = null; this.noBagUntil = now + 30; this.nextThought = now + 1; };
    // Someone is here: shut it (what is on the cursor goes back by itself).
    if (b?.inView && gap < 3.5 && !bag.clicks.length) { done(); return; }
    if (now < bag.next) return;
    bag.next = now + 3 + Math.ceil(this.skill.reaction / 2);
    if (bag.clicks.length) { me.clickBag(bag.clicks.shift()!); return; }
    // What is most wanted that the hotbar has none of; healing may take all the room there is.
    const hurt = me.stats.health <= this.skill.healAt, order = [HEAL_POTION, ...(hurt ? [] : BOOSTS.filter(([, e]) => !me.stats.effects.includes(e)).map(([i]) => i)), PEARL, ...BUFF.map(([i]) => i), POISON, SLOWNESS, WEAKNESS];
    const to = this.roomFor(me), empty = to >= 0 && !me.inventory.slots[to];
    const from = order.map((i) => (this.has(me, i) ? -1 : this.inBag(me, i))).find((i) => i >= 0) ?? (empty ? this.inBag(me, HEAL_POTION) : -1);
    if (from < 0 || to < 0) { done(); return; }
    bag.put = to;
    me.clickBag(from);
    // Down into the hotbar, and what was there back up.
    bag.clicks = empty ? [to] : [to, from];
  }

  /** Drink it, or throw it: true while the button is to be held. */
  private playPotion(me: BotClient, b: Belief | null, gap: number): boolean {
    const t = this.potion!, now = me.ticks, p = me.physics, it = me.interaction, s = this.skill;
    const slot = this.slot(me, (i) => i === t.item);
    const end = (wait: number) => { this.potion = null; this.noPotionUntil = now + wait; this.doing = b ? 'fight' : 'search'; this.nextThought = now + 1; return false; };
    if (slot < 0) { if (t.how === 'drink' && t.begun) this.habits.drinks++; return end(6); }
    if (now > t.until) return end(20);
    if (it.eating !== null && it.usingItem !== t.item) return false; // let go of the shield
    me.selectSlot(slot);
    const away = b ? this.wayOut(me, b) : null;
    if (t.how === 'drink') {
      if (b) { this.faceRival(me, b); if (gap < 8 && away) this.go(me, away.x, away.z, false); }
      // Interrupted before it was half drunk: that will have to wait.
      if (b?.inView && gap < 3.2 && (it.eating ?? 0) < 20) return end(60);
      if (it.eating !== null) t.begun = true;
      return true;
    }
    if (it.eating !== null) return false;
    if (t.how === 'self') {
      // At its own feet, and out of the rival's way if there is one: a burst heals everyone near it.
      this.turn(me, b && away ? Math.atan2(-away.x, -away.z) : me.yaw, -1.56, true);
      // With nobody near it stands still for it: straight down is nearly all of the potion.
      if (b && away && gap < 9) this.go(me, away.x, away.z, gap < 6);
      if ((gap < 9 ? me.pitch < -1.15 : me.pitch < -1.5 && (Math.hypot(p.vx, p.vz) < 0.03 || now - t.since > 11)) && now - t.since > s.clickDelay) {
        me.input.press('use');
        if (/heal|regen/.test(t.item)) this.habits.healsThrown++; else this.habits.buffsThrown++;
        // Time to feel it before thinking of another.
        return end(8);
      }
      return false;
    }
    if (t.how === 'mate') {
      const o = t.at!();
      if (!o) return end(10);
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d > 7.5) return end(20);
      const aim = d < 1.2 ? null : bowAim(d, o.y + 0.4 - me.eyeY, 0.5, 0.05), yaw = Math.atan2(-(o.x - p.x), -(o.z - p.z)), pitch = aim ? Math.atan((Math.tan(Math.min(1.2, aim.pitch)) - Math.sin(Math.PI / 9)) / Math.cos(Math.PI / 9)) : -1.4;
      this.turn(me, yaw, pitch, true);
      if (now - t.since > s.clickDelay && Math.abs(wrap(yaw - me.yaw)) < 6 * DEG + s.wander * DEG && Math.abs(pitch - me.pitch) < 6 * DEG + s.wander * DEG) { me.input.press('use'); this.habits.healsThrown++; return end(24); }
      return false;
    }
    if (!b || gap < 2.4 || gap > 6.5) return end(20);
    // At the ground it stands on when the bottle gets there. Bottles leave 20 degrees above the look.
    let aim = bowAim(gap, b.y + 0.4 - me.eyeY, 0.5, 0.05);
    const lead = aim.ticks * s.foresight * 0.8, x = b.x + b.vx * lead - me.moved.x * aim.ticks, z = b.z + b.vz * lead - me.moved.z * aim.ticks, d = Math.max(1, Math.hypot(x - p.x, z - p.z));
    aim = bowAim(d, b.y + 0.4 - me.eyeY, 0.5, 0.05);
    const yaw = Math.atan2(-(x - p.x), -(z - p.z)), pitch = Math.atan((Math.tan(Math.min(1.2, aim.pitch)) - Math.sin(Math.PI / 9)) / Math.cos(Math.PI / 9));
    this.turn(me, yaw, pitch, true);
    if (b.inView && now - t.since > s.clickDelay && Math.abs(wrap(yaw - me.yaw)) < 6 * DEG + s.wander * DEG && Math.abs(pitch - me.pitch) < 6 * DEG + s.wander * DEG) {
      me.input.press('use');
      this.habits.potionsThrown++;
      return end(40);
    }
    return false;
  }

  // --- Webs, lava, fire and water ---------------------------------------------------------------

  /** Is now a good time for something nasty at the rival's feet? */
  private plan(me: BotClient, b: Belief, gap: number, fleeing: boolean): void {
    const now = me.ticks;
    if (this.trick || now < this.nextTrick || !b.inView || !b.onGround || gap < 1.6 || gap > 3.9 || me.interaction.eating !== null || Math.abs(b.y - me.physics.y) > 0.6 || me.mateNear(b.x, b.z, 2.6)) return;
    const at = this.world.getBlock(Math.floor(b.x), Math.floor(b.y + 0.01), Math.floor(b.z));
    const webbed = at === COBWEB;
    const have = (Object.keys(TRICK_ITEM) as Trick[]).filter((k) => k !== 'water' && this.has(me, TRICK_ITEM[k]));
    // A web first, then something hot for whoever sits in it; a web alone when running.
    const kind = webbed ? have.find((k) => k === 'lava') : fleeing ? have.find((k) => k === 'webs') : have[Math.floor(this.rand() * have.length)];
    this.nextTrick = now + 35 + Math.floor(this.rand() * 60);
    if (!kind || !this.chance(this.skill.tricks * (fleeing || webbed ? 1 : 0.45))) return;
    // The ground just in front of its feet, on its way here.
    const ux = (me.physics.x - b.x) / gap, uz = (me.physics.z - b.z) / gap;
    const x = b.x + ux * 0.42 + b.vx * 3, z = b.z + uz * 0.42 + b.vz * 3;
    // Not where one stands oneself.
    if (Math.hypot(x - me.physics.x, z - me.physics.z) < 1.3) return;
    this.trick = { kind, x, y: Math.floor(b.y + 0.01), z, until: now + 16, self: false };
  }

  private playTrick(me: BotClient, b: Belief | null): void {
    const t = this.trick!, now = me.ticks, it = me.interaction, p = me.physics;
    const slot = this.slot(me, (i) => i === TRICK_ITEM[t.kind]);
    if (slot < 0 || now > t.until || it.eating !== null) { this.trick = null; me.input.use = false; return; }
    me.selectSlot(slot);
    if (t.self) { t.x = p.x; t.z = p.z; }
    this.lookAt(me, t.x, t.y, t.z, true);
    if (!t.self && b) { const gap = Math.max(0.1, Math.hypot(b.x - p.x, b.z - p.z)); if (gap < 2.6) this.go(me, p.x - b.x, p.z - b.z, false); }
    const g = it.target;
    if (g && g.face === 2 && g.y === t.y - 1 && Math.floor(t.x) === g.x && Math.floor(t.z) === g.z && !it.entityTarget && IS_REPLACEABLE[this.world.getBlock(g.x, g.y + 1, g.z)]) {
      me.input.press('use');
      if (t.kind === 'webs') this.habits.webs++;
      if (t.kind === 'lava') this.habits.lavas++;
      if (t.kind === 'flint') this.habits.fires++;
      if (t.kind === 'water') { this.habits.waters++; this.poured = { x: g.x, y: g.y + 1, z: g.z, until: now + 60 }; }
      this.trick = null;
      this.nextThought = now + 1;
    }
  }

  /**
   * Hurt, with someone close behind: a web at its own feet and another at its
   * head. Whoever swings at it hits web, and it can eat in peace.
   */
  private wantsCocoon(me: BotClient, gap: number): boolean {
    const p = me.physics, now = me.ticks, w = this.world;
    // Where it comes to a stand.
    const x = Math.floor(p.x + p.vx * 1.2), y = Math.floor(p.y + 0.01), z = Math.floor(p.z + p.vz * 1.2);
    if (now < this.noCocoonUntil || gap > 7 || !p.onGround || p.inWater || me.stats.onFire || me.interaction.eating !== null || this.trick) return false;
    if (this.count(me, id('cobweb')) < 2 || w.getBlock(x, y, z) !== AIR || w.getBlock(x, y + 1, z) !== AIR || !IS_OPAQUE[w.getBlock(x, y - 1, z)]) return false;
    this.noCocoonUntil = now + 100;
    if (!this.chance(this.skill.tricks)) return false;
    this.cocoon = { x, y, z, since: now, put: 0 };
    return true;
  }
  private count(me: BotClient, item: string): number { return me.inventory.slots.reduce((n, s, i) => n + (i < 9 && s?.item === item ? s.count : 0), 0); }

  /** Put the webs up, mend them, and eat behind them; true while the use button stays down. */
  private sitTight(me: BotClient, b: Belief | null): boolean {
    const c = this.cocoon!, p = me.physics, it = me.interaction, w = this.world, now = me.ticks;
    const feet = w.getBlock(c.x, c.y, c.z), head = w.getBlock(c.x, c.y + 1, c.z), all = me.stats.health + (me.stats.absorption ?? 0);
    this.doing = 'eat';
    const chew = chewing(me), done = all >= Math.min(24, this.skill.healAt + 9) || !this.has(me, id('golden_apple'));
    // Out again: when it is well, when it has been pushed aside, when something burns, or when it takes too long to shut itself in.
    if (((Math.floor(p.x) !== c.x || Math.floor(p.z) !== c.z) && now > c.since + 3) || FIRE_AGE[feet] >= 0 || FLUID_KIND[feet] === FLUID_LAVA || me.stats.onFire || (done && !chew) || (!c.put && now - c.since > 25) || now - c.since > 500) {
      if (c.put && done) this.washing = this.has(me, id('water_bucket')) && this.chance(0.3 + this.skill.tricks); // it knows how it gets out of there
      this.cocoon = null;
      this.noCocoonUntil = now + 240;
      this.nextThought = now + 1;
      return false;
    }
    // Into the middle: an elbow sticking out of the web can be hit.
    const mx = c.x + 0.5 - p.x - p.vx * 1.2, mz = c.z + 0.5 - p.z - p.vz * 1.2;
    if (Math.max(Math.abs(mx), Math.abs(mz)) > 0.12) {
      const e = Math.round(wrap(Math.atan2(-mx, -mz) - me.yaw) / (Math.PI / 4)), f = Math.cos(e * Math.PI / 4), st = Math.sin(e * Math.PI / 4);
      me.input.forward = Math.abs(f) < 0.3 ? 0 : Math.sign(f);
      me.input.strafe = Math.abs(st) < 0.3 ? 0 : Math.sign(st);
      me.input.sneak = feet !== COBWEB;
    }
    const open = feet === AIR || head === AIR, mend = open && this.has(me, id('cobweb'));
    if (mend && !(chew && it.eating! > 20)) {
      if (it.eating !== null) return false;
      me.selectSlot(this.slot(me, (i) => i === id('cobweb')));
      // Straight down: on the ground for the lower one, on top of that for the other.
      this.turn(me, me.yaw, -1.5, true);
      const t = it.target;
      if (me.pitch < -1.35 && t && t.face === 2 && t.x === c.x && t.z === c.z && t.y === (feet === AIR ? c.y - 1 : c.y) && !it.entityTarget) {
        me.input.press('use');
        this.habits.webs++;
        if (++c.put === 2) this.habits.cocoons++;
      }
      return false;
    }
    if (it.eating !== null && !chew) return false;
    if (b) this.faceRival(me, b);
    if (it.eating === null) me.selectSlot(this.slot(me, (i) => i === id('golden_apple')));
    else if (it.eating === 1) this.habits.meals++;
    return true;
  }

  /** Getting out of trouble: burning, in lava, or caught in a web. */
  private rescue(me: BotClient, b: Belief | null, gap: number): boolean {
    const p = me.physics, now = me.ticks, w = this.world, bx = Math.floor(p.x), by = Math.floor(p.y + 0.01), bz = Math.floor(p.z);
    const feet = w.getBlock(bx, by, bz), head = w.getBlock(bx, by + 1, bz);
    const hot = FLUID_KIND[feet] === FLUID_LAVA || FIRE_AGE[feet] >= 0;
    if (this.poured && now > this.poured.until) this.poured = null;
    // Water at one's own feet puts a fire out.
    if ((hot || (me.stats.onFire && me.stats.health < 16)) && !this.trick && !p.inWater && !me.level('fire_resistance') && now >= this.nextTrick && this.has(me, id('water_bucket')) && this.chance(0.3 + this.skill.tricks * 0.7)) {
      this.nextTrick = now + 30;
      this.trick = { kind: 'water', x: p.x, y: by, z: p.z, until: now + 14, self: true };
    }
    if (hot && !this.trick) {
      this.doing = 'rescue';
      this.nextThought = Math.max(this.nextThought, now + 1);
      let best = { x: 1, z: 0 }, close = Infinity;
      for (let i = 0; i < 16; i++) for (let d = 1; d <= 5; d++) {
        const a = i * Math.PI / 8, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
        if (bodyFooting(w, x, by, z) === 'free' && d < close) { close = d; best = { x: x - p.x, z: z - p.z }; }
      }
      this.turn(me, Math.atan2(-best.x, -best.z), 0, true);
      me.input.forward = 1;
      me.input.sprint = true;
      me.input.jump = FLUID_KIND[feet] === FLUID_LAVA;
      return true;
    }
    // In a web: cut it, unless there is a hit to be had.
    if ((feet === COBWEB || head === COBWEB) && !(gap < 3.4 && me.interaction.attackStrength(0.5) > 0.9) && !this.trick) {
      // Nothing holds a pearl: with someone close it is the quickest way out.
      if (b && gap < 6 && this.wantsPearl(me, b, gap, 'away')) { this.playPearl(me, b); return true; }
      this.doing = 'rescue';
      this.nextThought = Math.max(this.nextThought, now + 1);
      // Water washes webs away, and faster than a sword cuts them: straight down, whichever web that hits (decided once a web).
      if (this.washing === null) this.washing = this.has(me, id('water_bucket')) && this.chance(0.3 + this.skill.tricks);
      const slot = this.washing ? this.slot(me, (i) => i === id('water_bucket')) : -1;
      if (slot >= 0) {
        me.selectSlot(slot);
        me.input.attack = me.input.use = false;
        this.turn(me, me.yaw, -1.5, true);
        if (me.pitch < -1.2 && me.interaction.target?.block === COBWEB) {
          me.input.press('use');
          this.habits.waters++;
          this.poured = { x: bx, y: head === COBWEB ? by + 2 : by + 1, z: bz, until: now + 80 };
          this.washing = false;
        }
        return true;
      }
      this.takeWeapon(me, false);
      this.lookAt(me, bx + 0.5, head === COBWEB ? by + 1.5 : by + 0.4, bz + 0.5, true);
      me.input.use = false;
      const t = me.interaction.target;
      me.input.attack = !!t && t.block === COBWEB;
      return true;
    }
    if (feet !== COBWEB && head !== COBWEB) this.washing = null;
    // The water has done its work: back in the bucket with it.
    if (this.poured && !me.stats.onFire && !this.trick && gap > 4 && this.has(me, id('bucket'))) {
      const o = this.poured;
      if (Math.hypot(o.x + 0.5 - p.x, o.z + 0.5 - p.z) > 3.5) { this.poured = null; return false; }
      const slot = this.slot(me, (i) => i === id('bucket'));
      me.selectSlot(slot);
      me.input.use = false;
      this.lookAt(me, o.x + 0.5, o.y + 0.3, o.z + 0.5, true);
      const dx = o.x + 0.5 - p.x, dz = o.z + 0.5 - p.z, want = Math.atan2(-dx, -dz);
      if (Math.abs(wrap(want - me.yaw)) < 0.2 || Math.hypot(dx, dz) < 0.6) { me.input.press('use'); this.poured = null; }
      return true;
    }
    if (b && this.doing === 'rescue') { this.doing = 'fight'; }
    return false;
  }
}

/** 1: the rival looks straight at a place, -1: directly away. */
function facing(b: Belief, x: number, z: number): number {
  const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
  return d < 1e-3 ? 1 : (-Math.sin(b.yaw) * dx - Math.cos(b.yaw) * dz) / d;
}

/** Is it eating right now (not holding up a shield or drawing a bow)? */
const chewing = (me: BotClient): boolean => !!getItem(me.interaction.usingItem ?? '')?.food;

/** The held item would be used before the shield in the other hand. */
function mainHandUses(me: BotClient): boolean {
  const it = me.interaction;
  return it.canEatHeld('main') || it.canDrawHeld('main') || it.loadedHeld('main') || it.canBlockHeld('main') || me.inventory.selected === OFFHAND_SLOT;
}

/** Both health bars are on everyone's screen in a match. */
function rivalNearlyDead(me: BotClient): boolean { return (me.rivalHealth ?? 20) <= 4; }
