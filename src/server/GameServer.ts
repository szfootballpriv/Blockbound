import { World } from '../world/World';
import {
  AIR, BLOCKS, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, IS_OPAQUE, IS_SOLID, LILY_PAD, CACTUS, FIRE_AGE,
  blockByName, furnaceFacing, getBlock,
} from '../world/blocks';
import * as B from '../world/blocks';
import { canSurvive, partnerOf, vineForSide } from '../world/rules';
import { WorldSim, type TimeState, type WeatherState } from './WorldSim';
import { Inventory, copyStack, type ItemStack } from '../inventory/Inventory';
import { getItem, itemForBlock } from '../inventory/items';
import type { ClientMessage, Difficulty, FxKind, GameMode, MenuSnapshot, ServerMessage, StatsSnapshot, DamageCause } from '../game/protocol';
import { DIFFICULTIES, SLOT_OUTSIDE } from '../game/protocol';
import { PLAYER_WIDTH, eyeHeight, poseHeight, boxesIntersect, fluidSurface, isClimbing, isInLava, isInWater } from '../player/physics';
import { breakTicks, durabilityCost, lootFor, reachFor } from '../interaction/breaking';
import { SEA_LEVEL, WORLD_HEIGHT } from '../world/constants';
import { Random } from '../world/gen/random';
import { EntityManager, PICKUP_DELAY_THROWN, type ItemEntity } from './entities';
import { fireStateAt } from './fire';
import { BlockEntityManager } from './blockEntities';
import { CraftingMenu, FurnaceMenu, type Menu, type MenuOwner } from './menus';
import { EAT_TICKS, PlayerStats, deathMessage, type SurvivalEnv } from './PlayerStats';

export interface ServerPlayer {
  id: string;
  /** Display name (death messages, later the player list). */
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
  flying: boolean;
  sprinting: boolean;
  /** Crouching pose (sneak): lower eyes and box, uses items on menu blocks. */
  sneaking: boolean;
  gameMode: GameMode;
  /** May use operator actions (difficulty). The singleplayer host is an operator. */
  op: boolean;
  inventory: Inventory;
  stats: PlayerStats;
  breaking: { x: number; y: number; z: number; startTick: number } | null;
  /** The open container menu (2x2 inventory grid, crafting table or furnace). */
  menu: Menu | null;
  /** Item being eaten: the hotbar slot, the item and ticks so far. */
  using: { slot: number; item: string; ticks: number } | null;
  /** Item entities this player's client knows about. */
  tracked: Set<number>;
  /** Moves sent before the latest teleport are ignored (their `tp` is stale). */
  teleportId: number;
  /** Last state sent, to send only changes. */
  sent: { stats: StatsSnapshot | null; menuVersion: number; invDirty: boolean; menuDirty: boolean };
  send: (msg: ServerMessage) => void;
}

/** A new player record with default stats; the transport supplies `send`. */
export function createServerPlayer(init: {
  id: string; name?: string; x: number; y: number; z: number; yaw?: number; pitch?: number; flying?: boolean;
  gameMode: GameMode; op?: boolean; inventory?: Inventory; stats?: PlayerStats; send: (msg: ServerMessage) => void;
}): ServerPlayer {
  return {
    id: init.id, name: init.name ?? 'Player', x: init.x, y: init.y, z: init.z, yaw: init.yaw ?? 0, pitch: init.pitch ?? 0,
    onGround: false, flying: !!init.flying && init.gameMode === 'creative', sprinting: false, sneaking: false, gameMode: init.gameMode, op: !!init.op,
    inventory: init.inventory ?? new Inventory(), stats: init.stats ?? new PlayerStats(), breaking: null, menu: null, using: null,
    tracked: new Set(), teleportId: 0, sent: { stats: null, menuVersion: -1, invDirty: true, menuDirty: false }, send: init.send,
  };
}

const DIFFICULTY_SET: ReadonlySet<string> = new Set(DIFFICULTIES);

/** How far (horizontally) clients are told about dropped items (vanilla: 6 chunks). */
export const ITEM_TRACKING_RANGE = 96;
/** Menus close when the player is further than this from their block (vanilla 8). */
const MENU_RANGE = 8;
/** Natural ground the player may be (re)spawned on. */
const SPAWN_GROUND = new Set([B.GRASS_BLOCK, B.SAND, B.RED_SAND, B.SNOW_BLOCK, B.DIRT, B.COARSE_DIRT, B.PODZOL, B.STONE, B.GRAVEL, B.TERRACOTTA_BLOCK]);

/**
 * The integrated (authoritative) game server. Every gameplay mutation -
 * breaking, placing, inventory moves, crafting, eating, damage - is validated
 * and applied here, never directly by client code. Nothing assumes a single
 * player: every player has their own stats, menu, tracked entities and
 * teleport counter, and a dedicated multiplayer server reuses this class with
 * network transports instead of direct callbacks.
 */
