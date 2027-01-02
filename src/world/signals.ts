import * as B from './blocks';
import { BLOCKS, BLOCK_COUNT, RS_STATE, SHAPE_STATE, DOOR_STATE, type Horizontal, type Way } from './blocks';
import { fullCube, rigidTop } from './rules';

/**
 * How a redstone signal passes from block to block (vanilla SignalGetter and
 * the getSignal / getDirectSignal of every component). Only what can be told
 * from the blocks themselves; what they do about it is in server/redstone.
 * Pure functions over a reader, so that the mesher can ask how dust lies.
 */

/** Ways by number, in the order of vanilla's Direction: down, up, north, south, west, east. The other way of `d` is `d ^ 1`. */
export const DOWN = 0, UP = 1, NORTH = 2, SOUTH = 3, WEST = 4, EAST = 5;
export const DX = [0, 0, 0, 0, -1, 1], DY = [-1, 1, 0, 0, 0, 0], DZ = [0, 0, -1, 1, 0, 0];
export const WAY_NAMES: readonly Way[] = ['down', 'up', 'north', 'south', 'west', 'east'];
export const wayOf = (w: Way): number => WAY_NAMES.indexOf(w);
/** Clockwise and counter-clockwise of a level way. */
export const CW = [0, 1, EAST, WEST, NORTH, SOUTH], CCW = [0, 1, WEST, EAST, SOUTH, NORTH];

/** What a block is to the engine. */
export const NOTHING = 0, WIRE = 1, TORCH = 2, LEVER = 3, BUTTON = 4, PLATE = 5, REPEATER = 6, COMPARATOR = 7, OBSERVER = 8, TARGET = 9, DAYLIGHT = 10, HOOK = 11, STRING = 12, LAMP = 13, NOTE = 14,
  EXPLOSIVE = 15, PISTON = 16, HEAD = 17, MOVING = 18, DISPENSER = 19, HOPPER = 20, RAIL = 21, COMMAND = 22, DOOR = 23, FLAP = 24, TRAPPED = 25, JUKEBOX = 26, POWER = 27, BULB = 28, SENSOR = 29, CRAFTER = 30, ROD = 31, LECTERN = 32;
export const KIND = new Uint8Array(BLOCK_COUNT);
/** Passes a strong signal into it on to what is beside it (vanilla isRedstoneConductor). */
export const CONDUCTS = new Uint8Array(BLOCK_COUNT);
/** Dust lies on it, and joins dust that lies on it from below. */
export const CARRIES = new Uint8Array(BLOCK_COUNT);
/** What a block gives, by which way it is from the one that asks: to whoever is beside it, and right into a block. */
export const WEAK = new Uint8Array(BLOCK_COUNT * 6), STRONG = new Uint8Array(BLOCK_COUNT * 6);
/** Can give a signal at all (vanilla isSignalSource): dust reaches out to it. Bit per way from the dust. */
export const JOINS = new Uint8Array(BLOCK_COUNT);
/** The strength in the block itself: of dust, comparators, targets, detectors, plates. */
export const POWER_IN = new Uint8Array(BLOCK_COUNT);
/** Which way it faces, by number; 255 for those that do not. */
export const FACES = new Uint8Array(BLOCK_COUNT).fill(255);
/** Whose scheduled ticks are whose: a number for every sort of component that has any. Ticks left behind by one are nothing to another. */
export const TICKER = new Uint16Array(BLOCK_COUNT);
/** A component at the edge of the loaded world that is to look about itself once all is there. */
export const LOOK_AGAIN = 65535;

