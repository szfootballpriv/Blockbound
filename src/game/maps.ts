import type { ItemStack } from '../inventory/Inventory';

/** Maps: what the server keeps of one, and what is seen of it (vanilla MapItemSavedData). */
export const MAP_SIZE = 128;
export const MAX_SCALE = 4;

/** What a stack knows of its map. `turn`: what is still to be done with it: a bigger one of the same place, or one that stays as it is. */
export interface MapRef { id: number; kind?: MapKind; turn?: 'grow' | 'lock' }

/** Maps that lead somewhere: what they are called, what is marked on them, and what is looked for (as /locate has it). */
export const MAP_KINDS = {
  treasure: { name: 'Buried Treasure Map', mark: 'cross', to: 'buried_treasure', scale: 1 },
  monument: { name: 'Ocean Explorer Map', mark: 'monument', to: 'ocean_monument', scale: 2 },
  mansion: { name: 'Woodland Explorer Map', mark: 'mansion', to: 'mansion', scale: 2 },
  trial: { name: 'Trial Explorer Map', mark: 'trial', to: 'trial_chambers', scale: 2 },
  jungle: { name: 'Jungle Explorer Map', mark: 'temple', to: 'jungle_temple', scale: 2 },
  swamp: { name: 'Swamp Explorer Map', mark: 'hut', to: 'witch_hut', scale: 2 },
  desert_village: { name: 'Desert Village Map', mark: 'village', to: 'village:desert', scale: 2 },
  plains_village: { name: 'Plains Village Map', mark: 'village', to: 'village:plains', scale: 2 },
  savanna_village: { name: 'Savanna Village Map', mark: 'village', to: 'village:savanna', scale: 2 },
  snowy_village: { name: 'Snowy Village Map', mark: 'village', to: 'village:snowy', scale: 2 },
  taiga_village: { name: 'Taiga Village Map', mark: 'village', to: 'village:taiga', scale: 2 },
  // Found in abandoned camps.
  bamboo_camp: { name: 'Bamboo Jungle Camp Map', mark: 'camp', to: 'abandoned_camp:bamboo_jungle', scale: 2 },
  birch_camp: { name: 'Birch Forest Camp Map', mark: 'camp', to: 'abandoned_camp:birch_forest', scale: 2 },
  cherry_camp: { name: 'Cherry Grove Camp Map', mark: 'camp', to: 'abandoned_camp:cherry_grove', scale: 2 },
  dappled_camp: { name: 'Dappled Forest Camp Map', mark: 'camp', to: 'abandoned_camp:dappled_forest', scale: 2 },
  flower_camp: { name: 'Flower Forest Camp Map', mark: 'camp', to: 'abandoned_camp:flower_forest', scale: 2 },
  pale_camp: { name: 'Pale Garden Camp Map', mark: 'camp', to: 'abandoned_camp:pale_garden', scale: 2 },
  swamp_camp: { name: 'Swamp Camp Map', mark: 'camp', to: 'abandoned_camp:swamp', scale: 2 },
  windswept_camp: { name: 'Windswept Forest Camp Map', mark: 'camp', to: 'abandoned_camp:windswept_forest', scale: 2 },
  city: { name: 'Ancient City Map', mark: 'city', to: 'ancient_city', scale: 2 },
  mineshaft: { name: 'Mineshaft Map', mark: 'shaft', to: 'mineshaft', scale: 2 },
  pyramid: { name: 'Desert Pyramid Map', mark: 'pyramid', to: 'desert_pyramid', scale: 2 },
  warm_ruins: { name: 'Warm Ocean Ruins Map', mark: 'ruins', to: 'ocean_ruin:warm', scale: 2 },
} as const;
export type MapKind = keyof typeof MAP_KINDS;
export type MarkKind = (typeof MAP_KINDS)[MapKind]['mark'] | 'banner' | 'frame' | 'you' | 'other' | 'far' | 'farther';

/** Something on a map: where (from -128 to 127 across it), and which way it looks, in sixteenths of a turn to the right from north. */
export interface MapMark { k: MarkKind; x: number; z: number; r: number; /** A banner's colour (0xrrggbb) and name. */ c?: number; n?: string }

/** Part of a map's picture, packed. */
export interface MapPatch { x: number; z: number; w: number; h: number; px: string }
export interface MapView { id: number; scale: number; locked: boolean; marks: MapMark[]; patch?: MapPatch }

/** The middle of the map a place is on: maps of one size lie side by side (vanilla MapItemSavedData.createFresh). */
export function mapCentre(v: number, scale: number): number {
  const size = MAP_SIZE << scale;
  return Math.floor((v + 64) / size) * size + size / 2 - 64;
}

/** Runs of the same colour, as text. */
export function packPixels(px: Uint8Array): string {
  const out: number[] = [];
  for (let i = 0; i < px.length;) {
    let n = 1;
    while (n < 64 && px[i + n] === px[i]) n++;
    // (No colour goes beyond 247: what is above says how often the next comes.)
    if (n > 2 || px[i] > 191) { out.push(191 + n, px[i]); i += n; } else { out.push(px[i]); i++; }
  }
  let s = '';
  for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
  return btoa(s);
}
export function unpackPixels(text: string, size: number): Uint8Array | null {
  const px = new Uint8Array(size);
  let s: string;
  try { s = atob(text); } catch { return null; }
  let at = 0;
  for (let i = 0; i < s.length && at < size; i++) {
    const c = s.charCodeAt(i);
    if (c <= 191) px[at++] = c;
    else { const n = c - 191, v = s.charCodeAt(++i) | 0; px.fill(v, at, Math.min(size, at + n)); at += n; }
  }
  return at === size ? px : null;
}

export const isMap = (s: ItemStack | null | undefined): s is ItemStack & { map: MapRef } => !!s?.map;
export function cleanMap(v: unknown): MapRef | undefined {
  const m = v as MapRef | undefined;
  if (!m || !Number.isInteger(m.id) || m.id < 0 || m.id > 0x7fffffff) return undefined;
  return { id: m.id, ...(typeof m.kind === 'string' && Object.hasOwn(MAP_KINDS, m.kind) ? { kind: m.kind } : {}), ...(m.turn === 'grow' || m.turn === 'lock' ? { turn: m.turn } : {}) };
}
