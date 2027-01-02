import type { BlockInit, Box6, Horizontal, ModelBox } from './blocks';
import type { CrossedPlanes } from './buildingBlocks';
import { makers, type CaveRegistrar } from './caveBlocks';
import { PAINTS } from './colourBlocks';
import { COPPER_AGES } from './copperBlocks';
import { pointBox, WAYS } from './endBlocks';
import { quadsOf, TURNS, turnCube, turnPoint, type Part, type Side } from './models';
import { registerShapes, type Family } from './netherBlocks';
import type { Way } from './redstoneBlocks';

/**
 * What Java Edition has and this game had not yet: beds, panes, candles and
 * concrete shapes in every colour, glazed terracotta, cakes, the copper bars,
 * chains, lanterns, torches and lightning rods, the straw bed, scaffolding,
 * cocoa, crafter, beacon, ender chest, the bookshelf one can take from, and
 * the blocks for builders of maps. Called once by blocks.ts after everything
 * older, so that the ids of older blocks stay as they were.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;
const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const six = (t: string): string[] => [t, t, t, t, t, t];
export const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const B = (n: string) => `blockbound:${n}`;

/** Which way the front points and which way the top (vanilla FrontAndTop), and the quarter turns from north and up. */
export const ORIENTATIONS = {
  north_up: [0, 0], east_up: [0, 1], south_up: [0, 2], west_up: [0, 3], down_north: [1, 0], down_east: [1, 1], down_south: [1, 2], down_west: [1, 3], up_south: [3, 0], up_west: [3, 1], up_north: [3, 2], up_east: [3, 3],
} as const;
export type Orientation = keyof typeof ORIENTATIONS;
export const STRUCTURE_MODES = ['load', 'save', 'corner', 'data'] as const;
export const TEST_MODES = ['start', 'log', 'fail', 'accept'] as const;

/** Flowers that came after the first pots: what grows in one, and the block's own name when it is another. */
export const POTTED_LATER: Readonly<Record<string, string>> = {
  cherry_sapling: 'cherry_sapling', pale_oak_sapling: 'pale_oak_sapling', poplar_sapling: 'poplar_sapling', mangrove_propagule: 'mangrove_propagule', torchflower: 'torchflower', wither_rose: 'wither_rose', golden_dandelion: 'golden_dandelion',
  closed_eyeblossom: 'closed_eyeblossom', open_eyeblossom: 'open_eyeblossom', azalea: 'azalea_bush', flowering_azalea: 'flowering_azalea_bush',
};

export type RestState =
  /** `colour`: '' is one that was never dyed. */
  | { kind: 'candle_cake'; colour: string; lit: boolean }
  | { kind: 'cake'; bites: number }
  | { kind: 'glazed'; colour: string; facing: Horizontal }
  | { kind: 'straw_bed'; part: 'head' | 'foot'; facing: Horizontal }
  | { kind: 'copper_lantern'; base: string; hanging: boolean }
  | { kind: 'rod'; base: string; facing: Way; powered: boolean }
  | { kind: 'light'; level: number }
  | { kind: 'crafter'; front: Orientation; triggered: boolean; crafting: boolean }
  | { kind: 'ender_chest'; facing: Horizontal }
  /** `books`: a bit for each of its six places, from the upper left. */
  | { kind: 'books'; facing: Horizontal; books: number }
  /** `powered`: a page was just turned. */
  | { kind: 'lectern'; facing: Horizontal; book: boolean; powered: boolean }
  | { kind: 'cocoa'; age: number; facing: Horizontal }
  /** `distance`: how far it is from one that stands on something; 7 falls. */
  | { kind: 'scaffolding'; distance: number; bottom: boolean }
  | { kind: 'full_cauldron'; of: 'lava' | 'powder_snow'; level: number }
  | { kind: 'jigsaw'; front: Orientation }
  | { kind: 'structure_block'; mode: (typeof STRUCTURE_MODES)[number] }
  | { kind: 'test_block'; mode: (typeof TEST_MODES)[number] };

/** Where candles stand on a block, and how high each is. */
export const CANDLE_STICKS = [[[8, 8, 6]], [[6, 9, 5], [10, 7, 6]], [[6, 10, 3], [8, 7, 6], [11, 9, 5]], [[6, 5, 5], [10, 5, 6], [5, 10, 3], [9, 10, 5]]] as const;
export const candleName = (colour: string): string => (colour ? `${colour}_candle` : 'candle');
const wick = (x: number, z: number, y: number, lit: boolean): CrossedPlanes => ({ tile: lit ? 'candle_wick_lit' : 'candle_wick', x, z, half: 1.4, y0: y, y1: y + (lit ? 5 : 1), u0: 6.5, u1: 9.5, v0: 0, v1: lit ? 5 : 1, ...(lit ? { glow: true as const } : {}) });

