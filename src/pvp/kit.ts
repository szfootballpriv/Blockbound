import { HOTBAR_SIZE, INVENTORY_SIZE, Inventory, OFFHAND_SLOT, type ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, getItem } from '../inventory/items';
import { ARENAS, type ArenaId } from './arena';

/** What a PvP match is played with and for. The bot always gets the player's own kit. */
export const BOT_LEVELS = ['easy', 'normal', 'hard', 'expert'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
export const ARMORS = ['none', 'turtle', 'leather', 'golden', 'chainmail', 'iron', 'diamond'] as const;
export const TIERS = ['none', 'wooden', 'golden', 'stone', 'iron', 'diamond'] as const;
export const FOODS = ['none', 'steak', 'gaps'] as const;
export const GAP_AMOUNTS = [10, 16, 32, 64] as const;
export const WEB_AMOUNTS = [0, 10, 16, 32, 64] as const;
export const SNOWBALL_AMOUNTS = [0, 8, 16] as const;
export const ARROW_AMOUNTS = [16, 32, 64] as const;
export const ROUNDS = [1, 3, 5, 10] as const;
/** Minutes a round may last (0: as long as it takes). */
export const TIME_LIMITS = [0, 2, 5, 10] as const;

export interface MatchSetup {
  level: BotLevel;
  arena: ArenaId;
  armor: (typeof ARMORS)[number];
  sword: (typeof TIERS)[number];
  axe: (typeof TIERS)[number];
  shield: boolean;
  food: (typeof FOODS)[number];
  gaps: (typeof GAP_AMOUNTS)[number];
  webs: (typeof WEB_AMOUNTS)[number];
  water: boolean;
  lava: boolean;
  bow: boolean;
  crossbow: boolean;
  /** For the bow and the crossbow. */
  arrows: (typeof ARROW_AMOUNTS)[number];
  flint: boolean;
  snowballs: (typeof SNOWBALL_AMOUNTS)[number];
  /** First to this many rounds wins. */
  rounds: (typeof ROUNDS)[number];
  minutes: (typeof TIME_LIMITS)[number];
}

export const DEFAULT_SETUP: MatchSetup = {
  level: 'normal', arena: 'colosseum', armor: 'iron', sword: 'iron', axe: 'none', shield: true, food: 'gaps', gaps: 10, webs: 0,
  water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, rounds: 3, minutes: 0,
};

/** Ready-made kits: what they change of a setup (the opponent, the arena and the rounds stay as chosen). */
type Gear = Omit<MatchSetup, 'level' | 'arena' | 'rounds' | 'minutes'>;
export const PRESETS: { name: string; gear: Gear }[] = [
  { name: 'Sword', gear: { armor: 'diamond', sword: 'diamond', axe: 'none', shield: false, food: 'none', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0 } },
  { name: 'Axe & Shield', gear: { armor: 'diamond', sword: 'diamond', axe: 'diamond', shield: true, food: 'none', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0 } },
  { name: 'UHC', gear: { armor: 'iron', sword: 'diamond', axe: 'iron', shield: true, food: 'gaps', gaps: 10, webs: 10, water: true, lava: true, bow: true, crossbow: false, arrows: 32, flint: false, snowballs: 0 } },
  { name: 'Archer', gear: { armor: 'chainmail', sword: 'stone', axe: 'none', shield: true, food: 'steak', gaps: 10, webs: 0, water: false, lava: false, bow: true, crossbow: false, arrows: 64, flint: false, snowballs: 0 } },
  { name: 'Everything', gear: { armor: 'diamond', sword: 'diamond', axe: 'diamond', shield: true, food: 'gaps', gaps: 16, webs: 16, water: true, lava: true, bow: true, crossbow: true, arrows: 64, flint: true, snowballs: 16 } },
  { name: 'Crossbow', gear: { armor: 'iron', sword: 'iron', axe: 'none', shield: true, food: 'steak', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: true, arrows: 64, flint: false, snowballs: 16 } },
];

/** A stored setup, with anything missing or no longer known put back to its default. */
export function cleanSetup(o: unknown): MatchSetup {
  const s = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const allowed: { [K in keyof MatchSetup]: readonly MatchSetup[K][] } = {
    level: BOT_LEVELS, arena: ARENAS, armor: ARMORS, sword: TIERS, axe: TIERS, shield: [true, false], food: FOODS, gaps: GAP_AMOUNTS, webs: WEB_AMOUNTS,
    water: [true, false], lava: [true, false], bow: [true, false], crossbow: [true, false], arrows: ARROW_AMOUNTS, flint: [true, false], snowballs: SNOWBALL_AMOUNTS, rounds: ROUNDS, minutes: TIME_LIMITS,
  };
  const out = { ...DEFAULT_SETUP } as Record<string, unknown>;
  for (const [k, list] of Object.entries(allowed)) if ((list as readonly unknown[]).includes(s[k])) out[k] = s[k];
  return out as unknown as MatchSetup;
}

/** The things of a kit that can be laid out, in the order they are laid out by default. */
export const PIECES = ['sword', 'axe', 'bow', 'food', 'webs', 'water', 'lava', 'flint', 'arrows', 'shield', 'crossbow', 'snowballs'] as const;
export type Piece = (typeof PIECES)[number];
/** Which slot each piece goes in (0-8 the hotbar, 9-35 above it, 40 the offhand). */
export type KitLayout = Record<Piece, number>;
export const DEFAULT_LAYOUT: KitLayout = { sword: 0, axe: 1, bow: 2, food: 3, webs: 4, water: 5, lava: 6, flint: 7, arrows: 9, shield: OFFHAND_SLOT, crossbow: 8, snowballs: 10 };

const isSlot = (i: unknown): i is number => Number.isInteger(i) && (((i as number) >= 0 && (i as number) < INVENTORY_SIZE) || i === OFFHAND_SLOT);

/** A stored layout: every piece in a real slot of its own. */
export function cleanLayout(o: unknown): KitLayout {
  const s = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>, taken = new Set<number>(), out = {} as KitLayout;
  for (const p of PIECES) if (isSlot(s[p]) && !taken.has(s[p])) { out[p] = s[p]; taken.add(s[p]); }
  for (const p of PIECES) {
    if (out[p] !== undefined) continue;
    let i = DEFAULT_LAYOUT[p];
    for (let k = 0; taken.has(i); k++) i = k;
    out[p] = i;
    taken.add(i);
  }
  return out;
}

/** The stacks a setup gives, by piece. */
export function kitPieces(s: MatchSetup): Partial<Record<Piece, ItemStack>> {
  const one = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });
  const out: Partial<Record<Piece, ItemStack>> = {};
  if (s.sword !== 'none') out.sword = one(`${s.sword}_sword`);
  if (s.axe !== 'none') out.axe = one(`${s.axe}_axe`);
  if (s.shield) out.shield = one('shield');
  if (s.food === 'steak') out.food = one('cooked_beef', 64);
  if (s.food === 'gaps') out.food = one('golden_apple', s.gaps);
  if (s.webs > 0) out.webs = one('cobweb', s.webs);
  if (s.water) out.water = one('water_bucket');
  if (s.lava) out.lava = one('lava_bucket');
  if (s.bow) out.bow = one('bow');
  if (s.crossbow) out.crossbow = one('crossbow');
  if (s.bow || s.crossbow) out.arrows = one('arrow', s.arrows);
  if (s.snowballs > 0) out.snowballs = one('snowball', s.snowballs);
  if (s.flint) out.flint = one('flint_and_steel');
  return out;
}

