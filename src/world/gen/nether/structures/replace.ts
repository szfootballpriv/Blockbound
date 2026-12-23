import { AIR, BLOCKS, FLUID_KIND, IS_SOLID } from '../../../blocks';

/** What a pillar of a structure goes through on its way down: air, fluids, and what merely grows there. */
export const canReplace = (id: number): boolean => id === AIR || FLUID_KIND[id] !== 0 || (!IS_SOLID[id] && BLOCKS[id].survive !== 'none') || BLOCKS[id].replaceable;
