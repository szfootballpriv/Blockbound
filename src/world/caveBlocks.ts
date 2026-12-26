import type { BlockInit, Box6, Horizontal } from './blocks';
import type { Quad, Vec3 } from './models';
import { pointBox, WAYS } from './endBlocks';
import { registerShapes, turnBox, type Family, type Registrar } from './netherBlocks';
import type { Way } from './redstoneBlocks';
import type { StState } from './structureBlocks';

/**
 * The blocks of Stage 12 that lie under the ground: lush caves, dripstone,
 * amethyst, sulfur and cinnabar, ice caves, glow lichen, and the calibrated
 * sculk sensor. Called once by blocks.ts after everything older, so that the
 * ids of older blocks stay as they were. What they do is in server/caves.ts.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;
const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export const CRYSTALS = ['small_amethyst_bud', 'medium_amethyst_bud', 'large_amethyst_bud', 'amethyst_cluster', 'ice_crystal'] as const;
export type Crystal = (typeof CRYSTALS)[number];
export const SPIKES = ['pointed_dripstone', 'sulfur_spike', 'icicle'] as const;
export type Spike = (typeof SPIKES)[number];
export const SPIKE_PARTS = ['tip', 'tip_merge', 'frustum', 'middle', 'base'] as const;
export type SpikePart = (typeof SPIKE_PARTS)[number];
export const TILTS = ['none', 'unstable', 'partial', 'full'] as const;
export type Tilt = (typeof TILTS)[number];
export const POTENT = ['dry', 'wet', 'dormant', 'erupting', 'continuous'] as const;
export type Potent = (typeof POTENT)[number];

/** What a block of this file is, state by state. `wet`: it stands in water (vanilla waterlogged). */
export type CaveState =
  | { kind: 'crystal'; of: Crystal; facing: Way; wet: boolean }
  | { kind: 'spike'; of: Spike; way: 'up' | 'down'; part: SpikePart; wet: boolean }
  /** What grows flat on the sides of its cell: `faces` has a bit for each, as the mesher counts them (east, west, up, down, south, north). */
  | { kind: 'growth'; of: 'glow_lichen' | 'resin_clump'; faces: number; wet: boolean }
  | { kind: 'cave_vines'; part: 'tip' | 'still' | 'plant'; berries: boolean }
  | { kind: 'dripleaf'; facing: Horizontal; tilt: Tilt; wet: boolean }
  | { kind: 'dripleaf_stem'; facing: Horizontal; wet: boolean }
  | { kind: 'small_dripleaf'; facing: Horizontal; upper: boolean; wet: boolean }
  | { kind: 'hanging_roots'; wet: boolean }
  | { kind: 'potent'; state: Potent }
  | { kind: 'brittle'; age: number }
  /** `power` as for a plain sensor: -1 while it recovers. It listens through the side it faces away from. */
  | { kind: 'calibrated'; power: number; facing: Horizontal };

const FAMILIES: Family[] = [
  ...(['sulfur', 'cinnabar'] as const).flatMap((s): Family[] => [
    { base: s, display: title(s), hardness: 1.5, tool: 'pickaxe', side: s, wall: true },
    { base: `polished_${s}`, display: `Polished ${title(s)}`, hardness: 1.5, tool: 'pickaxe', side: `polished_${s}`, wall: true },
    { base: `${s}_brick`, display: `${title(s)} Brick`, hardness: 1.5, tool: 'pickaxe', side: `${s}_bricks`, wall: true },
  ]),
  { base: 'calcite', display: 'Calcite', hardness: 0.75, tool: 'pickaxe', side: 'calcite', wall: true },
  { base: 'polished_calcite', display: 'Polished Calcite', hardness: 0.75, tool: 'pickaxe', side: 'polished_calcite', wall: true },
  { base: 'polished_calcite_brick', display: 'Polished Calcite Brick', hardness: 0.75, tool: 'pickaxe', side: 'polished_calcite_bricks', wall: true },
  { base: 'packed_ice_brick', display: 'Packed Ice Brick', hardness: 0.5, tool: 'pickaxe', side: 'packed_ice_bricks', wall: true },
  { base: 'snow_brick', display: 'Snow Brick', hardness: 0.4, tool: 'pickaxe', side: 'snow_bricks', wall: true },
];

