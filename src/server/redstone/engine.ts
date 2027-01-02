import * as B from '../../world/blocks';
import { BLOCKS, BLOCK_COUNT, DOOR_STATE, RS_STATE, SHAPE_STATE, rsBlock, stBlock, stOf, type RsOf } from '../../world/blocks';
import { fullCube } from '../../world/rules';
import { IS_TALL, joinMask, stairShape, wallShape } from '../../world/shapes';
import {
  BULB, BUTTON, CARRIES, CCW, COMMAND, COMPARATOR, CONDUCTS, CRAFTER, CW, DAYLIGHT, DISPENSER, DOOR, DOWN, DX, DY, DZ, EAST, EXPLOSIVE, FACES, FLAP, HOOK, HOPPER, JOINS, JUKEBOX, KIND, LAMP, LEVER, LOOK_AGAIN, NORTH, NOTE,
  LECTERN, OBSERVER, PLATE, POWER_IN, RAIL, REPEATER, ROD, SAME, SOUTH, STRING, TARGET, TICKER, TORCH, TRAPPED, UP, WEST, WIRE, isPowered, seatOf, sideSignal, signalFrom, wayOf, wireShape, type SignalReader,
} from '../../world/signals';
import type { BlockChange, World } from '../../world/World';
import type { SignalTick } from '../../world/ticks';
import type { SoundName } from '../../audio/names';
import type { Moving } from '../../world/moving';
import { Dust } from './dust';
import { Pistons } from './pistons';
import { railPart } from './rails';

/** Anything that can be on a plate or in a wire. `thing`: lies or flies about, and is not alive. */
export interface Weight { x: number; y: number; z: number; width: number; height: number; thing?: boolean; arrow?: boolean; sneaking?: boolean; /** A minecart. */ cart?: unknown }

/** Something that blocks on their way push. */
export interface Pushed { readonly at: { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround: boolean }; readonly half: number; readonly height: number; /** It was moved, or thrown off. */ moved?(): void }

/** What the engine asks of the server it runs in. */
export interface RedstoneHost {
  rand(): number;
  /** Whoever and whatever can set something off by being there. */
  weights(): Iterable<Weight>;
  sound(name: SoundName, x: number, y: number, z: number, volume: number, pitch: number): void;
  fx(kind: 'doorOpen' | 'doorClose' | 'clickOn' | 'clickOff' | 'fizz', x: number, y: number, z: number, block?: string): void;
  /** What a comparator reads from a block that holds something (0 to 15). */
  output(x: number, y: number, z: number, id: number, side: number): number;
  /** What a comparator reads from a frame in this cell that looks away from it, the way `d`; 0: there is none, or there are several. */
  framed?(x: number, y: number, z: number, d: number): number;
  /** What a trapped chest or a jukebox gives right now. */
  gives(x: number, y: number, z: number, id: number): number;
  /** Ticks since the world began, how much darker than by day the sky is (0 to 11), and where the sun stands (a full turn is 2 pi, 0 at noon). */
  time(): number;
  skyDarken(): number;
  sunAngle(): number;
  /** A note block plays. */
  note(x: number, y: number, z: number, note: number): void;
  /** A dispenser or a dropper has its turn. */
  dispense(x: number, y: number, z: number, id: number): void;
  /** A crafter has its turn. */
  craft(x: number, y: number, z: number, id: number): void;
  /** TNT here is set off; the block is gone already. */
  prime(x: number, y: number, z: number): void;
  /** Does TNT not go off here (the rule tnt_explodes)? */
  damp?(): boolean;
  /** A block breaks and leaves what it leaves without a tool; what belongs to it goes with it. */
  wreck(x: number, y: number, z: number): void;
  /** Take blocks away that leave nothing, while `f` runs. */
  quietly(cells: readonly { x: number; y: number; z: number }[], f: () => void): void;
  /** Has a block that was just set down what it needs to stay there? */
  holds(x: number, y: number, z: number, id: number): boolean;
  /** Blocks have set off on their way: whoever sees them is told. */
  moving(all: readonly Moving[]): void;
  /** Whatever a block on its way can push. */
  bodies(): Iterable<Pushed>;
}

/** What one sort of component does. */
export interface Part {
  /** Something beside it changed; `by` is the block that was there (vanilla neighborChanged). */
  tell?(x: number, y: number, z: number, id: number, by: number): void;
  /** The tick it asked for is here. */
  tick?(x: number, y: number, z: number, id: number): void;
  /** It has just been put here (`moved`: by a piston). */
  placed?(x: number, y: number, z: number, id: number, moved: boolean): void;
  /** The same one, with another signal in it. */
  turned?(x: number, y: number, z: number, id: number, prev: number): void;
  /** It is gone, or something else is in its place (`moved`: a piston has it). */
  gone?(x: number, y: number, z: number, prev: number, moved: boolean): void;
}

/** How a block is set: tell what is around it; hide the change from observers; a piston moved it. */
export const TELL = 1, HIDE = 16, MOVED = 64;

/** Cells still to be told that something changed. */
interface News { cells: number[]; at: number; by: number }
/** So many in one go and the rest are dropped (vanilla max-chained-neighbor-updates). */
const MOST_NEWS = 1_000_000;

/** The order vanilla tells the six neighbours in. */
const AROUND = [WEST, EAST, DOWN, UP, NORTH, SOUTH];
/** Every cell within two steps, those beside first. */
const TWO_STEPS: number[] = [];
{
  const seen = new Set<string>(['0,0,0']);
  const add = (x: number, y: number, z: number) => { const k = `${x},${y},${z}`; if (!seen.has(k)) { seen.add(k); TWO_STEPS.push(x, y, z); } };
  for (const d of AROUND) add(DX[d], DY[d], DZ[d]);
  for (const d of AROUND) for (const e of AROUND) add(DX[d] + DX[e], DY[d] + DY[e], DZ[d] + DZ[e]);
}

/** Blocks a comparator can read, whether or not anything is in them (vanilla hasAnalogOutputSignal). */
export const READABLE = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) {
  const id = b.id, k = KIND[id], s = RS_STATE[id];
  if (b.menu === 'furnace' || b.menu === 'chest' || b.menu === 'barrel' || b.menu === 'shulker' || B.CHEST_STATE[id] || B.IS_BARREL[id] || B.STAND_BOTTLES[id] >= 0 || B.HIVE_STATE[id] || B.COMPOST_LEVEL[id] >= 0 || B.CAULDRON_LEVEL[id] >= 0 || B.ANCHOR_CHARGE[id] >= 0
    || k === JUKEBOX || k === HOPPER || k === DISPENSER || k === COMMAND || (s?.kind === 'rail' && s.rail === 'detector_rail') || B.IS_SHELF[id] || /^(bulb|decorated_pot|frame|sensor|books|cake|candle_cake|crafter|full_cauldron|lectern)$/.test(B.ST_STATE[id]?.kind ?? '')) READABLE[id] = 1;
}

