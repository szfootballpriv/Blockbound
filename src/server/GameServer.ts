import { World } from '../world/World';
import { AIR, BLOCKS, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, LILY_PAD, blockByName, getBlock } from '../world/blocks';
import { canSurvive, partnerOf, vineForSide } from '../world/rules';
import { WorldSim, type WeatherState } from './WorldSim';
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
  /** Fluids, neighbour updates, random ticks and weather. */
  readonly sim: WorldSim;

  constructor(readonly world: World, opts: { weather?: WeatherState; seed?: number } = {}) {
    this.sim = new WorldSim(world, () => [...this.players.values()], opts.weather, opts.seed);
    this.sim.onWeatherChanged = (w) => {
      for (const p of this.players.values()) p.send({ t: 'weather', raining: w.raining, thundering: w.thundering });
    };
  }

  addPlayer(p: ServerPlayer): void {
    this.players.set(p.id, p);
    this.sendInventory(p);
    p.send({ t: 'weather', raining: this.sim.weather.raining, thundering: this.sim.weather.thundering });
  }

  tick(): void {
    this.tickCount++;
    this.sim.tick();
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
    // Plants that lose their support, fluids that can now flow, etc. are
    // handled by the world simulation's neighbour updates.
    return true;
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
    let def = BLOCKS[item.block];
    // Lily pads are placed on the surface of still water (clients target water for them).
    const onWater = def.id === LILY_PAD && FLUID_KIND[clicked] === FLUID_WATER && FLUID_LEVEL[clicked] === 0;
    if (!onWater && (clicked === AIR || !getBlock(clicked).selectable)) { this.reject(p, 'placeBlock', 'no target'); return false; }
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    const [tx, ty, tz] = onWater ? [x, y + 1, z] : this.placementTarget(x, y, z, face);
    if (ty < 0 || ty >= WORLD_HEIGHT || !this.world.isLoadedAt(tx, tz)) return false;
    const existing = this.world.getBlock(tx, ty, tz);
    const existingDef = getBlock(existing);
    if (!existingDef.replaceable) { this.reject(p, 'placeBlock', 'occupied'); return false; }
    // Vines take the variant that hangs on the clicked block's face.
    if (def.survive === 'vine') {
      const v = vineForSide(face ^ 1);
      if (v < 0) { this.reject(p, 'placeBlock', 'needs support'); return false; }
      def = BLOCKS[v];
    }
    if (def.survive !== 'none' && existingDef.fluid) { this.reject(p, 'placeBlock', 'needs dry ground'); return false; }
    if (!canSurvive(this.world, tx, ty, tz, def.id) && def.survive !== 'double_lower') { this.reject(p, 'placeBlock', 'needs support'); return false; }
    // Two-tall plants need room for the upper half.
    let upper = -1;
    if (def.survive === 'double_lower') {
      const below = this.world.getBlock(tx, ty - 1, tz);
      const sup = def.supportedBy?.includes(getBlock(below).name);
      const above = getBlock(this.world.getBlock(tx, ty + 1, tz));
      if (!sup) { this.reject(p, 'placeBlock', 'needs support'); return false; }
      if (ty + 1 >= WORLD_HEIGHT || !above.replaceable || above.fluid) { this.reject(p, 'placeBlock', 'occupied'); return false; }
      upper = partnerOf(def.id);
    }
    if (def.collisionBox && def.solid) {
      const c = def.collisionBox;
      const box = { minX: tx + c[0], minY: ty + c[1], minZ: tz + c[2], maxX: tx + c[3], maxY: ty + c[4], maxZ: tz + c[5] };
      for (const other of this.players.values()) {
        const h = PLAYER_WIDTH / 2;
        const pb = { minX: other.x - h, minY: other.y, minZ: other.z - h, maxX: other.x + h, maxY: other.y + PLAYER_HEIGHT, maxZ: other.z + h };
        if (boxesIntersect(box, pb)) { this.reject(p, 'placeBlock', 'player in the way'); return false; }
      }
    }
    if (!this.world.setBlock(tx, ty, tz, def.id)) return false;
    if (upper >= 0) this.world.setBlock(tx, ty + 1, tz, upper);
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
