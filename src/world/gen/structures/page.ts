import * as B from '../../blocks';
import type { Horizontal, Way } from '../../blocks';
import { dataKind, freshData, type BlockData } from '../../blockData';
import { MAX_Y, MIN_Y } from '../../constants';
import type { ItemStack } from '../../../inventory/Inventory';
import type { Box, StructureChest, StructureMob, StructureSpawner } from '../nether/structures/draw';
import type { ProtoChunk } from '../proto';
import { hashFloat } from '../random';

export { meets, holds, type Box } from '../nether/structures/draw';

/** Something a block of a structure keeps from the start: what a pot holds, what lies buried in the sand. */
export interface StructureData { type: 'data'; x: number; y: number; z: number; data: BlockData }
/** A brewing stand with bottles on it: what lies in its five places. */
export interface StructureStand { type: 'brewer'; x: number; y: number; z: number; items: (ItemStack | null)[] }
export interface Remains { blockEntities: (StructureChest | StructureSpawner | StructureData | StructureStand)[]; mobs: StructureMob[] }

/** One chunk of the overworld to draw a structure in: whatever falls outside of it is dropped. */
/** Sculk that hears, which the server has to know of. */
const EARS = Uint8Array.from(B.BLOCKS, (b) => dataKind(b.id) === 'sculk' ? 1 : 0);

/** Where a fluid goes. */
const FLOWS = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const;

export class Page {
  readonly left: Remains = { blockEntities: [], mobs: [] };
  readonly x0: number; readonly z0: number;
  constructor(readonly chunk: ProtoChunk, /** The highest ground of each column, z << 4 | x: kept right for what grows on it. */ readonly tops: Int32Array, readonly seed: number) { this.x0 = chunk.cx * 16; this.z0 = chunk.cz * 16; }