/** Buttons that an arrow can hold in, and how long each sort stays in by itself. */
const wooden = (base: string): boolean => !/stone/.test(base);
const HELD = { wood: 30, stone: 20 };
/** The most that counts on a weighted plate. */
const FULL_WEIGHT: Record<string, number> = { light_weighted: 15, heavy_weighted: 150 };
const TOUCH = { side: 1 / 16, high: 0.25 };
/** A torch that went on and off this often in this time burns out for so long. */
const BURNT = { times: 8, within: 60, for: 160 };
/** How far tripwire reaches. */
const LONGEST_WIRE = 42;

const rs = <K extends B.RsKind>(id: number): RsOf<K> => RS_STATE[id] as RsOf<K>;

/**
 * Redstone: what every component does when something around it changes, and
 * in the ticks it asks for. One for each dimension, on the server only.
 * News of a change goes from block to block in vanilla's order
 * (CollectingNeighborUpdater), without ever calling itself deeper and
 * deeper, and stops after a million steps.
 */
export class Redstone implements SignalReader {
  readonly parts: (Part | undefined)[] = [];
  readonly dust: Dust;
  readonly pistons: Pistons;
  private rails!: ReturnType<typeof railPart>;
  /** Counters for tests and measuring. */
  stats = { told: 0, ticks: 0, most: 0 };

  private stack: News[] = [];
  private layer: News[] = [];
  private running = false;
  private held = 0;
  private count = 0;
  /** The change being made right now, and how. */
  private own = { x: 0, y: 0, z: 0, id: -1, flags: TELL };
  /** Where torches went off lately. */
  private toggles: { x: number; y: number; z: number; at: number }[] = [];

  constructor(readonly world: World, readonly host: RedstoneHost) {
    this.dust = new Dust(this);
    this.components();
    this.pistons = new Pistons(this);
    world.onBlockChanged((ch) => { if (!world.hush) this.onChange(ch); });
  }

  getBlock(x: number, y: number, z: number): number { return this.world.getBlock(x, y, z); }
  extra(x: number, y: number, z: number, id: number): number { return this.host.gives(x, y, z, id); }

  // --- News ---------------------------------------------------------------------------------

  private post(cells: number[], by: number): void {
    if (this.count >= MOST_NEWS) return;
    this.count++;
    const n: News = { cells, at: 0, by };
    if (this.running) { this.layer.push(n); return; }
    this.stack.push(n);
    if (!this.held) this.drain();
  }
  private drain(): void {
    if (this.running) return;
    this.running = true;
    try {
      while (this.stack.length || this.layer.length) {
        for (let i = this.layer.length - 1; i >= 0; i--) this.stack.push(this.layer[i]);
        this.layer.length = 0;
        const n = this.stack[this.stack.length - 1];
        while (!this.layer.length) {
          if (n.at >= n.cells.length) { this.stack.pop(); break; }
          const i = n.at;
          n.at += 3;
          this.hear(n.cells[i], n.cells[i + 1], n.cells[i + 2], n.by);
        }
      }
    } finally {
      this.stats.most = Math.max(this.stats.most, this.count);
      this.stack.length = this.layer.length = this.count = 0;
      this.running = false;
    }
  }
  /** Do several things before anyone hears of any. */
  together(f: () => void): void {
    if (this.running) { f(); return; }
    this.held++;
    try { f(); } finally { if (!--this.held && this.stack.length) { this.stack.reverse(); this.drain(); } }
  }

  /** Tell one cell. */
  tell(x: number, y: number, z: number, by = 0): void { this.post([x, y, z], by); }
  /** Tell the six around a cell, all `but` the one on that side. */
  around(x: number, y: number, z: number, by = 0, but = -1): void {
    const cells: number[] = [];
    for (const d of AROUND) if (d !== but) cells.push(x + DX[d], y + DY[d], z + DZ[d]);
    this.post(cells, by);
  }
  /** Tell everything within two steps: whatever hears this block, itself or through another. */
  farAround(x: number, y: number, z: number, by = 0): void {
    const cells = new Array<number>(TWO_STEPS.length);
    for (let i = 0; i < TWO_STEPS.length; i += 3) { cells[i] = x + TWO_STEPS[i]; cells[i + 1] = y + TWO_STEPS[i + 1]; cells[i + 2] = z + TWO_STEPS[i + 2]; }
    this.post(cells, by);
  }

  private hear(x: number, y: number, z: number, by: number): void {
    const id = this.world.getBlock(x, y, z), part = this.parts[KIND[id]];
    if (!part?.tell) return;
    this.stats.told++;
    if (!this.settled(x, z)) { this.later(x, y, z); return; }
    part.tell(x, y, z, id, by);
  }
  /** Is everything there that a component here can hear from? */
  settled(x: number, z: number): boolean { const a = x & 15, b = z & 15; return (a > 1 && a < 14 && b > 1 && b < 14) || this.world.settled(x, z, 2); }
  /** At the edge of the loaded world: look about once the rest is there. */
  later(x: number, y: number, z: number): void { this.world.signals.schedule(x, y, z, LOOK_AGAIN, 20, -4); }

  // --- Changes ---------------------------------------------------------------------------------

  /** Set a block. By itself nothing beside it is told, but observers see it. */
  put(x: number, y: number, z: number, id: number, flags = 0): boolean {
    this.own = { x, y, z, id, flags };
    try { return this.world.setBlock(x, y, z, id); } finally { this.own.id = -1; }
  }
  /** Ask for a tick for the component at a place. */
  schedule(x: number, y: number, z: number, id: number, delay: number, rank = 0): void { this.world.signals.schedule(x, y, z, TICKER[id], delay, rank); }
  waits(x: number, y: number, z: number, id: number): boolean { return this.world.signals.has(x, y, z, TICKER[id]); }
  private due(x: number, y: number, z: number, id: number): boolean { return this.world.signals.will(x, y, z, TICKER[id]); }

  private onChange({ x, y, z, prev, id }: BlockChange): void {
    const w = this.world, kp = KIND[prev], ki = KIND[id], own = this.own;
    let flags = TELL;
    if (own.id === id && own.x === x && own.y === y && own.z === z) { flags = own.flags; own.id = -1; }
    let near = false;
    for (let d = 0; d < 6 && !near; d++) near = KIND[w.getBlock(x + DX[d], y + DY[d], z + DZ[d])] !== 0;
    if (!near && !kp && !ki && !READABLE[prev] && !READABLE[id]) return;
    const same = SAME[prev] !== 0 && SAME[prev] === SAME[id], moved = (flags & MOVED) !== 0;
    if (same) this.parts[ki]?.turned?.(x, y, z, id, prev);
    else {
      if (kp) this.parts[kp]?.gone?.(x, y, z, prev, moved);
      if (ki && w.getBlock(x, y, z) === id) this.parts[ki]?.placed?.(x, y, z, id, moved);
    }
    // Whatever it set going may have changed this very block again: then others have been told of that.
    if (w.getBlock(x, y, z) === id) {
      if (flags & TELL) this.around(x, y, z, prev);
      if (READABLE[id] || (READABLE[prev] && !same)) this.outputChanged(x, y, z);
      if (!(flags & HIDE)) this.seen(x, y, z, prev, id);
    }
    if (!same) this.reshaped(x, y, z, prev, id);
  }

