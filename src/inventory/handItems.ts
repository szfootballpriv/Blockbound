/**
 * Things to hold and to keep things in: bundles, books one writes in, a
 * spyglass, a carrot to ride a pig with, eggs of other hens. No imports, as
 * tiles.ts asks for the names of their pictures. What they do: inventory/
 * bundles.ts, server/handy.ts.
 */
export const BUNDLE_COLOURS = ['', 'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'] as const;
export const bundleName = (c: string): string => (c ? `${c}_bundle` : 'bundle');
/** The eight horns of a goat, in the order of their calls: four of any goat, four of one that screams. */
export const HORNS = ['ponder', 'sing', 'seek', 'feel', 'admire', 'call', 'yearn', 'dream'] as const;
export type HandUse = 'toot' | 'pouch' | 'scope' | 'write' | 'read' | 'learn' | 'debug' | 'lure' | 'throw';
export interface HandItem { id: string; name: string; stack?: number; damage?: number; rarity?: 'uncommon' | 'rare' | 'epic'; use?: HandUse; icon?: string; foil?: true }
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export const HAND_ITEMS: readonly HandItem[] = [
  ...BUNDLE_COLOURS.map((c): HandItem => ({ id: bundleName(c), name: title(bundleName(c)), stack: 1, use: 'pouch' })),
  { id: 'spyglass', name: 'Spyglass', stack: 1, use: 'scope' },
  { id: 'writable_book', name: 'Book and Quill', stack: 1, use: 'write' }, { id: 'written_book', name: 'Written Book', stack: 16, use: 'read', foil: true },
  { id: 'knowledge_book', name: 'Knowledge Book', stack: 1, rarity: 'epic', use: 'learn' },
  { id: 'carrot_on_a_stick', name: 'Carrot on a Stick', stack: 1, damage: 25, use: 'lure' },
  { id: 'debug_stick', name: 'Debug Stick', stack: 1, rarity: 'epic', use: 'debug', icon: 'stick', foil: true },
  { id: 'brown_egg', name: 'Brown Egg', stack: 16, use: 'throw' }, { id: 'blue_egg', name: 'Blue Egg', stack: 16, use: 'throw' },
];
export const MORE_DISCS = ['11', 'blocks', 'chirp', 'far', 'mall', 'mellohi', 'stal', 'strad', 'wait', 'ward'] as const;
export const MORE_PATTERNS = ['creeper', 'globe', 'mojang'] as const;
export const HAND_TILES: readonly string[] = [
  ...HAND_ITEMS.filter((i) => !i.icon).map((i) => i.id), ...BUNDLE_COLOURS.flatMap((c) => [`${bundleName(c)}_open_back`, `${bundleName(c)}_open_front`]),
  ...MORE_DISCS.map((d) => `music_disc_${d}`), ...MORE_PATTERNS.map((p) => `${p}_banner_pattern`), 'spyglass_held',
];