export class GameServer {
  readonly players = new Map<string, ServerPlayer>();
  tickCount = 0;
  /** Fluids, neighbour updates, random ticks and weather. */
  readonly sim: WorldSim;
  readonly entities: EntityManager;
  readonly blockEntities: BlockEntityManager;
  /** World spawn: new and respawning players appear here. */
  spawn: { x: number; y: number; z: number };
  private rng: Random;
  /** Positions whose removal must not drop loot (the other half of a broken double plant). */
  private noDrop = new Set<string>();
  private _difficulty: Difficulty;
  /** A locked difficulty cannot be changed (vanilla "Lock World Difficulty"; always locked in Hardcore). */
  difficultyLocked: boolean;

  constructor(readonly world: World, opts: {
    weather?: WeatherState; time?: TimeState; seed?: number; spawn?: { x: number; y: number; z: number } | null;
    difficulty?: Difficulty; difficultyLocked?: boolean;
  } = {}) {
    this._difficulty = opts.difficulty ?? 'normal';
    this.difficultyLocked = !!opts.difficultyLocked;
    this.sim = new WorldSim(world, () => [...this.players.values()], opts.weather, opts.seed, opts.time);
    this.sim.onLightning = (x, y, z) => this.lightning(x, y, z);
    this.sim.onWeatherChanged = (w) => {
      for (const p of this.players.values()) p.send({ t: 'weather', raining: w.raining, thundering: w.thundering });
    };
    this.sim.difficultyId = DIFFICULTIES.indexOf(this._difficulty);
    // Burnt blocks leave no loot.
    this.sim.removeWithoutLoot = (x, y, z) => {
      const k = `${x},${y},${z}`;
      this.noDrop.add(k);
      this.world.setBlock(x, y, z, AIR);
      this.noDrop.delete(k);
    };
    this.rng = new Random((opts.seed ?? 1) ^ 0x17e3);
    this.spawn = opts.spawn ?? { x: 0.5, y: 100, z: 0.5 };
    const rand = () => this.rng.next();
    this.entities = new EntityManager(world, rand);
    this.blockEntities = new BlockEntityManager(world);
    this.blockEntities.spill = (x, y, z, s) => this.entities.popResource(x, y, z, s);
    // Entities and block entities live in chunks: restore on load, store on unload.
    world.onChunkAdded((c) => { this.entities.chunkLoaded(c); this.blockEntities.chunkLoaded(c); });
    world.onChunkRemoved((c) => { this.entities.storeInChunk(c, true); this.blockEntities.storeInChunk(c, true); });
    // Plants that lose their support or are washed away by water drop their loot.
    world.onBlockChanged((ch) => {
      const def = getBlock(ch.prev);
      if (def.survive === 'none' || def.fluid || FIRE_AGE[ch.prev] >= 0) return;
      if (ch.id !== AIR && FLUID_KIND[ch.id] !== FLUID_WATER) return;
      const k = `${ch.x},${ch.y},${ch.z}`;
      if (this.noDrop.delete(k)) return;
      this.breakFx(ch.x, ch.y, ch.z, ch.prev);
      if (def.survive === 'double_upper') return; // the lower half carries the loot
      for (const s of lootFor(ch.prev, null, rand)) this.entities.popResource(ch.x, ch.y, ch.z, s);
    });
  }

  /** Store every loaded chunk's entities and block entities before a save. */
  prepareSave(): void {
    for (const c of this.world.allChunks()) {
      this.entities.storeInChunk(c, false);
      this.blockEntities.storeInChunk(c, false);
    }
  }

  get difficulty(): Difficulty {
    return this._difficulty;
  }

  /** Change the world difficulty for everyone (returns false when locked). */
  setDifficulty(d: Difficulty): boolean {
    if (this.difficultyLocked && d !== this._difficulty) return false;
    this._difficulty = d;
    this.sim.difficultyId = DIFFICULTIES.indexOf(d);
    for (const p of this.players.values()) {
      p.stats.difficulty = d;
      p.send({ t: 'difficulty', difficulty: d, locked: this.difficultyLocked });
    }
    return true;
  }

  addPlayer(p: ServerPlayer): void {
    this.players.set(p.id, p);
    p.stats.difficulty = this._difficulty;
    p.send({ t: 'difficulty', difficulty: this._difficulty, locked: this.difficultyLocked });
    // A stack carried when the game was saved goes back into the inventory.
    const left = p.inventory.returnCursor();
    if (left > 0) this.markInv(p);
    p.send({ t: 'weather', raining: this.sim.weather.raining, thundering: this.sim.weather.thundering });
    this.sendTime(p);
    p.sent.invDirty = true;
    this.flush(p);
    if (p.stats.dead) p.send({ t: 'death', message: deathMessage(p.name, 'generic', 0) });
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.closeMenu(p, false);
    this.players.delete(id);
  }

  tick(): void {
    this.tickCount++;
    this.sim.tick();
    this.blockEntities.tick();
    this.entities.tick();
    for (const p of this.players.values()) this.tickPlayer(p);
    this.syncEntities();
    // The clock, once a second (vanilla ServerLevel sends time every 20 ticks).
    if (this.tickCount % 20 === 0) for (const p of this.players.values()) this.sendTime(p);
    for (const p of this.players.values()) this.flush(p);
  }

  private sendTime(p: ServerPlayer): void {
    p.send({ t: 'time', dayTime: this.sim.time.day, gameTime: this.sim.time.game });
  }

  /** Set the day clock (the /time set command; tests). */
  setDayTime(day: number): void {
    this.sim.time.day = Math.max(0, Math.floor(day));
    for (const p of this.players.values()) this.sendTime(p);
  }

