/**
 * Minecarts (vanilla AbstractMinecart and its kin): what each carries. The
 * server moves them (server/mobs/cart.ts); the client lays them on the rails
 * (world/rails.ts) and draws them (engine/mobs/cart.ts).
 */
export const CART_TYPES = ['minecart', 'chest_minecart', 'furnace_minecart', 'tnt_minecart', 'hopper_minecart', 'command_block_minecart', 'spawner_minecart'] as const;
export type CartType = (typeof CART_TYPES)[number];

export interface CartDef {
  /** Things it has room for. */
  hold: number;
  /** The block that stands in it, and how many sixteenths higher than its floor (vanilla getDefaultDisplayOffset). */
  shows: string | null;
  lift: number;
}
export const CARTS: Record<CartType, CartDef> = {
  minecart: { hold: 0, shows: null, lift: 6 },
  chest_minecart: { hold: 27, shows: 'chest', lift: 8 },
  furnace_minecart: { hold: 0, shows: 'furnace', lift: 6 },
  tnt_minecart: { hold: 0, shows: 'tnt', lift: 6 },
  hopper_minecart: { hold: 5, shows: 'hopper', lift: 1 },
  command_block_minecart: { hold: 0, shows: 'command_block', lift: 6 },
  spawner_minecart: { hold: 0, shows: 'spawner', lift: 6 },
};
export const cartOf = (type: string): CartDef | null => (CARTS as Record<string, CartDef>)[type] ?? null;
/** The thing one is set down with and leaves behind (one with a spawner is only ever summoned). */
export const cartItem = (type: string): string => `blockbound:${type === 'spawner_minecart' ? 'minecart' : type}`;
/** Its box, and how high someone sits in it (vanilla EntityType.MINECART). */
export const CART_WIDTH = 0.98;
export const CART_HEIGHT = 0.7;
export const CART_SEAT = 0.1875;
