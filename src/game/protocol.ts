import type { InventorySnapshot, ItemStack } from '../inventory/Inventory';

/**
 * Client <-> server message protocol. Singleplayer runs an integrated server
 * in the same thread and passes these objects directly; a multiplayer stage
 * serialises the very same messages over a WebSocket. All messages must stay
 * structured-clone / JSON friendly (no class instances, no functions).
 */
export type GameMode = 'survival' | 'creative';
/** World difficulty (vanilla): hunger, starvation and, later, mob damage scale with it. */
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['peaceful', 'easy', 'normal', 'hard'];

/**
 * Inventory click addresses: 0-35 are the player's own slots (0-8 hotbar),
 * MENU_SLOT_BASE + i is slot i of the open menu (crafting grid, furnace),
 * and SLOT_OUTSIDE (vanilla's -999) drops the carried stack.
 */
export const MENU_SLOT_BASE = 100;
export const SLOT_OUTSIDE = -999;

export type MenuKind = 'inventory' | 'crafting' | 'furnace';

/** The menu a player has open, besides their own inventory slots. */
export interface MenuSnapshot {
  id: number;
  kind: MenuKind;
  /**
   * inventory: [result, 4 grid]; crafting: [result, 9 grid];
   * furnace: [input, fuel, output].
   */
  slots: (ItemStack | null)[];
  /** Furnace: remaining fuel (0-1) and cooking progress (0-1). */
  burn?: number;
  cook?: number;
}

export interface StatsSnapshot {
  health: number;
  maxHealth: number;
  food: number;
  saturation: number;
  /** Air supply in ticks (300 = full). */
  air: number;
  maxAir: number;
  onFire: boolean;
  dead: boolean;
}

/** World effects the server reports to nearby players. */
export type FxKind = 'itemBurn' | 'extinguish' | 'ignite' | 'fillWater' | 'fillLava' | 'emptyWater' | 'emptyLava' | 'till' | 'place';

export type DamageCause = 'fall' | 'lava' | 'lightning' | 'inFire' | 'onFire' | 'drown' | 'inWall' | 'cactus' | 'starve' | 'outOfWorld' | 'generic';

export interface EntityState {
  id: number;
  /** A dropped item, or a falling sand/gravel block (`stack` holds the block's item). */
  kind: 'item' | 'fallingBlock';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  stack: ItemStack;
  /** Seconds-based seed for the bob/spin animation so clients agree. */
  bob: number;
}

export type ClientMessage =
  | { t: 'move'; x: number; y: number; z: number; yaw: number; pitch: number; onGround: boolean; flying: boolean; sprinting?: boolean; sneaking?: boolean; jumped?: boolean; tp?: number }
  | { t: 'selectSlot'; slot: number }
  | { t: 'startBreak'; x: number; y: number; z: number }
  | { t: 'abortBreak' }
  | { t: 'breakBlock'; x: number; y: number; z: number }
  /** Use the held item on a block: opens crafting tables and furnaces, otherwise places. */
  | { t: 'placeBlock'; x: number; y: number; z: number; face: number }
  | { t: 'pickBlock'; x: number; y: number; z: number }
  | { t: 'inventoryClick'; slot: number; button: 0 | 1; shift: boolean }
  /** Close the inventory or the open menu. */
  | { t: 'closeInventory' }
  /** Open the player's own inventory (with its 2x2 crafting grid). */
  | { t: 'openInventory' }
  | { t: 'creativeSetSlot'; slot: number; stack: ItemStack | null }
  | { t: 'creativeSetCursor'; stack: ItemStack | null }
  /** Drop one (or the whole stack) of the selected hotbar item (Q / Ctrl+Q). */
  | { t: 'drop'; all: boolean }
  /** Start using the held item (eating); held until 'stopUse'. */
  | { t: 'startUse' }
  /** Use the held item where the player looks (buckets); the server traces its own ray along yaw/pitch. */
  | { t: 'useItem'; yaw: number; pitch: number }
  | { t: 'stopUse' }
  | { t: 'respawn' }
  /** Get out of bed (the "Leave Bed" button). */
  | { t: 'leaveBed' }
  /** Punch out the fire at (x, y, z) (clicking the face of the block it burns on). */
  | { t: 'extinguish'; x: number; y: number; z: number }
  /** Change the world difficulty (operators only; refused when locked). */
  | { t: 'setDifficulty'; difficulty: Difficulty };

export type ServerMessage =
  | { t: 'inventory'; inventory: InventorySnapshot }
  /** The open menu (null when closed by the server, e.g. its block was broken). */
  | { t: 'menu'; menu: MenuSnapshot | null }
  | { t: 'blockChange'; x: number; y: number; z: number; id: string }
  | { t: 'weather'; raining: boolean; thundering: boolean }
  | { t: 'actionRejected'; action: ClientMessage['t']; reason: string }
  | { t: 'entityAdd'; entity: EntityState }
  /** Positions of tracked entities that moved this tick: [id, x, y, z, ...]. */
  | { t: 'entityMoves'; data: number[] }
  | { t: 'entityRemove'; ids: number[] }
  /** An item entity was picked up by a player (clients animate it flying to them). */
  | { t: 'itemPickup'; id: number; playerId: string; count: number }
  | { t: 'stats'; stats: StatsSnapshot }
  | { t: 'hurt'; amount: number; cause: DamageCause }
  | { t: 'death'; message: string }
  /** Server moved the player (respawn); the client snaps its physics there. */
  | { t: 'teleport'; x: number; y: number; z: number; yaw?: number; tp: number }
  /** Eating finished (or was cancelled when `done` is false). */
  | { t: 'useFinished'; done: boolean }
  | { t: 'toolBroke'; item: string }
  | { t: 'difficulty'; difficulty: Difficulty; locked: boolean }
  /** A block was destroyed at (x,y,z) (vanilla level event 2001): clients burst its particles. */
  | { t: 'blockBreakFx'; x: number; y: number; z: number; id: string }
  /** World clock (sent on join and every second; clients advance it between). */
  | { t: 'time'; dayTime: number; gameTime: number }
  /** A lightning bolt strikes at (x, y, z); `seed` shapes the bolt. */
  | { t: 'lightning'; x: number; y: number; z: number; seed: number }
  /** A world effect at a position (particles now, sounds later). */
  | { t: 'fx'; kind: FxKind; x: number; y: number; z: number; id?: string }
  /** You lie in the bed whose head is at (x, y, z), facing from foot to head. */
  | { t: 'sleep'; x: number; y: number; z: number; facing: 'north' | 'south' | 'east' | 'west' }
  /** You got out of bed; `slept` when the night was skipped. */
  | { t: 'wake'; slept: boolean }
  /** A short status line for the player (vanilla overlay / system messages). */
  | { t: 'message'; text: string };
