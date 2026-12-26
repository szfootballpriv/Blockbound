import { HOTBAR_SIZE, INVENTORY_SIZE, Inventory, OFFHAND_SLOT, type ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, getItem } from '../inventory/items';
import { ENCHANTMENTS, compatible, enchantment, type EnchantId, type Enchants } from '../inventory/enchantments';
import { potionItem } from '../inventory/potions';
import { ARENAS, type ArenaId } from './arena';

/** What a PvP match is played with and for. The bot always gets the player's own kit. */
export const BOT_LEVELS = ['easy', 'normal', 'hard', 'expert'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
/** How many fight on each side: you, with bots of your own beside you, against theirs. */
export const TEAMS = ['1v1', '1v2', '1v3', '2v1', '2v2', '2v3', '3v1', '3v2', '3v3'] as const;
export type Teams = (typeof TEAMS)[number];
export const teamSizes = (t: Teams): [yours: number, theirs: number] => [Number(t[0]), Number(t[2])];
export const ARMORS = ['none', 'turtle', 'leather', 'copper', 'golden', 'chainmail', 'iron', 'diamond', 'netherite'] as const;
export const TIERS = ['none', 'wooden', 'golden', 'stone', 'copper', 'iron', 'diamond', 'netherite'] as const;
export const FOODS = ['none', 'steak', 'gaps'] as const;
export const GAP_AMOUNTS = [10, 16, 32, 64] as const;
export const WEB_AMOUNTS = [0, 10, 16, 32, 64] as const;
export const SNOWBALL_AMOUNTS = [0, 8, 16] as const;
/** One mace for diving from above (Density and Wind Burst), one to swap to in the blow of another weapon (Breach), or both. */
export const MACES = ['none', 'density', 'breach', 'both'] as const;
export const WIND_AMOUNTS = [0, 16, 32, 64] as const;
/** Ender pearls, sixteen to a slot. */
export const PEARL_AMOUNTS = [0, 4, 8, 16, 32, 64] as const;
/** Totems of undying: one held, the rest in the bag. */
export const TOTEM_AMOUNTS = [0, 1, 3, 5] as const;
export const ARROW_AMOUNTS = [16, 32, 64] as const;
/** How strongly the armor and weapons are enchanted. `full`: every enchantment a thing can take, at its highest, but never Thorns, and Knockback only as asked for. */
export const ENCHANT_LEVELS = ['none', 'light', 'strong', 'max', 'full'] as const;
export const KNOCK_LEVELS = [0, 1, 2] as const;
/** Splash Potions of Healing II. */
export const HEAL_AMOUNTS = [0, 3, 6, 12] as const;
/** Splash potions for oneself: Strength II (1:30), and Speed and Fire Resistance at 8:00. */
export const STRENGTH_AMOUNTS = [0, 3, 6, 9, 12] as const;
export const LONG_AMOUNTS = [0, 1, 2, 3, 5] as const;
/** Potions to drink, and those to throw at the other. */
export const DRINKS = ['none', 'speed', 'strength', 'both', 'all'] as const;
export const SPLASHES = ['none', 'poison', 'slowness', 'weakness', 'all'] as const;
export const ROUNDS = [1, 3, 5, 10] as const;
/** Minutes a round may last (0: as long as it takes). */
export const TIME_LIMITS = [0, 2, 5, 10] as const;

export interface MatchSetup {
  level: BotLevel;
  teams: Teams;
  arena: ArenaId;
  armor: (typeof ARMORS)[number];
  sword: (typeof TIERS)[number];
  axe: (typeof TIERS)[number];
  spear: (typeof TIERS)[number];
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
  mace: (typeof MACES)[number];
  /** Wind charges. */
  winds: (typeof WIND_AMOUNTS)[number];
  /** Ender pearls. */
  pearls: (typeof PEARL_AMOUNTS)[number];
  /** Totems of undying. */
  totems: (typeof TOTEM_AMOUNTS)[number];
  ench: (typeof ENCHANT_LEVELS)[number];
  /** Level of Knockback on the sword, whatever else is on it (fighters in Java leave it off). */
  knock: (typeof KNOCK_LEVELS)[number];
  heals: (typeof HEAL_AMOUNTS)[number];
  drinks: (typeof DRINKS)[number];
  splashes: (typeof SPLASHES)[number];
  strengths: (typeof STRENGTH_AMOUNTS)[number];
  speeds: (typeof LONG_AMOUNTS)[number];
  fires: (typeof LONG_AMOUNTS)[number];
  /** First to this many rounds wins. */
  rounds: (typeof ROUNDS)[number];
  minutes: (typeof TIME_LIMITS)[number];
}

export const DEFAULT_SETUP: MatchSetup = {
  level: 'normal', teams: '1v1', arena: 'colosseum', armor: 'iron', sword: 'iron', axe: 'none', spear: 'none', shield: true, food: 'gaps', gaps: 10, webs: 0,
  water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', knock: 0, heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0, rounds: 3, minutes: 0,
};

/** Ready-made kits: what they change of a setup (the opponent, the arena and the rounds stay as chosen). */
type Gear = Omit<MatchSetup, 'level' | 'teams' | 'arena' | 'rounds' | 'minutes' | 'knock'>;
export const PRESETS: { name: string; gear: Gear }[] = [
  { name: 'Sword', gear: { armor: 'diamond', sword: 'diamond', axe: 'none', spear: 'none', shield: false, food: 'none', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Axe & Shield', gear: { armor: 'diamond', sword: 'diamond', axe: 'diamond', spear: 'none', shield: true, food: 'none', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'UHC', gear: { armor: 'iron', sword: 'diamond', axe: 'iron', spear: 'none', shield: true, food: 'gaps', gaps: 10, webs: 10, water: true, lava: true, bow: true, crossbow: false, arrows: 32, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Archer', gear: { armor: 'chainmail', sword: 'stone', axe: 'none', spear: 'none', shield: true, food: 'steak', gaps: 10, webs: 0, water: false, lava: false, bow: true, crossbow: false, arrows: 64, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Everything', gear: { armor: 'diamond', sword: 'diamond', axe: 'diamond', spear: 'diamond', shield: true, food: 'gaps', gaps: 16, webs: 16, water: true, lava: true, bow: true, crossbow: true, arrows: 64, flint: true, snowballs: 16, mace: 'both', winds: 64, pearls: 16, totems: 3, ench: 'strong', heals: 6, drinks: 'all', splashes: 'all', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Crossbow', gear: { armor: 'iron', sword: 'iron', axe: 'none', spear: 'none', shield: true, food: 'steak', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: true, arrows: 64, flint: false, snowballs: 16, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Netherite', gear: { armor: 'netherite', sword: 'netherite', axe: 'netherite', spear: 'none', shield: true, food: 'gaps', gaps: 16, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'full', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Splash Pots', gear: { armor: 'netherite', sword: 'netherite', axe: 'none', spear: 'none', shield: false, food: 'gaps', gaps: 64, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'full', heals: 12, drinks: 'none', splashes: 'none', strengths: 12, speeds: 2, fires: 2 } },
  { name: 'Potions', gear: { armor: 'diamond', sword: 'diamond', axe: 'none', spear: 'none', shield: false, food: 'steak', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'max', heals: 12, drinks: 'both', splashes: 'poison', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Spear', gear: { armor: 'diamond', sword: 'diamond', axe: 'none', spear: 'diamond', shield: false, food: 'gaps', gaps: 10, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'none', winds: 0, pearls: 0, totems: 0, ench: 'none', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
  { name: 'Mace', gear: { armor: 'netherite', sword: 'netherite', axe: 'netherite', spear: 'none', shield: true, food: 'gaps', gaps: 64, webs: 0, water: false, lava: false, bow: false, crossbow: false, arrows: 16, flint: false, snowballs: 0, mace: 'both', winds: 64, pearls: 16, totems: 0, ench: 'max', heals: 0, drinks: 'none', splashes: 'none', strengths: 0, speeds: 0, fires: 0 } },
];

/** A stored setup, with anything missing or no longer known put back to its default. */
export function cleanSetup(o: unknown): MatchSetup {
  const s = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const allowed: { [K in keyof MatchSetup]: readonly MatchSetup[K][] } = {
    level: BOT_LEVELS, teams: TEAMS, arena: ARENAS, armor: ARMORS, sword: TIERS, axe: TIERS, spear: TIERS, shield: [true, false], food: FOODS, gaps: GAP_AMOUNTS, webs: WEB_AMOUNTS,
    water: [true, false], lava: [true, false], bow: [true, false], crossbow: [true, false], arrows: ARROW_AMOUNTS, flint: [true, false], snowballs: SNOWBALL_AMOUNTS, mace: MACES, winds: WIND_AMOUNTS, pearls: PEARL_AMOUNTS, totems: TOTEM_AMOUNTS, ench: ENCHANT_LEVELS, knock: KNOCK_LEVELS, heals: HEAL_AMOUNTS, drinks: DRINKS, splashes: SPLASHES, strengths: STRENGTH_AMOUNTS, speeds: LONG_AMOUNTS, fires: LONG_AMOUNTS, rounds: ROUNDS, minutes: TIME_LIMITS,
  };
  const out = { ...DEFAULT_SETUP } as Record<string, unknown>;
  for (const [k, list] of Object.entries(allowed)) if ((list as readonly unknown[]).includes(s[k])) out[k] = s[k];
  return out as unknown as MatchSetup;
}

/** The things of a kit that can be laid out, in the order they are laid out by default. */
export const PIECES = ['sword', 'axe', 'bow', 'food', 'webs', 'water', 'lava', 'flint', 'arrows', 'shield', 'crossbow', 'snowballs', 'heals', 'speed', 'strength', 'fireproof', 'poison', 'slowness', 'weakness', 'strengths', 'speeds', 'fires', 'spear', 'mace', 'breach', 'winds', 'pearls', 'totems'] as const;
export type Piece = (typeof PIECES)[number];
/** Which slot each piece goes in (0-8 the hotbar, 9-35 above it, 40 the offhand). */
export type KitLayout = Record<Piece, number>;
export const DEFAULT_LAYOUT: KitLayout = { sword: 0, axe: 1, bow: 2, food: 3, webs: 4, water: 5, lava: 6, flint: 7, arrows: 9, shield: OFFHAND_SLOT, crossbow: 8, snowballs: 10, heals: 11, speed: 12, strength: 13, fireproof: 14, poison: 15, slowness: 16, weakness: 17, strengths: 18, speeds: 19, fires: 20, spear: 21, mace: 22, breach: 23, winds: 24, pearls: 25, totems: 26 };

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

/** What the levels of enchanting put on each kind of thing. */
type Enchanting = MatchSetup['ench'];
const ENCHANTED: Record<'armor' | 'boots' | 'sword' | 'axe' | 'spear' | 'mace' | 'breach' | 'bow' | 'crossbow' | 'shield', Record<Exclude<Enchanting, 'none' | 'full'>, Enchants>> = {
  armor: { light: { protection: 1 }, strong: { protection: 2, unbreaking: 2 }, max: { protection: 4, unbreaking: 3 } },
  boots: { light: { protection: 1 }, strong: { protection: 2, feather_falling: 2, unbreaking: 2 }, max: { protection: 4, feather_falling: 4, unbreaking: 3 } },
  sword: { light: { sharpness: 1 }, strong: { sharpness: 3, unbreaking: 2 }, max: { sharpness: 5, sweeping_edge: 3, unbreaking: 3 } },
  axe: { light: { sharpness: 1 }, strong: { sharpness: 3, unbreaking: 2 }, max: { sharpness: 5, unbreaking: 3 } },
  spear: { light: { sharpness: 1 }, strong: { sharpness: 3, lunge: 1, unbreaking: 2 }, max: { sharpness: 5, lunge: 3, unbreaking: 3 } },
  mace: { light: { density: 1 }, strong: { density: 3, wind_burst: 1, unbreaking: 2 }, max: { density: 5, wind_burst: 3, unbreaking: 3 } },
  breach: { light: { breach: 1 }, strong: { breach: 2, unbreaking: 2 }, max: { breach: 4, unbreaking: 3 } },
  bow: { light: { power: 1 }, strong: { power: 3, unbreaking: 2 }, max: { power: 5, unbreaking: 3 } },
  crossbow: { light: { quick_charge: 1 }, strong: { quick_charge: 2, unbreaking: 2 }, max: { quick_charge: 3, unbreaking: 3 } },
  shield: { light: {}, strong: { unbreaking: 2 }, max: { unbreaking: 3 } },
};
/** Of enchantments that shut each other out, the ones a fighter takes; the rest of each group is left off. */
const PREFERRED: readonly EnchantId[] = ['protection', 'sharpness', 'density', 'depth_strider', 'infinity', 'piercing', 'fortune'];
/** Everything an item can carry, each as high as it goes: no curses, no Thorns and no Knockback. */
export function fullEnchants(item: string, first?: EnchantId): Enchants {
  const def = getItem(item), out: Enchants = {};
  if (!def) return out;
  const fits = ENCHANTMENTS.filter((e) => !e.curse && e.id !== 'thorns' && e.id !== 'knockback' && e.on(def)).map((e) => e.id);
  const chosen = PREFERRED.filter((e) => fits.includes(e) && (!first || compatible(first, e)));
  if (first) chosen.push(first);
  for (const e of fits) if (chosen.every((c) => c === e || compatible(c, e))) out[e] = enchantment(e).max;
  return out;
}
function enchant(st: ItemStack, on: keyof typeof ENCHANTED, ench: Enchanting): ItemStack {
  const e = ench === 'none' ? {} : ench === 'full' ? fullEnchants(st.item, on === 'breach' ? 'breach' : undefined) : ENCHANTED[on][ench];
  return Object.keys(e).length ? { ...st, ench: { ...e } } : st;
}
export const HEAL_POTION = potionItem('strong_healing', 'splash');
/** What a fighter throws at its own feet, and how many of each a setup gives. */
export const BUFF_POTIONS = { strengths: potionItem('strong_strength', 'splash'), speeds: potionItem('long_swiftness', 'splash'), fires: potionItem('long_fire_resistance', 'splash') } as const;
const BUFFS = ['strengths', 'speeds', 'fires'] as const;

/** The stacks a setup gives, by piece. (Potions do not stack: `kitExtras` has those after the first.) */
export function kitPieces(s: MatchSetup): Partial<Record<Piece, ItemStack>> {
  const one = (item: string, count = 1): ItemStack => ({ item: `blockbound:${item}`, count });
  const out: Partial<Record<Piece, ItemStack>> = {};
  if (s.sword !== 'none') { const st = enchant(one(`${s.sword}_sword`), 'sword', s.ench); out.sword = s.knock ? { ...st, ench: { ...st.ench, knockback: s.knock } } : st; }
  if (s.axe !== 'none') out.axe = enchant(one(`${s.axe}_axe`), 'axe', s.ench);
  if (s.spear !== 'none') out.spear = enchant(one(`${s.spear}_spear`), 'spear', s.ench);
  if (s.mace !== 'none' && s.mace !== 'breach') out.mace = enchant(one('mace'), 'mace', s.ench);
  // (Without enchantments the two would be the same thing.)
  if (s.mace === 'breach' || (s.mace === 'both' && s.ench !== 'none')) out.breach = enchant(one('mace'), 'breach', s.ench);
  if (s.winds > 0) out.winds = one('wind_charge', s.winds);
  if (s.pearls > 0) out.pearls = one('ender_pearl', Math.min(PEARLS, s.pearls));
  if (s.totems > 0) out.totems = one('totem_of_undying');
  if (s.shield) out.shield = enchant(one('shield'), 'shield', s.ench);
  if (s.food === 'steak') out.food = one('cooked_beef', 64);
  if (s.food === 'gaps') out.food = one('golden_apple', s.gaps);
  if (s.webs > 0) out.webs = one('cobweb', s.webs);
  if (s.water) out.water = one('water_bucket');
  if (s.lava) out.lava = one('lava_bucket');
  if (s.bow) out.bow = enchant(one('bow'), 'bow', s.ench);
  if (s.crossbow) out.crossbow = enchant(one('crossbow'), 'crossbow', s.ench);
  if (s.bow || s.crossbow) out.arrows = one('arrow', s.arrows);
  if (s.snowballs > 0) out.snowballs = one('snowball', s.snowballs);
  if (s.flint) out.flint = s.ench === 'full' ? { ...one('flint_and_steel'), ench: fullEnchants('blockbound:flint_and_steel') } : one('flint_and_steel');
  const bottle = (item: string): ItemStack => ({ item, count: 1 });
  if (s.heals > 0) out.heals = bottle(HEAL_POTION);
  const drinks = s.drinks, splashes = s.splashes;
  if (drinks === 'speed' || drinks === 'both' || drinks === 'all') out.speed = bottle(potionItem('strong_swiftness'));
  if (drinks === 'strength' || drinks === 'both' || drinks === 'all') out.strength = bottle(potionItem('strong_strength'));
  if (drinks === 'all') out.fireproof = bottle(potionItem('fire_resistance'));
  for (const k of ['poison', 'slowness', 'weakness'] as const) if (splashes === k || splashes === 'all') out[k] = bottle(potionItem(k, 'splash'));
  for (const k of BUFFS) if (s[k] > 0) out[k] = bottle(BUFF_POTIONS[k]);
  return out;
}
const PEARLS = 16;
/** What a kit has more of than fits one slot: it fills what is free, the hotbar first. */
export function kitExtras(s: MatchSetup): ItemStack[] {
  const more: [item: string, left: number, each?: number][] = [[HEAL_POTION, s.heals - 1], ...BUFFS.map((k): [string, number] => [BUFF_POTIONS[k], s[k] - 1]), ['blockbound:ender_pearl', Math.ceil(s.pearls / PEARLS) - 1, PEARLS], ['blockbound:totem_of_undying', s.totems - 1]], out: ItemStack[] = [];
  // In turn, so that whatever finds no room any more is not all of one kind.
  for (let round = 0; more.some(([, n]) => n > round); round++) for (const [item, n, each] of more) if (n > round) out.push({ item, count: each ?? 1 });
  return out;
}

export function kitArmor(s: MatchSetup): (ItemStack | null)[] {
  if (s.armor === 'turtle') return [enchant({ item: 'blockbound:turtle_helmet', count: 1 }, 'armor', s.ench), null, null, null];
  return ARMOR_SLOTS.map((slot) => {
    const item = `blockbound:${s.armor}_${{ head: 'helmet', chest: 'chestplate', legs: 'leggings', feet: 'boots' }[slot as string] ?? slot}`;
    return s.armor !== 'none' && getItem(item) ? enchant({ item, count: 1 }, slot === 'feet' ? 'boots' : 'armor', s.ench) : null;
  });
}

/**
 * Where the pieces go: as laid out, except that something to throw or drink
 * still in its default place above the hotbar, or a spear or mace, comes down into a free slot of it.
 */
export function placed(pieces: Partial<Record<Piece, ItemStack>>, layout: KitLayout): KitLayout {
  const out = { ...layout };
  // A totem is for the offhand, unless a shield has it.
  if (pieces.totems && out.totems === DEFAULT_LAYOUT.totems && !PIECES.some((q) => pieces[q] && out[q] === OFFHAND_SLOT)) out.totems = OFFHAND_SLOT;
  for (const p of COMES_DOWN) {
    if (!pieces[p] || out[p] !== DEFAULT_LAYOUT[p]) continue;
    const taken = new Set(PIECES.filter((q) => pieces[q]).map((q) => out[q]));
    // The farthest free slot: the near ones are where hands expect other things, a spear next to the other weapons.
    const free = [...Array(HOTBAR_SIZE).keys()].filter((i) => !taken.has(i)), i = p === 'spear' || p === 'mace' || p === 'breach' ? free[0] : free[free.length - 1];
    if (i !== undefined) out[p] = i;
  }
  return out;
}
const COMES_DOWN: readonly Piece[] = ['spear', 'mace', 'breach', 'totems', 'winds', 'pearls', 'snowballs', 'heals', 'strengths', 'speeds', 'fires', 'speed', 'strength', 'poison', 'slowness', 'weakness', 'fireproof'];

/** The whole kit slot by slot, the offhand at its own number; `extra` says which are more of the same rather than pieces. */
export function laidOut(s: MatchSetup, wanted: KitLayout): { slots: (ItemStack | null)[]; extra: Set<number>; at: KitLayout } {
  const pieces = kitPieces(s), at = placed(pieces, wanted), slots: (ItemStack | null)[] = Array(OFFHAND_SLOT + 1).fill(null), extra = new Set<number>();
  for (const p of PIECES) { const st = pieces[p]; if (st) slots[at[p]] = { ...st }; }
  for (const st of kitExtras(s)) {
    const i = slots.findIndex((x, k) => !x && k < INVENTORY_SIZE);
    if (i < 0) break;
    slots[i] = st;
    extra.add(i);
  }
  return { slots, extra, at };
}

/** Empty an inventory and put a fresh kit in it. */
export function giveKit(inv: Inventory, s: MatchSetup, wanted: KitLayout): void {
  inv.slots.fill(null);
  inv.offhand = inv.cursor = null;
  inv.overflow.length = 0;
  const pieces = kitPieces(s), { slots, at: layout } = laidOut(s, wanted);
  slots.forEach((st, i) => { if (st) inv.put(i, st); });
  inv.armor = kitArmor(s);
  // Start with a weapon in hand, if there is one within reach.
  const first = (['sword', 'axe', 'spear', 'mace', 'breach'] as const).find((p) => pieces[p] && layout[p] < HOTBAR_SIZE);
  inv.selected = first ? layout[first] : 0;
}