  /** What a comparator reads here may be another number now (vanilla updateNeighbourForOutputSignal). */
  outputChanged(x: number, y: number, z: number): void {
    const w = this.world;
    for (const d of [NORTH, EAST, SOUTH, WEST]) {
      const nx = x + DX[d], nz = z + DZ[d], n = w.getBlock(nx, y, nz);
      if (KIND[n] === COMPARATOR) this.tell(nx, y, nz);
      else if (CONDUCTS[n] && KIND[w.getBlock(nx + DX[d], y, nz + DZ[d])] === COMPARATOR) this.tell(nx + DX[d], y, nz + DZ[d]);
    }
  }

  /** Observers that look at a cell see it change. (That only the number in a comparator moved is not to be seen.) */
  private seen(x: number, y: number, z: number, prev: number, id: number): void {
    if (KIND[id] === COMPARATOR && SAME[prev] === SAME[id]) {
      const a = rs<'comparator'>(prev), b = rs<'comparator'>(id);
      if (a.subtract === b.subtract && a.power > 0 === b.power > 0) return;
    }
    this.watchers(x, y, z);
  }
  watchers(x: number, y: number, z: number): void {
    const w = this.world;
    for (let d = 0; d < 6; d++) {
      const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d], n = w.getBlock(nx, ny, nz);
      if (KIND[n] === OBSERVER && FACES[n] === (d ^ 1)) this.watch(nx, ny, nz, n);
    }
  }
  /** What an observer looks at has changed. */
  watch(x: number, y: number, z: number, id: number): void { if (!rs<'observer'>(id).powered && !this.waits(x, y, z, id)) this.schedule(x, y, z, id, 2); }

  /**
   * Blocks that take their look from their neighbours (dust, fences, walls,
   * stairs) keep none of it in the world, but vanilla does: what is beside
   * them is told, and observers see it, when it changes.
   */
  private reshaped(x: number, y: number, z: number, prev: number, id: number): void {
    const w = this.world;
    // The world as it was, but for this block.
    const was: SignalReader = { getBlock: (bx, by, bz) => (bx === x && by === y && bz === z ? prev : w.getBlock(bx, by, bz)) };
    const wireThen = KIND[prev] === WIRE, wireNow = KIND[id] === WIRE;
    if (wireThen !== wireNow || JOINS[prev] !== JOINS[id] || CONDUCTS[prev] !== CONDUCTS[id] || CARRIES[prev] !== CARRIES[id] || fullCube(prev) !== fullCube(id) || SHAPE_STATE[prev] || SHAPE_STATE[id]) {
      const look = (cx: number, cy: number, cz: number) => {
        const n = w.getBlock(cx, cy, cz);
        if (KIND[n] !== WIRE || !this.settled(cx, cz)) return;
        const dot = rs<'wire'>(n).dot;
        if (wireShape(was, cx, cy, cz, dot) === wireShape(w, cx, cy, cz, dot)) return;
        this.farAround(cx, cy, cz, n);
        this.watchers(cx, cy, cz);
      };
      look(x, y - 1, z);
      for (const d of [NORTH, SOUTH, WEST, EAST]) { look(x + DX[d], y, z + DZ[d]); if (wireThen !== wireNow) { look(x + DX[d], y - 1, z + DZ[d]); look(x + DX[d], y + 1, z + DZ[d]); } }
    }
    // Fences, walls and stairs matter to an observer only.
    for (let d = 1; d < 6; d++) {
      const nx = x + DX[d], ny = y - DY[d], nz = z + DZ[d], n = w.getBlock(nx, ny, nz), stairs = SHAPE_STATE[n]?.kind === 'stairs';
      if ((!stairs && !IS_TALL[n]) || SHAPE_STATE[n]?.kind === 'gate' || !this.watched(nx, ny, nz)) continue;
      const look = (r: SignalReader) => { const at = (dx: number, dy: number, dz: number) => r.getBlock(nx + dx, ny + dy, nz + dz); return stairs ? stairShape(n, at) : BLOCKS[n].renderType === 'wall' ? wallShape(n, at) : joinMask(n, at); };
      if (look(was) !== look(w)) this.watchers(nx, ny, nz);
    }
  }
  private watched(x: number, y: number, z: number): boolean {
    for (let d = 0; d < 6; d++) { const n = this.world.getBlock(x + DX[d], y + DY[d], z + DZ[d]); if (KIND[n] === OBSERVER && FACES[n] === (d ^ 1)) return true; }
    return false;
  }

  // --- Ticks ----------------------------------------------------------------------------------------

  /** Once a server tick, before fluids and everything that moves. */
  tick(): void {
    this.columns = null;
    this.pistons.busy = true;
    this.world.signals.advance((t) => this.turn(t));
  }
  private turn(t: SignalTick): void {
    const { x, y, z } = t, w = this.world;
    if (!w.isLoadedAt(x, z)) return;
    const id = w.getBlock(x, y, z), k = KIND[id];
    if (t.tag === LOOK_AGAIN) {
      if (!k) return;
      if (!this.settled(x, z)) { this.later(x, y, z); return; }
      this.tell(x, y, z);
      // (And whatever hears it, that was not there until now.)
      this.farAround(x, y, z, id);
      // One that was down in a save from before there were signals: what it holds open does not know yet that it does.
      if (k === PLATE || k === BUTTON) this.switched(x, y, z, id);
      return;
    }
    if (!k || TICKER[id] !== t.tag) return;
    // Something it hears from is not there yet: a moment later, then.
    if (!this.settled(x, z)) { w.signals.schedule(x, y, z, t.tag, 4, t.rank); return; }
    this.stats.ticks++;
    this.parts[k]?.tick?.(x, y, z, id);
  }

  // --- The components -------------------------------------------------------------------------------------

  powered(x: number, y: number, z: number): boolean { return isPowered(this, x, y, z); }

  /** What stands in front of a repeater, comparator or observer hears of it, and what is around that but the thing itself. */
  ahead(x: number, y: number, z: number, id: number): void {
    const f = FACES[id], b = f ^ 1, nx = x + DX[b], ny = y + DY[b], nz = z + DZ[b];
    this.tell(nx, ny, nz, id);
    this.around(nx, ny, nz, id, f);
  }
  /** What a switch gives its signal to: whatever is beside it, or beside what it is fixed to. */
  /** A sculk sensor has heard something, or is done with it: that goes to its sides and to the block under it. */
  sense(x: number, y: number, z: number, id: number): void { this.put(x, y, z, id); this.around(x, y, z, id); this.around(x, y - 1, z, id); }
  private switched(x: number, y: number, z: number, id: number): void {
    const d = seatOf(id);
    this.around(x, y, z, id);
    this.around(x + DX[d], y + DY[d], z + DZ[d], id);
  }

  private components(): void {
    const w = this.world, parts = this.parts;

    // --- Dust
    const settle = (x: number, y: number, z: number) => {
      const changed = this.dust.settle(x, y, z, (cx, cz) => !this.settled(cx, cz));
      if (!changed.length) return;
      this.together(() => {
        const heard = new Set<string>(), cells: number[] = [];
        for (const c of changed) if (KIND[w.getBlock(c.x, c.y, c.z)] === WIRE) this.put(c.x, c.y, c.z, c.id);
        for (const c of changed) {
          if (!this.settled(c.x, c.z)) this.later(c.x, c.y, c.z);
          for (let i = 0; i < TWO_STEPS.length; i += 3) {
            const nx = c.x + TWO_STEPS[i], ny = c.y + TWO_STEPS[i + 1], nz = c.z + TWO_STEPS[i + 2], k = KIND[w.getBlock(nx, ny, nz)];
            if (!k || k === WIRE) continue;
            const at = `${nx},${ny},${nz}`;
            if (!heard.has(at)) { heard.add(at); cells.push(nx, ny, nz); }
          }
        }
        if (cells.length) this.post(cells, changed[0].id);
      });
    };
    parts[WIRE] = {
      tell: settle,
      placed: (x, y, z, id) => { settle(x, y, z); this.farAround(x, y, z, id); },
      gone: (x, y, z, prev) => this.farAround(x, y, z, prev),
    };

    // --- Torches
    const smothered = (x: number, y: number, z: number, id: number) => { const d = seatOf(id); return signalFrom(this, x + DX[d], y + DY[d], z + DZ[d], d) > 0; };
    /** (Counts it when `add`.) */
    const tooOften = (x: number, y: number, z: number, add: boolean) => {
      if (add) this.toggles.push({ x, y, z, at: w.signals.time });
      let n = 0;
      for (const t of this.toggles) if (t.x === x && t.y === y && t.z === z && ++n >= BURNT.times) return true;
      return false;
    };
    parts[TORCH] = {
      tell: (x, y, z, id) => { if (rs<'torch'>(id).lit === smothered(x, y, z, id) && !this.due(x, y, z, id)) this.schedule(x, y, z, id, 2); },
      tick: (x, y, z, id) => {
        const s = rs<'torch'>(id), off = smothered(x, y, z, id);
        while (this.toggles.length && w.signals.time - this.toggles[0].at > BURNT.within) this.toggles.shift();
        if (s.lit && off) {
          this.put(x, y, z, rsBlock({ ...s, lit: false }), TELL);
          if (tooOften(x, y, z, true)) {
            this.host.fx('fizz', x + 0.5, y + 0.5, z + 0.5);
            this.schedule(x, y, z, id, BURNT.for);
          }
        } else if (!s.lit && !off && !tooOften(x, y, z, false)) this.put(x, y, z, rsBlock({ ...s, lit: true }), TELL);
      },
      placed: (x, y, z, id) => this.farAround(x, y, z, id),
      turned: (x, y, z, id) => this.farAround(x, y, z, id),
      gone: (x, y, z, prev, moved) => { if (!moved) this.farAround(x, y, z, prev); },
    };
    parts[B.REDSTONE_BLOCK ? KIND[B.REDSTONE_BLOCK] : 0] = {};

    // --- Levers and buttons
    parts[LEVER] = { gone: (x, y, z, prev, moved) => { if (!moved && rs<'lever'>(prev).powered) this.switched(x, y, z, prev); } };
    parts[BUTTON] = {
      tick: (x, y, z, id) => { if (switchOf(id).pressed) this.checkButton(x, y, z, id); },
      gone: (x, y, z, prev, moved) => { if (!moved && switchOf(prev).pressed) this.switched(x, y, z, prev); },
    };
    parts[PLATE] = {
      tick: (x, y, z, id) => { if (switchOf(id).pressed) this.checkPlate(x, y, z, id); },
      gone: (x, y, z, prev, moved) => { if (!moved && switchOf(prev).pressed) this.switched(x, y, z, prev); },
    };

    // --- Repeaters and comparators
    /** One that is in front of it, and does not look back at it, goes first. */
    const first = (x: number, y: number, z: number, id: number) => { const b = FACES[id] ^ 1, n = w.getBlock(x + DX[b], y, z + DZ[b]), k = KIND[n]; return (k === REPEATER || k === COMPARATOR) && FACES[n] !== b; };
    const locked = (x: number, y: number, z: number, id: number) => { const f = FACES[id]; return this.sides(x, y, z, f, true) > 0; };
    const repeat = (x: number, y: number, z: number, id: number) => {
      const s = rs<'repeater'>(id), on = this.input(x, y, z, FACES[id]) > 0;
      if (s.powered !== on && !this.due(x, y, z, id)) this.schedule(x, y, z, id, s.delay * 2, first(x, y, z, id) ? -3 : s.powered ? -2 : -1);
    };
    parts[REPEATER] = {
      tell: (x, y, z, id) => {
        const s = rs<'repeater'>(id), held = locked(x, y, z, id);
        if (s.locked !== held) { id = rsBlock({ ...s, locked: held }); this.put(x, y, z, id); }
        if (!held) repeat(x, y, z, id);
      },
      tick: (x, y, z, id) => {
        const s = rs<'repeater'>(id);
        if (locked(x, y, z, id)) return;
        const on = this.input(x, y, z, FACES[id]) > 0;
        if (s.powered && !on) this.put(x, y, z, rsBlock({ ...s, powered: false }));
        else if (!s.powered) {
          // However short the signal was, it goes through.
          this.put(x, y, z, rsBlock({ ...s, powered: true }));
          if (!on) this.schedule(x, y, z, id, s.delay * 2, -2);
        }
      },
      placed: (x, y, z, id) => {
        const s = rs<'repeater'>(id), held = this.settled(x, z) && locked(x, y, z, id);
        if (s.locked !== held) this.put(x, y, z, id = rsBlock({ ...s, locked: held }));
        if (this.input(x, y, z, FACES[id]) > 0 !== s.powered) this.schedule(x, y, z, id, 1);
        this.ahead(x, y, z, id);
      },
      turned: (x, y, z, id, prev) => { if (rs<'repeater'>(id).powered !== rs<'repeater'>(prev).powered) this.ahead(x, y, z, id); },
      gone: (x, y, z, prev, moved) => { if (!moved) this.ahead(x, y, z, prev); },
    };
    const compare = (x: number, y: number, z: number, id: number) => {
      if (!this.due(x, y, z, id) && this.compared(x, y, z, id) !== POWER_IN[id]) this.schedule(x, y, z, id, 2, first(x, y, z, id) ? -1 : 0);
    };
    parts[COMPARATOR] = {
      tell: compare,
      tick: (x, y, z, id) => this.refresh(x, y, z, id),
      placed: (x, y, z, id) => { if (this.compared(x, y, z, id) !== POWER_IN[id]) this.schedule(x, y, z, id, 1); this.ahead(x, y, z, id); },
      turned: (x, y, z, id) => this.ahead(x, y, z, id),
      gone: (x, y, z, prev, moved) => { if (!moved) this.ahead(x, y, z, prev); },
    };

    // --- Observers, targets, daylight detectors
    parts[OBSERVER] = {
      tick: (x, y, z, id) => {
        const s = rs<'observer'>(id);
        this.put(x, y, z, rsBlock({ ...s, powered: !s.powered }));
        if (!s.powered) this.schedule(x, y, z, id, 2);
        this.ahead(x, y, z, id);
      },
      placed: (x, y, z, id, moved) => {
        const s = rs<'observer'>(id);
        if (s.powered && !this.waits(x, y, z, id)) { this.put(x, y, z, id = rsBlock({ ...s, powered: false }), HIDE); this.ahead(x, y, z, id); }
        // Everything looks new to one that was moved.
        if (moved) this.watch(x, y, z, id);
      },
      gone: (x, y, z, prev) => { if (rs<'observer'>(prev).powered) this.ahead(x, y, z, prev); },
    };
    parts[TARGET] = {
      tick: (x, y, z, id) => { if (POWER_IN[id]) this.put(x, y, z, rsBlock({ kind: 'target', power: 0 }), TELL); },
      placed: (x, y, z, id) => { if (POWER_IN[id] && !this.waits(x, y, z, id)) this.put(x, y, z, rsBlock({ kind: 'target', power: 0 }), HIDE); },
    };
    parts[DAYLIGHT] = {
      tick: (x, y, z, id) => { this.schedule(x, y, z, id, 20 - (this.host.time() % 20)); this.daylight(x, y, z, id); },
      placed: (x, y, z, id) => this.schedule(x, y, z, id, 20 - (this.host.time() % 20)),
      tell: (x, y, z, id) => { if (!this.waits(x, y, z, id)) this.schedule(x, y, z, id, 20 - (this.host.time() % 20)); },
    };

    // --- Tripwire
    parts[HOOK] = {
      tick: (x, y, z, id) => this.string(x, y, z, id, false, true),
      placed: (x, y, z, id) => this.string(x, y, z, id, false, false),
      gone: (x, y, z, prev, moved) => {
        const s = rs<'hook'>(prev);
        if (moved) return;
        if (s.attached || s.powered) this.string(x, y, z, prev, true, false);
        if (s.powered) this.switched(x, y, z, prev);
      },
    };
    parts[STRING] = {
      tick: (x, y, z, id) => { if (rs<'string'>(id).powered) this.checkString(x, y, z, id); },
      placed: (x, y, z, id) => this.pull(x, y, z, id),
      gone: (x, y, z, prev, moved) => { if (!moved) this.pull(x, y, z, rsBlock({ ...rs<'string'>(prev), powered: true })); },
    };

    // --- What answers
    parts[LAMP] = {
      tell: (x, y, z, id) => {
        const lit = rs<'lamp'>(id).lit;
        if (lit === this.powered(x, y, z)) return;
        if (lit) this.schedule(x, y, z, id, 4); else this.put(x, y, z, rsBlock({ kind: 'lamp', lit: true }));
      },
      tick: (x, y, z, id) => { if (rs<'lamp'>(id).lit && !this.powered(x, y, z)) this.put(x, y, z, rsBlock({ kind: 'lamp', lit: false })); },
      placed: (x, y, z, id) => { if (!rs<'lamp'>(id).lit && this.powered(x, y, z)) this.put(x, y, z, rsBlock({ kind: 'lamp', lit: true })); },
    };
    // A copper bulb goes over with every new signal (vanilla CopperBulbBlock).
    parts[BULB] = {
      tell: (x, y, z, id) => {
        const s = stOf(id, 'bulb')!, on = this.powered(x, y, z);
        if (on === s.powered) return;
        const lit = on ? !s.lit : s.lit;
        this.put(x, y, z, stBlock({ ...s, lit, powered: on }));
        if (lit !== s.lit) { this.host.sound(lit ? 'block.copper_bulb.turn_on' : 'block.copper_bulb.turn_off', x + 0.5, y + 0.5, z + 0.5, 1, 1); this.gaveOther(x, y, z); }
      },
    };
    parts[NOTE] = {
      tell: (x, y, z, id) => {
        const s = rs<'note'>(id), on = this.powered(x, y, z);
        if (on === s.powered) return;
        if (on) this.play(x, y, z, s.note);
        this.put(x, y, z, rsBlock({ ...s, powered: on }), TELL);
      },
    };
    // --- Dispensers, droppers, hoppers (vanilla DispenserBlock, HopperBlock)
    parts[DISPENSER] = {
      // Like a piston it also hears what powers the block above it, once something tells it to look.
      tell: (x, y, z, id) => {
        const s = rs<'dispenser' | 'dropper'>(id), on = this.powered(x, y, z) || this.powered(x, y + 1, z);
        if (on === s.triggered) return;
        if (on) this.schedule(x, y, z, id, 4);
        this.put(x, y, z, rsBlock({ ...s, triggered: on }));
      },
      tick: (x, y, z, id) => this.host.dispense(x, y, z, id),
    };
    // --- Crafters and lightning rods (vanilla CrafterBlock, LightningRodBlock)
    const rings = (x: number, y: number, z: number, id: number) => {
      const s = stOf(id, 'crafter')!, on = this.powered(x, y, z);
      if (on === s.triggered) return;
      if (on) this.schedule(x, y, z, id, 4);
      this.put(x, y, z, stBlock({ ...s, triggered: on, crafting: on && s.crafting }));
    };
    parts[CRAFTER] = { tell: rings, placed: rings, tick: (x, y, z, id) => this.host.craft(x, y, z, id) };
    const calm = (x: number, y: number, z: number, id: number) => { const s = stOf(id, 'rod')!; if (!s.powered) return; this.put(x, y, z, stBlock({ ...s, powered: false })); this.rodTold(x, y, z); };
    const shut = (x: number, y: number, z: number, id: number) => { const s = stOf(id, 'lectern')!; if (!s.powered) return; this.put(x, y, z, stBlock({ ...s, powered: false }), TELL); this.around(x, y - 1, z, id); };
    parts[LECTERN] = {
      tick: shut, placed: (x, y, z, id) => { if (stOf(id, 'lectern')!.powered && !this.waits(x, y, z, id)) shut(x, y, z, id); },
      gone: (x, y, z, prev) => { if (stOf(prev, 'lectern')!.powered) this.around(x, y - 1, z, prev); },
    };
    parts[ROD] = { tick: calm, placed: (x, y, z, id) => { if (stOf(id, 'rod')!.powered && !this.waits(x, y, z, id)) calm(x, y, z, id); } };

    const open = (x: number, y: number, z: number, id: number) => {
      const s = rs<'hopper'>(id), on = !this.powered(x, y, z);
      if (on !== s.enabled) this.put(x, y, z, rsBlock({ ...s, enabled: on }));
    };
    parts[HOPPER] = { tell: open, placed: open };

    const blow = (x: number, y: number, z: number) => { if (this.powered(x, y, z)) this.prime(x, y, z); };
    parts[EXPLOSIVE] = { tell: blow, placed: blow };
    parts[DOOR] = {
      tell: (x, y, z) => this.answer(x, y, z, false),
      // (Set down where a signal is already, it stands open without a sound.)
      placed: (x, y, z) => this.answer(x, y, z, true),
    };
    parts[FLAP] = { tell: (x, y, z) => this.answer(x, y, z, false), placed: (x, y, z) => this.answer(x, y, z, true) };
    parts[TRAPPED] = {};
    parts[JUKEBOX] = {};
    parts[RAIL] = this.rails = railPart(this);
  }

  /** The strongest signal from either side of a repeater or comparator (`diodes`: only from others of them). */
  private sides(x: number, y: number, z: number, f: number, diodes: boolean): number {
    const a = CW[f], b = CCW[f];
    return Math.max(sideSignal(this, x + DX[a], y, z + DZ[a], a, diodes), sideSignal(this, x + DX[b], y, z + DZ[b], b, diodes));
  }
  /** What comes in from behind (vanilla DiodeBlock.getInputSignal). */
  private input(x: number, y: number, z: number, f: number): number {
    const nx = x + DX[f], nz = z + DZ[f], s = signalFrom(this, nx, y, nz, f), n = this.world.getBlock(nx, y, nz);
    return KIND[n] === WIRE ? Math.max(s, POWER_IN[n]) : s;
  }
  /** What a comparator would put out right now. */
  compared(x: number, y: number, z: number, id: number): number {
    const w = this.world, f = FACES[id], bx = x + DX[f], bz = z + DZ[f], behind = w.getBlock(bx, y, bz);
    let into = this.input(x, y, z, f);
    if (READABLE[behind]) into = this.host.output(bx, y, bz, behind, f ^ 1);
    else if (into < 15 && CONDUCTS[behind]) { const past = w.getBlock(bx + DX[f], y, bz + DZ[f]); const shown = this.host.framed?.(bx + DX[f], y, bz + DZ[f], f) ?? 0; if (READABLE[past]) into = Math.max(shown, this.host.output(bx + DX[f], y, bz + DZ[f], past, f ^ 1)); else if (shown) into = shown; }
    if (!into) return 0;
    const side = this.sides(x, y, z, f, false);
    return side > into ? 0 : rs<'comparator'>(id).subtract ? into - side : into;
  }
  private refresh(x: number, y: number, z: number, id: number): void {
    const s = rs<'comparator'>(id), power = this.compared(x, y, z, id);
    if (power !== s.power) this.put(x, y, z, rsBlock({ ...s, power }));
    else if (!s.subtract) this.ahead(x, y, z, id);
  }

  /** How bright the day is on a detector (vanilla DaylightDetectorBlock.updateSignalStrength). */
  private daylight(x: number, y: number, z: number, id: number): void {
    const s = rs<'daylight'>(id);
    if (!this.world.dimension.hasSkyLight) return;
    let i = this.world.getSkyLight(x, y, z) - this.host.skyDarken();
    if (s.inverted) i = 15 - i;
    else if (i > 0) { const a = this.host.sunAngle(), to = a < Math.PI ? 0 : Math.PI * 2; i = Math.round(i * Math.cos(a + (to - a) * 0.2)); }
    const power = Math.max(0, Math.min(15, i));
    if (power !== s.power) this.put(x, y, z, rsBlock({ ...s, power }), TELL);
  }

  /** Something hit a target here: the nearer the middle of the face, the stronger. `at`: where, in the world; `face`: the axis it came along. */
  struck(x: number, y: number, z: number, at: readonly [number, number, number], arrow: boolean): number {
    const id = this.world.getBlock(x, y, z);
    if (KIND[id] !== TARGET) return 0;
    const off = [at[0] - x, at[1] - y, at[2] - z].map((v) => Math.abs(v - Math.floor(v) - 0.5)), out = [at[0] - x - 0.5, at[1] - y - 0.5, at[2] - z - 0.5].map(Math.abs);
    // (The axis on which it is farthest out is the one of the face it struck.)
    const axis = out.indexOf(Math.max(...out)), far = Math.max(...off.filter((_, i) => i !== axis)), power = Math.max(1, Math.ceil(15 * Math.max(0, Math.min(1, (0.5 - far) / 0.5))));
    if (!this.waits(x, y, z, id)) { this.put(x, y, z, rsBlock({ kind: 'target', power }), TELL); this.schedule(x, y, z, id, arrow ? 20 : 8); }
    return power;
  }

  // --- Tripwire ---------------------------------------------------------------------------------------

  /**
   * Is a hook joined to another across from it, and is the string between
   * them pulled (vanilla TripWireHookBlock.calculateState)? `lost`: the hook
   * is gone. `at`: how far along the string something has just changed, and
   * into what.
   */
  private string(x: number, y: number, z: number, hook: number, lost: boolean, tellOthers: boolean, at = -1, now = 0): void {
    const w = this.world, s = rs<'hook'>(hook), d = wayOf(s.facing), line: number[] = [];
    let attached = !lost, powered = false, end = 0;
    for (let j = 1; j < LONGEST_WIRE; j++) {
      let n = w.getBlock(x + DX[d] * j, y, z + DZ[d] * j);
      if (KIND[n] === HOOK) { if (wayOf(rs<'hook'>(n).facing) === (d ^ 1)) end = j; break; }
      if (KIND[n] !== STRING && j !== at) { line[j] = 0; attached = false; continue; }
      if (j === at) n = now;
      const t = rs<'string'>(n);
      if (!t.disarmed && t.powered) powered = true;
      line[j] = n;
      if (j === at) { this.schedule(x, y, z, hook, 10); if (t.disarmed) attached = false; }
    }
    attached = attached && end > 1;
    powered = powered && attached;
    if (end) {
      const ex = x + DX[d] * end, ez = z + DZ[d] * end, far = rsBlock({ kind: 'hook', facing: w.getBlock(ex, y, ez) ? rs<'hook'>(w.getBlock(ex, y, ez)).facing : s.facing, attached, powered });
      this.put(ex, y, ez, far, TELL);
      this.switched(ex, y, ez, far);
      this.twang(ex, y, ez, attached, powered, s.attached, s.powered);
    }
    this.twang(x, y, z, attached, powered, s.attached, s.powered);
    if (!lost && KIND[w.getBlock(x, y, z)] === HOOK) {
      const id = rsBlock({ ...s, attached, powered });
      this.put(x, y, z, id, TELL);
      if (tellOthers) this.switched(x, y, z, id);
    }
    if (s.attached !== attached) for (let k = 1; k < end; k++) {
      const n = w.getBlock(x + DX[d] * k, y, z + DZ[d] * k);
      if (line[k] && KIND[n] === STRING) this.put(x + DX[d] * k, y, z + DZ[d] * k, rsBlock({ ...rs<'string'>(line[k]), attached }), TELL);
    }
  }
  private twang(x: number, y: number, z: number, attached: boolean, powered: boolean, wasAttached: boolean, wasPowered: boolean): void {
    const s = (name: SoundName, pitch: number) => this.host.sound(name, x + 0.5, y + 0.5, z + 0.5, 0.4, pitch);
    if (powered && !wasPowered) s('block.tripwire.click_on', 0.6);
    else if (!powered && wasPowered) s('block.tripwire.click_off', 0.5);
    else if (attached && !wasAttached) s('block.tripwire.attach', 0.7);
    else if (!attached && wasAttached) s('block.tripwire.detach', 1.2 / (this.host.rand() * 0.2 + 0.9));
  }
  /** Something about a piece of string changed: the hooks at its ends feel it (vanilla TripWireBlock.updateSource). */
  private pull(x: number, y: number, z: number, now: number): void {
    const w = this.world;
    for (const d of [SOUTH, WEST]) for (let j = 1; j < LONGEST_WIRE; j++) {
      const hx = x + DX[d] * j, hz = z + DZ[d] * j, n = w.getBlock(hx, y, hz);
      if (KIND[n] === HOOK) { if (wayOf(rs<'hook'>(n).facing) === (d ^ 1)) this.string(hx, y, hz, n, false, true, j, now); break; }
      if (KIND[n] !== STRING) break;
    }
  }
  private checkString(x: number, y: number, z: number, id: number): void {
    const s = rs<'string'>(id), low = s.attached ? 1 / 16 : 0, high = s.attached ? 2.5 / 16 : 0.5, on = this.any(x, y + low, z, x + 1, y + high, z + 1) !== null;
    if (on !== s.powered) { const now = rsBlock({ ...s, powered: on }); this.put(x, y, z, now, TELL); this.pull(x, y, z, now); }
    if (on) this.schedule(x, y, z, id, 10);
  }
  /** Cut with shears: the string goes without setting anything off. */
  disarm(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    if (KIND[id] === STRING) this.put(x, y, z, rsBlock({ ...rs<'string'>(id), disarmed: true }), HIDE);
  }

  // --- Buttons and plates --------------------------------------------------------------------------------

  /** Who is where, by column, made once a tick when somebody asks. */
  private columns: Map<number, Weight[]> | null = null;
  private *within(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Iterable<Weight> {
    if (!this.columns) {
      this.columns = new Map();
      for (const e of this.host.weights()) {
        const h = e.width / 2;
        for (let cx = Math.floor(e.x - h); cx <= Math.floor(e.x + h); cx++) for (let cz = Math.floor(e.z - h); cz <= Math.floor(e.z + h); cz++) {
          const k = cx * 67108864 + cz, l = this.columns.get(k);
          if (l) l.push(e); else this.columns.set(k, [e]);
        }
      }
    }
    // (All that is asked about lies within one cell, or two for rails.)
    const seen = new Set<Weight>();
    for (let cx = Math.floor(x0); cx < x1; cx++) for (let cz = Math.floor(z0); cz < z1; cz++) for (const e of this.columns.get(cx * 67108864 + cz) ?? []) {
      const h = e.width / 2;
      if (e.x + h <= x0 || e.x - h >= x1 || e.z + h <= z0 || e.z - h >= z1 || e.y + e.height <= y0 || e.y >= y1 || seen.has(e)) continue;
      seen.add(e);
      yield e;
    }
  }
  private any(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, ok: (e: Weight) => boolean = () => true): Weight | null { for (const e of this.within(x0, y0, z0, x1, y1, z1)) if (ok(e)) return e; return null; }

  /** The cart on a detector rail, if one is there (vanilla DetectorRailBlock.getSearchBB). */
  cartOn(x: number, y: number, z: number): unknown { return this.any(x + 0.2, y, z + 0.2, x + 0.8, y + 0.8, z + 0.8, (e) => !!e.cart)?.cart ?? null; }

  /** How hard a plate is pressed right now. */
  private pressure(x: number, y: number, z: number, base: string): number {
    const s = TOUCH.side, box = [x + s, y, z + s, x + 1 - s, y + TOUCH.high, z + 1 - s] as const, full = FULL_WEIGHT[base];
    if (!full) return this.any(...box, /stone/.test(base) ? (e) => !e.thing : undefined) ? 15 : 0;
    let n = 0;
    for (const _ of this.within(...box)) { void _; n++; }
    return n ? Math.ceil(Math.min(n, full) / full * 15) : 0;
  }
  private checkPlate(x: number, y: number, z: number, id: number): void {
    const s = switchOf(id) as Extract<B.ShapeState, { kind: 'plate' }>, was = POWER_IN[id], now = this.pressure(x, y, z, s.base);
    if (was !== now) {
      const next = B.shapeBlock({ kind: 'plate', base: s.base, pressed: now > 0, ...(FULL_WEIGHT[s.base] && now > 1 ? { power: now } : {}) } as B.ShapeState);
      this.put(x, y, z, next);
      this.switched(x, y, z, next);
      if (!was || !now) this.host.fx(now ? 'clickOn' : 'clickOff', x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].name);
    }
    if (now) this.schedule(x, y, z, id, FULL_WEIGHT[s.base] ? 10 : 20);
  }
  private setButton(x: number, y: number, z: number, id: number, pressed: boolean): void {
    const next = B.shapeBlock({ ...switchOf(id), pressed } as B.ShapeState);
    this.put(x, y, z, next, TELL);
    this.switched(x, y, z, next);
    this.host.fx(pressed ? 'clickOn' : 'clickOff', x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].name);
  }
  /** A button that may come out again, or that something may have shot at. */
  private checkButton(x: number, y: number, z: number, id: number): void {
    const s = switchOf(id), b = BLOCKS[id].selectionBox, wood = wooden(s.base);
    const on = wood && this.any(x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5], (e) => !!e.arrow) !== null;
    if (on !== s.pressed) this.setButton(x, y, z, id, on);
    if (on) this.schedule(x, y, z, id, HELD.wood);
  }

  /** Push a button in. One that is in already stays as it is. */
  press(x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(x, y, z);
    if (KIND[id] !== BUTTON) return false;
    if (switchOf(id).pressed) return true;
    this.setButton(x, y, z, id, true);
    this.schedule(x, y, z, id, wooden(switchOf(id).base) ? HELD.wood : HELD.stone);
    return true;
  }

  /** Someone or something has moved, and may tread on a plate, pull at a string or stick in a button. */
  tread(e: Weight): void {
    const h = e.width / 2 - 1e-4, w = this.world;
    if (e.y - Math.floor(e.y) < 1e-3 && !e.sneaking) this.glow(Math.floor(e.x), Math.floor(e.y - 0.2), Math.floor(e.z));
    const y1 = Math.floor(e.y + e.height - 1e-4);
    for (let x = Math.floor(e.x - h); x <= Math.floor(e.x + h); x++) for (let z = Math.floor(e.z - h); z <= Math.floor(e.z + h); z++) for (let y = Math.floor(e.y + 1e-4); y <= y1; y++) {
      const id = w.getBlockOr(x, y, z, 0), k = KIND[id];
      if (k === PLATE) { if (!POWER_IN[id]) { this.columns = null; this.checkPlate(x, y, z, id); } }
      else if (k === STRING) { if (!rs<'string'>(id).powered) { this.columns = null; this.checkString(x, y, z, id); } }
      else if (k === RAIL) { if (e.cart && !rs<'rail'>(id).powered && rs<'rail'>(id).rail === 'detector_rail') { this.columns = null; this.rails.detect(x, y, z); } }
      else if (k === BUTTON && e.arrow && wooden(switchOf(id).base) && !switchOf(id).pressed) { this.columns = null; this.checkButton(x, y, z, id); }
    }
  }

  /** A button or plate that was down in a save from before redstone: let it come up when its time is over, and those it holds open know that it is down. */
  resume(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    if (!this.waits(x, y, z, id)) this.schedule(x, y, z, id, 20);
    this.later(x, y, z);
  }
  /** Someone hit, used or trod on redstone ore: it glows (vanilla RedStoneOreBlock.interact). */
  glow(x: number, y: number, z: number): void {
    const lit = B.LIT_ORE[this.world.getBlockOr(x, y, z, 0)];
    if (lit) this.put(x, y, z, lit, TELL);
  }
  /** What a block gives has changed though the block has not (a trapped chest, a jukebox). */
  gaveOther(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z);
    this.around(x, y, z, id);
    if (KIND[id] === TRAPPED) this.around(x, y - 1, z, id);
  }

  /** Lightning struck a rod: a signal for eight ticks. */
  strikeRod(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z), s = stOf(id, 'rod');
    if (!s) return;
    const on = stBlock({ ...s, powered: true });
    if (!s.powered) { this.put(x, y, z, on); this.rodTold(x, y, z); }
    this.schedule(x, y, z, on, 8);
  }
  /** A page was turned on a lectern: a signal for two ticks (vanilla LecternBlock.signalPageChange). */
  leafed(x: number, y: number, z: number): void {
    const s = stOf(this.world.getBlock(x, y, z), 'lectern');
    if (!s) return;
    const on = stBlock({ ...s, powered: true });
    if (!s.powered) { this.put(x, y, z, on, TELL); this.around(x, y - 1, z, on); }
    this.schedule(x, y, z, on, 2);
  }
  /** What a rod is fixed to passes its signal on. */
  private rodTold(x: number, y: number, z: number): void {
    const id = this.world.getBlock(x, y, z), d = wayOf(stOf(id, 'rod')!.facing) ^ 1;
    this.around(x, y, z, id);
    this.around(x + DX[d], y + DY[d], z + DZ[d], id);
  }

  // --- Doors, notes, TNT ------------------------------------------------------------------------------------

  /** A door, trapdoor or gate does what the signal at it says: only one that comes or goes moves it (vanilla neighborChanged). */
  private answer(x: number, y: number, z: number, quiet: boolean): void {
    const w = this.world, id = w.getBlock(x, y, z), door = DOOR_STATE[id], s = SHAPE_STATE[id];
    if (door) {
      const ly = door.half === 'lower' ? y : y - 1, lower = DOOR_STATE[w.getBlock(x, ly, z)], upper = DOOR_STATE[w.getBlock(x, ly + 1, z)];
      if (lower?.half !== 'lower' || upper?.half !== 'upper') return;
      const on = this.powered(x, ly, z) || this.powered(x, ly + 1, z);
      if (on === !!lower.powered) return;
      this.setDoor(x, ly, z, lower, upper, on, on);
      if (on !== lower.open && !quiet) this.creak(x, y, z, on, id);
    } else if (s?.kind === 'gate' || s?.kind === 'trapdoor') {
      const on = this.powered(x, y, z);
      if (on === !!s.powered) return;
      this.put(x, y, z, B.shapeBlock({ ...s, open: on, powered: on }));
      if (on !== s.open && !quiet) this.creak(x, y, z, on, id);
    }
  }
  private setDoor(x: number, y: number, z: number, lower: B.DoorState, upper: B.DoorState, open: boolean, powered: boolean): void {
    // The upper half first, so that the lower never sees one that does not fit it.
    this.together(() => { this.put(x, y + 1, z, B.doorBlock({ ...upper, open, powered })); this.put(x, y, z, B.doorBlock({ ...lower, open, powered })); });
  }
  private creak(x: number, y: number, z: number, open: boolean, id: number): void { this.host.fx(open ? 'doorOpen' : 'doorClose', x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].name); }

  /** Open or shut whatever stands at a place by hand, or by someone who can open doors. */
  swing(x: number, y: number, z: number, open: boolean): boolean {
    const w = this.world, id = w.getBlockOr(x, y, z, 0), door = DOOR_STATE[id], s = SHAPE_STATE[id];
    if (door) {
      const ly = door.half === 'lower' ? y : y - 1, lower = DOOR_STATE[w.getBlock(x, ly, z)], upper = DOOR_STATE[w.getBlock(x, ly + 1, z)];
      if (!lower || !upper || lower.open === open) return false;
      this.setDoor(x, ly, z, lower, upper, open, !!lower.powered);
    } else if ((s?.kind === 'gate' || s?.kind === 'trapdoor') && s.open !== open) this.put(x, y, z, B.shapeBlock({ ...s, open }));
    else return false;
    this.creak(x, y, z, open, id);
    return true;
  }

  /** A note block plays, if it has room to. */
  play(x: number, y: number, z: number, note: number): void { if (this.world.getBlock(x, y + 1, z) === B.AIR) this.host.note(x, y, z, note); }
  /** Struck by hand, a note block plays too. */
  tap(x: number, y: number, z: number): void { const s = RS_STATE[this.world.getBlockOr(x, y, z, 0)]; if (s?.kind === 'note') this.play(x, y, z, s.note); }
  /** Set TNT off. */
  prime(x: number, y: number, z: number): void {
    if (this.world.getBlock(x, y, z) !== B.TNT || this.host.damp?.()) return;
    this.put(x, y, z, B.AIR, TELL);
    this.host.prime(x, y, z);
  }

  // --- By hand -----------------------------------------------------------------------------------------------

  /** Right-click. `look`: which way whoever does it is looking. False: nothing to be done with it by hand. */
  use(x: number, y: number, z: number, look: B.Horizontal): boolean {
    const w = this.world, id = w.getBlock(x, y, z), s = RS_STATE[id], shape = SHAPE_STATE[id];
    if (KIND[id] === BUTTON) return this.press(x, y, z);
    if (shape?.kind === 'gate' || shape?.kind === 'trapdoor') {
      if (shape.base === 'iron') return false;
      // A gate opens away from whoever opens it (vanilla FenceGateBlock.useWithoutItem).
      if (shape.kind === 'gate' && !shape.open && B.FACING_STEP[shape.facing].every((v, i) => v === -B.FACING_STEP[look][i])) this.put(x, y, z, B.shapeBlock({ ...shape, facing: look }), HIDE);
      return this.swing(x, y, z, !shape.open);
    }
    switch (s?.kind) {
      case 'lever': {
        const next = rsBlock({ ...s, powered: !s.powered });
        this.put(x, y, z, next, TELL);
        this.switched(x, y, z, next);
        this.host.fx(s.powered ? 'clickOff' : 'clickOn', x + 0.5, y + 0.5, z + 0.5, 'blockbound:lever');
        return true;
      }
      case 'repeater': this.put(x, y, z, rsBlock({ ...s, delay: s.delay % 4 + 1 }), TELL); return true;
      case 'comparator': {
        const next = rsBlock({ ...s, subtract: !s.subtract });
        this.host.sound('block.comparator.click', x + 0.5, y + 0.5, z + 0.5, 0.3, s.subtract ? 0.5 : 0.55);
        this.put(x, y, z, next);
        this.refresh(x, y, z, next);
        return true;
      }
      case 'daylight': {
        const next = rsBlock({ ...s, inverted: !s.inverted });
        this.put(x, y, z, next);
        this.daylight(x, y, z, next);
        return true;
      }
      case 'note': { const note = (s.note + 1) % 25; this.put(x, y, z, rsBlock({ ...s, note }), TELL); this.play(x, y, z, note); return true; }
      case 'wire': {
        // Joined to nothing it can be a cross or a dot, whichever one likes.
        if (wireShape(w, x, y, z, true) !== 0) return false;
        this.put(x, y, z, rsBlock({ ...s, dot: !s.dot }), TELL);
        this.farAround(x, y, z, id);
        return true;
      }
    }
    return false;
  }
}

type Switch = Extract<B.ShapeState, { kind: 'button' | 'plate' }>;
const switchOf = (id: number): Switch => SHAPE_STATE[id] as Switch;