  /**
   * A lightning bolt (vanilla LightningBolt): on Normal and Hard it sets fire
   * where it strikes and to up to four cells around; it hurts and ignites
   * players within 3 blocks and burns up items. Everyone in range sees it.
   */
  lightning(x: number, y: number, z: number): void {
    const w = this.world;
    if (this._difficulty === 'normal' || this._difficulty === 'hard') {
      const light = (fx: number, fy: number, fz: number) => {
        if (w.getBlock(fx, fy, fz) !== AIR) return;
        const f = fireStateAt(w, fx, fy, fz, 0);
        if (f >= 0) w.setBlock(fx, fy, fz, f);
      };
      light(x, y, z);
      for (let i = 0; i < 4; i++) light(x + this.rng.nextInt(3) - 1, y + this.rng.nextInt(3) - 1, z + this.rng.nextInt(3) - 1);
    }
    const cx = x + 0.5, cz = z + 0.5;
    for (const p of this.players.values()) {
      if (p.stats.dead) continue;
      if (Math.abs(p.x - cx) <= 3.3 && Math.abs(p.z - cz) <= 3.3 && p.y + poseHeight(p.sneaking) >= y - 3 && p.y <= y + 6 + 3) {
        if (p.gameMode !== 'creative') p.stats.ignite(160);
        this.damage(p, 5, 'lightning');
      }
    }
    for (const e of this.entities.items.values()) {
      if (Math.abs(e.x - cx) <= 3.3 && Math.abs(e.z - cz) <= 3.3 && e.y >= y - 3 && e.y <= y + 9) {
        this.entities.burnedThisTick.push(e.x, e.y, e.z);
        this.entities.remove(e);
      }
    }
    const seed = this.rng.nextInt(0x7fffffff);
    for (const p of this.players.values()) {
      // Vanilla: everyone within render range sees the bolt (thunder is heard everywhere).
      if ((p.x - cx) ** 2 + (p.z - cz) ** 2 <= 512 * 512) p.send({ t: 'lightning', x: cx, y, z: cz, seed });
    }
  }

  handle(playerId: string, msg: ClientMessage): void {
    const p = this.players.get(playerId);
    if (!p) return;
    this.handleMessage(p, msg);
    this.flush(p);
  }

  private handleMessage(p: ServerPlayer, msg: ClientMessage): void {
    if (p.stats.dead && msg.t !== 'respawn' && msg.t !== 'move' && msg.t !== 'closeInventory') return;
    switch (msg.t) {
      case 'move':
        this.handleMove(p, msg);
        return;
      case 'selectSlot':
        p.inventory.select(msg.slot);
        if (p.using && p.using.slot !== p.inventory.selected) this.stopUsing(p, false);
        return;
      case 'startBreak':
        p.breaking = { x: msg.x, y: msg.y, z: msg.z, startTick: this.tickCount };
        return;
      case 'extinguish':
        this.extinguish(p, msg.x, msg.y, msg.z);
        return;
      case 'abortBreak':
        p.breaking = null;
        return;
      case 'breakBlock':
        this.breakBlock(p, msg.x, msg.y, msg.z);
        return;
      case 'placeBlock':
        this.useOnBlock(p, msg.x, msg.y, msg.z, msg.face);
        return;
      case 'pickBlock':
        this.pickBlock(p, msg.x, msg.y, msg.z);
        return;
      case 'openInventory':
        this.closeMenu(p, false);
        this.openMenu(p, new CraftingMenu(this.menuOwner(p), 2));
        return;
      case 'inventoryClick':
        if (p.menu) {
          p.menu.click(msg.slot, msg.button, msg.shift);
          p.sent.menuDirty = true;
        } else if (msg.slot === SLOT_OUTSIDE) {
          const c = p.inventory.cursor;
          if (c) {
            if (msg.button === 0) { this.throwItem(p, c); p.inventory.cursor = null; } else { this.throwItem(p, copyStack(c, 1)); c.count--; if (c.count <= 0) p.inventory.cursor = null; }
          }
        } else p.inventory.click(msg.slot, msg.button, msg.shift);
        this.markInv(p);
        return;
      case 'closeInventory':
        this.closeMenu(p, false);
        this.returnCursor(p);
        return;
      case 'creativeSetSlot':
        if (p.gameMode !== 'creative') return this.reject(p, msg.t, 'not creative');
        p.inventory.setSlot(msg.slot, msg.stack);
        this.markInv(p);
        return;
      case 'creativeSetCursor':
        if (p.gameMode !== 'creative') return this.reject(p, msg.t, 'not creative');
        p.inventory.setCursor(msg.stack);
        this.markInv(p);
        return;
      case 'drop': {
        const inv = p.inventory, s = inv.selectedStack();
        if (!s) return;
        const n = msg.all ? s.count : 1;
        const thrown = copyStack(s, n);
        inv.removeFromSlot(inv.selected, n);
        this.throwItem(p, thrown);
        if (p.using && !inv.selectedStack()) this.stopUsing(p, false);
        this.markInv(p);
        return;
      }
      case 'startUse':
        this.startUsing(p);
        return;
      case 'stopUse':
        if (p.using) this.stopUsing(p, false);
        return;
      case 'respawn':
        if (p.stats.dead) this.respawn(p);
        return;
      case 'setDifficulty':
        if (!p.op) { this.reject(p, 'setDifficulty', 'not an operator'); return; }
        if (!DIFFICULTY_SET.has(msg.difficulty) || !this.setDifficulty(msg.difficulty)) this.reject(p, 'setDifficulty', 'difficulty is locked');
        return;
    }
  }