/** A point of something that points up, for something that points another way. In pixels. */
function point([x, y, z]: Vec3, way: Way): Vec3 {
  switch (way) {
    case 'up': return [x, y, z];
    case 'down': return [x, 16 - y, z];
    case 'south': return [x, z, y];
    case 'north': return [x, z, 16 - y];
    case 'east': return [y, x, z];
    default: return [16 - y, x, z];
  }
}
/** A flat piece seen from both sides: its corners from the low left one round, and what part of its tile it shows. */
export function sheet(p: [Vec3, Vec3, Vec3, Vec3], tile: string, uv: [number, number, number, number] = [0, 0, 16, 16], glow = false): Quad {
  const a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], b = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
  const n: Vec3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n) || 1;
  // What lies flat is lit as from above, whichever way round it was drawn.
  const s = n[1] < 0 ? -l : l;
  return { p: p.flat(), uv: [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], tile, n: [n[0] / s, n[1] / s, n[2] / s], glow, both: true, tint: false, cull: -1 };
}
/** Two upright sheets crossed at 45 degrees, pointing `way`. */
export function crossed(tile: string, way: Way = 'up', glow = false, flip = false): Quad[] {
  const lo = 0.8, hi = 15.2, uv: [number, number, number, number] = flip ? [0, 16, 16, 0] : [0, 0, 16, 16];
  return ([[lo, lo, hi, hi], [lo, hi, hi, lo]] as const).map(([ax, az, bx, bz]) => sheet([point([ax, 0, az], way), point([bx, 0, bz], way), point([bx, 16, bz], way), point([ax, 16, az], way)], tile, uv, glow));
}

export interface CaveRegistrar extends Registrar {
  turning(ids: Record<string, number>): Record<string, number>;
  put(s: StState, id: number): number;
  quads: (Quad[] | undefined)[];
  /** Blocks that may stand in water: dry to wet, and back. */
  wetOf: Map<number, number>; dryOf: Map<number, number>;
  /** Leaves of a tree: the ones that grew, and those a player puts down. */
  leaves(name: string, display: string, tint?: 'foliage'): number;
}

/** Tools for blocks with a shape of their own, and for ones that may stand in water. */
export function makers(reg: CaveRegistrar) {
  const { register, put, quads, wetOf, dryOf } = reg;
  const id = (init: BlockInit) => register(init).id;
  /** A block drawn from loose sheets. */
  const model = (init: BlockInit, q: Quad[]): number => { const i = id({ renderType: 'model', solid: false, opaque: false, ao: false, ...init }); quads[i] = q; return i; };
  /** The same block out of water and in it. `make` gets what is different about it. */
  const both = (state: Extract<StState, { wet: boolean }>, make: (wet: Partial<BlockInit>, end: string) => number): number => {
    const dry = put({ ...state, wet: false }, make({}, ''));
    const wet = put({ ...state, wet: true }, make({ fluid: { kind: 'water', level: 0 }, renderType: 'wet_model', lightOpacity: 1, creative: false }, '_wet'));
    wetOf.set(dry, wet); dryOf.set(wet, dry);
    return dry;
  };
  return { id, model, both };
}