const CONCRETE_FAMILIES: Family[] = PAINTS.map((c) => ({ base: `${c}_concrete`, display: `${title(c)} Concrete`, hardness: 1.8, resistance: 1.8, tool: 'pickaxe', side: `${c}_concrete` }));

/** The straw bed, its head to the north: loose stalks stick out all round. */
function strawBed(part: 'head' | 'foot'): Part[] {
  const top = `straw_bed_${part}`, side = 'straw_bed_side', frill = 'straw_bed_frill', out: Part[] = [];
  out.push({ a: [0, 0, 0], b: [16, 4, 16], f: { u: top, d: 'straw_bed_side', e: side, w: side, ...(part === 'head' ? { n: side } : { s: side }) } });
  if (part === 'head') out.push({ a: [0, 4, 0], b: [16, 5, 8], f: { u: top, e: side, w: side, n: side, s: side } });
  const flat = (a: [number, number, number], b: [number, number, number], turn: number) => out.push({ a, b, f: { u: { t: frill, uv: [0, 0, 16, 3], turn } }, both: true });
  flat([16, 0.1, 0], [19, 0.1, 16], 1); flat([-3, 0.12, 0], [0, 0.12, 16], 3);
  if (part === 'foot') flat([0, 0.13, 16], [16, 0.13, 19], 2); else flat([0, 0.13, -3], [16, 0.13, 0], 0);
  return out;
}

const SCAFFOLD = (bottom: boolean): Part[] => {
  const top = 'scaffolding_top', s = 'scaffolding_side', d = 'scaffolding_bottom', parts: Part[] = [{ a: [0, 15.99, 0], b: [16, 16, 16], f: { u: top, d: top } }];
  for (const [x, z] of [[0, 0], [0, 14], [14, 14], [14, 0]]) parts.push({ a: [x, 0, z], b: [x + 2, 16, z + 2], f: { n: s, e: s, s, w: s, d } });
  const rim = (y: number, v: number) => {
    const inner = { t: s, uv: [2, 2, 14, 4] as [number, number, number, number] }, outer = { t: s, uv: [2, v, 14, v + 2] as [number, number, number, number] };
    parts.push({ a: [2, y, 0], b: [14, y + 2, 2], f: { n: outer, s: inner, d, ...(v ? { u: d } : {}) } }, { a: [2, y, 14], b: [14, y + 2, 16], f: { s: outer, n: inner, d } },
      { a: [14, y, 2], b: [16, y + 2, 14], f: { e: outer, w: inner, d } }, { a: [0, y, 2], b: [2, y + 2, 14], f: { w: outer, e: inner, d } });
  };
  rim(14, 0);
  if (bottom) { parts.push({ a: [0, 1.99, 0], b: [16, 2, 16], f: { u: top, d: top } }); rim(0, 0); }
  return parts;
};

/** Cocoa hanging from a trunk to the north... drawn for one that faces south, as in vanilla. */
const COCOA = (age: number): Part[] => {
  const t = `cocoa_stage${age}`, w = 4 + age * 2, h = [5, 7, 9][age], x = 8 - w / 2, y = 12 - h, z = [11, 9, 7][age], u0 = [11, 9, 8][age], top = { t, uv: [0, 0, w, w] as [number, number, number, number] }, side = { t, uv: [u0, 4, u0 + w, 4 + h] as [number, number, number, number] };
  return [{ a: [x, y, z], b: [x + w, 12, z + w], f: { u: top, d: top, n: side, s: side, e: side, w: side } }, { a: [8, 12, 12], b: [8, 16, 16], f: { w: { t, uv: [12, 0, 16, 4] }, e: { t, uv: [16, 0, 12, 4] } } }];
};

