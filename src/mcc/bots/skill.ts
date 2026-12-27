import type { BotLevel } from '../../pvp/kit';
/** How sure of foot the bots are, and how long they think before they set off. Their bodies are everybody's. */
export const FEET: Readonly<Record<BotLevel, { slips: number; wait: number; dawdle: number }>> = {
  easy: { slips: 0.34, wait: 30, dawdle: 0.05 }, normal: { slips: 0.17, wait: 15, dawdle: 0.02 }, hard: { slips: 0.07, wait: 6, dawdle: 0.005 }, expert: { slips: 0.02, wait: 2, dawdle: 0 },
};
