import * as B from '../world/blocks';
import type { GameServer, ServerPlayer } from '../server/GameServer';
import { ARENAS, FLOOR, RADIUS, STARTS, type ArenaId } from './arena';
import { DEFAULT_SETUP, giveKit, kitArmor, laidOut, type KitLayout, type MatchSetup } from './kit';
import { getItem } from '../inventory/items';
import type { ItemStack } from '../inventory/Inventory';
import { Match } from './match';

/**
 * Training: no rounds and nobody wins, and nothing hurts the player.
 *
 * With a shield: the bot only holds up its shield, all the time or on and
 * off, and the player learns to knock it aside with an axe. Whoever falls is
 * back a moment later.
 *
 * Mace scenarios: the player falls from high up, and a bot that a wind charge
 * has flung up comes towards them from any side. Whatever became of it, a
 * moment later they are back at the top, and another one comes from elsewhere.
 *
 * Stun slam: the shield is always up, and up again a second after it was
 * knocked aside: only a mace right after the axe gets through.
 *
 * Immortal bot: with one's own kit, whatever one likes, on someone who does
 * not die and says how hard each hit was.
 */
export const DRILL_KINDS = ['shield', 'mace', 'stun', 'immortal'] as const;
export type DrillKind = (typeof DRILL_KINDS)[number];
export const DRILL_NAMES: Record<DrillKind, string> = { shield: 'Shield Training', mace: 'Mace Scenarios', stun: 'Stun Slam', immortal: 'Immortal Bot' };
export const DRILL_MODES = ['always', 'timing'] as const;
export const DRILL_SPEEDS = ['slow', 'medium', 'fast'] as const;
export interface Drill { mode: (typeof DRILL_MODES)[number]; /** How quickly the shield goes up and down (only for `timing`). */ speed: (typeof DRILL_SPEEDS)[number]; arena: ArenaId; /** What is trained: with a shield unless it says otherwise. */ kind?: DrillKind }
export const DEFAULT_DRILL: Drill = { mode: 'always', speed: 'slow', arena: 'colosseum' };

/** Ticks the shield stays up and down. (It takes hits from its sixth tick up, like every shield.) */
export const SHIELD_CYCLE: Record<Drill['speed'], { up: number; down: number }> = { slow: { up: 40, down: 30 }, medium: { up: 24, down: 20 }, fast: { up: 14, down: 12 } };

/** A stored choice, with anything missing or unknown put back to its default. */
export function cleanDrill(o: unknown): Drill {
  const s = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const one = <T>(list: readonly T[], v: unknown, or: T): T => (list.includes(v as T) ? (v as T) : or);
  return { mode: one(DRILL_MODES, s.mode, DEFAULT_DRILL.mode), speed: one(DRILL_SPEEDS, s.speed, DEFAULT_DRILL.speed), arena: one(ARENAS, s.arena, DEFAULT_DRILL.arena), ...(s.kind !== 'shield' && DRILL_KINDS.includes(s.kind as DrillKind) ? { kind: s.kind as DrillKind } : {}) };
}

/** What both have: plain diamond, a sword, an axe and a shield; for the mace what it is used with; with the immortal bot one's own kit (`own`). */
export const drillSetup = (d: Drill, own: MatchSetup = DEFAULT_SETUP): MatchSetup => d.kind === 'immortal' ? { ...own, teams: '1v1', arena: d.arena, rounds: 1, minutes: 0 }
  : d.kind === 'mace' ? { ...DEFAULT_SETUP, arena: d.arena, armor: 'netherite', sword: 'netherite', axe: 'netherite', shield: false, food: 'none', mace: 'both', ench: 'max', rounds: 1, minutes: 0 }
  : d.kind === 'stun' ? { ...DEFAULT_SETUP, arena: d.arena, armor: 'netherite', sword: 'none', axe: 'netherite', shield: true, food: 'none', mace: 'density', winds: 64, pearls: 16, ench: 'max', rounds: 1, minutes: 0 } : ({ ...DEFAULT_SETUP, arena: d.arena, armor: 'diamond', sword: 'diamond', axe: 'diamond', shield: true, food: 'none', ench: 'none', rounds: 1, minutes: 0 });

/** Where they stand at first: the bot in front of the player. */
const SHIELD = 'blockbound:shield', MACE = 'blockbound:mace';
/** So long it has to leave the shield down (a second); the next five ticks it is only on its way up. A slam counts until then. */
export const SHIELD_REST = 20;
export const SLAM_WITHIN = SHIELD_REST + 4;
/** From a smash, and from the ground, back to the top. */
const NEXT_AFTER = 26, MISSED_AFTER = 14;
const POSTS = [STARTS[0], { ...STARTS[1], z: STARTS[0].z - 4 }] as const;
/** So long after falling one is back. */
const BACK_AFTER = 20;
/** How far in front of the player the bot comes back. */
const APART = 3;

