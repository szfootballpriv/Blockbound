import { HORNS } from '../inventory/handItems';
import { blockLook, blocksCalled, propertiesOf } from '../world/props';
import { OFFHAND_SLOT, type ItemStack } from '../inventory/Inventory';
import { MAX_PAGES, WRITABLE, cleanTitle, pagesOf, rewrite, sign } from '../inventory/books';
import { plain } from '../commands/rich';
import { getItem } from '../inventory/items';
import { takeOut } from '../inventory/bundles';
import type { SoundName } from '../audio/names';
import { STIR } from './sculk';
import type { GameServer, ServerPlayer } from './GameServer';

/** What one holds in the hand and uses there: bundles, a spyglass, a horn, books, and sticks with something on them. */

/** Those that go on for as long as the button is held. */
export const HELD_USES: ReadonlySet<string> = new Set(['pouch', 'scope', 'toot']);
/** So long something is thrown out of a bundle before it has to be taken up again; the second thing follows after half a second. */
const POUR = 200, POUR_WAIT = 10;
/** And so long one can look through a spyglass (vanilla SpyglassItem.USE_DURATION). */
const GAZE = 1200;
/** A horn sounds for seven seconds, and none can be blown again sooner; it carries 256 blocks (vanilla Instruments). */
const TOOT = 140, TOOT_LOUD = 16;

const near = (s: GameServer, p: ServerPlayer, name: SoundName, volume = 1, pitch = 1): void => s.sound(name, p.x, p.y + 1, p.z, volume, pitch);

/** A stack out of the bundle falls before one's feet (vanilla BundleItem.dropContent). */
function pour(s: GameServer, p: ServerPlayer, b: ItemStack): void {
  const out = takeOut(b);
  if (!out) return;
  s.throwItem(p, out);
  s.markInv(p);
  near(s, p, 'item.bundle.drop_contents', 0.8, 0.8 + Math.random() * 0.4);
}

/** The order the values of a property come in (vanilla's own lists). */
const COMPASS = ['down', 'up', 'north', 'south', 'west', 'east'];
const inOrder = (v: string[]): string[] => (v.every((x) => /^\d+$/.test(x)) ? v.sort((a, b) => Number(a) - Number(b)) : v.includes('true') || v.includes('false') ? v.sort().reverse() : v.every((x) => COMPASS.includes(x)) ? v.sort((a, b) => COMPASS.indexOf(a) - COMPASS.indexOf(b)) : v);
const after = <T>(all: readonly T[], x: T | undefined, back: boolean): T => { const i = x === undefined ? -1 : all.indexOf(x); return all[i < 0 ? (back ? all.length - 1 : 0) : (i + (back ? all.length - 1 : 1)) % all.length]; };
/**
 * A debug stick on a block (vanilla DebugStickItem): a blow chooses which of
 * its states to turn, a click turns it, both backwards when sneaking. Nothing
 * around it hears of it.
 */
export function turnState(s: GameServer, p: ServerPlayer, st: ItemStack, x: number, y: number, z: number, turn: boolean): boolean {
  if (p.gameMode !== 'creative' || p.rank < 2 || !s.inReach(p, x, y, z)) return false;
  const id = s.world.getBlock(x, y, z), { name, props } = blockLook(id), say = (text: string): boolean => { p.send({ t: 'title', part: 'actionbar', text: [{ s: text }] }); return true; };
  const values = propertiesOf(name), names = [...values.keys()].sort();
  if (!names.length) return say(`minecraft:${name} has no properties`);
  const had = st.stick?.[name], chosen = had && names.includes(had) ? had : undefined;
  if (!turn) {
    const next = after(names, chosen, p.sneaking);
    p.inventory.slots[p.inventory.selected] = { ...st, stick: { ...st.stick, [name]: next } };
    s.markInv(p);
    return say(`selected "${next}" (${props[next]})`);
  }
  const which = chosen ?? names[0], all = inOrder(values.get(which)!);
  // (States this world has no block for are passed over.)
  for (let v = after(all, props[which], p.sneaking); v !== props[which]; v = after(all, v, p.sneaking)) {
    const to = blocksCalled(name).find((b) => { const o = blockLook(b).props; return names.every((n) => o[n] === (n === which ? v : props[n])); });
    if (to === undefined) continue;
    s.world.swapBlock(x, y, z, to);
    return say(`"${which}" to ${v}`);
  }
  return say(`"${which}" to ${props[which]}`);
}

export function begin(s: GameServer, p: ServerPlayer, b: ItemStack): void {
  const use = getItem(b.item)?.use;
  if (use === 'scope') near(s, p, 'item.spyglass.use');
  else if (use === 'toot') {
    near(s, p, `item.goat_horn.sound.${HORNS.findIndex((h) => b.item === `blockbound:${h}_goat_horn`)}` as SoundName, TOOT_LOUD);
    s.uses.sculk.hear(STIR.instrument, p.x, p.y + 1.5, p.z, { player: p });
    for (const h of HORNS) s.setCooldown(p, `blockbound:${h}_goat_horn`, TOOT);
  } else pour(s, p, b);
}
/** Another tick of it; false: it is over. */
export function goOn(s: GameServer, p: ServerPlayer, b: ItemStack, ticks: number): boolean {
  const use = getItem(b.item)?.use;
  if (use === 'scope') return ticks < GAZE;
  if (use === 'toot') return ticks < TOOT;
  if (ticks > POUR_WAIT && ticks % 2 === 0) pour(s, p, b);
  return ticks < POUR;
}
export function leftOff(s: GameServer, p: ServerPlayer, item: string): void { if (getItem(item)?.use === 'scope') near(s, p, 'item.spyglass.stop_using'); }

// --- Books ------------------------------------------------------------------------------------------------

/** A signed book is read, one to write in is written in (vanilla WrittenBookItem, WritableBookItem). */
export function openBook(p: ServerPlayer, st: ItemStack, slot: number): boolean {
  const pages = pagesOf(st);
  if (st.item === WRITABLE) p.send({ t: 'editBook', slot, pages: pages.map(plain) });
  else p.send({ t: 'openBook', pages, signed: st.book?.signed });
  return true;
}
/** The book somebody writes in: in their hotbar or their other hand (vanilla ServerGamePacketListenerImpl.handleEditBook). */
function penned(s: GameServer, p: ServerPlayer, slot: number): ItemStack | null {
  const st = (slot >= 0 && slot < 9) || slot === OFFHAND_SLOT ? p.inventory.at(slot) : null;
  if (st?.item === WRITABLE && !p.stats.dead) return st;
  s.reject(p, 'bookPages', 'no book to write in');
  return null;
}
export function writePages(s: GameServer, p: ServerPlayer, slot: number, at: number, pages: readonly string[], total: number): void {
  const st = penned(s, p, slot);
  if (!st || at < 0 || total < 0 || total > MAX_PAGES) return;
  p.inventory.put(slot, rewrite(st, at, pages, total));
  s.markInv(p);
}
export function signBook(s: GameServer, p: ServerPlayer, slot: number, title: string): void {
  const st = penned(s, p, slot), name = cleanTitle(title);
  if (!st || !name) return;
  p.inventory.put(slot, sign(st, name, p.name));
  s.markInv(p);
}
