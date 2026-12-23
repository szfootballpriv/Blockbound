import { getItem } from '../../src/inventory/items';
export { BARTER, barter, GUARDED } from '../../src/server/mobs/piglin';
export const HOLDABLE_TEST = (id: string): boolean => getItem(id) !== undefined;
export const NETHER_BIOMES = ['nether_wastes', 'soul_sand_valley', 'basalt_deltas', 'crimson_forest', 'warped_forest'];