  has(x: number, z: number): boolean { return x >> 4 === this.chunk.cx && z >> 4 === this.chunk.cz; }
  get(x: number, y: number, z: number): number { return this.has(x, z) ? this.chunk.get(x & 15, y, z & 15) : -1; }
  /** How often a piece asked for a block there is none of: never, as the tests see to. */
  static lost = 0;
  set(x: number, y: number, z: number, id: number): void {
    if (id === undefined) { Page.lost++; return; }
    if (id < 0 || y <= MIN_Y || y >= MAX_Y || !this.has(x, z)) return;
    const k = y << 8 | (z & 15) << 4 | (x & 15);
    // (Water put where water was already is at rest, as far as can be told from here.)
    if (B.FLUID_KIND[id]) { if (!this.wet.has(k)) this.wet.set(k, this.chunk.get(x & 15, y, z & 15) === id); }
    this.chunk.set(x & 15, y, z & 15, id);
    // (What is built over later is not taken up again: the block has to be there.)
    if (EARS[id]) this.left.blockEntities.push({ type: 'data', x, y, z, data: freshData('sculk') });
  }
  /** Water and lava that were put here, and whether the same was there before. */
  private wet = new Map<number, boolean>();
  /** Everything is drawn: only what has somewhere to flow to is looked at when the chunk is loaded. (An ocean monument is tens of thousands of blocks of water that go nowhere.) */
  done(): void {
    for (const [k, rested] of this.wet) {
      const x = k & 15, z = k >> 4 & 15, y = k >> 8, id = this.chunk.get(x, y, z), kind = B.FLUID_KIND[id];
      if (!kind) continue;
      let flows = B.FLUID_LEVEL[id] !== 0;
      for (const [dx, dy, dz] of FLOWS) {
        if (flows) break;
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nx > 15 || nz < 0 || nz > 15) { flows = !rested; continue; }
        const n = this.chunk.get(nx, y + dy, nz);
        flows = B.FLUID_KIND[n] ? B.FLUID_KIND[n] !== kind || B.FLUID_LEVEL[n] !== 0 : !B.IS_SOLID[n];
      }
      if (flows) this.chunk.fluidTicks.push(k);
    }
    this.wet.clear();
  }
  /** All of a box that is in this chunk. */
  each(b: Box, f: (x: number, y: number, z: number) => void): void {
    const x1 = Math.min(b.x1, this.x0 + 15), z1 = Math.min(b.z1, this.z0 + 15);
    for (let y = Math.max(MIN_Y + 1, b.y0); y <= Math.min(MAX_Y - 1, b.y1); y++) for (let z = Math.max(b.z0, this.z0); z <= z1; z++) for (let x = Math.max(b.x0, this.x0); x <= x1; x++) f(x, y, z);
  }
  columns(b: { x0: number; x1: number; z0: number; z1: number }, f: (x: number, z: number) => void): void {
    for (let z = Math.max(b.z0, this.z0); z <= Math.min(b.z1, this.z0 + 15); z++) for (let x = Math.max(b.x0, this.x0); x <= Math.min(b.x1, this.x0 + 15); x++) f(x, z);
  }
  fill(b: Box, paint: Paint): void { this.each(b, (x, y, z) => this.set(x, y, z, typeof paint === 'number' ? paint : paint(x, y, z))); }
  top(x: number, z: number): number { return this.tops[(z & 15) << 4 | (x & 15)]; }
  setTop(x: number, z: number, y: number): void { this.tops[(z & 15) << 4 | (x & 15)] = y; }

  chest(x: number, y: number, z: number, id: number, loot: string, seed: number): void {
    if (!this.has(x, z)) return;
    this.set(x, y, z, id);
    this.left.blockEntities.push({ type: 'chest', x, y, z, loot, seed });
  }
  spawner(x: number, y: number, z: number, mob: string): void {
    if (!this.has(x, z)) return;
    this.set(x, y, z, B.SPAWNER);
    this.left.blockEntities.push({ type: 'spawner', x, y, z, mob });
  }
  /** `items`: three bottles, what is brewed, and the powder. */
  stand(x: number, y: number, z: number, items: (ItemStack | null)[]): void {
    if (!this.has(x, z)) return;
    this.set(x, y, z, B.BREWING_STANDS[(items[0] ? 1 : 0) | (items[1] ? 2 : 0) | (items[2] ? 4 : 0)]);
    this.left.blockEntities.push({ type: 'brewer', x, y, z, items });
  }
  keep(x: number, y: number, z: number, id: number, data: BlockData): void {
    if (!this.has(x, z)) return;
    this.set(x, y, z, id);
    this.left.blockEntities.push({ type: 'data', x, y, z, data });
  }
  trial(x: number, y: number, z: number, mob: string): void {
    if (!this.has(x, z)) return;
    this.set(x, y, z, B.stBlock({ kind: 'trial_spawner', mode: 'waiting', ominous: false }));
    this.left.blockEntities.push({ type: 'data', x, y, z, data: { ...freshData('trial'), mob } as BlockData });
  }
  vault(x: number, y: number, z: number, facing: Horizontal, ominous: boolean): void {
    if (!this.has(x, z)) return;
    this.set(x, y, z, B.stBlock({ kind: 'vault', mode: 'inactive', ominous, facing }));
    this.left.blockEntities.push({ type: 'data', x, y, z, data: freshData('vault') });
  }
  mob(type: string, x: number, y: number, z: number, seed: number, more?: { loot?: string; note?: string }): void {
    if (this.has(Math.floor(x), Math.floor(z))) this.left.mobs.push({ type, x, y, z, yaw: (seed >>> 8) % 628 / 100, seed, ...more });
  }
  /** A number from 0 up to 1 that belongs to a place. */
  chance(x: number, y: number, z: number, salt = 0): number { return hashFloat(this.seed, x, y, z, salt); }
}

/** A block, or what decides on one from its place. Below 0: what is there stays. */
export type Paint = number | ((x: number, y: number, z: number) => number);

