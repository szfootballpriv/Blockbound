import type { SavedCrew } from '../buddies/Crew';
import type { DimensionState } from '../server/Dimensions';
import type { SavedCommands } from '../server/commands/Commands';
import type { SavedWaypoints, SharedWaypoint } from '../game/waypoints';
import type { SpawnPoint } from '../server/GameServer';
import type { SavedMob } from '../server/mobs/Mob';
import type { TimeState, WeatherState } from '../server/WorldSim';
import type { Chunk } from '../world/Chunk';
import { decodeChunk, encodeChunk, type EncodedChunk } from './chunkCodec';
import type { InventorySnapshot, ItemStack } from '../inventory/Inventory';
import type { Difficulty, GameMode } from '../game/protocol';
import type { SavedStats } from '../server/PlayerStats';

/** 2: Stage 3 (player survival stats, dropped items and furnaces in chunks). */
export const SAVE_VERSION = 2;

export interface WorldMeta {
  id: string;
  name: string;
  seedText: string;
  seed: number;
  gameMode: GameMode;
  dimension: string;
  created: number;
  lastPlayed: number;
  /** Seconds spent in the world. */
  playTime: number;
  spawn: { x: number; y: number; z: number } | null;
  version: number;
  /** Terrain generator version (missing in Stage 1 saves, meaning 1). */
  generator?: number;
  /** A chest with first things is still to be put where it begins (vanilla's Bonus Chest). */
  bonusChest?: true;
  /**
   * Where people had been when structures came into this world (worlds made before Stage 10): none are put there (world/gen/structures).
   * Of a superflat world of one's own layers: these (world/gen/variants.ts).
   */
  explored?: string;
  /** Rain/thunder state and timers (missing = clear, timers start fresh). */
  weather?: WeatherState;
  /** World clock (day time and total ticks). */
  time?: TimeState;
  /** Ticks players spent near each chunk ("cx,cz"), for local difficulty (vanilla InhabitedTime). */
  inhabited?: Record<string, number>;
  /** The same and more for the other dimensions. */
  dimensions?: Record<string, DimensionState>;
  /** When the next wandering trader comes (vanilla WanderingTraderSpawnDelay and SpawnChance). */
  trader?: { delay: number; chance: number };
  /** World difficulty (missing in Stage 1-3 saves: normal). */
  difficulty?: Difficulty;
  /** Difficulty can no longer be changed (vanilla lock; always set in Hardcore). */
  difficultyLocked?: boolean;
  /** Hardcore world (vanilla): survival locked at Hard, and a death leaves the player spectating. */
  hardcore?: boolean;
  /** Game rules, scores, and whether commands may be used by whoever plays alone (missing: only in Creative worlds). */
  commands?: SavedCommands;
  /** Waypoints shared with everybody. */
  waypoints?: SharedWaypoint[];
  /** How many maces were ever crafted, for servers that allow only so many. */
  maces?: number;
  /** How many maps were ever begun: the next one's number. */
  maps?: number;
  /** Companions who play along (src/buddies). */
  crew?: SavedCrew;
}

export interface PlayerData {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  flying: boolean;
  inventory: InventorySnapshot;
  /** What is in their ender chest, 27 places (missing: nothing). */
  ender?: (ItemStack | null)[];
  /** They have come home from the End before (vanilla seenCredits). */
  sawCredits?: boolean;
  /** Health, food, air, fire (missing in Stage 1-2 saves: full health). */
  stats?: SavedStats;
  /** The dimension it is in (missing in saves from before there were others: the overworld). */
  dimension?: string;
  /** Above 0: it has just come through a portal and not been out of it since. */
  portalWait?: number;
  /** Respawn point: the head of the bed last slept in (null or missing: world spawn). */
  spawnPoint?: SpawnPoint | null;
  /** Given by `/tag`. */
  tags?: string[];
  waypoints?: SavedWaypoints;
  /** Parrots on the player's shoulders. */
  shoulders?: SavedMob[];
  /** The player's own game mode when it differs from the world's (spectator after a hardcore death). */
  gameMode?: GameMode;
}

interface StoredChunk extends EncodedChunk {
  key: string;
  worldId: string;
}

interface StoredPlayer extends PlayerData {
  worldId: string;
}

const DB_VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/** Under what the chunks of a dimension of a world are kept: those of the one the world begins in under its own id. */
export function chunkStorageId(worldId: string, dimension: string, main: string): string {
  return dimension === main ? worldId : `${worldId}/${dimension}`;
}

export function chunkStorageKey(worldId: string, cx: number, cz: number): string {
  return `${worldId}/${cx},${cz}`;
}

function worldRange(worldId: string): IDBKeyRange {
  return IDBKeyRange.bound(`${worldId}/`, `${worldId}/￿`);
}