export function registerRest(reg: CaveRegistrar & { planes: (CrossedPlanes[] | undefined)[]; turns: (number | undefined)[]; beds: Record<string, Record<string, number>>; parts: ({ body: Box6[]; aim: Box6[] } | undefined)[] },
  copper: { next: Map<number, number>; before: Map<number, number>; waxed: Map<number, number>; unwaxed: Map<number, number> }) {
  const { boxed, turning, planes, turns, put, logAxes, defOf, idOf, torch, wallTorchBox } = reg, { id, model } = makers(reg);
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  const TURN: Record<Horizontal, number> = { south: 0, west: 4, north: 8, east: 12 };
  const turned = (init: BlockInit, turn: number, boxes: ModelBox[]): number => { const i = boxed(init, boxes); if (turn) turns[i] = turn * Math.PI / 8; return i; };
  /** A cube whose sides are drawn for north. */
  const cube = (faces: Record<Side, string | [string, number]>, way: readonly [number, number]): Pick<BlockInit, 'textures' | 'faceTurns'> => {
    const { tiles: t, turns: q } = turnCube(faces, way);
    return { textures: { all: t.s, east: t.e, west: t.w, top: t.u, bottom: t.d, south: t.s, north: t.n }, ...(q.some((v) => v) ? { faceTurns: q } : {}) };
  };
  /** ids[wax][age], for each state in the same order: what weather, wax and an axe make of them. */
  const aged = (make: (base: string, age: string, a: number) => number[]): number[][][] => {
    const ids = [false, true].map((wax) => COPPER_AGES.map((age, a) => make(`${wax ? 'waxed_' : ''}${age}`, age, a)));
    for (let a = 0; a < 4; a++) ids[0][a].forEach((i, k) => {
      copper.waxed.set(i, ids[1][a][k]); copper.unwaxed.set(ids[1][a][k], i);
      if (a < 3) { copper.next.set(i, ids[0][a + 1][k]); copper.before.set(ids[0][a + 1][k], i); }
    });
    return ids;
  };

  // --- Beds of every other colour, and one of straw -------------------------------------------------------
  for (const c of PAINTS) if (c !== 'white') {
    const halves: Record<string, number> = {}, name = `${c}_bed`;
    for (const facing of FACINGS) for (const part of ['foot', 'head'] as const) halves[`${part}_${facing}`] = id({
      name: B(`${name}_${part}_${facing}`), displayName: title(name), renderType: 'bed', solid: true, opaque: false, ao: false, hardness: 0.2, survive: 'bed', facing, bedPart: part, partner: B(`${name}_${part === 'foot' ? 'head' : 'foot'}_${facing}`),
      item: B(name), drops: B(name), creative: false, lightOpacity: 0, igniteOdds: 0, textures: { all: `${name}_${part}_side`, top: `${name}_${part}_top`, bottom: 'bed_bottom', south: `${name}_foot_end`, north: 'bed_head_end' },
      selectionBox: [0, 0, 0, 1, 9 / 16, 1], collisionBox: [0, 0, 0, 1, 9 / 16, 1],
    });
    reg.beds[c] = halves;
  }
  {
    const halves: Record<string, number> = {};
    for (const facing of FACINGS) for (const part of ['foot', 'head'] as const) halves[`${part}_${facing}`] = put({ kind: 'straw_bed', part, facing }, model({
      name: B(`straw_bed_${part}_${facing}`), displayName: 'Straw Bed', solid: true, hardness: 0.2, igniteOdds: 60, burnOdds: 20, survive: 'bed', facing, bedPart: part, partner: B(`straw_bed_${part === 'foot' ? 'head' : 'foot'}_${facing}`),
      item: B('straw_bed'), drops: B('straw_bed'), creative: false, lightOpacity: 0, textures: { all: 'straw_bed_side', top: `straw_bed_${part}` }, selectionBox: [0, 0, 0, 1, 4 / 16, 1], collisionBox: [0, 0, 0, 1, 4 / 16, 1],
    }, quadsOf(strawBed(part), TURNS[facing])));
    reg.beds.straw = halves;
  }

  // --- Glass panes, glazed terracotta, and concrete in shapes -----------------------------------------------
  for (const c of PAINTS) id({
    name: B(`${c}_stained_glass_pane`), displayName: title(`${c}_stained_glass_pane`), renderType: 'pane', solid: true, opaque: false, ao: false, hardness: 0.3, drops: null, selectionBox: cell([7, 0, 7, 9, 16, 9]), collisionBox: cell([7, 0, 7, 9, 16, 9]),
    textures: { all: `${c}_stained_glass`, top: `${c}_stained_glass_pane_top`, bottom: `${c}_stained_glass_pane_top` },
  });
  for (const c of PAINTS) {
    const t = `${c}_glazed_terracotta`, ids = {} as Record<Horizontal, number>;
    for (const facing of FACINGS) ids[facing] = put({ kind: 'glazed', colour: c, facing }, id({
      ...pick, name: B(facing === 'south' ? t : `${t}_${facing}`), displayName: title(t), hardness: 1.4, resistance: 1.4, facing, creative: facing === 'south', item: B(t), drops: B(t),
      ...cube({ u: t, d: t, n: [t, 1], s: [t, 3], w: t, e: [t, 2] }, [0, { south: 0, west: 1, north: 2, east: 3 }[facing]]),
    }));
    turning(ids);
  }
  registerShapes(reg, CONCRETE_FAMILIES, [], []);
  registerShapes(reg, [{ base: 'petrified_oak', display: 'Petrified Oak', hardness: 2, tool: 'pickaxe', side: 'oak_planks', slabOnly: true }], [], []);

  // --- Candles in every colour, and cakes -----------------------------------------------------------------------
  for (const colour of PAINTS) {
    const name = candleName(colour), box: Box6[] = [[7, 0, 7, 9, 6, 9], [5, 0, 6, 11, 6, 10], [5, 0, 6, 12, 6, 11], [4, 0, 4, 11, 6, 11]];
    for (const lit of [false, true]) for (let count = 1; count <= 4; count++) {
      const i = put({ kind: 'candle', colour, count, lit }, boxed({
        name: B(`${name}${count > 1 ? `_${count}` : ''}${lit ? '_lit' : ''}`), displayName: title(name), hardness: 0.1, survive: 'carpet', creative: count === 1 && !lit, item: B(name), drops: B(name), lightEmission: lit ? count * 3 : 0,
        textures: { all: name }, selectionBox: cell(box[count - 1]), collisionBox: cell(box[count - 1]),
      }, CANDLE_STICKS[count - 1].map(([x, z, h]): ModelBox => ({ box: [x - 1, 0, z - 1, x + 1, h, z + 1], tiles: six(name), uv: [0, 0, 0, 2, h, 2] }))));
      planes[i] = CANDLE_STICKS[count - 1].map(([x, z, h]) => wick(x, z, h, lit));
    }
  }
  const sponge = { hardness: 0.5, survive: 'cake' as const, drops: null, textures: { side: 'cake_side', top: 'cake_top', bottom: 'cake_bottom' } };
  const CAKES: number[] = [];
  for (let bites = 0; bites < 7; bites++) {
    const box: Box6 = [1 + bites * 2, 0, 1, 15, 8, 15];
    CAKES.push(put({ kind: 'cake', bites }, boxed({ ...sponge, name: B(bites ? `cake_${bites}` : 'cake'), displayName: 'Cake', creative: !bites, item: B('cake'), selectionBox: cell(box), collisionBox: cell(box) },
      [{ box, tiles: ['cake_side', bites ? 'cake_inner' : 'cake_side', 'cake_top', 'cake_bottom', 'cake_side', 'cake_side'] }])));
  }
  for (const colour of ['', ...PAINTS]) for (const lit of [false, true]) {
    const c = candleName(colour), i = put({ kind: 'candle_cake', colour, lit }, boxed({
      ...sponge, name: B(`${c}_cake${lit ? '_lit' : ''}`), displayName: `Cake with ${title(c)}`, creative: false, item: B('cake'), drops: B(c), lightEmission: lit ? 3 : 0, selectionBox: cell([1, 0, 1, 15, 14, 15]), collisionBox: cell([1, 0, 1, 15, 8, 15]),
    }, [{ box: [1, 0, 1, 15, 8, 15], tiles: ['cake_side', 'cake_side', 'cake_top', 'cake_bottom', 'cake_side', 'cake_side'] }, { box: [7, 8, 7, 9, 14, 9], tiles: six(c), uv: [0, 0, 0, 2, 6, 2] }]));
    planes[i] = [wick(8, 8, 14, lit)];
  }

  // --- Of copper: bars, chains, lanterns, lightning rods, and torches ---------------------------------------------------
  const sheet = { ...pick, harvestLevel: 0, hardness: 5, resistance: 6 };
  aged((base, age) => [id({
    ...sheet, name: B(`${base}copper_bars`), displayName: title(`${base}copper_bars`), renderType: 'pane', solid: true, opaque: false, ao: false, selectionBox: cell([7, 0, 7, 9, 16, 9]), collisionBox: cell([7, 0, 7, 9, 16, 9]),
    textures: { all: `${age}copper_bars`, top: `${age}copper_bars_top`, bottom: `${age}copper_bars_top` },
  })]);
  aged((base, age) => {
    const name = `${base}copper_chain`, up = `${age}copper_chain`, along = `${up}_along`;
    const all = ([['y', ''], ['x', '_x'], ['z', '_z']] as const).map(([axis, end]) => {
      const box: Box6 = axis === 'y' ? [6.5, 0, 6.5, 9.5, 16, 9.5] : axis === 'x' ? [0, 6.5, 6.5, 16, 9.5, 9.5] : [6.5, 6.5, 0, 9.5, 9.5, 16];
      const flat: ModelBox[] = axis === 'x' ? [{ box: [0, 6.5, 8, 16, 9.5, 8], tiles: [null, null, null, null, along, along] }, { box: [0, 8, 6.5, 16, 8, 9.5], tiles: [null, null, along, along, null, null] }]
        : axis === 'z' ? [{ box: [8, 6.5, 0, 8, 9.5, 16], tiles: [along, along, null, null, null, null] }, { box: [6.5, 8, 0, 9.5, 8, 16], tiles: [null, null, up, up, null, null], uv: [6, 8, 0, 9, 8, 16] }] : [];
      const i = boxed({ ...sheet, name: B(`${name}${end}`), displayName: title(name), creative: axis === 'y', item: B(name), drops: B(name), textures: { all: up }, selectionBox: cell(box), collisionBox: cell(box) }, flat);
      if (axis === 'y') planes[i] = [{ tile: up, x: 8, z: 8, half: 1.5, y0: 0, y1: 16, u0: 6, u1: 9, v0: 0, v1: 16 }];
      return i;
    }) as [number, number, number];
    for (const i of all) logAxes.set(i, all);
    return all;
  });
  const LANTERN_HANGS = new Map<number, number>();
  aged((base, age) => {
    const name = `${base}copper_lantern`, side = `${age}copper_lantern`, top = `${side}_top`;
    const make = (y: number): ModelBox[] => [{ box: [5, y, 5, 11, y + 7, 11], tiles: [side, side, top, top, side, side], uv: [5, 0, 5, 11, 7, 11] }, { box: [6, y + 7, 6, 10, y + 9, 10], tiles: [side, side, top, null, side, side], uv: [6, 7, 6, 10, 9, 10] }];
    const ring = { tile: `${age}copper_chain`, x: 8, z: 8, half: 1.5, u0: 6, u1: 9 };
    const ids = [false, true].map((hanging) => {
      const y = hanging ? 1 : 0, box: Box6 = [5, y, 5, 11, y + 9, 11];
      const i = put({ kind: 'copper_lantern', base: name, hanging }, boxed({
        name: B(hanging ? `${name}_hanging` : name), displayName: title(name), hardness: 3.5, tool: 'pickaxe', lightEmission: 15, survive: hanging ? 'hung' : 'lantern', creative: !hanging, item: B(name), drops: B(name), textures: { all: side }, selectionBox: cell(box), collisionBox: cell(box),
      }, make(y)));
      planes[i] = [hanging ? { ...ring, y0: 10, y1: 16, v0: 10, v1: 16 } : { ...ring, y0: 9, y1: 11, v0: 0, v1: 2 }];
      return i;
    });
    LANTERN_HANGS.set(ids[0], ids[1]);
    return ids;
  });
  aged((base, age) => WAYS.flatMap((facing) => [false, true].map((powered) => {
    const name = `${base}lightning_rod`, first = facing === 'up' && !powered, t = powered ? 'lightning_rod_on' : `${age}lightning_rod`, at = (b: Box6): Box6 => pointBox(b, facing);
    const head = { u: { t, uv: [0, 0, 4, 4] }, d: { t, uv: [0, 0, 4, 4] }, n: { t, uv: [0, 0, 4, 4] }, s: { t, uv: [0, 0, 4, 4] }, e: { t, uv: [0, 0, 4, 4] }, w: { t, uv: [0, 0, 4, 4] } } satisfies Part['f'];
    const long = { t, uv: [0, 4, 2, 16] as [number, number, number, number] };
    // Drawn standing up; turned as a thing that faces north and lies down would be.
    const stand: Part[] = [{ a: [6, 12, 6], b: [10, 16, 10], f: head }, { a: [7, 0, 7], b: [9, 12, 9], f: { n: long, s: long, e: long, w: long, d: { t, uv: [0, 4, 2, 6] } } }];
    const turn: readonly [number, number] = facing === 'up' ? [0, 0] : facing === 'down' ? [2, 0] : [1, { north: 0, east: 1, south: 2, west: 3 }[facing]];
    return put({ kind: 'rod', base: name, facing, powered }, model({
      ...pick, name: B(first ? name : `${name}_${facing}${powered ? '_powered' : ''}`), displayName: title(name), hardness: 3, resistance: 6, harvestLevel: 1, solid: true, creative: first, item: B(name), drops: B(name), textures: { all: t },
      selectionBox: cell(at([6, 0, 6, 10, 16, 10])), collisionBox: cell(at([6, 0, 6, 10, 16, 10])),
    }, quadsOf(stand, turn)));
  })));
  const flame = { ...torch, displayName: 'Copper Torch', textures: { all: 'copper_torch' }, item: B('copper_torch'), drops: B('copper_torch') };
  const COPPER_TORCH = id({ ...flame, name: B('copper_torch'), selectionBox: cell([6, 0, 6, 10, 10, 10]) });
  const COPPER_WALL_TORCHES = {} as Record<Horizontal, number>;
  for (const attach of ['north', 'south', 'east', 'west'] as const) COPPER_WALL_TORCHES[attach] = id({ ...flame, name: B(`copper_wall_torch_${attach}`), attach, creative: false, selectionBox: wallTorchBox[attach] });

  // --- Pots with what came later -------------------------------------------------------------------------------------------
  const pot = reg.boxes[idOf(B('flower_pot'))]!;
  for (const [plant, name] of Object.entries(POTTED_LATER)) {
    const bush = name.endsWith('_bush'), i = put({ kind: 'pot', plant }, boxed({ name: B(`potted_${name}`), displayName: 'Flower Pot', hardness: 0, creative: false, item: B('flower_pot'), drops: B('flower_pot'), textures: { all: 'flower_pot' }, selectionBox: cell([5, 0, 5, 11, 6, 11]), collisionBox: cell([5, 0, 5, 11, 6, 11]), lightEmission: 0 },
      bush ? [...pot, { box: [4, 8, 4, 12, 16, 12], tiles: [`${plant}_side`, `${plant}_side`, `${plant}_top`, `${plant}_top`, `${plant}_side`, `${plant}_side`] }] : pot));
    planes[i] = bush ? [{ tile: 'azalea_plant', x: 8, z: 8, half: 5, y0: 4, y1: 12, u0: 2, u1: 14, v0: 0, v1: 12 }]
      : [{ tile: defOf(idOf(B(plant))).textures.top, x: 8, z: 8, half: 5.5 * Math.SQRT2, y0: 4, y1: 18, u0: 0, u1: 16, v0: 0, v1: 16 }];
  }

  // --- What does something --------------------------------------------------------------------------------------------------
  const ENDER_CHEST = {} as Record<Horizontal, number>;
  for (const facing of FACINGS) {
    const s = 'ender_chest_side', l = 'ender_chest_lock', body = cell([1, 0, 1, 15, 14, 15]);
    ENDER_CHEST[facing] = put({ kind: 'ender_chest', facing }, turned({
      ...pick, name: B(facing === 'south' ? 'ender_chest' : `ender_chest_${facing}`), displayName: 'Ender Chest', hardness: 22.5, resistance: 600, lightEmission: 7, facing, menu: 'ender_chest', creative: facing === 'south', item: B('ender_chest'), drops: B('obsidian'), lightOpacity: 0,
      textures: { all: s, top: 'ender_chest_top', bottom: 'ender_chest_top' }, selectionBox: body, collisionBox: body,
    }, TURN[facing], [{ box: [1, 0, 1, 15, 14, 15], tiles: [s, s, 'ender_chest_top', 'ender_chest_top', s, s] }, { box: [7, 7, 15, 9, 11, 16], tiles: [l, l, l, l, l, null], uv: [7, 7, 7, 9, 11, 8] }]));
  }
  turning(ENDER_CHEST);
  const BEACON = boxed({ name: B('beacon'), displayName: 'Beacon', hardness: 3, menu: 'beacon', lightEmission: 15, lightOpacity: 0, textures: { all: 'glass' } }, [
    { box: [0, 0, 0, 16, 16, 16], tiles: six('glass') }, { box: [2, 0.1, 2, 14, 3, 14], tiles: six('obsidian') }, { box: [3, 3, 3, 13, 14, 13], tiles: six('beacon') },
  ]);
  for (const triggered of [false, true]) for (const crafting of [false, true]) for (const front of Object.keys(ORIENTATIONS) as Orientation[]) {
    const first = front === 'north_up' && !triggered && !crafting, end = crafting ? '_crafting' : triggered ? '_triggered' : '', c = (s: string, e = end) => `crafter_${s}${e}`;
    put({ kind: 'crafter', front, triggered, crafting }, id({
      name: B(first ? 'crafter' : `crafter_${front}${triggered ? '_triggered' : ''}${crafting ? '_crafting' : ''}`), displayName: 'Crafter', menu: 'crafter', hardness: 1.5, resistance: 3.5, tool: 'pickaxe', creative: first, item: B('crafter'), drops: B('crafter'),
      ...cube({ u: [c('top'), 2], d: 'crafter_bottom', n: c('north', crafting ? '_crafting' : ''), s: c('south', triggered || crafting ? '_triggered' : ''), e: c('side'), w: c('side') }, ORIENTATIONS[front]),
    }));
  }
  for (let books = 0; books < 64; books++) {
    const ids = {} as Record<Horizontal, number>;
    for (const facing of FACINGS) ids[facing] = put({ kind: 'books', facing, books }, id({
      name: B(!books && facing === 'south' ? 'chiseled_bookshelf' : `chiseled_bookshelf_${facing}_${books}`), displayName: 'Chiseled Bookshelf', hardness: 1.5, tool: 'axe', igniteOdds: 30, burnOdds: 20, facing, drops: null, creative: !books && facing === 'south', item: B('chiseled_bookshelf'),
      textures: { all: 'chiseled_bookshelf_side', top: 'chiseled_bookshelf_top', bottom: 'chiseled_bookshelf_top', [facing]: `chiseled_bookshelf_${books}` },
    }));
    turning(ids);
  }
  for (let age = 0; age < 3; age++) for (const facing of FACINGS) {
    const w = 4 + age * 2, h = [5, 7, 9][age], z = [11, 9, 7][age], q = { south: 0, west: 1, north: 2, east: 3 }[facing];
    const a = turnPoint([8 - w / 2, 12 - h, z], 0, q), b = turnPoint([8 + w / 2, 12, z + w], 0, q), box = cell([Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2]), Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2])]);
    // (`facing` is the side its trunk is on.)
    put({ kind: 'cocoa', age, facing }, model({
      name: B(`cocoa_${age}_${facing}`), displayName: 'Cocoa', hardness: 0.2, resistance: 3, tool: 'axe', solid: true, survive: 'cocoa', creative: false, item: B('cocoa_beans'), drops: B('cocoa_beans'), textures: { all: `cocoa_stage${age}` }, selectionBox: box, collisionBox: box,
    }, quadsOf(COCOA(age), [0, q])));
  }
  const SCAFFOLDS: number[] = [];
  for (const bottom of [false, true]) for (let distance = 0; distance < 8; distance++) SCAFFOLDS[distance + (bottom ? 8 : 0)] = put({ kind: 'scaffolding', distance, bottom }, model({
    name: B(!distance && !bottom ? 'scaffolding' : `scaffolding_${distance}${bottom ? '_bottom' : ''}`), displayName: 'Scaffolding', solid: true, hardness: 0, igniteOdds: 60, burnOdds: 60, lightOpacity: 0, creative: !distance && !bottom, item: B('scaffolding'), drops: B('scaffolding'),
    textures: { all: 'scaffolding_side', top: 'scaffolding_top', bottom: 'scaffolding_bottom' }, collisionBox: cell([0, 14, 0, 16, 16, 16]),
  }, quadsOf(SCAFFOLD(bottom))));
  const empty = reg.boxes[idOf(B('cauldron'))]!, tin = { ...pick, displayName: 'Cauldron', hardness: 2, creative: false, item: B('cauldron'), drops: B('cauldron'), textures: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_inner' } };
  const filled = (y: number, t: string): ModelBox[] => [...empty, { box: [2, 4, 2, 14, y, 14], tiles: [null, null, t, null, null, null] }];
  const LAVA_CAULDRON = put({ kind: 'full_cauldron', of: 'lava', level: 3 }, boxed({ ...tin, name: B('lava_cauldron'), lightEmission: 15 }, filled(15, 'lava_0')));
  const SNOW_CAULDRONS = [1, 2, 3].map((level) => put({ kind: 'full_cauldron', of: 'powder_snow', level }, boxed({ ...tin, name: B(`powder_snow_cauldron_${level}`) }, filled(6 + level * 3, 'powder_snow'))));

  // --- For builders of maps --------------------------------------------------------------------------------------------------
  const unbreakable = { hardness: -1, resistance: 3600000, drops: null };
  for (let level = 15; level >= 0; level--) put({ kind: 'light', level }, id({
    ...unbreakable, name: B(level === 15 ? 'light' : `light_${level}`), displayName: 'Light', renderType: 'none', solid: false, opaque: false, ao: false, collisionBox: null, replaceable: true, lightOpacity: 0, lightEmission: level, selectable: false, creative: level === 15, item: B('light'), textures: { all: 'light_item' },
  }));
  const STRUCTURE_VOID = id({ name: B('structure_void'), item: B('structure_void'), displayName: 'Structure Void', renderType: 'none', solid: false, opaque: false, ao: false, collisionBox: null, selectionBox: cell([5, 5, 5, 11, 11, 11]), replaceable: true, lightOpacity: 0, hardness: 0, drops: null, textures: { all: 'structure_void_item' } });
  for (const front of Object.keys(ORIENTATIONS) as Orientation[]) put({ kind: 'jigsaw', front }, id({
    ...unbreakable, name: B(front === 'north_up' ? 'jigsaw' : `jigsaw_${front}`), displayName: 'Jigsaw Block', creative: front === 'north_up', item: B('jigsaw'),
    ...cube({ u: 'jigsaw_lock', d: 'jigsaw_side', n: 'jigsaw_top', s: 'jigsaw_bottom', e: 'jigsaw_side', w: 'jigsaw_side' }, ORIENTATIONS[front]),
  }));
  for (const mode of STRUCTURE_MODES) put({ kind: 'structure_block', mode }, id({ ...unbreakable, name: B(mode === 'load' ? 'structure_block' : `structure_block_${mode}`), displayName: 'Structure Block', creative: mode === 'load', item: B('structure_block'), textures: { all: `structure_block_${mode}` } }));
  for (const mode of TEST_MODES) put({ kind: 'test_block', mode }, id({ ...unbreakable, name: B(mode === 'start' ? 'test_block' : `test_block_${mode}`), displayName: 'Test Block', creative: mode === 'start', item: B('test_block'), textures: { all: `test_block_${mode}` } }));
  const TEST_INSTANCE_BLOCK = id({ ...unbreakable, name: B('test_instance_block'), displayName: 'Test Instance Block', textures: { all: 'test_instance_block' } });

  // Scaffolding is aimed at by its poles and its mat; what it holds depends on who asks (player/physics.ts).
  const poles: Box6[] = [[0, 14, 0, 16, 16, 16], [0, 0, 0, 2, 16, 2], [14, 0, 0, 16, 16, 2], [0, 0, 14, 2, 16, 16], [14, 0, 14, 16, 16, 16]];
  for (const i of SCAFFOLDS) reg.parts[i] = { aim: [...poles, ...(i >= SCAFFOLDS[8] ? [[0, 0, 0, 16, 2, 16] as Box6] : [])].map(cell), body: [] };
  return { CAKES, COPPER_TORCH, COPPER_WALL_TORCHES, LANTERN_HANGS, ENDER_CHEST, BEACON, LAVA_CAULDRON, SNOW_CAULDRONS, STRUCTURE_VOID, TEST_INSTANCE_BLOCK };
}