/** How it is going. */
export interface DrillScore {
  /** Times the shield was knocked aside, how many of them in a row without hitting past it, and the most in a row. */
  disabled: number; streak: number; best: number;
  kills: number;
  /** The last thing that happened, and when (a count that goes up): for the screen to say. */
  word: string; good: boolean; words: number;
  /** What the screen has at the top in place of the shields: the big number, what it counts, the line below, and what to do. */
  show?: { big: string; label: string; more: string; title: string; hint: string };
}

// --- Mace scenarios ----------------------------------------------------------------------------
/** From so high up one falls. */
export const DROP = 95;
const SECOND = 20;
/** Both fall alike: a tick of gravity and drag (vanilla), and how far keys carry one sideways in so many ticks of a fall. */
const fallen = (v: number): number => (v - 0.08) * 0.98;
const drift = (ticks: number): number => { let v = 0, d = 0; for (let i = 0; i < ticks; i++) { v = v * 0.91 + 0.0255; d += v; } return d; };
/** After so many ticks one who starts to fall now is level with one `gap` lower who flies up by `up` a tick. */
export function meets(gap: number, up: number): number {
  let a = 0, b = up, d = gap, t = 0;
  while (d > 0 && t < 200) { a = fallen(a); b = fallen(b); d += a - b; t++; }
  return t;
}
export interface Scenario { you: { x: number; y: number; z: number; yaw: number }; bot: { x: number; y: number; z: number; yaw: number }; flung: { x: number; y: number; z: number }; /** Ticks until they are level. */ ticks: number }
/** Someone comes up from anywhere below, near enough to be reached by whoever steers well. */
export function scenario(rand: () => number): Scenario {
  for (;;) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (RADIUS - 11), x = Math.cos(a) * r, z = Math.sin(a) * r;
    const gap = 12 + rand() * 15, up = 0.55 + rand() * 0.5, ticks = meets(gap, up);
    if (ticks < SECOND || ticks > 50) continue;
    // Flung a little sideways too: half a block a tick at most, gone after a second.
    const to = rand() * Math.PI * 2, side = rand() * 0.35, fx = Math.cos(to) * side, fz = Math.sin(to) * side, off = 1.5 + rand() * Math.max(0, drift(ticks - 8) * 0.8), way = rand() * Math.PI * 2;
    // Where it is when they are level, and from there back to where it starts.
    const ex = x + Math.cos(way) * off, ez = z + Math.sin(way) * off, bx = ex - fx / 0.09, bz = ez - fz / 0.09;
    if (Math.hypot(ex, ez) > RADIUS - 3 || Math.hypot(bx, bz) > RADIUS - 3) continue;
    const yaw = Math.atan2(-(bx - x), -(bz - z));
    // It is somewhere in front, not always in the middle of the view.
    return { you: { x, y: FLOOR + DROP, z, yaw: yaw + (rand() - 0.5) * 2.4 }, bot: { x: bx, y: FLOOR + DROP - gap, z: bz, yaw: yaw + Math.PI }, flung: { x: fx, y: up, z: fz }, ticks };
  }
}

export class Training extends Match {
  readonly mayRespawn = false;
  drill: DrillScore = this.fresh();
  private back = new Map<string, number>();
  private clock = 0;
  /** How long the bot's shield has been up, as of the last tick. */
  private up = 0;
  /** Mace scenarios: ticks since the fall began, those left until the next one, and how it went. */
  private falling = 0;
  private again = 0;
  private struckIt = false;
  /** Stun slam: when the shield was knocked aside last. */
  private open = -99;
  private hurtAt = -99;

  constructor(server: GameServer, setup: MatchSetup, layouts: Record<string, KitLayout>, sides: ConstructorParameters<typeof Match>[3], readonly kind: DrillKind = 'shield') { super(server, setup, layouts, sides); this.tell(); }

  private fresh(): DrillScore { return { disabled: 0, streak: 0, best: 0, kills: 0, word: '', good: true, words: 0 }; }
  private hits = 0;
  private total = 0;
  private missed = 0;
  private get you(): string { return this.sides[0][0]; }
  private get bot(): string { return this.sides[1][0]; }

  /** Only the bot is ever hurt, but against its shield anyone may fall. */
  hurts(p: ServerPlayer): boolean { return super.hurts(p) && (this.kind === 'shield' || p.id === this.bot); }
  spares(p: ServerPlayer): boolean { return this.kind === 'immortal' && p.id === this.bot; }

