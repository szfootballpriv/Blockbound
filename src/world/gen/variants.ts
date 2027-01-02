import * as B from '../blocks';
import { BIOMES, DEEP_OCEAN, DESERT, PLAINS, SNOWY_PLAINS, THE_VOID, WINDSWEPT_HILLS, biomeById } from '../biomes';
import { FLAT, MAX_Y, MIN_Y } from '../constants';

/**
 * Worlds other than the usual one (vanilla WorldPresets). One number says what
 * a world is made by, so that everything that makes chunks is told the same:
 * the version of the generator, plus a hundred times its kind, plus a thousand
 * times which one of that kind (a preset of superflat, a single biome), plus a
 * million if it has no structures.
 */
export const WORLD_KINDS = ['default', 'flat', 'large', 'amplified', 'single', 'debug'] as const;
export type WorldKind = (typeof WORLD_KINDS)[number];
export interface Variant { version: number; kind: WorldKind; which: number; bare: boolean }

const WHICH = 1000, BARE = 1_000_000;
export const variantOf = (g: number | undefined): Variant => { const n = g ?? 1; return { version: n % FLAT, kind: WORLD_KINDS[Math.floor(n / FLAT) % 10] ?? 'default', which: Math.floor(n / WHICH) % 1000, bare: n >= BARE }; };
export const landNumber = (version: number, kind: WorldKind, which = 0, bare = false): number => version + WORLD_KINDS.indexOf(kind) * FLAT + which * WHICH + (bare ? BARE : 0);

/** How the land of an Overworld with Java's own differs (java/land.ts). */
export const landKind = (v: Variant): { large?: boolean; amplified?: boolean; biome?: number } => (v.kind === 'large' ? { large: true } : v.kind === 'amplified' ? { amplified: true } : v.kind === 'single' ? { biome: v.which } : {});

export interface FlatPlan {
  name: string;
  /** From the lowest up: what, and how many layers. */
  layers: [block: number, height: number][];
  biome: number;
  /** Ores, trees, plants and snow of the biome; lava and water lakes. */
  features: boolean; lakes: boolean;
  /** The kinds of structures there are (structures/kinds.ts), and ruined portals. */
  structures: readonly string[]; portals?: boolean;
  icon: string;
}
const p = (name: string, icon: string, biome: number, layers: FlatPlan['layers'], structures: string[] = [], more: Partial<FlatPlan> = {}): FlatPlan => ({ name, icon, biome, layers, structures, features: false, lakes: false, ...more });
const VILLAGES = ['village'], OLD = ['stronghold'], MINES = ['mineshaft'];
/** vanilla FlatLevelGeneratorPresets, with their layers as they are there. Number 0 is the first one without its villages; the first of these is number 1. */
export const FLAT_PRESETS: readonly FlatPlan[] = [
  p('Classic Flat', 'grass_block', PLAINS, [[B.BEDROCK, 1], [B.DIRT, 2], [B.GRASS_BLOCK, 1]], VILLAGES),
  p("Tunnelers' Dream", 'stone', WINDSWEPT_HILLS, [[B.BEDROCK, 1], [B.STONE, 230], [B.DIRT, 5], [B.GRASS_BLOCK, 1]], [...MINES, ...OLD], { features: true }),
  p('Water World', 'water_bucket', DEEP_OCEAN, [[B.BEDROCK, 1], [B.DEEPSLATE, 64], [B.STONE, 5], [B.DIRT, 5], [B.GRAVEL, 5], [B.WATER, 90]], ['ocean_monument', 'ocean_ruin', 'shipwreck']),
  p('Overworld', 'short_grass', PLAINS, [[B.BEDROCK, 1], [B.STONE, 59], [B.DIRT, 3], [B.GRASS_BLOCK, 1]], [...MINES, ...OLD, ...VILLAGES, 'pillager_outpost'], { features: true, lakes: true, portals: true }),
  p('Snowy Kingdom', 'snow', SNOWY_PLAINS, [[B.BEDROCK, 1], [B.STONE, 59], [B.DIRT, 3], [B.GRASS_BLOCK, 1], [B.SNOW, 1]], [...VILLAGES, 'igloo']),
  p('Bottomless Pit', 'feather', PLAINS, [[B.COBBLESTONE, 2], [B.DIRT, 3], [B.GRASS_BLOCK, 1]], VILLAGES),
  p('Desert', 'sand', DESERT, [[B.BEDROCK, 1], [B.STONE, 3], [B.SANDSTONE, 52], [B.SAND, 8]], [...VILLAGES, ...MINES, ...OLD, 'desert_pyramid'], { features: true }),
  p('Redstone Ready', 'redstone', DESERT, [[B.BEDROCK, 1], [B.STONE, 3], [B.SANDSTONE, 116]]),
  p('The Void', 'barrier', THE_VOID, [], [], { features: true }),
];
/** Layers of one's own (WorldMeta.explored holds them, as vanilla's preset text). */
export const OWN_LAYERS = 99;

/** vanilla's text of a superflat world: "minecraft:bedrock,2*minecraft:dirt,minecraft:grass_block;minecraft:plains". Null if it is not one. */
export function readLayers(text: string | undefined): FlatPlan | null {
  const [lay, biome = ''] = (text ?? '').split(';'), layers: FlatPlan['layers'] = [];
  if (!lay?.trim()) return null;
  let high = 0;
  for (const part of lay.split(',')) {
    const m = /^(?:(\d{1,3})\*)?(?:minecraft:|blockbound:)?([a-z0-9_]+)$/.exec(part.trim()), n = m ? Number(m[1] ?? 1) : 0, id = m && B.blockByName(`blockbound:${m[2]}`)?.id;
    if (!m || id === undefined || id === null || n < 1 || (high += n) > MAX_Y - MIN_Y) return null;
    layers.push([id, n]);
  }
  const name = biome.trim().replace(/^(minecraft|blockbound):/, ''), b = BIOMES.find((x) => x.name === `blockbound:${name}`) ?? biomeById(PLAINS);
  return { name: 'Customized', icon: 'dirt', layers, biome: b.id, features: false, lakes: false, structures: VILLAGES };
}
export const writeLayers = (f: FlatPlan): string => `${f.layers.map(([id, n]) => `${n > 1 ? `${n}*` : ''}${B.BLOCKS[id].name.replace('blockbound:', 'minecraft:')}`).join(',') || 'minecraft:air'};${biomeById(f.biome).name.replace('blockbound:', 'minecraft:')}`;

/** What a superflat world is made of, or null for the plain one of before. */
export function flatPlan(v: Variant, text?: string): FlatPlan | null {
  if (v.kind !== 'flat' || !v.which) return null;
  const plan = v.which === OWN_LAYERS ? readLayers(text) : FLAT_PRESETS[v.which - 1];
  return plan ? (v.bare ? { ...plan, structures: [], portals: false } : plan) : null;
}
/** The highest solid block of such a world. */
export function flatTop(f: FlatPlan): number {
  let y = MIN_Y - 1, top = MIN_Y - 1;
  for (const [id, n] of f.layers) { y += n; if (B.FLUID_KIND[id] === 0 && id !== B.AIR && id !== B.SNOW) top = y; }
  return top;
}