export function kitArmor(s: MatchSetup): (ItemStack | null)[] {
  if (s.armor === 'turtle') return [{ item: 'blockbound:turtle_helmet', count: 1 }, null, null, null];
  return ARMOR_SLOTS.map((slot) => {
    const item = `blockbound:${s.armor}_${{ head: 'helmet', chest: 'chestplate', legs: 'leggings', feet: 'boots' }[slot as string] ?? slot}`;
    return s.armor !== 'none' && getItem(item) ? { item, count: 1 } : null;
  });
}

/**
 * Where the pieces go: as laid out, except that something to use still in
 * its default place above the hotbar comes down into a free slot of it.
 */
export function placed(pieces: Partial<Record<Piece, ItemStack>>, layout: KitLayout): KitLayout {
  const out = { ...layout };
  if (pieces.snowballs && out.snowballs === DEFAULT_LAYOUT.snowballs) {
    const taken = new Set(PIECES.filter((p) => pieces[p]).map((p) => out[p]));
    // The farthest free slot: the near ones are where hands expect other things.
    for (let i = HOTBAR_SIZE - 1; i >= 0; i--) if (!taken.has(i)) { out.snowballs = i; break; }
  }
  return out;
}

/** Empty an inventory and put a fresh kit in it. */
export function giveKit(inv: Inventory, s: MatchSetup, wanted: KitLayout): void {
  inv.slots.fill(null);
  inv.offhand = inv.cursor = null;
  inv.overflow.length = 0;
  const pieces = kitPieces(s), layout = placed(pieces, wanted);
  for (const p of PIECES) { const st = pieces[p]; if (st) inv.put(layout[p], { ...st }); }
  inv.armor = kitArmor(s);
  // Start with a weapon in hand, if there is one within reach.
  const first = [layout.sword, layout.axe].find((i, k) => pieces[k ? 'axe' : 'sword'] && i < HOTBAR_SIZE);
  inv.selected = first ?? 0;
}