const toText = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const VIEWS = { Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array, Uint8ClampedArray } as const;
function fromText(kind: string, text: string): ArrayBufferView {
  const s = atob(text), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return Object.hasOwn(VIEWS, kind) ? new VIEWS[kind as keyof typeof VIEWS](b.buffer) : b;
}

export function newWorldId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Persistent world storage on IndexedDB.
 *  - `worlds`  : world metadata (one record per world)
 *  - `players` : player state per world (position, rotation, inventory)
 *  - `chunks`  : every chunk that differs from generated terrain
 * Unmodified chunks are never stored: they are regenerated from the seed.
 */
export class WorldStorage {
  private constructor(private db: IDBDatabase, readonly persistent: boolean, private readonly again: () => Promise<IDBDatabase>) {}
  private closed = false;
  private opening: Promise<IDBDatabase> | null = null;

  /**
   * Browsers may close a database under a page that has it open (memory runs
   * short, the disk was away, the machine slept): then it is opened again.
   */
  private async start(stores: string | string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    try { return this.db.transaction(stores, mode); } catch (e) {
      if (this.closed || (e as DOMException)?.name !== 'InvalidStateError') throw e;
      this.db = await (this.opening ??= this.again().finally(() => { this.opening = null; }));
      return this.db.transaction(stores, mode);
    }
  }