  // --- Movement, falling and exhaustion -------------------------------------

  private handleMove(p: ServerPlayer, msg: Extract<ClientMessage, { t: 'move' }>): void {
    if (![msg.x, msg.y, msg.z, msg.yaw, msg.pitch].every(Number.isFinite)) return;
    if ((msg.tp ?? 0) !== p.teleportId) return; // sent before a teleport
    const dx = msg.x - p.x, dy = msg.y - p.y, dz = msg.z - p.z;
    p.x = msg.x; p.y = msg.y; p.z = msg.z; p.yaw = msg.yaw; p.pitch = msg.pitch;
    p.onGround = msg.onGround;
    p.flying = msg.flying && p.gameMode === 'creative';
    if (p.stats.dead) return;
    const creative = p.gameMode === 'creative';
    p.sprinting = !!msg.sprinting && p.stats.canSprint(creative);
    p.sneaking = !!msg.sneaking && !p.flying;
    const inWater = isInWater(this.world, p);
    // Water and climbing vines break a fall.
    const fall = p.stats.updateFall(dy, p.onGround, { inWater: inWater || isClimbing(this.world, p), flying: p.flying });
    if (fall > 0) {
      const lastFall = p.stats.lastFall;
      this.damage(p, fall, 'fall');
      p.stats.lastFall = lastFall;
    }
    if (creative) return;
    // Vanilla Player.checkMovementStatistics exhaustion (ignore implausible jumps such as teleports).
    const horiz = Math.hypot(dx, dz);
    if (horiz < 2) {
      if (inWater) p.stats.addExhaustion(0.01 * Math.hypot(horiz, dy));
      else if (p.sprinting && p.onGround) p.stats.addExhaustion(0.1 * horiz);
    }
    if (msg.jumped) p.stats.addExhaustion(p.sprinting ? 0.2 : 0.05);
  }

  // --- Survival ---------------------------------------------------------------

