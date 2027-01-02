import { DIFFICULTIES, SLOT_OUTSIDE, type ClientMessage } from '../game/protocol';
import { WAYPOINT_COLOURS } from '../game/waypoints';
import { getItem } from '../inventory/items';
import { MAX_Y, MIN_Y } from '../world/constants';
import { MAX_PAGES, PAGE_LETTERS } from '../inventory/books';
import { OFFHAND_SLOT } from '../inventory/Inventory';

/**
 * What came in over the network, as a message of the game: only the fields
 * it has, each of the right kind and size, or null. Whether the player may
 * do it is the game server's business; this only makes sure it can be asked.
 */
type Check = (v: unknown) => boolean;
const FAR = 30_000_000;
const num = (min: number, max: number): Check => (v) => typeof v === 'number' && v >= min && v <= max; // (NaN is neither)
const int = (min: number, max: number): Check => (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const bool: Check = (v) => typeof v === 'boolean';
const maybe = (c: Check): Check => (v) => v === undefined || c(v);
/** What they had before them when they did it. */
const sight = { seen: maybe(int(-100, 2 ** 40)), k: maybe(int(0, 2 ** 31 - 1)), who: maybe((v) => Array.isArray(v) && v.length === 2 && v.every(int(0, 2 ** 31 - 1))) };
const hand = maybe((v) => v === 'main' || v === 'off');
const turn = num(-1e5, 1e5), along = num(-FAR, FAR), up = num(-4096, 4096);
const cell = { x: int(-FAR, FAR), y: int(MIN_Y, MAX_Y - 1), z: int(-FAR, FAR) };
const entity = { id: int(0, Number.MAX_SAFE_INTEGER) };
const unit = num(-1, 1);
/** Where a book is that one writes in: the hotbar, or the other hand. */
const bookSlot: Check = (v) => int(0, 8)(v) || v === OFFHAND_SLOT;

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A stack in creative: known, and small. What it says of itself is cleaned when it is put down (Inventory.sanitize). */
const stack: Check = (v) => v === null || (plain(v) && typeof v.item === 'string' && v.item.length < 80 && !!getItem(v.item) && int(1, 64)(v.count)
  && maybe((n) => typeof n === 'string' && n.length < 200)(v.name) && maybe(plain)(v.ench) && Object.keys(plain(v.ench) ? v.ench : {}).length < 64);

const SHAPES: { [T in ClientMessage['t']]: Record<string, Check> } = {
  move: { x: along, y: up, z: along, yaw: turn, pitch: num(-2, 2), onGround: bool, flying: bool, sprinting: maybe(bool), sneaking: maybe(bool), gliding: maybe(bool), swimming: maybe(bool), spinning: maybe(bool), jumped: maybe(bool), tp: maybe(int(0, Number.MAX_SAFE_INTEGER)), w: maybe(int(-100, 2 ** 40)), ...sight },
  ride: { ...sight, n: maybe(num(0, 2 ** 40)), forward: unit, strafe: unit, sneak: bool, sprint: maybe(bool), yaw: turn, pitch: num(-2, 2), leap: maybe(num(0, 100)), jump: maybe(bool), down: maybe(bool), at: maybe((v) => plain(v) && along(v.x) && up(v.y) && along(v.z)) },
  selectSlot: { slot: int(0, 8) },
  mainHand: { left: bool }, skinParts: { hide: int(0, 63) },
  peek: cell,
  startBreak: cell, abortBreak: {}, breakBlock: cell,
  placeBlock: { ...cell, face: int(0, 5), height: maybe(num(0, 1)), across: maybe(num(0, 1)), hand },
  setCommand: { cart: maybe(int(0, 2 ** 40)), ...cell, command: (v) => typeof v === 'string' && v.length <= 32500, track: bool, mode: maybe((v) => v === 'impulse' || v === 'repeating' || v === 'chain'), conditional: maybe(bool), auto: maybe(bool), wait: maybe(int(0, 72000)) },
  bookPages: { slot: bookSlot, at: int(0, MAX_PAGES - 1), total: int(0, MAX_PAGES), pages: (v) => Array.isArray(v) && v.length <= 16 && v.every((l) => typeof l === 'string' && l.length <= 2 * PAGE_LETTERS) },
  signBook: { slot: bookSlot, title: (v) => typeof v === 'string' && v.length <= 200 },
  lectern: { do: (v) => v === 'page' || v === 'take' || v === 'close', page: maybe(int(0, MAX_PAGES - 1)) },
  signText: { ...cell, lines: (v) => Array.isArray(v) && v.length === 4 && v.every((l) => typeof l === 'string' && l.length <= 200) },
  setWaypoint: { id: maybe(int(-(2 ** 40), 2 ** 40)), name: (v) => typeof v === 'string' && v.length <= 200, x: along, y: up, z: along, dimension: (v) => typeof v === 'string' && v.length <= 80, colour: int(0, WAYPOINT_COLOURS.length - 1), shared: maybe(bool) },
  waypoint: { do: (v) => v === 'remove' || v === 'show' || v === 'hide' || v === 'go', id: int(-(2 ** 40), 2 ** 40) },
  pickBlock: { ...cell, whole: maybe(bool) }, pickEntity: { id: int(0, 2 ** 31) },
  inventoryClick: { slot: (v) => v === SLOT_OUTSIDE || int(-1000, 2000)(v), button: int(0, 1), shift: bool },
  bundlePick: { slot: int(0, 2000), index: int(-1, 64) },
  inventoryKey: { slot: int(0, 2000), to: (v) => v === 'one' || v === 'all' || v === 40 || int(0, 8)(v) },
  menuButton: { index: int(0, 1000) },
  placeRecipe: { id: (v) => typeof v === 'string' && v.length <= 100, most: bool },
  closeInventory: {}, openInventory: {},
  creativeSetSlot: { slot: int(0, 100), stack }, creativeSetCursor: { stack },
  creditsRead: {},
  spectate: { do: (v) => v === 'stop' || v === 'list' || v === 'go', id: maybe((v) => typeof v === 'string' && v.length <= 80) },
  drop: { all: bool }, startUse: { hand }, swapHands: {}, useItem: { yaw: turn, pitch: num(-2, 2), hand },
  anvilName: { name: (v) => typeof v === 'string' && v.length <= 200 },
  stopUse: { ticks: maybe(int(0, 72000)) }, respawn: {}, leaveBed: {}, extinguish: cell, attack: entity, interact: { ...entity, h: maybe(num(0, 64)) }, swing: {}, stab: {},
  command: { text: (v) => typeof v === 'string' && v.length <= 256 }, suggest: { id: int(0, 2 ** 40), text: (v) => typeof v === 'string' && v.length <= 32500 },
  setDifficulty: { difficulty: (v) => (DIFFICULTIES as readonly unknown[]).includes(v) },
};

export function readMessage(v: unknown): ClientMessage | null {
  if (!plain(v) || typeof v.t !== 'string' || !Object.hasOwn(SHAPES, v.t)) return null;
  const shape = SHAPES[v.t as ClientMessage['t']], out: Record<string, unknown> = { t: v.t };
  for (const k in shape) {
    if (!shape[k](v[k])) return null;
    if (v[k] !== undefined) out[k] = v[k];
  }
  if (plain(out.stack)) {
    // Bees in a hive are living things with a past of their own: nobody makes those up.
    const { hive, ...rest } = out.stack as { hive?: { honey?: number } };
    out.stack = hive && Number.isFinite(hive.honey) ? { ...rest, hive: { honey: hive.honey, bees: [] } } : rest;
  }
  return out as ClientMessage;
}
