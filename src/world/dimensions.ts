/**
 * The dimensions and the rules that differ between them (vanilla
 * dimension_type). Plain data: what makes the terrain of each is in
 * world/gen/TerrainGenerator.ts, what runs them in server/Dimensions.ts.
 */
import { MAX_Y, MIN_Y } from './constants';

export interface DimensionType {
  readonly id: string;
  readonly name: string;
  /** The lowest blocks there are; under them nothing can be placed, dug or fallen into. */
  readonly minY: number;
  /** Up to here one may build (vanilla: 320 above ground, 256 in the Nether and the End). */
  readonly maxY: number;
  /** The sky lights it, and weather falls from it. */
  readonly hasSkyLight: boolean;
  /** Bedrock above as well as below: columns do not end at open sky. */
  readonly hasCeiling: boolean;
  /** Blocks of the overworld to one of its own (vanilla coordinate_scale). */
  readonly scale: number;
  /** Water boils away, lava runs far and fast (vanilla ultrawarm). */
  readonly ultraWarm: boolean;
  /** Days pass, beds work, and portals here let zombified piglins through (vanilla natural, bed_works). */
  readonly natural: boolean;
  /** Piglins live here without turning (vanilla piglin_safe). */
  readonly piglinSafe: boolean;
  /** Light everything has even in the dark, 0 to 1 (vanilla ambient_light, 0.1 in the Nether; a little more here, where faces are shaded more). */
  readonly ambientLight: number;
  /** A respawn anchor works here instead of blowing up (vanilla respawn_anchor_works). */
  readonly anchors?: boolean;
  /** No sun, no moon and no clouds, but a sky of its own (vanilla skybox "end"). */
  readonly starless?: boolean;
}

export const OVERWORLD: DimensionType = {
  id: 'blockbound:overworld', name: 'Overworld', minY: MIN_Y, maxY: MAX_Y, hasSkyLight: true, hasCeiling: false, scale: 1, ultraWarm: false, natural: true, piglinSafe: false, ambientLight: 0,
};
export const NETHER: DimensionType = {
  id: 'blockbound:the_nether', name: 'The Nether', minY: 0, maxY: 256, hasSkyLight: false, hasCeiling: true, scale: 8, ultraWarm: true, natural: false, piglinSafe: true, ambientLight: 0.15, anchors: true,
};
export const END: DimensionType = {
  id: 'blockbound:the_end', name: 'The End', minY: 0, maxY: 256, hasSkyLight: false, hasCeiling: false, scale: 1, ultraWarm: false, natural: false, piglinSafe: false, ambientLight: 0.32, starless: true,
};
export const ARENA: DimensionType = { ...OVERWORLD, id: 'blockbound:arena', name: 'Arena', minY: 0 };
/** The minigames: a lobby and maps in empty air (src/mcc). */
export const MCC: DimensionType = { ...OVERWORLD, id: 'blockbound:mcc', name: 'MCC', minY: 0 };
/** Worlds made for matches, where nothing comes by itself. */
export const isGround = (id: string): boolean => id === ARENA.id || id === MCC.id;

export const DIMENSION_TYPES: Readonly<Record<string, DimensionType>> = Object.fromEntries([OVERWORLD, NETHER, END, ARENA, MCC].map((d) => [d.id, d]));

export function dimensionType(id: string): DimensionType {
  const d = DIMENSION_TYPES[id];
  if (!d) throw new Error(`Unknown dimension ${id}`);
  return d;
}
