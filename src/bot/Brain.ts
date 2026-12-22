import type { PlayerEvent } from '../game/protocol';
import { attackStrengthDelay, getItem } from '../inventory/items';
import { OFFHAND_SLOT } from '../inventory/Inventory';
import { COBWEB, COLLISION, FIRE_AGE, FLUID_KIND, FLUID_LAVA, IS_REPLACEABLE } from '../world/blocks';
import { FOOD_SPRINT_MIN } from './numbers';
import type { BotClient, Player, Rival } from './BotClient';
import { bodyFooting, clearRun, footing, Navigator } from './nav';
import { Senses, type Belief } from './senses';
import type { Skill } from './skill';

/** What the bot is busy with (one thing at a time, as with hands). */
export type Doing = 'wait' | 'search' | 'approach' | 'fight' | 'retreat' | 'eat' | 'shoot' | 'trick' | 'rescue';

/** Every habit it can show, counted as it is used (the tests and the measuring tool read these). */
export interface Habits {
  hits: number; sprintHits: number; critTries: number; wTaps: number; sTaps: number; jumpResets: number; shields: number; axeSwaps: number;
  meals: number; shots: number; webs: number; lavas: number; waters: number; fires: number; strafeTurns: number; dodges: number; searches: number;
}
const noHabits = (): Habits => ({ hits: 0, sprintHits: 0, critTries: 0, wTaps: 0, sTaps: 0, jumpResets: 0, shields: 0, axeSwaps: 0, meals: 0, shots: 0, webs: 0, lavas: 0, waters: 0, fires: 0, strafeTurns: 0, dodges: 0, searches: 0 });

const DEG = Math.PI / 180;
/** Reach of a hand to another player (vanilla entity_interaction_range). */
const REACH = 3;
const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const id = (s: string) => `blockbound:${s}`;
type Trick = 'webs' | 'lava' | 'flint' | 'water';
const TRICK_ITEM: Record<Trick, string> = { webs: id('cobweb'), lava: id('lava_bucket'), flint: id('flint_and_steel'), water: id('water_bucket') };

