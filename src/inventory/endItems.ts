/**
 * What the End gives that is no block. No imports, as tiles.ts asks for the
 * names of their pictures.
 */
export interface EndItem { id: string; name: string; stack?: number; damage?: number; rarity?: 'uncommon' | 'rare' | 'epic'; foil?: true }
export const END_ITEMS: readonly EndItem[] = [
  { id: 'popped_chorus_fruit', name: 'Popped Chorus Fruit' }, { id: 'shulker_shell', name: 'Shulker Shell' }, { id: 'end_crystal', name: 'End Crystal', foil: true },
  { id: 'elytra', name: 'Elytra', stack: 1, damage: 432, rarity: 'epic' }, { id: 'firework_rocket', name: 'Firework Rocket' }, { id: 'firework_star', name: 'Firework Star' },
];
export const END_ITEM_TILES: readonly string[] = [...END_ITEMS.map((i) => i.id), 'chorus_fruit', 'elytra_broken', 'firework_star_mark', 'crossbow_rocket'];

/** What bursts out of a rocket (vanilla FireworkExplosion). */
export const BURSTS = ['small_ball', 'large_ball', 'star', 'creeper', 'burst'] as const;
export type Burst = (typeof BURSTS)[number];
export interface FireworkStar { shape: Burst; colours: number[]; fades?: number[]; trail?: true; twinkle?: true }
export interface Rocket { flight: number; stars?: FireworkStar[] }

/** The colours dyes give a firework (vanilla DyeColor.getFireworkColor). */
export const FIREWORK_INK: Record<string, number> = {
  white: 15790320, orange: 15435844, magenta: 12801229, light_blue: 6719955, yellow: 14602026, lime: 4312372, pink: 14188952, gray: 4408131,
  light_gray: 11250603, cyan: 2651799, purple: 8073150, blue: 2437522, brown: 5320730, green: 3887386, red: 11743532, black: 1973019,
};

const inks = (v: unknown, most = 8): number[] => (Array.isArray(v) ? v.filter((c): c is number => Number.isInteger(c) && c >= 0 && c <= 0xffffff).slice(0, most) : []);
export function cleanStar(v: unknown): FireworkStar | undefined {
  const s = v as Partial<FireworkStar> | null;
  if (!s || typeof s !== 'object' || !BURSTS.includes(s.shape as Burst)) return undefined;
  const colours = inks(s.colours), fades = inks(s.fades);
  if (!colours.length) return undefined;
  return { shape: s.shape as Burst, colours, ...(fades.length ? { fades } : {}), ...(s.trail ? { trail: true as const } : {}), ...(s.twinkle ? { twinkle: true as const } : {}) };
}
export function cleanRocket(v: unknown): Rocket | undefined {
  const r = v as Partial<Rocket> | null;
  if (!r || typeof r !== 'object' || !Number.isInteger(r.flight)) return undefined;
  const stars = (Array.isArray(r.stars) ? r.stars.slice(0, 7).map(cleanStar) : []).filter((s): s is FireworkStar => !!s);
  return { flight: Math.max(1, Math.min(3, r.flight!)), ...(stars.length ? { stars } : {}) };
}