/** What grows flat on any side of its cell (vanilla MultifaceBlock). */
export function flatGrowth(reg: CaveRegistrar, of: 'glow_lichen' | 'resin_clump', common: Partial<BlockInit>): void {
  const { both, model } = makers(reg), B = (n: string) => `blockbound:${n}`;
  const thin = 0.1, far = 16 - thin;
  const SHEETS: Quad[] = [
    sheet([[far, 0, 0], [far, 0, 16], [far, 16, 16], [far, 16, 0]], of), sheet([[thin, 0, 16], [thin, 0, 0], [thin, 16, 0], [thin, 16, 16]], of),
    { ...sheet([[0, far, 0], [16, far, 0], [16, far, 16], [0, far, 16]], of), n: [0, -1, 0] }, sheet([[0, thin, 16], [16, thin, 16], [16, thin, 0], [0, thin, 0]], of),
    sheet([[16, 0, far], [0, 0, far], [0, 16, far], [16, 16, far]], of), sheet([[0, 0, thin], [16, 0, thin], [16, 16, thin], [0, 16, thin]], of),
  ];
  const SIDE: Box6[] = [[15, 0, 0, 16, 16, 16], [0, 0, 0, 1, 16, 16], [0, 15, 0, 16, 16, 16], [0, 0, 0, 16, 1, 16], [0, 0, 15, 16, 16, 16], [0, 0, 0, 16, 16, 1]];
  for (let faces = 1; faces < 64; faces++) {
    const on = [0, 1, 2, 3, 4, 5].filter((f) => faces >> f & 1), box: Box6 = on.length === 1 ? cell(SIDE[on[0]]) : [0, 0, 0, 1, 1, 1];
    both({ kind: 'growth', of, faces, wet: false }, (wet, end) => model({
      name: B(faces === 8 && !end ? of : `${of}_${faces}${end}`), displayName: title(of), survive: 'growth', replaceable: true, creative: faces === 8, item: B(of), textures: { all: of }, selectionBox: box, ...common, ...wet, ...(end || faces !== 8 ? { creative: false } : {}),
    }, on.map((f) => SHEETS[f])));
  }
}