  start(): void {
    this.blank();
    this.restore();
    this.back.clear();
    this.drill = this.fresh();
    this.hits = this.total = this.missed = 0;
    this.open = -99;
    this.tell();
    if (this.kind === 'mace') this.fall(); else for (const [i, id] of this.fighters.entries()) this.ready(id, POSTS[i]);
    this.server.hold(false);
    this.set({ phase: 'fight', round: 1, ticks: null, winner: null, message: '' });
  }

  private ready(id: string, at: { x: number; y: number; z: number; yaw: number }, pitch?: number): void {
    const p = this.server.players.get(id);
    if (!p) return;
    giveKit(p.inventory, this.setup, this.layouts[id]);
    this.server.renew(p, at.x, at.y, at.z, at.yaw, pitch);
  }

  /** Up to the top again, and somebody new on the way up from another side. */
  private fall(): void {
    const s = scenario(this.server.rand);
    this.falling = this.again = 0;
    this.struckIt = false;
    this.restore();
    for (const [id, at] of [[this.bot, s.bot], [this.you, s.you]] as const) {
      const p = this.server.players.get(id);
      if (!p) continue;
      // (Looking down a little, where it will come from.)
      this.ready(id, at, id === this.you ? -0.6 : undefined);
      p.onGround = false;
      // With the mace in hand.
      if (id === this.you) { const i = p.inventory.slots.findIndex((x) => x?.item === MACE && !!x.ench?.density); if (i >= 0 && i < 9) { p.inventory.selected = i; p.lastHeld = MACE; this.server.markInv(p); } }
      else p.send({ t: 'knockback', vx: s.flung.x, vy: s.flung.y, vz: s.flung.z });
    }
  }

  /** What the top of the screen says. */
  private tell(): void {
    const d = this.drill, title = DRILL_NAMES[this.kind], one = (n: number) => (Math.round(n * 10) / 10).toString();
    if (this.kind === 'mace') d.show = { big: String(d.disabled), label: 'Smashes', more: `In a row ${d.streak}   Best ${d.best}   Missed ${this.missed}`, title, hint: 'Steer to the bot in the air and hit it with your mace' };
    if (this.kind === 'stun') d.show = { big: String(d.kills), label: 'Stun slams', more: `In a row ${d.streak}   Best ${d.best}   Shields ${d.disabled}`, title, hint: 'Fall on it: axe first, and the mace right after' };
    if (this.kind === 'immortal') d.show = { big: this.hits ? one(this.last) : '-', label: 'Damage', more: `Hits ${this.hits}   Best ${one(d.best)}   Total ${one(this.total)}`, title, hint: 'It never dies. Do whatever you want' };
  }
  private last = 0;

  /** An axe on a raised shield knocks it aside; one that lands while it is down came at the wrong moment. */
  swung(by: ServerPlayer, at: ServerPlayer, axe: boolean, blocked: boolean): void {
    if (by.id !== this.you || at.id !== this.bot || !axe || this.kind === 'mace' || this.kind === 'immortal') return;
    const d = this.drill;
    if (this.kind === 'stun') {
      if (!blocked) return;
      d.disabled++;
      this.open = this.server.tickCount;
      // It has the shield up again a second later, not after five.
      this.server.setCooldown(at, SHIELD, SHIELD_REST);
      this.tell();
      return;
    }
    if (blocked) {
      d.disabled++;
      d.best = Math.max(d.best, ++d.streak);
      // (How quick one was is worth telling only when it has just gone up.)
      this.say(`Shield disabled!${this.up <= 60 ? ` ${(this.up / 20).toFixed(2)} s after it went up` : ''}`, true);
    } else if ((at.cooldowns.get(SHIELD) ?? 0) <= this.server.tickCount && !at.stats.dead) {
      d.streak = 0;
      this.say(at.using ? 'Too soon: the shield was still going up' : 'Missed: the shield was down', false);
    }
  }
  private say(word: string, good: boolean): void { Object.assign(this.drill, { word, good, words: this.drill.words + 1 }); this.tell(); }

  struck(by: ServerPlayer, dealt: number, at?: ServerPlayer, fell = 0): void {
    super.struck(by, dealt);
    if (by.id !== this.you || at?.id !== this.bot) return;
    const d = this.drill, hard = at.stats.lastDealt, now = this.server.tickCount;
    if (this.kind === 'mace' && !this.struckIt && !this.again) {
      if (!fell) return;
      this.struckIt = true;
      this.again = NEXT_AFTER;
      d.disabled++;
      d.best = Math.max(d.best, ++d.streak);
      this.say(`Smash! ${Math.round(fell)} blocks, ${hard.toFixed(1)} damage`, true);
    } else if (this.kind === 'stun') {
      if (!fell) return;
      if (now - this.open <= SLAM_WITHIN) { d.kills++; d.best = Math.max(d.best, ++d.streak); this.say(`Stun slam! ${hard.toFixed(1)} damage`, true); }
      this.open = -99;
    } else if (this.kind === 'immortal') {
      this.hits++; this.last = hard; this.total += hard;
      d.best = Math.max(d.best, hard);
      this.hurtAt = now;
      this.tell();
    }
  }

