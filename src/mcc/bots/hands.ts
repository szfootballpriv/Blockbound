import type { BotClient } from '../../bot/BotClient';
/** Where in the hotbar something is, or -1. */
export const slotWith = (me: BotClient, item: string): number => me.inventory.slots.findIndex((s, i) => i < 9 && s?.item === `blockbound:${item}`);