/** Where an arrow loosed at full draw comes down: the pitch that hits something `d` away and `dy` up, and the ticks it takes. */
export function bowAim(d: number, dy: number, speed = 3): { pitch: number; ticks: number } {
  let pitch = Math.atan2(dy, d), ticks = d / speed;
  for (let k = 0; k < 6; k++) {
    let x = 0, y = 0, vx = Math.cos(pitch) * speed, vy = Math.sin(pitch) * speed, t = 0;
    while (x < d && t < 80) { const f = Math.min(1, (d - x) / Math.max(1e-6, vx)); x += vx * f; y += vy * f; t += f; if (f < 1) break; vx *= 0.99; vy = vy * 0.99 - 0.05; }
    pitch += Math.atan2(dy - y, d) * 0.95;
    ticks = t;
  }
  return { pitch: Math.max(-1.4, Math.min(1.4, pitch)), ticks };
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
  readonly senses: Senses;
  readonly nav: Navigator;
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
  private volley = 0;
  private noBowUntil = 0;
  private stuckFor = 0;
  private wasAt = { x: 0, z: 0 };
  private searchAt: { x: number; z: number } | null = null;
  private patience = 1;

  constructor(private me0: { world: BotClient['server']['world'] }, readonly skill: Skill, private rand: () => number = Math.random) {
    this.senses = new Senses(me0.world, skill.reaction, skill.foresight, rand);
    this.nav = new Navigator(me0.world);
    this.patience = skill.patience;
  }

  private get world() { return this.me0.world; }
  private chance(p: number): boolean { return this.rand() < p; }

  noticed(_id: number, event: PlayerEvent): void { this.pending.push(event); }
  private pending: PlayerEvent[] = [];
  private hurtNow = 0;
  hurt(amount: number): void { this.hurtNow += amount; }

  renewed(): void {
    this.senses.reset();
    this.nav.reset();
    this.pending = [];
    this.trick = this.poured = this.searchAt = null;
    this.letGoUntil = this.backUntil = this.critUntil = this.jumpResetAt = this.guardUntil = this.guardAgain = this.retreatSince = this.fightOnUntil = this.noCritUntil = -1;
    this.hitAt = this.hurtAt = -100;
    this.hurtTimes = [];
    this.linedUp = this.nextThought = this.nextTrick = this.volley = this.noBowUntil = this.stuckFor = this.hurtNow = 0;
    this.prepared = false;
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
      if (!t || (t.kind !== 'sword' && t.kind !== 'axe')) continue;
      // Hits closer together than the half second of immunity are lost.
      const rate = t.attackDamage * Math.min(t.attackSpeed, 2);
      if (rate > most) { most = rate; best = i; }
    }
    return best;
  }

  // --- One tick --------------------------------------------------------------------

  play(me: BotClient): void {
    const now = me.ticks, s = this.skill, input = me.input;
    for (const e of this.pending) this.senses.noticed(now, e);
    this.pending = [];
    if (this.hurtNow > 0) { this.hurtAt = now; this.hurtTimes.push(now); this.hurtNow = 0; }
    while (this.hurtTimes.length && this.hurtTimes[0] < now - 60) this.hurtTimes.shift();
    const rival: Rival | undefined = me.rivals.values().next().value;
    this.senses.look(me, rival);
    const b = this.senses.belief(now);
    input.forward = input.strafe = 0;
    input.jump = input.sneak = input.attack = false;
    input.sprint = false;
    let use = false;
    this.wander(now);

    const p = me.physics;
    const gap = b ? Math.hypot(b.x - p.x, b.z - p.z) : Infinity;
    if (b && b.stale > 0 && gap < 1.5 && !b.inView) this.searchAt = null;

    if (now >= this.nextThought) { this.nextThought = now + s.think; this.think(me, b, gap); }
    if (this.rescue(me, b, gap)) return;
    if (this.trick) { this.playTrick(me, b); return; }

    switch (this.doing) {
      case 'wait': case 'search': this.search(me, b); break;
      case 'shoot': if (b) { this.shoot(me, b, gap); return; } break;
      case 'eat': case 'retreat': if (b) use = this.heal(me, b, gap); break;
      default: if (b) use = this.fight(me, b, gap);
    }
    input.use = use;
  }

  /** What to be busy with: a second look every few ticks. */
  private think(me: BotClient, b: Belief | null, gap: number): void {
    const now = me.ticks, s = this.skill;
    if (!b || b.stale > 25) { this.doing = 'search'; return; }
    const { health, food } = me.stats, absorb = me.stats.absorption ?? 0;
    const gaps = this.has(me, id('golden_apple')), steak = this.has(me, id('cooked_beef')) && food < 20;
    const hurting = health + absorb <= s.healAt, hungry = steak && (food <= 6 || (food < 18 && health < 18));
    const canHeal = (hurting && (gaps || (steak && food < 18))) || hungry;
    // Before the first blow a golden apple is worth its hearts.
    const early = s.prepares && !this.prepared && gaps && absorb === 0 && gap > 11 && b.inView && me.inventory.slots.some((x) => x?.item === id('golden_apple') && x.count >= 5);
    if (this.doing === 'eat' && chewing(me)) return; // see it through
    if (early) { this.prepared = true; this.doing = 'eat'; this.retreatSince = now; return; }
    if (canHeal && now > this.fightOnUntil) {
      if (this.doing !== 'retreat' && this.doing !== 'eat') this.retreatSince = now;
      // Good players do not run from someone nearly dead when a hit would end it.
      const finish = rivalNearlyDead(me) && health > 5 && s.think <= 6;
      if (!finish) {
        this.doing = 'retreat';
        if (gap < 6) this.plan(me, b, gap, true);
        return;
      }
    }
    if (this.wantsBow(me, b, gap)) { if (this.doing !== 'shoot') this.volley = 2 + Math.floor(this.rand() * 4); this.doing = 'shoot'; return; }
    this.doing = gap > 6 ? 'approach' : 'fight';
    this.plan(me, b, gap, false);
    // Strafing: change sides now and then, sooner after being hit.
    if (now >= this.sideUntil) {
      this.strafing = this.chance(s.strafe);
      if (this.chance(0.5) || now - this.hurtAt < 12) { this.side = -this.side; this.habits.strafeTurns++; }
      this.sideUntil = now + 10 + Math.floor(this.rand() * 22);
    }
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
    const cap = s.turn * DEG, dist = Math.hypot(dy, dp);
    const step = Math.min(cap, dist * s.settle + Math.min(dist, 0.4 * DEG)), f = dist > 1e-6 ? step / dist : 0;
    me.yaw = wrap(me.yaw + dy * f);
    me.pitch = Math.max(-1.56, Math.min(1.56, me.pitch + dp * f));
  }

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
      const a = want + off * this.side, ux = -Math.sin(a), uz = -Math.cos(a);
      const near = bodyFooting(this.world, p.x + ux * 0.55, p.y, p.z + uz * 0.55), far = bodyFooting(this.world, p.x + ux * look, p.y, p.z + uz * look);
      const ok = (f: string) => f === 'free' || f === 'step';
      if (ok(near) && (ok(far) || (far === 'wall' && Math.abs(off) > 0.5))) { heading = a; hop = near === 'step' || (far === 'step' && speed > 0.15); break; }
      if (spare === null && ok(near)) { spare = a; }
    }
    heading ??= spare;
    // Already standing in something nasty: any way out will do.
    if (heading === null) heading = want;
    const rel = wrap(heading - me.yaw), eighth = Math.round(rel / (Math.PI / 4));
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

  // --- Finding the rival ---------------------------------------------------------------

  private search(me: BotClient, b: Belief | null): void {
    const p = me.physics;
    if (this.doing !== 'search') { this.doing = 'search'; this.habits.searches++; }
    // To where it was last seen; from there, from place to place.
    let to = b && b.stale < 200 && !(Math.hypot(b.x - p.x, b.z - p.z) < 2.5 && !b.inView) ? { x: b.x, z: b.z } : this.searchAt;
    if (!to || Math.hypot(to.x - p.x, to.z - p.z) < 2) {
      const a = this.rand() * Math.PI * 2, r = 5 + this.rand() * 12;
      to = this.searchAt = { x: Math.sin(a) * r, z: Math.cos(a) * r };
    }
    const way = this.nav.toward(me.ticks, p.x, p.y, p.z, to.x, b?.y ?? p.y, to.z);
    // Look about while walking.
    const sweep = Math.sin(me.ticks * 0.09) * 1.1;
    this.turn(me, Math.atan2(-(way.x - p.x), -(way.z - p.z)) + sweep, 0, true);
    this.go(me, way.x - p.x, way.z - p.z, Math.abs(sweep) < 0.5);
    this.unstick(me);
    this.takeWeapon(me, false);
    if (b?.inView) this.nextThought = me.ticks;
  }

  private takeWeapon(me: BotClient, axe: boolean): void {
    const w = this.weapon(me, axe);
    if (w >= 0 && me.interaction.eating === null) me.selectSlot(w);
  }

  // --- Fighting ------------------------------------------------------------------------

  private fight(me: BotClient, b: Belief, gap: number): boolean {
    const now = me.ticks, s = this.skill, p = me.physics, input = me.input, it = me.interaction;
    const reach = REACH - s.reachShort;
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
    const strength = it.attackStrength(0.5), delay = attackStrengthDelay(me.inventory.slots[me.inventory.selected]?.item), left = delay * (1 - strength);
    const comboing = now - this.hitAt < 25 && this.hurtAt < this.hitAt;
    const threatened = seen && near < 3.6 && b.threat <= s.reaction + 2 && !b.eating && !b.drawing && !b.shieldUp && facing(b, p.x, p.z) > 0.6;

    // --- Shield -----------------------------------------------------------------
    let use = false;
    const shield = this.offItem(me) === id('shield') && me.coolingDown(id('shield')) <= 0 && !mainHandUses(me);
    const rivalAxe = getItem(b.main)?.tool?.kind === 'axe';
    const free = it.eating === null || it.usingItem === id('shield');
    if (shield && free && now > this.guardUntil && now > this.guardAgain) {
      const arrow = b.drawing && b.drawTicks > 3 && gap > 3.5;
      // Up as soon as one's own hit is spent, since it takes a quarter second to count, if the rival's
      // next blow falls while one recovers; an axe makes it a liability.
      const blow = seen && near < 4 && left > 6 && b.threat <= left + 2 && !b.eating && !b.drawing && !b.shieldUp && facing(b, p.x, p.z) > 0.6;
      if ((arrow || blow) && !(rivalAxe && this.chance(s.axeWary))) {
        if (this.chance(s.shield)) { this.guardUntil = now + (arrow ? 16 : Math.ceil(left) + 5); this.habits.shields++; }
        this.guardAgain = now + (arrow ? 20 : 11);
      } else if ((arrow || blow) && rivalAxe) this.guardAgain = now + 10;
    }
    // Down once there is something better to do: a hit is ready, the rival within it, and its own blow just spent (or never coming).
    if (now <= this.guardUntil && shield && free) {
      const spent = b.threat > 4 || now >= this.guardUntil - 1;
      if ((left <= 1 && near < reach && !b.drawing && spent) || (near > 4.5 && !b.drawing)) this.guardUntil = now - 1; else use = true;
    }

    // --- Critical hits: start the jump so as to come down as the weapon is ready ------
    // Where the two will be when it comes down, some eight ticks from now.
    const closing = -((b.x - p.x) * (b.vx - p.vx) + (b.z - p.z) * (b.vz - p.vz)) / Math.max(gap, 0.1);
    const then = near - Math.max(-0.1, Math.min(0.3, closing)) * 8;
    if (p.onGround && it.eating === null && !use && seen && !guarded && now > this.noCritUntil && left <= 7.5 && then < reach - 0.3 && then > -1.2 && near > 0.6 && this.clearAbove(me)) {
      this.noCritUntil = now + 11;
      // A rival being juggled is better kept running from hit to hit; one that trades blows gets the heavier ones.
      if (this.chance(s.crit * (comboing ? 0.35 : 1))) { input.jump = true; this.critUntil = now + 13; this.habits.critTries++; }
    }
    const critting = now <= this.critUntil && !(p.onGround && now > this.critUntil - 11);
    if (!critting) this.critUntil = -1;

    // --- The hit --------------------------------------------------------------------
    const e = it.entityTarget;
    const lined = !!e && e.distance <= reach;
    this.linedUp = lined ? this.linedUp + 1 : 0;
    // Spamming clicks is a habit too, a bad one.
    const ready = strength >= Math.min(this.patience, 0.999) || (guarded && axe);
    const falling = p.vy < -0.08 && !p.onGround;
    // With a critical coming, wait for the fall (but not for ever).
    const hold = critting && !falling && now < this.critUntil - 1;
    if (lined && ready && !hold && !use && it.eating === null && this.linedUp > s.clickDelay && (!guarded || axe || this.behind(b, p.x, p.z))) {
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
    else if (near < 3.4 && !comboing && threatened && left > arrive + 3 && this.spacing(now)) { fwd = -1; }
    const side = this.strafing && gap < 7 ? this.side * (gap < 4 ? 0.9 : 0.45) : b.drawing && s.dodge > 0.3 ? this.side * 0.9 : 0;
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

  // --- The bow ------------------------------------------------------------------------------

  private wantsBow(me: BotClient, b: Belief, gap: number): boolean {
    if (me.ticks < this.noBowUntil || !b.inView || !this.has(me, id('bow')) || !this.arrowsLeft(me)) return false;
    if (b.shieldUp && facing(b, me.physics.x, me.physics.z) > 0) return false;
    if (this.doing === 'shoot') return gap > 5;
    if (gap < 8) return false;
    if (this.chance(this.skill.bow)) return true;
    this.noBowUntil = me.ticks + 60;
    return false;
  }

  private shoot(me: BotClient, b: Belief, gap: number): void {
    const s = this.skill, p = me.physics, it = me.interaction, bow = this.slot(me, (i) => i === id('bow'));
    if (bow < 0) { this.doing = 'fight'; me.input.use = false; return; }
    // (A shield still up, or a bite half taken, comes down first.)
    if (it.eating !== null && it.usingItem !== id('bow')) { me.input.use = false; return; }
    if (it.eating === null) me.selectSlot(bow);
    // Lead it by the time the arrow takes, as well as this level can.
    let aim = bowAim(gap, b.y + 1.1 - me.eyeY + 0.1);
    const lead = aim.ticks * s.foresight, x = b.x + b.vx * lead, z = b.z + b.vz * lead, d = Math.hypot(x - p.x, z - p.z);
    aim = bowAim(d, b.y + 1.1 - me.eyeY + 0.1);
    const yaw = Math.atan2(-(x - p.x), -(z - p.z));
    this.turn(me, yaw, aim.pitch, true);
    const drawn = it.eating ?? 0, on = Math.abs(wrap(yaw - me.yaw)) < 1.6 * DEG + s.wander * DEG * 0.4 && Math.abs(aim.pitch - me.pitch) < 2.5 * DEG + s.wander * DEG * 0.4;
    me.input.use = !(drawn >= s.draw && (on || drawn > s.draw + 25) && b.inView);
    if (!me.input.use && it.eating !== null) {
      this.habits.shots++;
      if (--this.volley <= 0) { this.noBowUntil = me.ticks + 70; this.doing = 'approach'; }
    }
    if (gap < 5 || b.stale > 15) { me.input.use = false; this.doing = 'fight'; this.noBowUntil = me.ticks + 40; }
    // Never quite still: the rival may have a bow too.
    this.go(me, (b.z - p.z) * this.side, -(b.x - p.x) * this.side, false);
  }

  // --- Webs, lava, fire and water ---------------------------------------------------------------

  /** Is now a good time for something nasty at the rival's feet? */
  private plan(me: BotClient, b: Belief, gap: number, fleeing: boolean): void {
    const now = me.ticks;
    if (this.trick || now < this.nextTrick || !b.inView || !b.onGround || gap < 1.6 || gap > 3.9 || me.interaction.eating !== null || Math.abs(b.y - me.physics.y) > 0.6) return;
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

  /** Getting out of trouble: burning, in lava, or caught in a web. */
  private rescue(me: BotClient, b: Belief | null, gap: number): boolean {
    const p = me.physics, now = me.ticks, w = this.world, bx = Math.floor(p.x), by = Math.floor(p.y + 0.01), bz = Math.floor(p.z);
    const feet = w.getBlock(bx, by, bz), head = w.getBlock(bx, by + 1, bz);
    const hot = FLUID_KIND[feet] === FLUID_LAVA || FIRE_AGE[feet] >= 0;
    if (this.poured && now > this.poured.until) this.poured = null;
    // Water at one's own feet puts a fire out.
    if ((hot || (me.stats.onFire && me.stats.health < 16)) && !this.trick && !p.inWater && now >= this.nextTrick && this.has(me, id('water_bucket')) && this.chance(0.3 + this.skill.tricks * 0.7)) {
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
      this.doing = 'rescue';
      this.nextThought = Math.max(this.nextThought, now + 1);
      this.takeWeapon(me, false);
      this.lookAt(me, bx + 0.5, head === COBWEB ? by + 1.5 : by + 0.4, bz + 0.5, true);
      me.input.use = false;
      const t = me.interaction.target;
      me.input.attack = !!t && t.block === COBWEB;
      return true;
    }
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
  return it.canEatHeld('main') || it.canDrawHeld('main') || it.canBlockHeld('main') || me.inventory.selected === OFFHAND_SLOT;
}

/** Both health bars are on everyone's screen in a match. */
function rivalNearlyDead(me: BotClient): boolean { return (me.rivalHealth ?? 20) <= 4; }
