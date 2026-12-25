/**
 * Making a chunk takes tens of milliseconds. On a machine with a small share
 * of a processor that is the share of a third of a second, in which nothing
 * else moves; so whoever makes chunks there may take breath in between
 * (server/chunkWorker.ts). Nobody else has to: `take` is null.
 */
export const breath: { take: (() => void) | null } = { take: null };
