/**
 * The dimensions and the rules that differ between them (vanilla
 * dimension_type). Plain data: what makes the terrain of each is in
 * world/gen/TerrainGenerator.ts, what runs them in server/Dimensions.ts.
 */
import { MIN_Y } from './constants';

export interface DimensionType {
  readonly id: string;
  readonly name: string;
  /** The lowest blocks there are; under them nothing can be placed, dug or fallen into. */
  readonly minY: number;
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
}

export const OVERWORLD: DimensionType = {
  id: 'blockbound:overworld', name: 'Overworld', minY: MIN_Y, hasSkyLight: true, hasCeiling: false, scale: 1, ultraWarm: false, natural: true, piglinSafe: false, ambientLight: 0,
};
export const NETHER: DimensionType = {
  id: 'blockbound:the_nether', name: 'The Nether', minY: 0, hasSkyLight: false, hasCeiling: true, scale: 8, ultraWarm: true, natural: false, piglinSafe: true, ambientLight: 0.15,
};
export const ARENA: DimensionType = { ...OVERWORLD, id: 'blockbound:arena', name: 'Arena', minY: 0 };

export const DIMENSION_TYPES: Readonly<Record<string, DimensionType>> = Object.fromEntries([OVERWORLD, NETHER, ARENA].map((d) => [d.id, d]));

export function dimensionType(id: string): DimensionType {
  const d = DIMENSION_TYPES[id];
  if (!d) throw new Error(`Unknown dimension ${id}`);
  return d;
}