const ALL_SIDES = 0b111111;
{
  const NEVER = /glass|_leaves|^(ice|glowstone|sea_lantern|tnt|beacon|redstone_block)$|^frosted_ice|^observer|piston/;
  const tickers = new Map<string, number>();
  for (const b of BLOCKS) {
    const id = b.id, name = b.name.slice(11), s = RS_STATE[id], shape = SHAPE_STATE[id];
    CONDUCTS[id] = id === B.SOUL_SAND || (fullCube(id) && !NEVER.test(name)) ? 1 : 0;
    CARRIES[id] = rigidTop(id) ? 1 : 0;
    const give = (power: number, but = -1) => { for (let d = 0; d < 6; d++) WEAK[id * 6 + d] = d === but ? 0 : power; };
    const into = (d: number, power: number) => { STRONG[id * 6 + d] = power; };
    const ticks = () => { const k = b.item ?? name; let t = tickers.get(k); if (!t) tickers.set(k, t = tickers.size + 1); TICKER[id] = t; };
    if (s && 'facing' in s) FACES[id] = wayOf(s.facing);
    switch (s?.kind) {
      case 'wire': KIND[id] = WIRE; POWER_IN[id] = s.power; JOINS[id] = ALL_SIDES; break;
      case 'torch': {
        KIND[id] = TORCH; JOINS[id] = ALL_SIDES; ticks();
        // Nothing to what it stands on or hangs on, and right into what is over it.
        if (s.lit) { give(15, s.attach ? wayOf(s.attach) ^ 1 : UP); into(DOWN, 15); }
        break;
      }
      case 'power': KIND[id] = POWER; JOINS[id] = ALL_SIDES; give(15); break;
      case 'lever':
        KIND[id] = LEVER; JOINS[id] = ALL_SIDES;
        if (s.powered) { give(15); into(s.face === 'floor' ? UP : s.face === 'ceiling' ? DOWN : wayOf(s.facing), 15); }
        break;
      case 'repeater': case 'comparator': {
        const f = wayOf(s.facing), power = s.kind === 'repeater' ? (s.powered ? 15 : 0) : s.power;
        KIND[id] = s.kind === 'repeater' ? REPEATER : COMPARATOR; ticks();
        JOINS[id] = s.kind === 'repeater' ? (1 << f) | (1 << (f ^ 1)) : ALL_SIDES;
        POWER_IN[id] = power;
        WEAK[id * 6 + f] = power; into(f, power);
        break;
      }
      case 'observer': {
        const f = wayOf(s.facing);
        KIND[id] = OBSERVER; ticks(); JOINS[id] = 1 << f;
        if (s.powered) { WEAK[id * 6 + f] = 15; into(f, 15); }
        break;
      }
      case 'target': KIND[id] = TARGET; ticks(); JOINS[id] = ALL_SIDES; POWER_IN[id] = s.power; give(s.power); break;
      case 'daylight': KIND[id] = DAYLIGHT; ticks(); JOINS[id] = ALL_SIDES; POWER_IN[id] = s.power; give(s.power); break;
      case 'hook': KIND[id] = HOOK; ticks(); JOINS[id] = ALL_SIDES; if (s.powered) { give(15); into(wayOf(s.facing), 15); } break;
      case 'string': KIND[id] = STRING; ticks(); break;
      case 'lamp': KIND[id] = LAMP; ticks(); break;
      case 'note': KIND[id] = NOTE; break;
      case 'tnt': KIND[id] = EXPLOSIVE; break;
      case 'piston': KIND[id] = PISTON; break;
      case 'head': KIND[id] = HEAD; break;
      case 'moving': KIND[id] = MOVING; break;
      case 'dispenser': case 'dropper': KIND[id] = DISPENSER; ticks(); break;
      case 'hopper': KIND[id] = HOPPER; break;
      case 'rail': KIND[id] = RAIL; if (s.rail === 'detector_rail') { ticks(); JOINS[id] = ALL_SIDES; if (s.powered) { give(15); into(UP, 15); } } break;
      case 'command': KIND[id] = COMMAND; ticks(); break;
    }
    if (B.ST_STATE[id]?.kind === 'bulb') KIND[id] = BULB;
    const crafter = B.stOf(id, 'crafter'), rod = B.stOf(id, 'rod');
    if (crafter) { KIND[id] = CRAFTER; ticks(); }
    if (rod) {
      KIND[id] = ROD; JOINS[id] = ALL_SIDES; ticks();
      if (rod.powered) { give(15); into(wayOf(rod.facing), 15); }
    }
    const lectern = B.stOf(id, 'lectern');
    if (lectern) { KIND[id] = LECTERN; JOINS[id] = ALL_SIDES; ticks(); if (lectern.powered) { give(15); into(UP, 15); } }
    const ear = B.stOf(id, 'sensor') ?? B.stOf(id, 'calibrated');
    if (ear) {
      KIND[id] = SENSOR; JOINS[id] = ALL_SIDES;
      if (ear.power > 0) { give(ear.power); into(UP, ear.power); }
      // (Nothing comes out where the signal goes in.)
      if (ear.kind === 'calibrated') WEAK[id * 6 + (wayOf(ear.facing))] = 0;
    }
    if (shape?.kind === 'button') {
      KIND[id] = BUTTON; JOINS[id] = ALL_SIDES; ticks();
      if (shape.pressed) { give(15); into(shape.face === 'floor' ? UP : shape.face === 'ceiling' ? DOWN : wayOf(shape.facing), 15); }
    } else if (shape?.kind === 'plate') {
      const power = !shape.pressed ? 0 : shape.base.endsWith('_weighted') ? shape.power ?? 1 : 15;
      KIND[id] = PLATE; JOINS[id] = ALL_SIDES; ticks(); POWER_IN[id] = power;
      give(power); into(UP, power);
    } else if (shape?.kind === 'gate' || shape?.kind === 'trapdoor') KIND[id] = FLAP;
    if (DOOR_STATE[id]) KIND[id] = DOOR;
    if (B.CHEST_STATE[id]?.trapped) { KIND[id] = TRAPPED; JOINS[id] = ALL_SIDES; }
    if (id === B.JUKEBOX) { KIND[id] = JUKEBOX; JOINS[id] = ALL_SIDES; }
  }
}

