import { CAMPFIRE_STATE, DOOR_STATE, FACING_OF, IS_SHELF, JUKEBOX, LODESTONE, PUMPKIN, RS_STATE, SHAPE_STATE, SIGN_STATE, STRIPPED, doorBlock, getBlock, rsBlock, shapeBlock } from './blocks';
import { wireShape, type SignalReader } from './signals';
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