  /**
   * Open the save database. Where the browser refuses IndexedDB (a sandboxed
   * frame, some private modes) the game still runs on an in-memory copy of
   * it, loaded only then: worlds play normally but are gone when the page closes.
   */
  static async open(name = 'blockbound'): Promise<WorldStorage> {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no IndexedDB');
      const open = () => WorldStorage.openWith(indexedDB, name);
      return new WorldStorage(await open(), true, open);
    } catch (e) {
      console.warn('IndexedDB unavailable; worlds will not be saved after this page closes', e);
      const { IDBFactory } = await import('fake-indexeddb');
      const factory = new IDBFactory(), open = () => WorldStorage.openWith(factory, name);
      return new WorldStorage(await open(), false, open);
    }
  }

  private static async openWith(factory: IDBFactory, name: string): Promise<IDBDatabase> {
    const open = factory.open(name, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('players')) db.createObjectStore('players', { keyPath: 'worldId' });
      if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: 'key' });
    };
    const db = await req(open);
    // Ask the browser not to evict saves under storage pressure (best effort).
    try { await navigator.storage?.persist?.(); } catch { /* ignore */ }
    return db;
  }

  close(): void {
    this.closed = true;
    this.db.close();
  }

  async listWorlds(): Promise<WorldMeta[]> {
    const tx = await this.start('worlds', 'readonly');
    const all = await req(tx.objectStore('worlds').getAll() as IDBRequest<WorldMeta[]>);
    return all.sort((a, b) => b.lastPlayed - a.lastPlayed);
  }

  async getWorld(id: string): Promise<WorldMeta | undefined> {
    const tx = await this.start('worlds', 'readonly');
    return req(tx.objectStore('worlds').get(id) as IDBRequest<WorldMeta | undefined>);
  }

  async saveWorld(meta: WorldMeta): Promise<void> {
    const tx = await this.start('worlds', 'readwrite');
    tx.objectStore('worlds').put(meta);
    await done(tx);
  }

  async deleteWorld(id: string): Promise<void> {
    const tx = await this.start(['worlds', 'players', 'chunks'], 'readwrite');
    tx.objectStore('worlds').delete(id);
    tx.objectStore('players').delete(id);
    tx.objectStore('players').delete(worldRange(id)); // (its maps)
    tx.objectStore('chunks').delete(worldRange(id));
    await done(tx);
  }

  async loadPlayer(worldId: string): Promise<PlayerData | undefined> {
    const tx = await this.start('players', 'readonly');
    return req(tx.objectStore('players').get(worldId) as IDBRequest<StoredPlayer | undefined>);
  }

  async savePlayer(worldId: string, data: PlayerData): Promise<void> {
    const tx = await this.start('players', 'readwrite');
    const rec: StoredPlayer = { ...data, worldId };
    tx.objectStore('players').put(rec);
    await done(tx);
  }

  /** The pictures of its maps lie beside the players. */
  async loadMap(worldId: string, id: number): Promise<string | null> {
    const tx = await this.start('players', 'readonly'), r = await req(tx.objectStore('players').get(`${worldId}/map:${id}`) as IDBRequest<{ map?: string } | undefined>);
    return r?.map ?? null;
  }
  async saveMaps(worldId: string, maps: readonly (readonly [id: number, map: string])[]): Promise<void> {
    const tx = await this.start('players', 'readwrite');
    for (const [id, map] of maps) tx.objectStore('players').put({ worldId: `${worldId}/map:${id}`, map });
    await done(tx);
  }

  /** Keys of every stored chunk for a world, used to decide load-vs-generate. */
  async listChunkKeys(worldId: string): Promise<Set<string>> {
    const tx = await this.start('chunks', 'readonly');
    const keys = await req(tx.objectStore('chunks').getAllKeys(worldRange(worldId)));
    return new Set(keys as string[]);
  }

  /** Saves the given chunks in a single transaction. */
  async saveChunks(worldId: string, chunks: Chunk[]): Promise<void> {
    if (chunks.length === 0) return;
    const tx = await this.start('chunks', 'readwrite');
    const store = tx.objectStore('chunks');
    for (const c of chunks) {
      const rec: StoredChunk = { ...encodeChunk(c), key: chunkStorageKey(worldId, c.cx, c.cz), worldId };
      store.put(rec);
    }
    await done(tx);
  }

  async loadChunk(worldId: string, cx: number, cz: number, hasSky = true): Promise<Chunk | null> {
    const tx = await this.start('chunks', 'readonly');
    const rec = await req(tx.objectStore('chunks').get(chunkStorageKey(worldId, cx, cz)) as IDBRequest<StoredChunk | undefined>);
    return rec ? decodeChunk(rec, hasSky) : null;
  }

  /** Everything of a world in one file (vanilla's Make Backup): its record, the player with the maps, and the chunks. */
  async backup(worldId: string): Promise<Blob> {
    const tx = await this.start(['worlds', 'players', 'chunks'], 'readonly'), range = worldRange(worldId);
    const [world, player, maps, chunks] = await Promise.all([
      req(tx.objectStore('worlds').get(worldId) as IDBRequest<WorldMeta | undefined>), req(tx.objectStore('players').get(worldId) as IDBRequest<StoredPlayer | undefined>),
      req(tx.objectStore('players').getAll(range) as IDBRequest<{ worldId: string; map?: string }[]>), req(tx.objectStore('chunks').getAll(range) as IDBRequest<StoredChunk[]>),
    ]);
    if (!world) throw new Error('This world is not there.');
    const text = JSON.stringify({ blockbound: SAVE_VERSION, world, player, maps, chunks }, (_, v: unknown) => (ArrayBuffer.isView(v) ? { $: v.constructor.name, b: toText(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) } : v));
    return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }
  /** A world from such a file, beside those there are. Says what is wrong with one that is none. */
  async restore(file: Blob): Promise<WorldMeta> {
    let d: { blockbound?: number; world?: WorldMeta; player?: StoredPlayer; maps?: { worldId: string; map?: string }[]; chunks?: StoredChunk[] };
    try {
      d = JSON.parse(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text(), (_, v: { $?: string; b?: string } | null) => (v && typeof v === 'object' && typeof v.$ === 'string' && typeof v.b === 'string' ? fromText(v.$, v.b) : v)) as typeof d;
    } catch { throw new Error('This file is not a backup of a world.'); }
    const old = d?.world?.id;
    if (!d || typeof d.blockbound !== 'number' || typeof old !== 'string' || typeof d.world!.seed !== 'number' || !Array.isArray(d.chunks)) throw new Error('This file is not a backup of a world.');
    if (d.blockbound > SAVE_VERSION) throw new Error('This backup is from a newer version of the game.');
    const id = newWorldId(), moved = (k: string) => (k.startsWith(old) ? id + k.slice(old.length) : k), world: WorldMeta = { ...d.world!, id, name: String(d.world!.name).slice(0, 32) };
    const tx = await this.start(['worlds', 'players', 'chunks'], 'readwrite');
    tx.objectStore('worlds').put(world);
    if (d.player) tx.objectStore('players').put({ ...d.player, worldId: id });
    for (const m of d.maps ?? []) if (m && typeof m.worldId === 'string' && m.worldId !== old) tx.objectStore('players').put({ ...m, worldId: moved(m.worldId) });
    for (const c of d.chunks) if (c && typeof c.key === 'string') tx.objectStore('chunks').put({ ...c, key: moved(c.key), worldId: moved(c.worldId) });
    await done(tx);
    return world;
  }

  /** Approximate number of bytes used by a world's chunk records. */
  async worldSize(worldId: string): Promise<{ chunks: number; bytes: number }> {
    const tx = await this.start('chunks', 'readonly');
    const all = await req(tx.objectStore('chunks').getAll(worldRange(worldId)) as IDBRequest<StoredChunk[]>);
    let bytes = 0;
    for (const c of all) bytes += c.runs.byteLength + c.biomes.byteLength + JSON.stringify(c.palette).length;
    return { chunks: all.length, bytes };
  }
}