/**
 * The place a piece is drawn in, turned: `a` goes to its right, `h` up and
 * `d` away from whoever comes in through its front, which faces `front`.
 */
export class Frame {
  private readonly fx: number; private readonly fz: number;
  /** The way one goes in. */
  readonly on: Horizontal;
  constructor(readonly x: number, readonly y: number, readonly z: number, readonly front: Horizontal, readonly mirror = false) {
    this.on = B.CLOCKWISE[B.CLOCKWISE[front]];
    [this.fx, this.fz] = B.FACING_STEP[this.on];
  }
  at(a: number, h: number, d: number): [number, number, number] {
    if (this.mirror) a = -a;
    return [this.x + this.fx * d - this.fz * a, this.y + h, this.z + this.fz * d + this.fx * a];
  }
  /** Where a place lies in the frame. */
  into(x: number, y: number, z: number): [number, number, number] {
    const dx = x - this.x, dz = z - this.z, a = -dx * this.fz + dz * this.fx;
    return [this.mirror ? -a : a, y - this.y, dx * this.fx + dz * this.fz];
  }
  box(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number): Box {
    const [x0, y0, z0] = this.at(a0, h0, d0), [x1, y1, z1] = this.at(a1, h1, d1);
    return { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1) };
  }
  /** A way as the piece sees it: 'south' is its front, 'north' its back, 'east' its right-hand side for whoever comes in. */
  way(w: Horizontal): Horizontal {
    if (this.mirror && (w === 'east' || w === 'west')) w = w === 'east' ? 'west' : 'east';
    return w === 'south' ? this.front : w === 'north' ? this.on : w === 'east' ? B.CLOCKWISE[this.on] : B.COUNTER_CLOCKWISE[this.on];
  }
  look(w: Way): Way { return w === 'up' || w === 'down' ? w : this.way(w); }
}

const ID = new Map<string, number>();
/** The id of a block by its short name. */
export function block(name: string): number {
  let i = ID.get(name);
  if (i === undefined) ID.set(name, i = B.blockIdByName(`blockbound:${name}`));
  return i;
}