  /** What the player's body is touching, for damage and fire (vanilla baseTick checks). */
  survivalEnv(p: ServerPlayer): SurvivalEnv {
    const w = this.world;
    const ey = p.y + eyeHeight(p.sneaking);
    const ex = Math.floor(p.x), eyb = Math.floor(ey), ez = Math.floor(p.z);
    const eyeId = w.getBlock(ex, eyb, ez);
    let eyesInWater = false;
    if (FLUID_KIND[eyeId] === FLUID_WATER) {
      const full = FLUID_KIND[w.getBlock(ex, eyb + 1, ez)] === FLUID_WATER;
      eyesInWater = ey - eyb < (full ? 1 : fluidSurface(eyeId));
    }
    const h = PLAYER_WIDTH / 2;
    // Suffocation: a 0.8-wide slice at eye height inside a suffocating block (vanilla isInWall).
    let inWall = false;
    if (!p.flying || p.gameMode !== 'creative') {
      const r = h * 0.8;
      for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
        const id = w.getBlock(Math.floor(p.x + ox), eyb, Math.floor(p.z + oz));
        if (IS_SOLID[id] && IS_OPAQUE[id] && getBlock(id).collisionBox?.[4] === 1) { inWall = true; break; }
      }
    }
    // Cactus: any cactus cell overlapping the body (its collision box is inset, so touching counts).
    // Fire: any fire cell the body overlaps (vanilla entityInside).
    let touchingCactus = false, inFire = false;
    const e = 1e-7;
    for (let y = Math.floor(p.y + e); y <= Math.floor(p.y + poseHeight(p.sneaking) - e); y++) {
      for (let z = Math.floor(p.z - h + e); z <= Math.floor(p.z + h - e); z++) {
        for (let x = Math.floor(p.x - h + e); x <= Math.floor(p.x + h - e); x++) {
          const id = w.getBlock(x, y, z);
          if (id === CACTUS) touchingCactus = true;
          else if (FIRE_AGE[id] >= 0) inFire = true;
        }
      }
    }
    const headY = Math.floor(p.y + poseHeight(p.sneaking));
    const inRain = this.sim.precipitationAt(ex, headY, ez) === 'rain' && w.getHeight(ex, ez) <= headY;
    return {
      eyesInWater, inWater: isInWater(w, p), inLava: !p.flying && isInLava(w, p), inFire, inRain, inWall, touchingCactus,
      belowWorld: p.y < -64,
    };
  }

  /** Deal damage through the player's stats; reports it and handles death. */
  damage(p: ServerPlayer, amount: number, cause: DamageCause): number {
    const dealt = p.stats.hurt(amount, cause, p.gameMode === 'creative');
    if (dealt > 0) {
      p.send({ t: 'hurt', amount: dealt, cause });
      if (p.stats.dead) this.die(p);
    }
    return dealt;
  }

  private tickPlayer(p: ServerPlayer): void {
    const st = p.stats;
    if (!st.dead && this.world.isLoadedAt(p.x, p.z)) {
      st.tick(this.survivalEnv(p), p.gameMode === 'creative', (a, c) => { this.damage(p, a, c); });
    } else if (st.dead) st.deathTime++;
    if (p.using) this.tickUsing(p);
    if (!st.dead) this.pickUpItems(p);
    if (p.menu && !p.menu.stillValid()) this.closeMenu(p, true);
    if (p.menu instanceof FurnaceMenu && p.menu.furnace.version !== p.sent.menuVersion) p.sent.menuDirty = true;
  }

  private die(p: ServerPlayer): void {
    const st = p.stats;
    this.closeMenu(p, false);
    p.using = null;
    p.breaking = null;
    // Everything the player carried scatters around them (vanilla Inventory.dropAll).
    const inv = p.inventory;
    if (inv.cursor) { this.throwItem(p, inv.cursor, true); inv.cursor = null; }
    for (let i = 0; i < inv.slots.length; i++) {
      const s = inv.slots[i];
      if (s) { this.throwItem(p, s, true); inv.slots[i] = null; }
    }
    this.markInv(p);
    p.send({ t: 'death', message: deathMessage(p.name, st.lastCause, st.lastFall) });
  }

  respawn(p: ServerPlayer): void {
    p.stats.reset();
    const s = this.world.isLoadedAt(this.spawn.x, this.spawn.z) ? this.findSpawnPoint(Math.floor(this.spawn.x), Math.floor(this.spawn.z)) : this.spawn;
    this.teleport(p, s.x, s.y, s.z);
  }

  teleport(p: ServerPlayer, x: number, y: number, z: number, yaw?: number): void {
    p.teleportId++;
    p.x = x; p.y = y; p.z = z;
    if (yaw !== undefined) p.yaw = yaw;
    p.stats.fallDistance = 0;
    p.send({ t: 'teleport', x, y, z, yaw, tp: p.teleportId });
  }

  /** Find a dry, open surface near (x, z) to stand on (needs the area loaded). */
  findSpawnPoint(x: number, z: number): { x: number; y: number; z: number } {
    const w = this.world;
    for (let r = 0; r <= 8; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const px = x + dx, pz = z + dz;
        let y = WORLD_HEIGHT - 1;
        // Skip air and plants (grass, flowers, snow layers); stop at fluids and solid blocks.
        while (y > 0) {
          const id = w.getBlock(px, y, pz);
          if (IS_SOLID[id] || FLUID_KIND[id]) break;
          y--;
        }
        if (!SPAWN_GROUND.has(w.getBlock(px, y, pz))) continue;
        const a = w.getBlock(px, y + 1, pz), b2 = w.getBlock(px, y + 2, pz);
        if (!IS_SOLID[a] && !FLUID_KIND[a] && !IS_SOLID[b2] && !FLUID_KIND[b2]) return { x: px + 0.5, y: y + 1, z: pz + 0.5 };
      }
    }
    const h = Math.max(w.getHeight(x, z), SEA_LEVEL + 1);
    return { x: x + 0.5, y: h + 1, z: z + 0.5 };
  }

  // --- Eating -------------------------------------------------------------------

  private startUsing(p: ServerPlayer): void {
    const s = p.inventory.selectedStack();
    const food = s ? getItem(s.item)?.food : null;
    if (!s || !food || !p.stats.canEat(p.gameMode === 'creative')) {
      p.send({ t: 'useFinished', done: false });
      return;
    }
    p.using = { slot: p.inventory.selected, item: s.item, ticks: 0 };
  }

  private stopUsing(p: ServerPlayer, done: boolean): void {
    p.using = null;
    p.send({ t: 'useFinished', done });
  }

  private tickUsing(p: ServerPlayer): void {
    const u = p.using!;
    const s = p.inventory.slots[u.slot];
    if (p.inventory.selected !== u.slot || !s || s.item !== u.item) { this.stopUsing(p, false); return; }
    if (++u.ticks < EAT_TICKS) return;
    const food = getItem(s.item)?.food;
    if (food) {
      p.stats.eat(food.nutrition, food.saturationModifier);
      if (p.gameMode !== 'creative') {
        p.inventory.removeFromSlot(u.slot, 1);
        if (food.remainder) {
          if (!p.inventory.slots[u.slot]) p.inventory.slots[u.slot] = { item: food.remainder, count: 1 };
          else {
            const left = p.inventory.add(food.remainder, 1);
            if (left > 0) this.throwItem(p, { item: food.remainder, count: left });
          }
        }
        this.markInv(p);
      }
    }
    this.stopUsing(p, true);
  }

  // --- Items in the world ------------------------------------------------------

  /**
   * Throw a stack from the player's eyes (vanilla Player.drop): forward along
   * the view, or scattered in every direction when `around` (death).
   */
  throwItem(p: ServerPlayer, stack: ItemStack, around = false): ItemEntity | null {
    const r = () => this.rng.next();
    let v: [number, number, number];
    if (around) {
      const f = r() * 0.5, g = r() * Math.PI * 2;
      v = [-Math.sin(g) * f, 0.2, Math.cos(g) * f];
    } else {
      const cp = Math.cos(p.pitch), k = r() * Math.PI * 2, l = 0.02 * r();
      v = [-Math.sin(p.yaw) * cp * 0.3 + Math.cos(k) * l, Math.sin(p.pitch) * 0.3 + 0.1 + (r() - r()) * 0.1, -Math.cos(p.yaw) * cp * 0.3 + Math.sin(k) * l];
    }
    return this.entities.spawnItem(p.x, p.y + eyeHeight(p.sneaking) - 0.3, p.z, stack, v, PICKUP_DELAY_THROWN);
  }

  /** Pick up items touching the player's box grown by (1, 0.5, 1) (vanilla Player.aiStep). */
  private pickUpItems(p: ServerPlayer): void {
    const h = PLAYER_WIDTH / 2;
    for (const e of this.entities.itemsTouching(p.x - h - 1, p.y - 0.5, p.z - h - 1, p.x + h + 1, p.y + poseHeight(p.sneaking) + 0.5, p.z + h + 1)) {
      if (e.pickupDelay > 0) continue;
      const before = e.stack.count;
      const left = p.inventory.addStack(e.stack);
      if (left === before) continue;
      for (const o of this.players.values()) if (o.tracked.has(e.id)) o.send({ t: 'itemPickup', id: e.id, playerId: p.id, count: before - left });
      if (left <= 0) this.entities.remove(e);
      else { e.stack.count = left; e.stackChanged = true; }
      this.markInv(p);
    }
  }

  /**
   * Tell every player about the item entities near them: spawns, moves,
   * stack changes and removals. Each player tracks their own set.
   */
  private syncEntities(): void {
    const items = this.entities.items;
    const range2 = ITEM_TRACKING_RANGE * ITEM_TRACKING_RANGE;
    const moved: ItemEntity[] = [];
    for (const e of items.values()) {
      if (Math.abs(e.x - e.sentX) + Math.abs(e.y - e.sentY) + Math.abs(e.z - e.sentZ) > 1e-4) moved.push(e);
    }
    for (const p of this.players.values()) {
      const removed: number[] = [];
      for (const id of p.tracked) {
        const e = items.get(id);
        if (!e || (e.x - p.x) ** 2 + (e.z - p.z) ** 2 > range2 * 1.1) { p.tracked.delete(id); removed.push(id); }
      }
      if (removed.length) p.send({ t: 'entityRemove', ids: removed });
      for (const e of items.values()) {
        if (p.tracked.has(e.id)) {
          if (e.stackChanged) p.send({ t: 'entityAdd', entity: e.state() });
          continue;
        }
        if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 > range2) continue;
        p.tracked.add(e.id);
        p.send({ t: 'entityAdd', entity: e.state() });
      }
      const data: number[] = [];
      for (const e of moved) if (p.tracked.has(e.id)) data.push(e.id, e.x, e.y, e.z);
      if (data.length) p.send({ t: 'entityMoves', data });
    }
    for (const e of moved) { e.sentX = e.x; e.sentY = e.y; e.sentZ = e.z; }
    for (const e of items.values()) e.stackChanged = false;
    this.entities.removedThisTick.length = 0;
    const burned = this.entities.burnedThisTick;
    for (let i = 0; i < burned.length; i += 3) this.fx('itemBurn', burned[i], burned[i + 1], burned[i + 2]);
    burned.length = 0;
  }

  // --- Menus -------------------------------------------------------------------

  private menuOwner(p: ServerPlayer): MenuOwner {
    return {
      inventory: p.inventory,
      drop: (s) => { this.throwItem(p, s); },
      onCrafted: () => { this.markInv(p); },
    };
  }

  private openMenu(p: ServerPlayer, menu: Menu): void {
    p.menu = menu;
    p.sent.menuDirty = true;
    this.markInv(p);
  }

  /** Close the player's menu; `notify` tells the client (the server closed it). */
  closeMenu(p: ServerPlayer, notify: boolean): void {
    if (!p.menu) return;
    p.menu.close();
    p.menu = null;
    p.sent.menuDirty = false;
    this.returnCursor(p);
    if (notify) p.send({ t: 'menu', menu: null });
    this.markInv(p);
  }

  private returnCursor(p: ServerPlayer): void {
    const c = p.inventory.cursor;
    if (!c) return;
    const left = p.inventory.returnCursor();
    if (left > 0) this.throwItem(p, copyStack(c, left));
    this.markInv(p);
  }

  private nearBlock(p: ServerPlayer, x: number, y: number, z: number): boolean {
    return (p.x - x - 0.5) ** 2 + (p.y + eyeHeight(p.sneaking) - y - 0.5) ** 2 + (p.z - z - 0.5) ** 2 <= MENU_RANGE * MENU_RANGE;
  }

  /** Open the menu of a crafting table or furnace. Returns false when the block has none. */
  private openBlockMenu(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(x, y, z);
    const kind = getBlock(id).menu;
    if (!kind) return false;
    this.closeMenu(p, false);
    if (kind === 'crafting') {
      this.openMenu(p, new CraftingMenu(this.menuOwner(p), 3, () => this.world.getBlock(x, y, z) === id && this.nearBlock(p, x, y, z) && !p.stats.dead));
    } else {
      const f = this.blockEntities.furnaceAt(x, y, z, true);
      if (!f) return false;
      this.openMenu(p, new FurnaceMenu(this.menuOwner(p), f, () => this.nearBlock(p, x, y, z) && !p.stats.dead));
    }
    return true;
  }

  // --- Sending ------------------------------------------------------------------

  private markInv(p: ServerPlayer): void {
    p.sent.invDirty = true;
  }

  /** Send whatever changed for this player: inventory, open menu and stats. */
  private flush(p: ServerPlayer): void {
    if (p.sent.invDirty) {
      p.sent.invDirty = false;
      p.send({ t: 'inventory', inventory: p.inventory.snapshot() });
    }
    if (p.sent.menuDirty && p.menu) {
      p.sent.menuDirty = false;
      const snap: MenuSnapshot = p.menu.snapshot();
      if (p.menu instanceof FurnaceMenu) p.sent.menuVersion = p.menu.furnace.version;
      p.send({ t: 'menu', menu: snap });
    }
    const stats = p.stats.snapshot();
    if (PlayerStats.differs(stats, p.sent.stats)) {
      p.sent.stats = stats;
      p.send({ t: 'stats', stats });
    }
  }

  private reject(p: ServerPlayer, action: ClientMessage['t'], reason: string): void {
    p.send({ t: 'actionRejected', action, reason });
  }

  private inReach(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const ex = p.x, ey = p.y + eyeHeight(p.sneaking), ez = p.z;
    const dx = x + 0.5 - ex, dy = y + 0.5 - ey, dz = z + 0.5 - ez;
    // Distance to block centre; allow the half-diagonal of the block as slack.
    return Math.sqrt(dx * dx + dy * dy + dz * dz) <= reachFor(p.gameMode) + 0.87 + 0.5;
  }

  // --- Blocks -------------------------------------------------------------------

  breakBlock(p: ServerPlayer, x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(x, y, z);
    const def = getBlock(id);
    if (id === AIR || !def.selectable) return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'breakBlock', 'out of reach'); return false; }
    const held = p.inventory.selectedStack();
    const heldDef = held ? getItem(held.item) : undefined;
    // Vanilla: creative players holding a sword cannot break blocks.
    if (p.gameMode === 'creative' && heldDef?.tool?.kind === 'sword') return false;
    if (p.gameMode === 'survival') {
      if (def.hardness < 0) { this.reject(p, 'breakBlock', 'unbreakable'); return false; }
      // Best case (on the ground, dry) so latency and jumping never refuse a legitimate break.
      const needed = breakTicks(id, 'survival', true, false, held?.item ?? null);
      const b = p.breaking;
      const started = b && b.x === x && b.y === y && b.z === z ? b.startTick : null;
      // Allow generous slack for latency, but refuse instamining.
      if (needed > 1 && (started === null || this.tickCount - started < Math.floor(needed * 0.7))) {
        this.reject(p, 'breakBlock', 'too fast');
        return false;
      }
    }
    // Breaking either half of a two-tall plant removes the other without a second drop.
    let lootId = id, lootY = y;
    if (def.survive === 'double_upper' || def.survive === 'double_lower') {
      const oy = def.survive === 'double_upper' ? y - 1 : y + 1;
      if (this.world.getBlock(x, oy, z) === partnerOf(id)) {
        this.noDrop.add(`${x},${oy},${z}`);
        if (def.survive === 'double_upper') { lootId = partnerOf(id); lootY = oy; }
      }
    }
    // Our own removal must not count as a "lost its support" drop.
    this.noDrop.add(`${x},${y},${z}`);
    const ok = this.world.setBlock(x, y, z, AIR);
    this.noDrop.clear();
    if (!ok) return false;
    p.breaking = null;
    this.breakFx(x, y, z, id);
    if (p.gameMode === 'survival') {
      for (const s of lootFor(lootId, held?.item ?? null, () => this.rng.next())) this.entities.popResource(x, lootY, z, s);
      p.stats.addExhaustion(0.005);
      if (held && heldDef) this.damageHeldItem(p, durabilityCost(id, heldDef));
    }
    // Plants that lose their support, fluids that can now flow, etc. are
    // handled by the world simulation's neighbour updates.
    return true;
  }

  /** Punch out a fire (vanilla: clicking the block it burns on). */
  extinguish(p: ServerPlayer, x: number, y: number, z: number): boolean {
    if (p.stats.dead || FIRE_AGE[this.world.getBlock(x, y, z)] < 0) return false;
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'extinguish', 'out of reach'); return false; }
    this.world.setBlock(x, y, z, AIR);
    this.fx('extinguish', x + 0.5, y + 0.5, z + 0.5);
    return true;
  }

  /** Tell players within 64 blocks about an effect (particles, later sounds). */
  fx(kind: FxKind, x: number, y: number, z: number): void {
    for (const o of this.players.values()) {
      const dx = o.x - x, dy = o.y - y, dz = o.z - z;
      if (dx * dx + dy * dy + dz * dz <= 64 * 64) o.send({ t: 'fx', kind, x, y, z });
    }
  }

  /** Tell nearby players a block was destroyed so they show its break particles. */
  private breakFx(x: number, y: number, z: number, id: number): void {
    const name = getBlock(id).name;
    for (const o of this.players.values()) {
      const dx = o.x - x, dy = o.y - y, dz = o.z - z;
      if (dx * dx + dy * dy + dz * dz <= 64 * 64) o.send({ t: 'blockBreakFx', x, y, z, id: name });
    }
  }

  /** Wear the selected tool; it breaks when its durability runs out. */
  private damageHeldItem(p: ServerPlayer, amount: number): void {
    const inv = p.inventory, s = inv.selectedStack();
    const def = s ? getItem(s.item) : undefined;
    if (!s || !def || amount <= 0 || def.maxDamage <= 0 || p.gameMode === 'creative') return;
    s.damage = (s.damage ?? 0) + amount;
    if (s.damage >= def.maxDamage) {
      inv.slots[inv.selected] = null;
      p.send({ t: 'toolBroke', item: s.item });
    }
    this.markInv(p);
  }

  /** Where a block would go when using the item on (x,y,z) face `face`. */
  placementTarget(x: number, y: number, z: number, face: number): [number, number, number] {
    if (getBlock(this.world.getBlock(x, y, z)).replaceable) return [x, y, z];
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
    return [x + n[0], y + n[1], z + n[2]];
  }

  /** Right-click on a block: open its menu, or place the held block. */
  useOnBlock(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    // Sneaking with an item in hand uses the item instead of opening the block (vanilla).
    const bypass = p.sneaking && p.inventory.selectedStack() !== null;
    if (getBlock(this.world.getBlock(x, y, z)).menu && !bypass) {
      if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
      return this.openBlockMenu(p, x, y, z);
    }
    return this.placeBlock(p, x, y, z, face);
  }

  placeBlock(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const stack = p.inventory.selectedStack();
    const item = stack ? getItem(stack.item) : undefined;
    if (item?.use === 'ignite') return this.ignite(p, x, y, z, face);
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
    // Furnaces face the player (vanilla: the opposite of the horizontal look direction).
    if (def.menu === 'furnace') {
      const lx = -Math.sin(p.yaw), lz = -Math.cos(p.yaw);
      const facing = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 'west' : 'east') : (lz > 0 ? 'north' : 'south');
      def = BLOCKS[furnaceFacing(facing)];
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
        if (other.stats.dead) continue;
        const h = PLAYER_WIDTH / 2;
        const pb = { minX: other.x - h, minY: other.y, minZ: other.z - h, maxX: other.x + h, maxY: other.y + poseHeight(other.sneaking), maxZ: other.z + h };
        if (boxesIntersect(box, pb)) { this.reject(p, 'placeBlock', 'player in the way'); return false; }
      }
    }
    // Replacing a plant (tall grass) does not drop it.
    if (existing !== AIR) this.noDrop.add(`${tx},${ty},${tz}`);
    const ok = this.world.setBlock(tx, ty, tz, def.id);
    this.noDrop.clear();
    if (!ok) return false;
    if (upper >= 0) this.world.setBlock(tx, ty + 1, tz, upper);
    if (p.gameMode === 'survival') {
      p.inventory.removeFromSlot(p.inventory.selected, 1);
      this.markInv(p);
    }
    return true;
  }

  /** Flint and steel: set fire to the cell in front of the clicked face (vanilla FlintAndSteelItem.useOn). */
  ignite(p: ServerPlayer, x: number, y: number, z: number, face: number): boolean {
    const clicked = this.world.getBlock(x, y, z);
    if (clicked === AIR || !getBlock(clicked).selectable) { this.reject(p, 'placeBlock', 'no target'); return false; }
    if (!this.inReach(p, x, y, z)) { this.reject(p, 'placeBlock', 'out of reach'); return false; }
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][face] ?? [0, 1, 0];
    const tx = x + n[0], ty = y + n[1], tz = z + n[2];
    if (ty < 0 || ty >= WORLD_HEIGHT || !this.world.isLoadedAt(tx, tz) || this.world.getBlock(tx, ty, tz) !== AIR) { this.reject(p, 'placeBlock', 'occupied'); return false; }
    const fire = fireStateAt(this.world, tx, ty, tz, 0);
    if (fire < 0) { this.reject(p, 'placeBlock', 'cannot burn here'); return false; }
    this.world.setBlock(tx, ty, tz, fire);
    this.fx('ignite', tx + 0.5, ty + 0.5, tz + 0.5);
    if (p.gameMode === 'survival') this.damageHeldItem(p, 1);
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
    this.markInv(p);
  }

  /**
   * The player's inventory as it should be saved: the carried stack and any
   * items in an open crafting grid are folded back in.
   */
  savedInventory(p: ServerPlayer): ReturnType<Inventory['snapshot']> {
    const inv = new Inventory();
    inv.load(p.inventory.snapshot());
    const extra: ItemStack[] = [];
    if (p.menu instanceof CraftingMenu) for (let i = 1; i < p.menu.slots.length; i++) { const s = p.menu.slots[i]; if (s) extra.push(copyStack(s)); }
    for (const s of extra) {
      const left = inv.addStack(s);
      if (left > 0 && !inv.cursor) inv.cursor = copyStack(s, left);
    }
    return inv.snapshot();
  }
}

export function blockNameValid(name: string): boolean {
  return !!blockByName(name);
}
