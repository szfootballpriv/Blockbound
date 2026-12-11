import { World } from '../world/World';
import { AIR, BLOCKS, blockByName, getBlock } from '../world/blocks';
import { Inventory } from '../inventory/Inventory';
import { getItem, itemForBlock } from '../inventory/items';
import type { ClientMessage, GameMode, ServerMessage } from '../game/protocol';
import { EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_WIDTH, boxesIntersect } from '../player/physics';
import { breakTicks, dropFor, reachFor } from '../interaction/breaking';
import { WORLD_HEIGHT } from '../world/constants';

export interface ServerPlayer {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
  flying: boolean;
  gameMode: GameMode;
  inventory: Inventory;
  breaking: { x: number; y: number; z: number; startTick: number } | null;
  send: (msg: ServerMessage) => void;
}

/**
 * The integrated (authoritative) game server. Every gameplay mutation -
 * breaking, placing, inventory moves - is validated and applied here, never
 * directly by client code. A dedicated multiplayer server reuses this class
 * with network transports instead of direct callbacks.
 */
export class GameServer {
  readonly players = new Map<string, ServerPlayer>();
  tickCount = 0;

  constructor(readonly world: World) {}

  addPlayer(p: ServerPlayer): void {
    this.players.set(p.id, p);
    this.sendInventory(p);
  }

  tick(): void {
    this.tickCount++;
  }

  handle(playerId: string, msg: ClientMessage): void {
    const p = this.players.get(playerId);
    if (!p) return;
    switch (msg.t) {
      case 'move':
        if (![msg.x, msg.y, msg.z, msg.yaw, msg.pitch].every(Number.isFinite)) return;
        p.x = msg.x; p.y = msg.y; p.z = msg.z; p.yaw = msg.yaw; p.pitch = msg.pitch;
        p.onGround = msg.onGround;
        p.flying = msg.flying && p.gameMode === 'creative';
        return;
      case 'selectSlot':
        p.inventory.select(msg.slot);
        return;
      case 'startBreak':
        p.breaking = { x: msg.x, y: msg.y, z: msg.z, startTick: this.tickCount };
        return;
      case 'abortBreak':
        p.breaking = null;
        return;
      case 'breakBlock':
        this.breakBlock(p, msg.x, msg.y, msg.z);
        return;
      case 'placeBlock':
        this.placeBlock(p, msg.x, msg.y, msg.z, msg.face);
        return;
      case 'pickBlock':
        this.pickBlock(p, msg.x, msg.y, msg.z);
        return;
      case 'inventoryClick':
        p.inventory.click(msg.slot, msg.button, msg.shift);
        this.sendInventory(p);
        return;
      case 'closeInventory':
        p.inventory.returnCursor();
        this.sendInventory(p);
        return;
      case 'creativeSetSlot':
        if (p.gameMode !== 'creative') return this.reject(p, msg.t, 'not creative');
        p.inventory.setSlot(msg.slot, msg.stack);
        this.sendInventory(p);
        return;
      case 'creativeSetCursor':
        if (p.gameMode !== 'creative') return this.reject(p, msg.t, 'not creative');
        p.inventory.setCursor(msg.stack);
        this.sendInventory(p);
        return;
    }
  }

  private reject(p: ServerPlayer, action: ClientMessage['t'], reason: string): void {
    p.send({ t: 'actionRejected', action, reason });
  }

  private sendInventory(p: ServerPlayer): void {
    p.send({ t: 'inventory', inventory: p.inventory.snapshot() });
  }

  private inReach(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const ex = p.x, ey = p.y + EYE_HEIGHT, ez = p.z;
    const dx = x + 0.5 - ex, dy = y + 0.5 - ey, dz = z + 0.5 - ez;
    // Distance to block centre; allow the half-diagonal of the block as slack.
    return Math.sqrt(dx * dx + dy * dy + dz * dz) <= reachFor(p.gameMode) + 0.87 + 0.5;
  }