/** Draws in a frame. */
export class Brush {
  constructor(readonly page: Page, readonly f: Frame) {}
  fill(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, paint: Paint): this { this.page.fill(this.f.box(a0, h0, d0, a1, h1, d1), paint); return this; }
  put(a: number, h: number, d: number, paint: Paint): this {
    const [x, y, z] = this.f.at(a, h, d);
    if (this.page.has(x, z)) this.page.set(x, y, z, typeof paint === 'number' ? paint : paint(x, y, z));
    return this;
  }
  get(a: number, h: number, d: number): number { const [x, y, z] = this.f.at(a, h, d); return this.page.get(x, y, z); }
  /** The four walls of a room, without floor and ceiling. */
  walls(a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, paint: Paint): this {
    return this.fill(a0, h0, d0, a1, h1, d0, paint).fill(a0, h0, d1, a1, h1, d1, paint).fill(a0, h0, d0, a0, h1, d1, paint).fill(a1, h0, d0, a1, h1, d1, paint);
  }
  stairs(base: string, way: Horizontal, half: 'bottom' | 'top' = 'bottom'): number { return B.shapeBlock({ kind: 'stairs', base, facing: this.f.way(way), half }); }
  trapdoor(base: string, way: Horizontal, open = false, half: 'bottom' | 'top' = 'bottom'): number { return B.shapeBlock({ kind: 'trapdoor', base, facing: this.f.way(way), half, open }); }
  door(a: number, h: number, d: number, kind: string, way: Horizontal = 'north', hinge: 'left' | 'right' = 'left', open = false): this {
    for (const half of ['lower', 'upper'] as const) this.put(a, h + (half === 'upper' ? 1 : 0), d, B.doorBlock({ kind: kind as B.DoorKind, half, facing: this.f.way(way), hinge: this.f.mirror ? (hinge === 'left' ? 'right' : 'left') : hinge, open }));
    return this;
  }
  /** A bed whose head is one further on that way. */
  bed(a: number, h: number, d: number, way: Horizontal): this {
    const [sa, sd] = LOCAL[way], facing = this.f.way(way);
    return this.put(a, h, d, B.bedBlock('foot', facing)).put(a + sa, h, d + sd, B.bedBlock('head', facing));
  }
  /** Something that turns towards `way`. */
  facing(name: string, way: Horizontal): number { return B.FACING_OF[block(name)]?.[this.f.way(way)] ?? block(name); }
  torch(a: number, h: number, d: number, way: Horizontal | 'floor' = 'floor'): this { return this.put(a, h, d, way === 'floor' ? B.TORCH : B.WALL_TORCHES[OPPOSITE[this.f.way(way)]]); }
  chest(a: number, h: number, d: number, way: Horizontal, loot: string, salt = 0): this {
    const [x, y, z] = this.f.at(a, h, d);
    this.page.chest(x, y, z, B.chestBlock(this.f.way(way), 'single'), loot, this.seedAt(x, y, z, salt));
    return this;
  }
  barrel(a: number, h: number, d: number, loot: string, way: Way = 'up'): this {
    const [x, y, z] = this.f.at(a, h, d);
    this.page.chest(x, y, z, B.FACING_OF[block('barrel')]![this.f.look(way)] ?? block('barrel'), loot, this.seedAt(x, y, z));
    return this;
  }
  spawner(a: number, h: number, d: number, mob: string): this { const [x, y, z] = this.f.at(a, h, d); this.page.spawner(x, y, z, mob); return this; }
  mob(type: string, a: number, h: number, d: number, more?: { loot?: string; note?: string }): this { const [x, y, z] = this.f.at(a, h, d); this.page.mob(type, x + 0.5, y, z + 0.5, this.seedAt(x, y, z), more); return this; }
  pot(a: number, h: number, d: number, loot: string, sherds?: string[]): this {
    const [x, y, z] = this.f.at(a, h, d);
    this.page.keep(x, y, z, block('decorated_pot'), { kind: 'pot', item: null, loot, seed: this.seedAt(x, y, z), ...(sherds ? { sherds } : {}) });
    return this;
  }
  /** Sand or gravel with something in it. */
  buried(a: number, h: number, d: number, base: 'sand' | 'gravel', loot: string): this {
    const [x, y, z] = this.f.at(a, h, d);
    this.page.keep(x, y, z, block(`suspicious_${base}`), { kind: 'buried', loot, seed: this.seedAt(x, y, z) });
    return this;
  }
  seedAt(x: number, y: number, z: number, salt = 0): number { return Math.floor(this.page.chance(x, y, z, 0x10075 + salt) * 0x7fffffff); }
  /** Down from here to firm ground (vanilla fillColumnDown). */
  pillar(a: number, h: number, d: number, paint: Paint, most = 40): this {
    const [x, y, z] = this.f.at(a, h, d);
    if (!this.page.has(x, z)) return this;
    for (let i = 0; i < most && soft(this.page.get(x, y - i, z)); i++) this.page.set(x, y - i, z, typeof paint === 'number' ? paint : paint(x, y - i, z));
    return this;
  }
}
/** A step in the frame, by the way the piece sees it. */
export const LOCAL: Record<Horizontal, readonly [a: number, d: number]> = { south: [0, -1], north: [0, 1], east: [1, 0], west: [-1, 0] };
export const OPPOSITE: Record<Horizontal, Horizontal> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** Nothing to stand on: air, water, plants. */
export const soft = (id: number): boolean => id >= 0 && (id === B.AIR || !B.IS_SOLID[id] || LEAVES.test(B.BLOCKS[id].name));
const LEAVES = /_leaves/;
