import { BLOCK_COUNT } from './blocks';

/**
 * Blocks that take random ticks (vanilla isRandomlyTicking), by id: filled in
 * by server/WorldSim.ts, which knows what they do. Here so that a chunk can
 * tell which of its sections have none and need not be asked (vanilla
 * LevelChunkSection.isRandomlyTicking).
 */
export const RANDOM_TICKING = new Uint8Array(BLOCK_COUNT);
