/**
 * What is found in the structures of Stage 10 and is no block: keys, sherds,
 * shards, maps, charges. No imports, as tiles.ts asks for the names of their
 * pictures. What they do: server/structures.
 */
export interface FoundItem { id: string; name: string; stack?: number; damage?: number; rarity?: 'uncommon' | 'rare' | 'epic'; use?: 'throw' | 'drink' | 'map'; fireproof?: boolean }
export const SHERDS = ['angler', 'archer', 'arms_up', 'blade', 'brewer', 'burn', 'danger', 'explorer', 'flow', 'friend', 'guster', 'heart', 'heartbreak', 'howl', 'miner', 'mourner', 'plenty', 'prize', 'scrape', 'sheaf', 'shelter', 'skull', 'snort'] as const;
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export const FOUND_ITEMS: readonly FoundItem[] = [
  { id: 'prismarine_shard', name: 'Prismarine Shard' }, { id: 'prismarine_crystals', name: 'Prismarine Crystals' }, { id: 'nautilus_shell', name: 'Nautilus Shell' }, { id: 'heart_of_the_sea', name: 'Heart of the Sea', rarity: 'uncommon' },
  { id: 'echo_shard', name: 'Echo Shard', rarity: 'uncommon' }, { id: 'disc_fragment_5', name: 'Disc Fragment', rarity: 'uncommon' }, { id: 'recovery_compass', name: 'Recovery Compass', rarity: 'uncommon' },
  { id: 'totem_of_undying', name: 'Totem of Undying', stack: 1, rarity: 'uncommon' }, { id: 'ender_eye', name: 'Eye of Ender' },
  { id: 'trial_key', name: 'Trial Key' }, { id: 'ominous_trial_key', name: 'Ominous Trial Key' }, { id: 'ominous_bottle', name: 'Ominous Bottle', rarity: 'uncommon', use: 'drink' },
  { id: 'breeze_rod', name: 'Breeze Rod' }, { id: 'wind_charge', name: 'Wind Charge', use: 'throw' }, { id: 'mace', name: 'Mace', stack: 1, damage: 500, rarity: 'epic' }, { id: 'trident', name: 'Trident', stack: 1, damage: 250, rarity: 'rare' },
  { id: 'map', name: 'Empty Map', use: 'map' }, { id: 'filled_map', name: 'Map' },
  ...SHERDS.map((s): FoundItem => ({ id: `${s}_pottery_sherd`, name: `${title(s)} Pottery Sherd`, rarity: 'uncommon' })),
];
export const NEW_TRIMS = ['sentry', 'dune', 'coast', 'wild', 'ward', 'eye', 'vex', 'tide', 'wayfinder', 'shaper', 'silence', 'raiser', 'host', 'flow', 'bolt', 'spire'] as const;
export const NEW_DISCS = ['13', 'cat', 'otherside', 'relic', '5', 'precipice', 'creator', 'creator_music_box', 'bounce', 'flurry'] as const;
export const NEW_PATTERNS = ['flow', 'guster'] as const;
export const STRUCTURE_ITEM_TILES: readonly string[] = [
  ...FOUND_ITEMS.map((i) => i.id), ...NEW_TRIMS.map((t) => `${t}_armor_trim_smithing_template`), ...NEW_DISCS.map((d) => `music_disc_${d}`), ...NEW_PATTERNS.map((p) => `${p}_banner_pattern`), 'treasure_map', 'explorer_map', 'trident_held',
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `gust_${i}`), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `sonic_boom_${i}`), ...[0, 1, 2, 3].map((i) => `shriek_${i}`), 'vibration',
];