export interface SignalReader {
  getBlock(x: number, y: number, z: number): number;
  /** What a trapped chest or a jukebox gives right now, which its block does not say. */
  extra?(x: number, y: number, z: number, id: number): number;
}

// --- Dust ------------------------------------------------------------------------------------

/** The four sides in the order of the bits of a wire's shape: east, west, south, north. */
export const WIRE_SIDES = [EAST, WEST, SOUTH, NORTH] as const;
/** Is the side of block `n` that looks back at a wire on its `d` side a full one, for the wire to run up? */
function upright(n: number, d: number): boolean {
  const s = SHAPE_STATE[n];
  return s?.kind === 'stairs' ? wayOf(s.facing) === (d ^ 1) : fullCube(n) || n === B.SOUL_SAND;
}
/** How a wire goes on to one side (vanilla RedStoneWireBlock.getConnectingSide): 0 not at all, 1 along the ground, 2 up the block there. `open`: nothing conducts right above it. */
export function wireSide(w: SignalReader, x: number, y: number, z: number, d: number, open: boolean): 0 | 1 | 2 {
  const nx = x + DX[d], nz = z + DZ[d], n = w.getBlock(nx, y, nz);
  if (open && (CARRIES[n] || SHAPE_STATE[n]?.kind === 'trapdoor') && KIND[w.getBlock(nx, y + 1, nz)] === WIRE) return upright(n, d) ? 2 : 1;
  return JOINS[n] >> d & 1 || (!CONDUCTS[n] && KIND[w.getBlock(nx, y - 1, nz)] === WIRE) ? 1 : 0;
}
/**
 * How a wire lies: bits 0-3 the sides it reaches out to (east, west, south,
 * north), 4-7 those it climbs. One that goes one way only runs straight
 * through; one that is joined to nothing is a cross, or a dot when it was
 * made one (vanilla getConnectionState).
 */
export function wireShape(w: SignalReader, x: number, y: number, z: number, dot: boolean): number {
  const open = !CONDUCTS[w.getBlock(x, y + 1, z)];
  let on = 0, up = 0;
  for (let s = 0; s < 4; s++) {
    const c = wireSide(w, x, y, z, WIRE_SIDES[s], open);
    if (c) on |= 1 << s;
    if (c === 2) up |= 16 << s;
  }
  if (!on && dot) return 0;
  return on | (on & 12 ? 0 : 3) | (on & 3 ? 0 : 12) | up;
}
const SIDE_BIT = [0, 0, 8, 4, 2, 1];

/** The colour of dust with so much power in it (vanilla RedStoneWireBlock.COLORS). */
export function dustColour(power: number): number {
  const f = power / 15, c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return (c(f * 0.6 + (f > 0 ? 0.4 : 0.3)) << 16) | (c(f * f * 0.7 - 0.5) << 8) | c(f * f * 0.6 - 0.7);
}

/** What the wire at a place gives to whoever it is `d` of. */
export function wireSignal(w: SignalReader, x: number, y: number, z: number, id: number, d: number): number {
  const power = POWER_IN[id];
  if (!power || d === DOWN) return 0;
  if (d === UP) return power;
  return wireShape(w, x, y, z, (RS_STATE[id] as { dot: boolean }).dot) & SIDE_BIT[d ^ 1] ? power : 0;
}

// --- Any block -----------------------------------------------------------------------------------

