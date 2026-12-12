import type { InventorySnapshot, ItemStack } from '../inventory/Inventory';

/**
 * Client <-> server message protocol. Singleplayer runs an integrated server
 * in the same thread and passes these objects directly; a multiplayer stage
 * serialises the very same messages over a WebSocket. All messages must stay
 * structured-clone / JSON friendly (no class instances, no functions).
 */
export type GameMode = 'survival' | 'creative';

export type ClientMessage =
  | { t: 'move'; x: number; y: number; z: number; yaw: number; pitch: number; onGround: boolean; flying: boolean }
  | { t: 'selectSlot'; slot: number }
  | { t: 'startBreak'; x: number; y: number; z: number }
  | { t: 'abortBreak' }
  | { t: 'breakBlock'; x: number; y: number; z: number }
  | { t: 'placeBlock'; x: number; y: number; z: number; face: number }
  | { t: 'pickBlock'; x: number; y: number; z: number }
  | { t: 'inventoryClick'; slot: number; button: 0 | 1; shift: boolean }
  | { t: 'closeInventory' }
  | { t: 'creativeSetSlot'; slot: number; stack: ItemStack | null }
  | { t: 'creativeSetCursor'; stack: ItemStack | null };

export type ServerMessage =
  | { t: 'inventory'; inventory: InventorySnapshot }
  | { t: 'blockChange'; x: number; y: number; z: number; id: string }
  | { t: 'weather'; raining: boolean; thundering: boolean }
  | { t: 'actionRejected'; action: ClientMessage['t']; reason: string };
