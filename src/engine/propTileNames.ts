import { PAINTS } from '../world/colourBlocks';

/** Pictures of the things that are hung up, stood and laid (see propTiles.ts). */
export const PROP_TILES: readonly string[] = ['painting', 'item_frame', 'glow_item_frame', 'armor_stand', ...PAINTS.map((c) => `${c}_cushion`)];