  breakBlock(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(x, y, z);
    const def = getBlock(id);
    if (id === AIR || !def.selectable) return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'breakBlock', 'out of reach'); return false; }
    if (p.gameMode === 'survival') {
      if (def.hardness < 0) { this.reject(p, 'breakBlock', 'unbreakable'); return false; }
      const needed = breakTicks(id, 'survival', true, false);
      const b = p.breaking;
      const started = b && b.x === x && b.y === y && b.z === z ? b.startTick : null;
      // Allow generous slack for latency / airborne differences, but refuse instamining.
      if (needed > 1 && (started === null || this.tickCount - started < Math.floor(needed * 0.7))) {
        this.reject(p, 'breakBlock', 'too fast');
        return false;
      }
    }
    if (!this.world.setBlock(x, y, z, AIR)) return false;
    p.breaking = null;
    if (p.gameMode === 'survival') {
      const drop = dropFor(id);
      if (drop) {
        // Item entities arrive in a later stage; drops go straight to the inventory.
        p.inventory.add(drop, 1);
        this.sendInventory(p);
      }
    }
    this.updateSupport(x, y + 1, z);
    return true;
  }

  /** Remove plants that lost their supporting block. */
  private updateSupport(x: number, y: number, z: number): void {
    const above = getBlock(this.world.getBlock(x, y, z));
    if (!above.supportedBy) return;
    const below = getBlock(this.world.getBlock(x, y - 1, z)).name;
    if (!above.supportedBy.includes(below)) this.world.setBlock(x, y, z, AIR);
  }

  /** Where a block would go when using the item on (x,y,z) face `face`. */
  placementTarget(x: number, y: number, z: number, face: number): [number, number, number] {
    if (getBlock(this.world.getBlock(x, y, z)).replaceable) return [x, y, z];
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
    return [x + n[0], y + n[1], z + n[2]];
  }

  placeBlock(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const stack = p.inventory.selectedStack();
    const item = stack ? getItem(stack.item) : undefined;
    if (!stack || !item || item.block === null) return false;
    const clicked = this.world.getBlock(x, y, z);
    if (clicked === AIR || !getBlock(clicked).selectable) { this.reject(p, 'placeBlock', 'no target'); return false; }
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    const [tx, ty, tz] = this.placementTarget(x, y, z, face);
    if (ty < 0 || ty >= WORLD_HEIGHT || !this.world.isLoadedAt(tx, tz)) return false;
    const existing = this.world.getBlock(tx, ty, tz);
    const existingDef = getBlock(existing);
    if (!existingDef.replaceable) { this.reject(p, 'placeBlock', 'occupied'); return false; }
    const def = BLOCKS[item.block];
    if (def.supportedBy) {
      if (existingDef.renderType === 'liquid') { this.reject(p, 'placeBlock', 'needs dry ground'); return false; }
      const below = getBlock(this.world.getBlock(tx, ty - 1, tz)).name;
      if (!def.supportedBy.includes(below)) { this.reject(p, 'placeBlock', 'needs support'); return false; }
    }
    if (def.solid) {
      const box = { minX: tx, minY: ty, minZ: tz, maxX: tx + 1, maxY: ty + 1, maxZ: tz + 1 };
      for (const other of this.players.values()) {
        const h = PLAYER_WIDTH / 2;
        const pb = { minX: other.x - h, minY: other.y, minZ: other.z - h, maxX: other.x + h, maxY: other.y + PLAYER_HEIGHT, maxZ: other.z + h };
        if (boxesIntersect(box, pb)) { this.reject(p, 'placeBlock', 'player in the way'); return false; }
      }
    }
    if (!this.world.setBlock(tx, ty, tz, def.id)) return false;
    // A solid block placed under a plant's position can't happen; placing on top of grass block keeps support.
    if (p.gameMode === 'survival') {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.sendInventory(p);
    }
    return true;
  }

  pickBlock(p: ServerPlayer, x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    const item = itemForBlock(id);
    if (!item || !this.inReach(p, x, y, z)) return;
    const inv = p.inventory;
    const existing = inv.findSlot(item.id);
    if (existing >= 0 && existing < 9) inv.select(existing);
    else if (p.gameMode === 'creative') {
      let slot = inv.selectedStack() ? inv.slots.findIndex((s, i) => i < 9 && !s) : inv.selected;
      if (slot < 0) slot = inv.selected;
      inv.setSlot(slot, { item: item.id, count: 1 });
      inv.select(slot);
    } else if (existing >= 9) {
      // Swap the found main-inventory stack into the selected hotbar slot.
      const tmp = inv.slots[inv.selected];
      inv.slots[inv.selected] = inv.slots[existing];
      inv.slots[existing] = tmp;
    }
    this.sendInventory(p);
  }
}

export function blockNameValid(name: string): boolean {
  return !!blockByName(name);
}