const ownWeak = (w: SignalReader, x: number, y: number, z: number, id: number, d: number, wires: boolean): number => {
  const k = KIND[id];
  if (k === WIRE) return wires ? wireSignal(w, x, y, z, id, d) : 0;
  if (k === TRAPPED || k === JUKEBOX) return w.extra?.(x, y, z, id) ?? 0;
  return WEAK[id * 6 + d];
};
/** What the block at a place gives right into the one it is `d` of (vanilla getDirectSignal). */
export function strongSignal(w: SignalReader, x: number, y: number, z: number, d: number, wires = true): number {
  const id = w.getBlock(x, y, z), k = KIND[id];
  if (k === WIRE) return wires ? wireSignal(w, x, y, z, id, d) : 0;
  if (k === TRAPPED) return d === UP ? w.extra?.(x, y, z, id) ?? 0 : 0;
  return STRONG[id * 6 + d];
}
/** The strongest signal right into a block (vanilla getDirectSignalTo). */
export function strongInto(w: SignalReader, x: number, y: number, z: number, wires = true): number {
  let best = 0;
  for (let d = 0; d < 6 && best < 15; d++) best = Math.max(best, strongSignal(w, x + DX[d], y + DY[d], z + DZ[d], d, wires));
  return best;
}
/** What comes from the block at (x, y, z), which is `d` of the one that asks (vanilla getSignal). `wires`: count what dust gives. */
export function signalFrom(w: SignalReader, x: number, y: number, z: number, d: number, wires = true): number {
  const id = w.getBlock(x, y, z), s = ownWeak(w, x, y, z, id, d, wires);
  return CONDUCTS[id] && s < 15 ? Math.max(s, strongInto(w, x, y, z, wires)) : s;
}
/** Does any signal reach this cell (vanilla hasNeighborSignal)? */
export function isPowered(w: SignalReader, x: number, y: number, z: number): boolean {
  for (let d = 0; d < 6; d++) if (signalFrom(w, x + DX[d], y + DY[d], z + DZ[d], d) > 0) return true;
  return false;
}
/** The strongest signal that reaches this cell (vanilla getBestNeighborSignal). */
export function bestSignal(w: SignalReader, x: number, y: number, z: number, wires = true): number {
  let best = 0;
  for (let d = 0; d < 6 && best < 15; d++) best = Math.max(best, signalFrom(w, x + DX[d], y + DY[d], z + DZ[d], d, wires));
  return best;
}
/** What a repeater or comparator hears from one of its sides (vanilla getControlInputSignal). */
export function sideSignal(w: SignalReader, x: number, y: number, z: number, d: number, diodesOnly: boolean): number {
  const id = w.getBlock(x, y, z), k = KIND[id];
  if (diodesOnly) return k === REPEATER || k === COMPARATOR ? STRONG[id * 6 + d] : 0;
  if (k === POWER) return 15;
  if (k === WIRE) return POWER_IN[id];
  return JOINS[id] ? strongSignal(w, x, y, z, d) : 0;
}

/** Is one of these the other, but for the signal in it? Nothing that rests on it, flows past it or grows by it need care. */
export const SAME = new Uint16Array(BLOCK_COUNT);
/** What of a component's state comes and goes with the signal, or is set by hand. */
const PASSING: ReadonlySet<string> = new Set(['power', 'powered', 'pressed', 'lit', 'delay', 'locked', 'subtract', 'inverted', 'attached', 'disarmed', 'note', 'triggered', 'crafting', 'enabled', 'dot', 'book']);
{
  const seen = new Map<string, number>();
  for (const b of BLOCKS) {
    const k = KIND[b.id], s = RS_STATE[b.id], shape = SHAPE_STATE[b.id], door = DOOR_STATE[b.id];
    if (!k || k === PISTON || k === HEAD || k === MOVING) continue;
    const key = `${b.item ?? b.name}|${JSON.stringify(s ?? shape ?? door ?? (k === CRAFTER || k === ROD || k === LECTERN ? B.ST_STATE[b.id] : ''), (f, v) => (PASSING.has(f) || (door && f === 'open') ? undefined : v))}`;
    let n = seen.get(key);
    if (!n) seen.set(key, n = seen.size + 1);
    SAME[b.id] = n;
  }
}

/** The side of its cell that something is fixed to: levers, buttons, hooks, wall torches; down for the rest. */
export function seatOf(id: number): number {
  const s = RS_STATE[id], b = SHAPE_STATE[id];
  const on = s?.kind === 'lever' ? s : b?.kind === 'button' ? b : null;
  if (on) return on.face === 'floor' ? DOWN : on.face === 'ceiling' ? UP : wayOf(on.facing as Horizontal) ^ 1;
  if (s?.kind === 'hook') return wayOf(s.facing) ^ 1;
  if (s?.kind === 'torch' && s.attach) return wayOf(s.attach);
  return DOWN;
}