export function registerCaves(reg: CaveRegistrar) {
  const { turning, put, quads, logAxes } = reg, { id, model, both } = makers(reg);
  const B = (n: string) => `blockbound:${n}`;
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  const cube = (name: string, hardness: number, more: Partial<BlockInit> = {}) => id({ ...pick, name: B(name), displayName: title(name), hardness, resistance: 6, ...more });
  const pillar = (name: string, displayName: string, common: Partial<BlockInit>, side = `${name}_side`, end = `${name}_top`): [number, number, number] => {
    const base = { displayName, item: B(name), drops: B(name), ...common };
    const all: [number, number, number] = [
      id({ ...base, name: B(name), textures: { side, top: end, bottom: end } }),
      id({ ...base, name: B(`${name}_x`), creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 }),
      id({ ...base, name: B(`${name}_z`), creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 }),
    ];
    for (const i of all) logAxes.set(i, all);
    return all;
  };

  // --- Stone of the caves -----------------------------------------------------------------------------
  const SULFUR = cube('sulfur', 1.5), CINNABAR = cube('cinnabar', 1.5);
  for (const s of ['sulfur', 'cinnabar']) { cube(`polished_${s}`, 1.5); cube(`${s}_bricks`, 1.5); cube(`chiseled_${s}`, 1.5, { textures: { all: `chiseled_${s}`, top: `polished_${s}` } }); }
  cube('polished_calcite', 0.75, { resistance: 0.75 }); cube('polished_calcite_bricks', 0.75, { resistance: 0.75 });
  pillar('calcite_pillar', 'Calcite Pillar', { ...pick, hardness: 0.75, resistance: 0.75 });
  const cold = { tool: 'pickaxe' as const, slipperiness: 0.98 };
  id({ ...cold, name: B('packed_ice_bricks'), displayName: 'Packed Ice Bricks', hardness: 0.5 });
  id({ ...cold, name: B('chiseled_packed_ice'), displayName: 'Chiseled Packed Ice', hardness: 0.5, textures: { all: 'chiseled_packed_ice', top: 'packed_ice_bricks' } });
  id({ name: B('snow_bricks'), displayName: 'Snow Bricks', hardness: 0.4, tool: 'pickaxe', requiresTool: true });
  registerShapes(reg, FAMILIES, [], []);
  /** Springs of sulfur by what is over them and under them (server/caves.ts). */
  const POTENT_SULFUR = {} as Record<Potent, number>;
  for (const state of POTENT) POTENT_SULFUR[state] = put({ kind: 'potent', state }, cube(state === 'dry' ? 'potent_sulfur' : `potent_sulfur_${state}`, 1.5, {
    displayName: 'Potent Sulfur', creative: state === 'dry', item: B('potent_sulfur'), drops: B('potent_sulfur'), textures: { all: 'potent_sulfur', top: state === 'dry' ? 'potent_sulfur' : state === 'erupting' || state === 'continuous' ? 'potent_sulfur_open' : 'potent_sulfur_wet' },
  }));
  /** Thin ice over the crevasses, by how cracked it is. */
  const BRITTLE_ICE = [0, 1, 2, 3].map((age) => put({ kind: 'brittle', age }, id({
    name: B(age ? `brittle_ice_${age}` : 'brittle_ice'), displayName: 'Brittle Ice', renderType: 'translucent', hardness: 0.5, tool: 'pickaxe', drops: null, creative: !age, item: B('brittle_ice'), cullsSelf: true, ao: false, lightOpacity: 1, slipperiness: 0.98, textures: { all: `brittle_ice_${age}` },
  })));

  // --- Amethyst, and what grows on it and on ice (vanilla AmethystClusterBlock) --------------------------------------
  const gem = { ...pick, hardness: 1.5, resistance: 1.5 };
  const AMETHYST_BLOCK = id({ ...gem, name: B('amethyst_block'), displayName: 'Block of Amethyst' });
  const BUDDING_AMETHYST = id({ ...gem, name: B('budding_amethyst'), displayName: 'Budding Amethyst', drops: null });
  const SIZE: Record<Crystal, [high: number, inset: number, light: number]> = { small_amethyst_bud: [3, 4, 1], medium_amethyst_bud: [4, 3, 2], large_amethyst_bud: [5, 3, 4], amethyst_cluster: [7, 3, 5], ice_crystal: [7, 3, 0] };
  for (const of of CRYSTALS) {
    const [high, inset, light] = SIZE[of], ids: Record<string, number> = {};
    for (const facing of WAYS) {
      const box = cell(pointBox([inset, 0, inset, 16 - inset, high, 16 - inset], facing));
      ids[facing] = both({ kind: 'crystal', of, facing, wet: false }, (wet, end) => model({
        name: B(`${of}${facing === 'up' ? '' : `_${facing}`}${end}`), displayName: title(of), hardness: of === 'ice_crystal' ? 0.5 : 1.5, tool: 'pickaxe', solid: true, survive: 'crystal', lightEmission: light, creative: facing === 'up', item: B(of),
        drops: of === 'ice_crystal' ? B(of) : of === 'amethyst_cluster' ? B('amethyst_shard') : null, textures: { all: of }, selectionBox: box, collisionBox: box, ...wet,
      }, crossed(of, facing)));
    }
    turning(ids);
  }
  /** Glass that lets no light through. */
  const TINTED_GLASS = id({ name: B('tinted_glass'), displayName: 'Tinted Glass', renderType: 'translucent', hardness: 0.3, cullsSelf: true, ao: false, lightOpacity: 15 });

  // --- What drips (vanilla SpeleothemBlock: dripstone, sulfur and ice) -----------------------------------------------
  const DRIPSTONE_BLOCK = cube('dripstone_block', 1.5, { resistance: 1 });
  /** How far a piece keeps from the sides of its cell, and how far a tip from its end (vanilla shapes). */
  const THICK: Record<SpikePart, [number, number]> = { tip: [5, 5], tip_merge: [5, 0], frustum: [4, 0], middle: [3, 0], base: [2, 0] };
  for (const of of SPIKES) {
    const ids: Record<string, number> = {}, stone = of === 'icicle' ? { hardness: 0.5, resistance: 0.5 } : { hardness: 1.5, resistance: 3 };
    for (const way of ['up', 'down'] as const) for (const part of SPIKE_PARTS) {
      const [inset, short] = THICK[part], first = way === 'up' && part === 'tip';
      const box = cell(way === 'up' ? [inset, 0, inset, 16 - inset, 16 - short, 16 - inset] : [inset, short, inset, 16 - inset, 16, 16 - inset]);
      ids[`${way}_${part}`] = both({ kind: 'spike', of, way, part, wet: false }, (wet, end) => model({
        name: B(first && !end ? of : `${of}_${way}_${part}${end}`), displayName: title(of), ...stone, tool: 'pickaxe', solid: true, survive: 'spike', creative: first, item: B(of), drops: B(of),
        textures: { all: `${of}_${way}_${part}` }, selectionBox: box, collisionBox: box, ...wet,
      }, crossed(`${of}_${way}_${part}`)));
    }
  }

  // --- Lush caves: moss, azaleas, vines with berries, dripleaves, blossoms and roots ------------------------------------
  const MOSS_BLOCK = id({ name: B('moss_block'), displayName: 'Moss Block', hardness: 0.1, tool: 'hoe' });
  const carpet = { renderType: 'carpet' as const, solid: true, opaque: false, ao: false, hardness: 0.1, survive: 'carpet' as const, selectionBox: [0, 0, 0, 1, 1 / 16, 1] as Box6, collisionBox: [0, 0, 0, 1, 1 / 16, 1] as Box6 };
  const MOSS_CARPET = id({ ...carpet, name: B('moss_carpet'), displayName: 'Moss Carpet', textures: { all: 'moss_block' } });
  const AZALEAS = (['azalea', 'flowering_azalea'] as const).map((name) => {
    const side = `${name}_side`, top = `${name}_top`, thin = (x0: number, z0: number, x1: number, z1: number): Quad => sheet([[x0, 5, z0], [x1, 5, z1], [x1, 16, z1], [x0, 16, z0]], side, [0, 5, 16, 16]);
    const i = model({
      name: B(name), displayName: title(name), hardness: 0, solid: true, survive: 'azalea', textures: { all: side, top }, selectionBox: [0, 0, 0, 1, 1, 1], collisionBox: [0, 0.5, 0, 1, 1, 1], igniteOdds: 30, burnOdds: 60,
    }, [
      { ...sheet([[0, 16, 16], [16, 16, 16], [16, 16, 0], [0, 16, 0]], top) }, { ...sheet([[0, 15.9, 0], [16, 15.9, 0], [16, 15.9, 16], [0, 15.9, 16]], top), n: [0, -1, 0] },
      thin(0, 0.01, 16, 0.01), thin(0, 15.99, 16, 15.99), thin(0.01, 0, 0.01, 16), thin(15.99, 0, 15.99, 16),
      ...crossed('azalea_plant').map((q) => ({ ...q, p: q.p.map((v, k) => (k % 3 === 1 ? Math.min(v, 15.8) : v)) })),
    ]);
    return i;
  });
  const [AZALEA, FLOWERING_AZALEA] = AZALEAS;
  /** Vines that grow down from a ceiling, some with berries that shine (vanilla CaveVinesBlock, CaveVinesPlantBlock). */
  const CAVE_VINES: number[] = [];
  for (const part of ['tip', 'still', 'plant'] as const) for (const berries of [false, true]) {
    const t = `cave_vines${part === 'plant' ? '_plant' : ''}${berries ? '_lit' : ''}`, first = part === 'tip' && !berries;
    CAVE_VINES.push(put({ kind: 'cave_vines', part, berries }, id({
      name: B(first ? 'cave_vines' : `cave_vines_${part}${berries ? '_berries' : ''}`), displayName: 'Cave Vines', renderType: 'cross', solid: false, opaque: false, hardness: 0, survive: 'cave_vines', creative: false, lightEmission: berries ? 14 : 0,
      item: B('glow_berries'), drops: berries ? B('glow_berries') : null, textures: { all: t }, selectionBox: cell([1, 0, 1, 15, 16, 15]),
    })));
  }
  const SPORE_BLOSSOM = model({ name: B('spore_blossom'), displayName: 'Spore Blossom', hardness: 0, survive: 'hung', textures: { all: 'spore_blossom' }, selectionBox: cell([2, 13, 2, 14, 16, 14]) }, [
    { ...sheet([[1, 15.9, 1], [15, 15.9, 1], [15, 15.9, 15], [1, 15.9, 15]], 'spore_blossom_base', [1, 1, 15, 15]), n: [0, -1, 0] },
    // Four petals that hang out and down from the middle.
    ...([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).map(([dx, dz]) => {
      const at = (side: number, out: number, y: number): Vec3 => [8 + dx * out - dz * side, y, 8 + dz * out + dx * side];
      return sheet([at(-8, 16, 9.8), at(8, 16, 9.8), at(8, 0, 15.8), at(-8, 0, 15.8)], 'spore_blossom');
    }),
  ]);
  const AZALEA_LEAVES = reg.leaves('azalea', 'Azalea Leaves'), FLOWERING_AZALEA_LEAVES = reg.leaves('flowering_azalea', 'Flowering Azalea Leaves');
  const HANGING_ROOTS = both({ kind: 'hanging_roots', wet: false }, (wet, end) => model({
    name: B(`hanging_roots${end}`), displayName: 'Hanging Roots', hardness: 0, survive: 'hung', replaceable: true, creative: true, item: B('hanging_roots'), drops: null, textures: { all: 'hanging_roots' }, selectionBox: cell([2, 10, 2, 14, 16, 14]), igniteOdds: 30, burnOdds: 60, ...wet,
  }, crossed('hanging_roots')));
  const ROOTED_DIRT = id({ name: B('rooted_dirt'), displayName: 'Rooted Dirt', hardness: 0.5, tool: 'shovel' });

  /** The big leaf (vanilla BigDripleafBlock): `down` is how far its tip hangs, in degrees; it bends about its far edge. */
  const leaf = (facing: Horizontal, down: number): Quad[] => {
    const a = down * Math.PI / 180, turn = (x: number, y: number, z: number): Vec3 => {
      // Drawn facing south: the stem at the north, the tip in front.
      const dz = z - 1, dy = y - 15, b = turnBox([x, 15 + dy * Math.cos(a) - dz * Math.sin(a), 1 + dz * Math.cos(a) + dy * Math.sin(a), 0, 0, 0], 'south');
      return spin([b[0], b[1], b[2]], facing);
    };
    const t = 'big_dripleaf_top';
    return [
      sheet([turn(0, 15, 16), turn(16, 15, 16), turn(16, 15, 0), turn(0, 15, 0)], t),
      sheet([turn(0, 11, 16), turn(16, 11, 16), turn(16, 15, 16), turn(0, 15, 16)], 'big_dripleaf_tip', [0, 12, 16, 16]),
      sheet([turn(0.01, 11, 0), turn(0.01, 11, 16), turn(0.01, 15, 16), turn(0.01, 15, 0)], 'big_dripleaf_side', [0, 12, 16, 16]),
      sheet([turn(15.99, 11, 16), turn(15.99, 11, 0), turn(15.99, 15, 0), turn(15.99, 15, 16)], 'big_dripleaf_side', [0, 12, 16, 16]),
    ];
  };
  /** Its stem, at the back of its cell. */
  const stalk = (facing: Horizontal, high: number): Quad[] => [[-3, -3, 3, 3], [-3, 3, 3, -3]].map(([ax, az, bx, bz]) => sheet([
    spin([8 + ax, 0, 4 + az], facing), spin([8 + bx, 0, 4 + bz], facing), spin([8 + bx, high, 4 + bz], facing), spin([8 + ax, high, 4 + az], facing)], 'big_dripleaf_stem', [4, 0, 12, high]));
  const stemBox = (facing: Horizontal): Box6 => cell(turnBox([5, 0, 1, 11, 16, 7], facing));
  const leafy = { hardness: 0.1, tool: 'axe' as const, igniteOdds: 0, burnOdds: 0 };
  for (const facing of FACINGS) {
    for (const tilt of TILTS) {
      const first = facing === 'south' && tilt === 'none', box: Box6 | null = tilt === 'full' ? null : cell([0, 11, 0, 16, tilt === 'partial' ? 13 : 15, 16]);
      both({ kind: 'dripleaf', facing, tilt, wet: false }, (wet, end) => model({
        ...leafy, name: B(first && !end ? 'big_dripleaf' : `big_dripleaf_${facing}_${tilt}${end}`), displayName: 'Big Dripleaf', facing, survive: 'dripleaf', solid: !!box, creative: first, item: B('big_dripleaf'), drops: B('big_dripleaf'),
        textures: { all: 'big_dripleaf_top' }, selectionBox: [0, 0, 0, 1, 15 / 16, 1], collisionBox: box, ...wet,
      }, [...stalk(facing, 15), ...leaf(facing, tilt === 'partial' ? 22.5 : tilt === 'full' ? 45 : 0)]));
    }
    both({ kind: 'dripleaf_stem', facing, wet: false }, (wet, end) => model({
      ...leafy, name: B(`big_dripleaf_stem_${facing}${end}`), displayName: 'Big Dripleaf', facing, survive: 'dripleaf', creative: false, item: B('big_dripleaf'), drops: B('big_dripleaf'), textures: { all: 'big_dripleaf_stem' }, selectionBox: stemBox(facing), ...wet,
    }, stalk(facing, 16)));
    for (const upper of [false, true]) both({ kind: 'small_dripleaf', facing, upper, wet: false }, (wet, end) => model({
      name: B(facing === 'south' && !upper && !end ? 'small_dripleaf' : `small_dripleaf_${facing}${upper ? '_upper' : ''}${end}`), displayName: 'Small Dripleaf', hardness: 0, facing, survive: 'small_dripleaf', creative: facing === 'south' && !upper, item: B('small_dripleaf'), drops: null,
      textures: { all: 'small_dripleaf_top' }, selectionBox: cell([2, 0, 2, 14, upper ? 13 : 16, 14]), ...wet,
    }, upper ? [
      ...crossed('small_dripleaf_stem_top'),
      // Three small leaves at three heights.
      ...([[8, 3.02, 1, 8], [1, 8.02, 8, 7.98], [1, 12.02, 1, 7]] as const).flatMap(([x, y, z, w]): Quad[] => [
        sheet([spin([x, y, z + w], facing), spin([x + w, y, z + w], facing), spin([x + w, y, z], facing), spin([x, y, z], facing)], 'small_dripleaf_top', [0, 8, 8, 16]),
        sheet([spin([x, y - 1, z + w], facing), spin([x + w, y - 1, z + w], facing), spin([x + w, y, z + w], facing), spin([x, y, z + w], facing)], 'small_dripleaf_side', [0, 0, 8, 1]),
        sheet([spin([x + w, y - 1, z], facing), spin([x + w, y - 1, z + w], facing), spin([x + w, y, z + w], facing), spin([x + w, y, z], facing)], 'small_dripleaf_side', [0, 0, 8, 1]),
      ]),
    ] : crossed('small_dripleaf_stem_bottom')));
  }

  flatGrowth(reg, 'glow_lichen', { hardness: 0.2, tool: 'shears', drops: null, lightEmission: 7, igniteOdds: 15, burnOdds: 100 });

  // --- The calibrated sculk sensor: hears one kind of sound (vanilla CalibratedSculkSensorBlock) -----------------------------
  for (const facing of FACINGS) for (let power = -1; power < 16; power++) {
    const on = power > 0, first = facing === 'south' && !power, side = 'calibrated_sculk_sensor_side', input = 'calibrated_sculk_sensor_input_side', top = 'calibrated_sculk_sensor_top';
    const i = put({ kind: 'calibrated', power, facing }, id({
      name: B(first ? 'calibrated_sculk_sensor' : `calibrated_sculk_sensor_${facing}${power ? `_${power < 0 ? 'cooldown' : power}` : ''}`), displayName: 'Calibrated Sculk Sensor', renderType: 'model', solid: true, opaque: false, ao: false, tool: 'hoe', hardness: 1.5, facing, drops: null,
      creative: first, item: B('calibrated_sculk_sensor'), lightEmission: 1, textures: { all: side, top }, selectionBox: [0, 0, 0, 1, 0.5, 1], collisionBox: [0, 0, 0, 1, 0.5, 1],
    }));
    const at = (x: number, y: number, z: number): Vec3 => spin([x, y, z], facing), tendril = on ? 'sculk_sensor_tendril_active' : 'sculk_sensor_tendril', low: [number, number, number, number] = [0, 0, 16, 8];
    quads[i] = [
      sheet([at(0, 8, 16), at(16, 8, 16), at(16, 8, 0), at(0, 8, 0)], top), { ...sheet([at(0, 0, 0), at(16, 0, 0), at(16, 0, 16), at(0, 0, 16)], 'sculk_sensor_bottom'), n: [0, -1, 0] },
      sheet([at(0, 0, 16), at(16, 0, 16), at(16, 8, 16), at(0, 8, 16)], side, low), sheet([at(16, 0, 0), at(0, 0, 0), at(0, 8, 0), at(16, 8, 0)], input, low),
      sheet([at(16, 0, 16), at(16, 0, 0), at(16, 8, 0), at(16, 8, 16)], side, low), sheet([at(0, 0, 0), at(0, 0, 16), at(0, 8, 16), at(0, 8, 0)], side, low),
      ...([[3, 3], [13, 3], [3, 13], [13, 13]] as const).flatMap(([x, z]) => [[-2.8, -2.8, 2.8, 2.8], [-2.8, 2.8, 2.8, -2.8]].map(([ax, az, bx, bz]) => sheet([at(x + ax, 8, z + az), at(x + bx, 8, z + bz), at(x + bx, 16, z + bz), at(x + ax, 16, z + az)], tendril, [4, 0, 12, 8], on))),
      // The amethyst in the middle.
      ...[[-7, -7, 7, 7], [-7, 7, 7, -7]].map(([ax, az, bx, bz]) => sheet([at(8 + ax, 8, 8 + az), at(8 + bx, 8, 8 + bz), at(8 + bx, 20, 8 + bz), at(8 + ax, 20, 8 + az)], 'calibrated_sculk_sensor_amethyst', [0, 0, 16, 12], on)),
    ];
  }
  for (let power = -1; power < 16; power++) turning(Object.fromEntries(FACINGS.map((facing) => [facing, reg.idOf(B(facing === 'south' && !power ? 'calibrated_sculk_sensor' : `calibrated_sculk_sensor_${facing}${power ? `_${power < 0 ? 'cooldown' : power}` : ''}`))])));
  return {
    SULFUR, CINNABAR, POTENT_SULFUR, BRITTLE_ICE, AMETHYST_BLOCK, BUDDING_AMETHYST, TINTED_GLASS, DRIPSTONE_BLOCK, MOSS_BLOCK, MOSS_CARPET, AZALEA, FLOWERING_AZALEA, CAVE_VINES, SPORE_BLOSSOM, HANGING_ROOTS, ROOTED_DIRT, AZALEA_LEAVES, FLOWERING_AZALEA_LEAVES,
  };
}

/** A point of something drawn facing south, turned about the middle of the cell. */
export function spin([x, y, z]: Vec3, facing: Horizontal): Vec3 {
  switch (facing) {
    case 'south': return [x, y, z];
    case 'north': return [16 - x, y, 16 - z];
    case 'east': return [z, y, 16 - x];
    default: return [16 - z, y, x];
  }
}

/** The tiles these blocks are painted with. */
export const CAVE_TILES: readonly string[] = [
  'sulfur', 'polished_sulfur', 'sulfur_bricks', 'chiseled_sulfur', 'potent_sulfur', 'potent_sulfur_wet', 'potent_sulfur_open', 'cinnabar', 'polished_cinnabar', 'cinnabar_bricks', 'chiseled_cinnabar',
  'polished_calcite', 'polished_calcite_bricks', 'calcite_pillar_side', 'calcite_pillar_top', 'packed_ice_bricks', 'chiseled_packed_ice', 'snow_bricks', 'brittle_ice_0', 'brittle_ice_1', 'brittle_ice_2', 'brittle_ice_3',
  'amethyst_block', 'budding_amethyst', ...CRYSTALS, 'tinted_glass', 'dripstone_block', ...SPIKES.flatMap((s) => ['up', 'down'].flatMap((w) => SPIKE_PARTS.map((p) => `${s}_${w}_${p}`))),
  'moss_block', 'azalea_top', 'azalea_side', 'azalea_plant', 'flowering_azalea_top', 'flowering_azalea_side', 'cave_vines', 'cave_vines_lit', 'cave_vines_plant', 'cave_vines_plant_lit', 'spore_blossom', 'spore_blossom_base', 'hanging_roots', 'rooted_dirt',
  'big_dripleaf_top', 'big_dripleaf_tip', 'big_dripleaf_side', 'big_dripleaf_stem', 'small_dripleaf_top', 'small_dripleaf_side', 'small_dripleaf_stem_top', 'small_dripleaf_stem_bottom', 'glow_lichen',
  'calibrated_sculk_sensor_side', 'calibrated_sculk_sensor_input_side', 'calibrated_sculk_sensor_top', 'calibrated_sculk_sensor_amethyst',
  // Leaves of the azalea tree, and what is only ever an item.
  'azalea_leaves', 'flowering_azalea_leaves', 'amethyst_shard', 'glow_berries', 'big_dripleaf_item', 'small_dripleaf_item', 'calibrated_sculk_sensor_item', 'azalea_item', 'flowering_azalea_item',
];
