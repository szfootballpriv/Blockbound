import { CAMPFIRE_STATE, FACING_OF, IS_SHELF, JUKEBOX, LODESTONE, PUMPKIN, SIGN_STATE, STRIPPED, getBlock } from './blocks';
import { getItem } from '../inventory/items';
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

const SIDE = ['east', 'west', null, null, 'south', 'north'] as const;
/** Does the block itself answer to being used (a sign to be read, a shelf, a jukebox, food over a fire)? Not while sneaking with something in hand. */
export function blockAnswers(id: number, held: string | null, face: number): boolean {
  const sign = SIGN_STATE[id];
  // A hanging sign goes under another one.
  if (sign) return !(sign.hanging && face === 3 && held?.endsWith('_hanging_sign'));
  if (IS_SHELF[id]) return getBlock(id).facing === SIDE[face];
  if (CAMPFIRE_STATE[id]) return held !== null && cooksOver(held) !== null;
  if (id === JUKEBOX) return true;
  return false;
}
/** Does the item in hand do something to this block (an axe to a log, shears to a pumpkin)? Sneaking or not. */
export function itemWorks(id: number, held: string | null): boolean {
  if (!held) return false;
  const kind = getItem(held)?.tool?.kind;
  if (kind === 'axe') return STRIPPED.has(id);
  if (kind === 'shovel') return !!CAMPFIRE_STATE[id]?.lit;
  if (kind === 'shears') return id === PUMPKIN;
  if (held === 'blockbound:compass') return id === LODESTONE;
  if (held === 'blockbound:water_bucket') return !!CAMPFIRE_STATE[id]?.lit;
  return false;
}
/** The variant of a turning block that faces a way. */
export const facingBlock = (id: number, facing: string): number => FACING_OF[id]?.[facing] ?? id;