  died(p: ServerPlayer): void {
    if (p.id === this.bot && this.kind === 'shield') this.drill.kills++;
    if (this.kind !== 'mace') this.back.set(p.id, BACK_AFTER);
  }

  tick(): void {
    this.keepIn();
    const bot = this.server.players.get(this.bot), you = this.server.players.get(this.you);
    this.up = bot?.using ? bot.using.ticks : 0;
    if (this.kind === 'mace') { this.tickFall(you); return; }
    // The shield was knocked aside, and nothing came of it.
    if (this.kind === 'stun' && this.open > 0 && this.server.tickCount - this.open === SLAM_WITHIN + 1) { this.drill.streak = 0; this.say('Too slow: the shield is up again', false); }
    if (this.kind === 'immortal' && bot && !bot.stats.dead) {
      // As good as new for the next one, once the last blow has been seen.
      if (bot.stats.health < 20 && this.server.tickCount - this.hurtAt > 8) bot.stats.health = 20;
      bot.stats.food = 20;
    }
    for (const [id, left] of this.back) {
      if (left > 0) { this.back.set(id, left - 1); continue; }
      this.back.delete(id);
      this.ready(id, id === this.bot ? this.place() : POSTS[0]);
    }
    // Nothing wears out for good: one can go on for as long as one likes.
    if (++this.clock % 40 === 0) for (const p of this.here(this.fighters)) {
      let worn = this.kind !== 'shield' && p.id === this.you && this.stock(p);
      for (const s of [...p.inventory.slots, ...p.inventory.armor, p.inventory.offhand]) if (s?.damage) { delete s.damage; worn = true; }
      if (worn) this.server.markInv(p);
    }
  }

  private tickFall(you: ServerPlayer | undefined): void {
    this.falling++;
    if (this.again) { if (--this.again === 0) this.fall(); return; }
    if (!you || (this.falling < 10 || (!you.onGround && this.falling < 300))) return;
    this.missed++;
    this.drill.streak = 0;
    this.again = MISSED_AFTER;
    this.say('Missed', false);
  }

  /** What was used up is there again. */
  private stock(p: ServerPlayer): boolean {
    if (p.menu || p.inventory.cursor || p.using) return false;
    const inv = p.inventory, all = [...inv.slots, inv.offhand, ...inv.armor], want = new Map<string, number>(), st = new Map<string, ItemStack>();
    for (const s of [...laidOut(this.setup, this.layouts[p.id]).slots, ...kitArmor(this.setup)]) if (s) { want.set(s.item, (want.get(s.item) ?? 0) + s.count); if (!st.has(s.item)) st.set(s.item, s); }
    let given = false;
    for (const [item, n] of want) {
      const left = n - all.reduce((k, s) => k + (s?.item === item ? s.count : 0), 0);
      if (left <= 0 || (getItem(item)?.maxDamage ?? 0) > 0) continue;
      // An empty bucket or bottle goes for a full one.
      const empty = item.endsWith('_bucket') ? 'blockbound:bucket' : getItem(item)?.potion && !getItem(item)?.splash ? 'blockbound:glass_bottle' : null, i = empty ? inv.slots.findIndex((s) => s?.item === empty) : -1;
      if (i >= 0) inv.slots[i] = null;
      const most = getItem(item)?.maxStack ?? 64;
      for (let k = left; k > 0; k -= most) inv.addStack({ ...st.get(item)!, count: Math.min(k, most) });
      given = true;
    }
    return given;
  }

  /** A clear place in front of the player, or else to one side, for the bot to come back to. */
  private place(): { x: number; y: number; z: number; yaw: number } {
    const p = this.server.players.get(this.you), w = this.server.world;
    if (!p) return POSTS[1];
    const y = Math.max(FLOOR, Math.floor(p.y + 0.01)), empty = (x: number, h: number, z: number) => Number.isNaN(B.COLLISION[w.getBlock(Math.floor(x), h, Math.floor(z)) * 6]);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const yaw = p.yaw + turn, x = Math.floor(p.x - Math.sin(yaw) * APART) + 0.5, z = Math.floor(p.z - Math.cos(yaw) * APART) + 0.5;
      if (Math.hypot(x, z) < RADIUS - 1 && empty(x, y, z) && empty(x, y + 1, z) && !empty(x, y - 1, z)) return { x, y, z, yaw: Math.atan2(x - p.x, z - p.z) };
    }
    return POSTS[1];
  }
}
