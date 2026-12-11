import { BLOCKS, BLOCK_COUNT } from '../world/blocks';

/**
 * Texture tile registry. Tiles are layers in a WebGL2 texture array, so each
 * face references a layer index. This module is pure data and is shared with
 * the meshing worker.
 */
export const TILE_SIZE = 16;

export const TILE_NAMES = [
  'stone', 'dirt', 'grass_top', 'grass_side', 'cobblestone', 'bedrock', 'sand', 'gravel', 'water',
  'oak_log', 'oak_log_top', 'oak_leaves', 'oak_planks',
  'birch_log', 'birch_log_top', 'birch_planks',
  'spruce_log', 'spruce_log_top', 'spruce_leaves', 'spruce_planks',
  'short_grass', 'fern', 'dandelion', 'poppy', 'dead_bush',
  'sandstone', 'sandstone_top', 'sandstone_bottom', 'snow', 'clay', 'glass',
  'bricks', 'stone_bricks', 'mossy_cobblestone', 'white_wool',
  'destroy_stage_0', 'destroy_stage_1', 'destroy_stage_2', 'destroy_stage_3', 'destroy_stage_4',
  'destroy_stage_5', 'destroy_stage_6', 'destroy_stage_7', 'destroy_stage_8', 'destroy_stage_9',
] as const;

export type TileName = (typeof TILE_NAMES)[number];
export const TILE_INDEX = new Map<string, number>(TILE_NAMES.map((n, i) => [n, i]));
export const TILE_COUNT = TILE_NAMES.length;

export function tileIndex(name: string): number {
  const i = TILE_INDEX.get(name);
  if (i === undefined) throw new Error(`Missing texture tile "${name}"`);
  return i;
}

/** Face order used everywhere: +X(east) -X(west) +Y(up) -Y(down) +Z(south) -Z(north). */
export const FACE_EAST = 0, FACE_WEST = 1, FACE_UP = 2, FACE_DOWN = 3, FACE_SOUTH = 4, FACE_NORTH = 5;

/** layer index per (block id * 6 + face). */
export const FACE_TILES = new Uint16Array(BLOCK_COUNT * 6);
for (const b of BLOCKS) {
  if (b.renderType === 'none') continue;
  const t = b.textures;
  const faces = [t.east, t.west, t.top, t.bottom, t.south, t.north];
  for (let f = 0; f < 6; f++) FACE_TILES[b.id * 6 + f] = tileIndex(faces[f]);
}
