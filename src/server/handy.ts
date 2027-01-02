import { HORNS } from '../inventory/handItems';
import type { ItemStack } from '../inventory/Inventory';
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
