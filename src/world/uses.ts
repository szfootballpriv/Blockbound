import { BANNER_STATE, CAULDRON, CAULDRON_LEVEL, IS_CAULDRON, stOf, ROOTED_DIRT, BEDROCK, CAMPFIRE_STATE, DRAGON_EGG, OBSIDIAN, COARSE_DIRT, COPPER_BEFORE, DIRT, DOOR_STATE, FACING_OF, GRASSES, PODZOL, POTTED, ST_STATE, UNWAXED, WAXED, IS_SHELF, JUKEBOX, LODESTONE, PUMPKIN, RS_STATE, SHAPE_STATE, SIGN_STATE, STRIPPED, doorBlock, getBlock, rsBlock, shapeBlock } from './blocks';
import { wireShape, type SignalReader } from './signals';
import type { ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { potionItem } from '../inventory/potions';
import { POTTED_LATER } from './restBlocks';
import { findSmeltingRecipe } from '../inventory/recipes';

/**
 * What using a block does besides opening a menu or building on it: asked by
 * the client before it sends the click or shows a block it would place, and
 * by the server when the click arrives.
 */

/** Food that cooks over a campfire (vanilla campfire recipes: those of a smoker). */
export function cooksOver(item: string): string | null {
  const r = findSmeltingRecipe(item);
  return r && getItem(r.result)?.food ? r.result : null;
}

/** What an axe changes: logs, waxed copper and copper gone green (vanilla AxeItem). */
export const axeWorks = (id: number): boolean => STRIPPED.has(id) || UNWAXED.has(id) || COPPER_BEFORE.has(id);
/** What a shovel treads into a path (vanilla ShovelItem.FLATTENABLES). */
const PATHS: ReadonlySet<number> = new Set([...GRASSES, DIRT, PODZOL, COARSE_DIRT]);
export const flattens = (id: number): boolean => PATHS.has(id);
/** What grows in a flower pot, by the item in hand. */
export const pots = (item: string | null): string | null => { const n = item?.slice(11) ?? ''; return (POTTED as readonly string[]).includes(n) || Object.hasOwn(POTTED_LATER, n) ? n : null; };
/** What stands in a chiseled bookshelf (vanilla #bookshelf_books). */
export const shelves = (item: string): boolean => /^blockbound:((enchanted|knowledge|written|writable)_)?book$/.test(item);
/** The place of a chiseled bookshelf that was hit, 0 to 5 from the upper left: `across` and `height` are parts of its front. */
export const bookPlace = (across: number, height: number): number => (across < 0.375 ? 0 : across < 0.6875 ? 1 : 2) + (height >= 0.5 ? 0 : 3);
/** A candle as an item, and its colour ('' for one that was never dyed); null for anything else. */
export const candleOf = (item: string | null | undefined): string | null => { const m = /^blockbound:(?:(\w+)_)?candle$/.exec(item ?? ''); return m ? m[1] ?? '' : null; };
/** Does a bell ring when it is hit on this face (vanilla BellBlock.isProperHit)? */
export function bellRings(id: number, face: number): boolean {
  const st = ST_STATE[id];
  if (st?.kind !== 'bell' || face === 2 || face === 3) return false;
  const along = face < 2 === (st.facing === 'east' || st.facing === 'west');
  return st.on === 'ceiling' || (st.on === 'floor' ? along : !along);
}

const SIDE = ['east', 'west', null, null, 'south', 'north'] as const;
/** Does the block itself answer to being used (a sign to be read, a shelf, a jukebox, food over a fire)? Not while sneaking with something in hand. */
export function blockAnswers(id: number, held: string | null, face: number): boolean {
  const sign = SIGN_STATE[id];
  // A hanging sign goes under another one.
  if (sign) return !(sign.hanging && face === 3 && held?.endsWith('_hanging_sign'));
  if (IS_SHELF[id]) return getBlock(id).facing === SIDE[face];
  if (CAMPFIRE_STATE[id]) return held !== null && cooksOver(held) !== null;
  if (id === JUKEBOX || id === DRAGON_EGG) return true;
  const st = ST_STATE[id];
  switch (st?.kind) {
    case 'pot': return st.plant !== '' || pots(held) !== null;
    case 'candle': return st.lit && held === null;
    case 'decorated_pot': return true;
    case 'vault': return st.mode === 'active' && /trial_key$/.test(held ?? '');
    case 'bell': return bellRings(id, face);
    case 'cake': return true;
    // (Fire lights its candle.)
    case 'candle_cake': return st.lit || (held !== 'blockbound:flint_and_steel' && held !== 'blockbound:fire_charge');
    case 'books': return st.facing === SIDE[face];
    case 'lectern': return true;
    case 'statue': return held?.endsWith('_axe') ? st.age === 0 && !st.waxed : held !== 'blockbound:honeycomb';
  }
  return false;
}
/** Does a cauldron do something with what is in hand: fill, empty or wash it (vanilla CauldronInteraction)? */
export function cauldronTakes(id: number, st: ItemStack | null): boolean {
  if (!IS_CAULDRON[id] && id !== CAULDRON || !st) return false;
  const item = st.item.slice(11), water = CAULDRON_LEVEL[id], full = stOf(id, 'full_cauldron');
  if (/^(water|lava|powder_snow)_bucket$/.test(item)) return true;
  if (item === 'bucket') return water === 3 || full?.level === 3;
  if (item === 'glass_bottle') return water > 0;
  if (st.item === potionItem('water')) return water >= 0 && water < 3;
  return water > 0 && (/_shulker_box$/.test(item) || st.dye !== undefined || (/_banner$/.test(item) && !!st.patterns?.length));
}
/** Does the item in hand do something to this block (an axe to a log, shears to a pumpkin)? Sneaking or not. */
export function itemWorks(id: number, held: string | null): boolean {
  if (!held) return false;
  const kind = getItem(held)?.tool?.kind;
  if (kind === 'axe') return axeWorks(id);
  if (kind === 'shovel') return !!CAMPFIRE_STATE[id]?.lit || PATHS.has(id);
  if (kind === 'shears') return id === PUMPKIN;
  if (held === 'blockbound:compass') return id === LODESTONE;
  if (held === 'blockbound:filled_map') return !!BANNER_STATE[id];
  if (held === 'blockbound:honeycomb') return WAXED.has(id);
  const st = ST_STATE[id];
  if (held === 'blockbound:brush') return st?.kind === 'suspicious';
  if (held === 'blockbound:ender_eye') return st?.kind === 'frame' && !st.eye;
  if (held === 'blockbound:end_crystal') return id === OBSIDIAN || id === BEDROCK;
  if (held === potionItem('water')) return id === DIRT || id === COARSE_DIRT || id === ROOTED_DIRT;
  if (held === 'blockbound:water_bucket') return !!CAMPFIRE_STATE[id]?.lit;
  return false;
}
/** The variant of a turning block that faces a way. */
export const facingBlock = (id: number, facing: string): number => FACING_OF[id]?.[facing] ?? id;

/** What a click with a hand turns a block into: a door or lever over, a repeater slower. The cells that change and what one hears; null: a hand does nothing to it. */
export interface Turned { cells: [x: number, y: number, z: number, id: number][]; fx?: 'doorOpen' | 'doorClose' | 'clickOn' | 'clickOff'; name: string }
export function turnedByHand(w: SignalReader, x: number, y: number, z: number): Turned | null {
  const id = w.getBlock(x, y, z), door = DOOR_STATE[id], shape = SHAPE_STATE[id], s = RS_STATE[id], name = getBlock(id).name;
  const one = (next: number, on?: boolean): Turned => ({ cells: [[x, y, z, next]], name, ...(on === undefined ? {} : { fx: on ? 'clickOn' : 'clickOff' }) });
  if (door) {
    if (door.kind === 'iron') return null;
    const ly = door.half === 'lower' ? y : y - 1, lower = DOOR_STATE[w.getBlock(x, ly, z)], upper = DOOR_STATE[w.getBlock(x, ly + 1, z)];
    if (!lower || !upper) return null;
    const open = !lower.open;
    return { cells: [[x, ly, z, doorBlock({ ...lower, open })], [x, ly + 1, z, doorBlock({ ...upper, open })]], fx: open ? 'doorOpen' : 'doorClose', name };
  }
  if (shape?.kind === 'gate' || shape?.kind === 'trapdoor') return shape.base === 'iron' ? null : { cells: [[x, y, z, shapeBlock({ ...shape, open: !shape.open })]], fx: shape.open ? 'doorClose' : 'doorOpen', name };
  if (shape?.kind === 'button') return shape.pressed ? { cells: [], name } : one(shapeBlock({ ...shape, pressed: true }), true);
  switch (s?.kind) {
    case 'lever': return one(rsBlock({ ...s, powered: !s.powered }), !s.powered);
    case 'repeater': return one(rsBlock({ ...s, delay: s.delay % 4 + 1 }));
    case 'comparator': return one(rsBlock({ ...s, subtract: !s.subtract }));
    case 'note': return one(rsBlock({ ...s, note: (s.note + 1) % 25 }));
    // (How much light it makes of it now is for the server to say.)
    case 'daylight': return { cells: [], name };
    // Joined to nothing it can be a cross or a dot, whichever one likes.
    case 'wire': return wireShape(w, x, y, z, true) === 0 ? one(rsBlock({ ...s, dot: !s.dot })) : null;
  }
  return null;
}