export const REST_TILES: readonly string[] = [
  ...PAINTS.filter((c) => c !== 'white').flatMap((c) => [`${c}_bed_foot_top`, `${c}_bed_head_top`, `${c}_bed_foot_side`, `${c}_bed_head_side`, `${c}_bed_foot_end`, `${c}_bed`]),
  'straw_bed_head', 'straw_bed_foot', 'straw_bed_side', 'straw_bed_frill', 'straw_bed',
  ...PAINTS.flatMap((c) => [`${c}_stained_glass_pane_top`, `${c}_glazed_terracotta`, `${c}_candle`, `${c}_candle_item`]),
  'cake_side', 'cake_top', 'cake_bottom', 'cake_inner', 'cake_item',
  ...COPPER_AGES.flatMap((a) => [`${a}copper_bars`, `${a}copper_bars_top`, `${a}copper_chain`, `${a}copper_chain_along`, `${a}copper_chain_item`, `${a}copper_lantern`, `${a}copper_lantern_top`, `${a}copper_lantern_item`, `${a}lightning_rod`, `${a}lightning_rod_item`]),
  'lightning_rod_on', 'copper_torch', 'copper_flame', 'ender_chest_side', 'ender_chest_top', 'ender_chest_lock', 'ender_chest_inside', 'chest_inside', 'copper_chest_inside', 'barrel_top_open', 'beacon', 'beacon_beam',
  'crafter_bottom', ...['', '_triggered', '_crafting'].flatMap((e) => [`crafter_top${e}`, `crafter_side${e}`]), 'crafter_north', 'crafter_north_crafting', 'crafter_south', 'crafter_south_triggered',
  'chiseled_bookshelf_side', 'chiseled_bookshelf_top', ...Array.from({ length: 64 }, (_, i) => `chiseled_bookshelf_${i}`),
  'cocoa_stage0', 'cocoa_stage1', 'cocoa_stage2', 'cocoa_beans', 'scaffolding_side', 'scaffolding_top', 'scaffolding_bottom', 'scaffolding_item',
  'light_item', ...Array.from({ length: 16 }, (_, i) => `light_${i}`), 'barrier_item', 'structure_void_item', 'jigsaw_top', 'jigsaw_bottom', 'jigsaw_side', 'jigsaw_lock', ...STRUCTURE_MODES.map((m) => `structure_block_${m}`), ...TEST_MODES.map((m) => `test_block_${m}`), 'test_instance_block',
];
