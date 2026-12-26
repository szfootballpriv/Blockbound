import type { BlockInit, Box6, Horizontal } from './blocks';
import type { Quad, Vec3 } from './models';
import { NEW_WOODS, signsAndShelves } from './buildingBlocks';
import { crossed, flatGrowth, makers, sheet, spin, type CaveRegistrar } from './caveBlocks';
import { registerShapes, trapdoors, turnBox, type Family } from './netherBlocks';

/**
 * The blocks of Stage 12 that lie above the ground and in the sea: cherry,
 * pale oak, mangrove, poplar and bamboo in every shape wood has, their leaves
 * and saplings, mud and mangrove roots, resin, petals and leaf litter, pale
 * moss, corals, kelp and sea pickles, froglights, powder snow, and small
 * plants. Called once by blocks.ts after the caves'. What they do by
 * themselves is in server/groveLife.ts.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;
const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
/** The woods with trees of their own. */
export const NEW_TREES = ['cherry', 'pale_oak', 'mangrove', 'poplar'] as const;
export const CORALS = ['tube', 'brain', 'bubble', 'fire', 'horn'] as const;
export type Coral = (typeof CORALS)[number];
export const BEDS_OF = ['pink_petals', 'wildflowers', 'leaf_litter'] as const;
export type Bedding = (typeof BEDS_OF)[number];

export type GroveState =
  /** Petals and leaves that lie on the ground, up to four quarters of a cell. */
  | { kind: 'petals'; of: Bedding; facing: Horizontal; amount: number }
  | { kind: 'roots'; wet: boolean }
  /** A mangrove's young: hanging from its leaves, ripe at 4, or standing in the ground (then `age` is its stage). */
  | { kind: 'propagule'; hanging: boolean; age: number; wet: boolean }
  | { kind: 'kelp'; part: 'tip' | 'still' | 'plant' }
  | { kind: 'pickle'; count: number; wet: boolean }
  | { kind: 'coral'; of: Coral; shape: 'plant' | 'fan'; dead: boolean; wet: boolean }
  | { kind: 'wall_coral'; of: Coral; facing: Horizontal; dead: boolean; wet: boolean }
  | { kind: 'coral_block'; of: Coral; dead: boolean }
  /** `sides`: how high it climbs what stands round it, east, west, south, north: 0 not, 1 low, 2 all the way (a digit to base 3 each). */
  | { kind: 'pale_carpet'; base: boolean; sides: number }
  | { kind: 'hanging_moss'; tip: boolean }
  | { kind: 'heart'; axis: 'x' | 'y' | 'z'; state: 'uprooted' | 'dormant' | 'awake'; grown: boolean }
  | { kind: 'shelf_mushroom'; facing: Horizontal; age: number };

const FAMILIES: Family[] = [
  { base: 'bamboo_mosaic', display: 'Bamboo Mosaic', hardness: 2, tool: 'axe', side: 'bamboo_mosaic' },
  ...'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ').map((c): Family => ({ base: `${c}_wool`, display: `${title(c)} Wool`, hardness: 0.8, tool: 'shears', side: `${c}_wool` })),
];
const RESIN: Family[] = [{ base: 'resin_brick', display: 'Resin Brick', hardness: 1.5, tool: 'pickaxe', side: 'resin_bricks', wall: true }];

export interface GroveRegistrar extends CaveRegistrar {
  isLog: Uint8Array; stripped: Map<number, number>;
  /** Doors and fences, as the older woods have them. */
  woodDoor(kind: (typeof NEW_WOODS)[number], display: string): void;
  tables: Parameters<typeof signsAndShelves>[0]['tables'];
  soil: string[];
}

export function registerGroves(reg: GroveRegistrar) {
  const { turning, put, logAxes, isLog, stripped } = reg, { id, model, both } = makers(reg);
  const B = (n: string) => `blockbound:${n}`;
  const pillar = (name: string, displayName: string, side: string, end: string, common: Partial<BlockInit>, log = false): [number, number, number] => {
    const base = { displayName, item: B(name), drops: B(name), ...common };
    const all: [number, number, number] = [
      id({ ...base, name: B(name), textures: { side, top: end, bottom: end } }),
      id({ ...base, name: B(`${name}_x`), creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 }),
      id({ ...base, name: B(`${name}_z`), creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 }),
    ];
    for (const i of all) { logAxes.set(i, all); if (log) isLog[i] = 1; }
    return all;
  };
  const strips = (from: readonly number[], to: readonly number[]) => from.forEach((f, i) => stripped.set(f, to[i]));

  // --- Five woods -------------------------------------------------------------------------------------------------
  const timber = { hardness: 2, tool: 'axe' as const, igniteOdds: 5, burnOdds: 5 }, LOG = {} as Record<(typeof NEW_TREES)[number], number>;
  for (const w of NEW_TREES) {
    const d = title(w), t = (n: string) => `stripped_${w}_${n}`;
    const log = pillar(`${w}_log`, `${d} Log`, `${w}_log`, `${w}_log_top`, timber, true), bare = pillar(t('log'), `Stripped ${d} Log`, t('log'), t('log_top'), timber, true);
    strips(log, bare);
    strips(pillar(`${w}_wood`, `${d} Wood`, `${w}_log`, `${w}_log`, timber, true), pillar(t('wood'), `Stripped ${d} Wood`, t('log'), t('log'), timber, true));
    LOG[w] = log[0];
  }
  const BAMBOO_BLOCK = pillar('bamboo_block', 'Block of Bamboo', 'bamboo_block', 'bamboo_block_top', timber);
  strips(BAMBOO_BLOCK, pillar('stripped_bamboo_block', 'Block of Stripped Bamboo', 'stripped_bamboo_log', 'stripped_bamboo_log_top', timber));
  for (const w of NEW_WOODS) id({ name: B(`${w}_planks`), displayName: `${title(w)} Planks`, hardness: 2, resistance: 3, tool: 'axe', igniteOdds: 5, burnOdds: 20 });
  id({ name: B('bamboo_mosaic'), displayName: 'Bamboo Mosaic', hardness: 2, resistance: 3, tool: 'axe', igniteOdds: 5, burnOdds: 20 });
  for (const w of NEW_WOODS) { reg.woodDoor(w, `${title(w)} Door`); reg.fence(`${w}_fence`, `${title(w)} Fence`, `${w}_planks`, { igniteOdds: 5, burnOdds: 20 }); }
  registerShapes(reg, [...NEW_WOODS.map((w): Family => ({ base: w, display: title(w), hardness: 2, tool: 'axe', side: `${w}_planks` })), ...FAMILIES], NEW_WOODS, NEW_WOODS.map((w) => [w, `${w}_planks`] as const), true);
  signsAndShelves(reg, NEW_WOODS);
  void trapdoors;

  // --- Leaves, saplings, and what grows down in a swamp -----------------------------------------------------------------
  const CHERRY_LEAVES = reg.leaves('cherry', 'Cherry Leaves'), PALE_OAK_LEAVES = reg.leaves('pale_oak', 'Pale Oak Leaves'), MANGROVE_LEAVES = reg.leaves('mangrove', 'Mangrove Leaves', 'foliage');
  const POPLAR_LEAVES = (['orange', 'red', 'yellow'] as const).map((c) => reg.leaves(`${c}_poplar`, `${title(c)} Poplar Leaves`));
  const young = (w: string): [number, number] => {
    const common = { renderType: 'cross' as const, solid: false, opaque: false, hardness: 0, supportedBy: reg.soil, displayName: `${title(w)} Sapling`, selectionBox: [0.1, 0, 0.1, 0.9, 0.8, 0.9] as Box6, textures: { all: `${w}_sapling` }, item: B(`${w}_sapling`), drops: B(`${w}_sapling`) };
    return [id({ ...common, name: B(`${w}_sapling`) }), id({ ...common, name: B(`${w}_sapling_stage1`), creative: false })];
  };
  const SAPLING_PAIRS: Record<(typeof NEW_TREES)[number], [number, number]> = { cherry: young('cherry'), pale_oak: young('pale_oak'), poplar: young('poplar'), mangrove: [0, 0] };
  const ROOTS = both({ kind: 'roots', wet: false }, (wet, end) => {
    const i = id({ name: B(`mangrove_roots${end}`), displayName: 'Mangrove Roots', renderType: 'cutout', hardness: 0.7, tool: 'axe', igniteOdds: 5, burnOdds: 20, ao: false, lightOpacity: 1, item: B('mangrove_roots'), drops: B('mangrove_roots'), textures: { all: 'mangrove_roots_side', top: 'mangrove_roots_top', bottom: 'mangrove_roots_top' }, ...wet, ...(end ? { renderType: 'wet_model' as const, solid: true, opaque: false } : {}) });
    // In water it is drawn from sheets, so that the water shows between its roots.
    reg.quads[i] = end ? boxSheets('mangrove_roots_side', 'mangrove_roots_top') : undefined;
    return i;
  });
  const MUDDY_ROOTS = pillar('muddy_mangrove_roots', 'Muddy Mangrove Roots', 'muddy_mangrove_roots_side', 'muddy_mangrove_roots_top', { hardness: 0.7, tool: 'shovel' })[0];
  const MUD = id({ name: B('mud'), displayName: 'Mud', hardness: 0.5, tool: 'shovel', collisionBox: [0, 0, 0, 1, 14 / 16, 1] });
  const PROPAGULE = (hanging: boolean, age: number) => both({ kind: 'propagule', hanging, age, wet: false }, (wet, end) => model({
    name: B(!hanging && !age && !end ? 'mangrove_propagule' : `mangrove_propagule_${hanging ? `hanging_${age}` : `stage${age}`}${end}`), displayName: 'Mangrove Propagule', hardness: 0, survive: 'propagule', creative: !hanging && !age, item: B('mangrove_propagule'),
    drops: hanging && age < 4 ? null : B('mangrove_propagule'), textures: { all: hanging ? 'mangrove_propagule_hanging' : 'mangrove_propagule' }, selectionBox: cell(hanging ? [5, [13, 10, 7, 3, 0][age], 5, 11, 16, 11] : [4, 0, 4, 12, 16, 12]), ...wet,
  }, hanging ? crossed('mangrove_propagule_hanging').map((q) => ({ ...q, p: q.p.map((v, k) => (k % 3 === 1 ? v + [13, 10, 7, 3, 0][age] : v)) })).map((q) => clipTop(q)) : crossed('mangrove_propagule')));
  SAPLING_PAIRS.mangrove = [PROPAGULE(false, 0), PROPAGULE(false, 1)];
  const HANGING_PROPAGULE = [0, 1, 2, 3, 4].map((age) => PROPAGULE(true, age));

  // --- Ground -------------------------------------------------------------------------------------------------------------
  const MYCELIUM = id({ name: B('mycelium'), displayName: 'Mycelium', hardness: 0.6, tool: 'shovel', drops: B('dirt'), textures: { top: 'mycelium_top', side: 'mycelium_side', bottom: 'dirt' } });
  const PALE_MOSS = id({ name: B('pale_moss_block'), displayName: 'Pale Moss Block', hardness: 0.1, tool: 'hoe', igniteOdds: 5, burnOdds: 100 });
  for (let k = 1; k < 162; k++) {
    const base = k >= 81, sides = k % 81, high = [sides % 3, Math.floor(sides / 3) % 3, Math.floor(sides / 9) % 3, Math.floor(sides / 27)], far = 15.9, thin = 0.1, first = base && !sides, t = (h: number) => `pale_moss_carpet_side_${h === 2 ? 'tall' : 'small'}`;
    const at: [Vec3, Vec3, Vec3, Vec3][] = [[[far, 0, 0], [far, 0, 16], [far, 16, 16], [far, 16, 0]], [[thin, 0, 16], [thin, 0, 0], [thin, 16, 0], [thin, 16, 16]], [[16, 0, far], [0, 0, far], [0, 16, far], [16, 16, far]], [[0, 0, thin], [16, 0, thin], [16, 16, thin], [0, 16, thin]]];
    put({ kind: 'pale_carpet', base, sides }, model({
      name: B(first ? 'pale_moss_carpet' : `pale_moss_carpet_${k}`), displayName: 'Pale Moss Carpet', hardness: 0.1, survive: 'pale_carpet', creative: first, item: B('pale_moss_carpet'), drops: base ? B('pale_moss_carpet') : null, textures: { all: 'pale_moss_block' }, igniteOdds: 5, burnOdds: 100,
      solid: base, selectionBox: base ? [0, 0, 0, 1, 1 / 16, 1] : [0, 0, 0, 1, 1, 1], collisionBox: base ? [0, 0, 0, 1, 1 / 16, 1] : null,
    }, [
      ...(base ? [sheet([[0, 1, 16], [16, 1, 16], [16, 1, 0], [0, 1, 0]], 'pale_moss_block'), ...[[0, 0, 16, 0], [16, 16, 0, 16], [0, 16, 0, 0], [16, 0, 16, 16]].map(([ax, az, bx, bz]) => sheet([[ax, 0, az], [bx, 0, bz], [bx, 1, bz], [ax, 1, az]], 'pale_moss_block', [0, 0, 16, 1]))] : []),
      ...high.flatMap((h, i) => (h ? [sheet(at[i], t(h))] : [])),
    ]));
  }
  for (const tip of [true, false]) put({ kind: 'hanging_moss', tip }, id({
    name: B(tip ? 'pale_hanging_moss' : 'pale_hanging_moss_long'), displayName: 'Pale Hanging Moss', renderType: 'cross', solid: false, opaque: false, hardness: 0, survive: 'hanging_moss', creative: tip, item: B('pale_hanging_moss'), drops: null, igniteOdds: 5, burnOdds: 100,
    textures: { all: tip ? 'pale_hanging_moss_tip' : 'pale_hanging_moss' }, selectionBox: cell([1, tip ? 2 : 0, 1, 15, 16, 15]),
  }));
  for (const of of BEDS_OF) for (let amount = 1; amount < 5; amount++) {
    const ids: Record<string, number> = {};
    for (const facing of FACINGS) ids[facing] = put({ kind: 'petals', of, facing, amount }, model({
      name: B(facing === 'south' && amount === 1 ? of : `${of}_${facing}_${amount}`), displayName: title(of), hardness: 0, supportedBy: of === 'leaf_litter' ? undefined : reg.soil, survive: of === 'leaf_litter' ? 'litter' : 'soil', replaceable: of === 'leaf_litter', facing,
      creative: facing === 'south' && amount === 1, item: B(of), drops: B(of), igniteOdds: 60, burnOdds: 100, textures: { all: of }, selectionBox: cell([0, 0, 0, 16, of === 'leaf_litter' ? 1 : 3, 16]),
    }, Array.from({ length: amount }, (_, k) => k).flatMap((k): Quad[] => {
      // A quarter of the cell each, round and round; flowers stand on thin stems, at heights a little apart.
      const [x, z] = [[0, 0], [0, 8], [8, 8], [8, 0]][k], y = of === 'leaf_litter' ? 0.25 : [2.99, 2, 1.5, 2.6][k], at = (a: number, b: number, c: number): Vec3 => spin([a, b, c], facing);
      const flat = sheet([at(x, y, z + 8), at(x + 8, y, z + 8), at(x + 8, y, z), at(x, y, z)], of, [x, 16 - z - 8, x + 8, 16 - z]);
      if (of === 'leaf_litter') return [flat];
      return [flat, ...[[2.5, 2.5], [5.5, 5]].flatMap(([a, b]) => [sheet([at(x + a - 0.7, 0, z + b - 0.7), at(x + a + 0.7, 0, z + b + 0.7), at(x + a + 0.7, y, z + b + 0.7), at(x + a - 0.7, y, z + b - 0.7)], 'petal_stem', [7, 0, 9, y])])];
    })));
    turning(ids);
  }

  // --- Resin and the creaking heart --------------------------------------------------------------------------------------------
  id({ name: B('resin_block'), displayName: 'Block of Resin', hardness: 0 });
  id({ name: B('resin_bricks'), displayName: 'Resin Bricks', hardness: 1.5, resistance: 6, tool: 'pickaxe', requiresTool: true });
  id({ name: B('chiseled_resin_bricks'), displayName: 'Chiseled Resin Bricks', hardness: 1.5, resistance: 6, tool: 'pickaxe', requiresTool: true });
  registerShapes(reg, RESIN, [], []);
  flatGrowth(reg, 'resin_clump', { hardness: 0 });
  for (const grown of [false, true]) for (const state of ['uprooted', 'dormant', 'awake'] as const) for (const axis of ['y', 'x', 'z'] as const) {
    const end = `creaking_heart_top${state === 'uprooted' ? '' : `_${state}`}`, side = `creaking_heart${state === 'uprooted' ? '' : `_${state}`}`, first = !grown && state === 'uprooted' && axis === 'y';
    put({ kind: 'heart', axis, state, grown }, id({
      name: B(first ? 'creaking_heart' : `creaking_heart_${state}_${axis}${grown ? '_grown' : ''}`), displayName: 'Creaking Heart', hardness: 10, tool: 'axe', creative: first, item: B('creaking_heart'), drops: B('creaking_heart'), lightEmission: state === 'awake' ? 6 : 0,
      ...(axis === 'y' ? { textures: { side, top: end, bottom: end } } : axis === 'x' ? { textures: { all: side, east: end, west: end }, rotatedFaces: 4 | 8 | 16 | 32 } : { textures: { all: side, north: end, south: end }, rotatedFaces: 1 | 2 }),
    }));
  }

  // --- The sea ---------------------------------------------------------------------------------------------------------------------
  const inWater = { fluid: { kind: 'water' as const, level: 0 }, lightOpacity: 1 };
  for (const part of ['tip', 'still', 'plant'] as const) put({ kind: 'kelp', part }, id({
    name: B(part === 'tip' ? 'kelp' : `kelp_${part}`), displayName: 'Kelp', renderType: 'seagrass', solid: false, opaque: false, ao: false, hardness: 0, survive: 'kelp', creative: part === 'tip', item: B('kelp'), drops: B('kelp'), ...inWater,
    textures: { all: part === 'plant' ? 'kelp_plant_0' : 'kelp_0' }, selectionBox: cell([1, 0, 1, 15, part === 'plant' ? 16 : 9, 15]),
  }));
  for (let count = 1; count < 5; count++) both({ kind: 'pickle', count, wet: false }, (wet, end) => {
    const h = count === 1 ? 6 : count === 4 ? 7 : 6, box = cell(count === 1 ? [6, 0, 6, 10, h, 10] : count === 2 ? [3, 0, 3, 13, h, 13] : [2, 0, 2, 14, h, 14]);
    return model({
      name: B(`${count === 1 ? 'sea_pickle' : `sea_pickle_${count}`}${end}`), displayName: 'Sea Pickle', hardness: 0, solid: true, survive: 'pickle', creative: count === 1, item: B('sea_pickle'), drops: B('sea_pickle'), textures: { all: 'sea_pickle' }, selectionBox: box, collisionBox: box, ...wet, ...(end ? { lightEmission: 3 + count * 3 } : {}),
    }, ([[[6, 6, 6]], [[3, 3, 6], [8, 8, 4]], [[2, 2, 6], [8, 7, 6], [4, 9, 4]], [[2, 2, 6], [9, 8, 4], [4, 9, 6], [10, 2, 7]]] as const)[count - 1].flatMap(([x, z, y]) => pickle(x, z, y, !!end)));
  });
  for (const of of CORALS) for (const dead of [false, true]) {
    const p = dead ? 'dead_' : '', d = `${dead ? 'Dead ' : ''}${title(of)} Coral`;
    put({ kind: 'coral_block', of, dead }, id({ name: B(`${p}${of}_coral_block`), displayName: `${d} Block`, hardness: 1.5, resistance: 6, tool: 'pickaxe', requiresTool: true, drops: B(`dead_${of}_coral_block`) }));
    for (const shape of ['plant', 'fan'] as const) {
      const name = `${p}${of}_coral${shape === 'fan' ? '_fan' : ''}`, fan = `${p}${of}_coral_fan`;
      const common = { displayName: `${d}${shape === 'fan' ? ' Fan' : ''}`, hardness: 0, tool: 'pickaxe' as const, item: B(name), drops: null, textures: { all: name } };
      both({ kind: 'coral', of, shape, dead, wet: false }, (wet, end) => model({ ...common, name: B(`${name}${end}`), survive: 'coral', selectionBox: cell([2, 0, 2, 14, shape === 'fan' ? 4 : 15, 14]), ...wet, creative: !!dead === !end },
        shape === 'plant' ? crossed(name) : [0, 1, 2, 3].map((k) => { const f = FACINGS[k]; return sheet([spin([0, 5.2, 15.5], f), spin([16, 5.2, 15.5], f), spin([16, 0.1, 0], f), spin([0, 0.1, 0], f)].map(([x, y, z]) => mid([x, y, z], f)) as [Vec3, Vec3, Vec3, Vec3], fan); })));
      if (shape === 'fan') for (const facing of FACINGS) both({ kind: 'wall_coral', of, facing, dead, wet: false }, (wet, end) => model({
        ...common, name: B(`${name}_wall_${facing}${end}`), survive: 'coral', facing, creative: false, selectionBox: cell(turnBox([0, 4, 0, 16, 12, 11], facing)), ...wet,
      }, [[7, 13.5], [9, 5]].map(([y0, y1]) => sheet([spin([0, y1, 15.5], facing), spin([16, y1, 15.5], facing), spin([16, y0, 0], facing), spin([0, y0, 0], facing)], fan))));
    }
  }
  id({ name: B('dried_kelp_block'), displayName: 'Dried Kelp Block', hardness: 0.5, resistance: 2.5, tool: 'hoe', igniteOdds: 30, burnOdds: 60, textures: { side: 'dried_kelp_side', top: 'dried_kelp_top', bottom: 'dried_kelp_top' } });
  for (const f of ['ochre', 'verdant', 'pearlescent']) pillar(`${f}_froglight`, `${title(f)} Froglight`, `${f}_froglight_side`, `${f}_froglight_top`, { hardness: 0.3, lightEmission: 15 });

  // --- Snow one sinks into (vanilla PowderSnowBlock) -----------------------------------------------------------------------------------
  const POWDER_SNOW = id({ name: B('powder_snow'), displayName: 'Powder Snow', solid: false, opaque: false, renderType: 'cutout', cullsSelf: true, ao: false, hardness: 0.25, tool: 'shovel', drops: null, creative: false, item: B('powder_snow_bucket'), collisionBox: null, lightOpacity: 1 });

  // --- Small plants ------------------------------------------------------------------------------------------------------------------------
  const plant = (name: string, over: Partial<BlockInit> = {}) => id({ name: B(name), displayName: title(name), renderType: 'cross', solid: false, opaque: false, hardness: 0, supportedBy: reg.soil, igniteOdds: 60, burnOdds: 100, selectionBox: cell([3, 0, 3, 13, 12, 13]), ...over });
  const sandy = ['sand', 'red_sand', 'suspicious_sand', 'terracotta', ...['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'].map((c) => `${c}_terracotta`)].map(B).concat(reg.soil);
  const BUSH = plant('bush', { replaceable: true, drops: null, tint: 'grass', selectionBox: cell([0, 0, 0, 16, 13, 16]) });
  const FIREFLY_BUSH = plant('firefly_bush', { lightEmission: 2, selectionBox: cell([2, 0, 2, 14, 13, 14]) });
  const SHORT_DRY_GRASS = plant('short_dry_grass', { replaceable: true, drops: null, supportedBy: sandy, selectionBox: cell([2, 0, 2, 14, 10, 14]) }), TALL_DRY_GRASS = plant('tall_dry_grass', { replaceable: true, drops: null, supportedBy: sandy, selectionBox: cell([1, 0, 1, 15, 16, 15]) });
  const CACTUS_FLOWER = plant('cactus_flower', { supportedBy: undefined, survive: 'cactus_flower', selectionBox: cell([1, 0, 1, 15, 12, 15]) });
  const RED_SHRUB = plant('red_shrub', { selectionBox: cell([1, 0, 1, 15, 13, 15]) });
  const flower = { selectionBox: cell([5, 0, 5, 11, 10, 11]) };
  const CLOSED_EYEBLOSSOM = plant('closed_eyeblossom', flower), OPEN_EYEBLOSSOM = plant('open_eyeblossom', flower), GOLDEN_DANDELION = plant('golden_dandelion', flower);
  const WITHER_ROSE = plant('wither_rose', { ...flower, supportedBy: [...reg.soil, B('netherrack'), B('soul_sand'), B('soul_soil')] }), TORCHFLOWER = plant('torchflower', { ...flower, supportedBy: [...reg.soil, ...[0, 1, 2, 3, 4, 5, 6, 7].map((m) => B(m ? `farmland_${m}` : 'farmland'))] });
  const tall = { ...flower, displayName: 'Sunflower', item: B('sunflower') };
  const SUNFLOWER = plant('sunflower', { ...tall, survive: 'double_lower', partner: B('sunflower_upper'), textures: { all: 'sunflower_bottom' }, selectionBox: [0, 0, 0, 1, 1, 1] });
  const SUNFLOWER_UPPER = model({ name: B('sunflower_upper'), ...tall, hardness: 0, creative: false, drops: null, survive: 'double_upper', partner: B('sunflower'), textures: { all: 'sunflower_top' }, selectionBox: [0, 0, 0, 1, 1, 1], igniteOdds: 60, burnOdds: 100 }, [
    ...crossed('sunflower_top'),
    // Its face looks east, a little up, wherever the sun is.
    sheet([[9.6, 3.4, 16], [9.6, 3.4, 0], [5.6, 18.6, 0], [5.6, 18.6, 16]], 'sunflower_back'), sheet([[9.8, 3.4, 16], [9.8, 3.4, 0], [5.8, 18.6, 0], [5.8, 18.6, 16]], 'sunflower_front'),
  ]);
  for (const facing of FACINGS) for (const age of [0, 1]) {
    const caps: [number, number, number, number][] = age ? [[1, 4, 8, 6], [7, 9, 8, 7]] : [[4, 6, 7, 5]], quads: Quad[] = caps.flatMap(([x, y, w, d]) => {
      const at = (a: number, b: number, c: number): Vec3 => spin([a, b, c], facing);
      return [sheet([at(x, y, d), at(x + w, y, d), at(x + w, y, 0), at(x, y, 0)], 'shelf_mushroom_top', [0, 0, w * 2, d * 2]), { ...sheet([at(x, y - 2, 0), at(x + w, y - 2, 0), at(x + w, y - 2, d), at(x, y - 2, d)], 'shelf_mushroom_bottom', [0, 0, w * 2, d * 2]), n: [0, -1, 0] as Vec3 },
        sheet([at(x, y - 2, d), at(x + w, y - 2, d), at(x + w, y, d), at(x, y, d)], 'shelf_mushroom_side', [0, 0, w * 2, 4]), sheet([at(x + w, y - 2, d), at(x + w, y - 2, 0), at(x + w, y, 0), at(x + w, y, d)], 'shelf_mushroom_side', [0, 0, d * 2, 4]), sheet([at(x, y - 2, 0), at(x, y - 2, d), at(x, y, d), at(x, y, 0)], 'shelf_mushroom_side', [0, 0, d * 2, 4])];
    });
    put({ kind: 'shelf_mushroom', facing, age }, model({
      name: B(facing === 'south' && !age ? 'shelf_mushroom' : `shelf_mushroom_${facing}_${age}`), displayName: 'Shelf Mushroom', hardness: 0, survive: 'shelf_mushroom', facing, creative: facing === 'south' && !age, item: B('shelf_mushroom'), drops: B('shelf_mushroom'),
      textures: { all: 'shelf_mushroom_top' }, selectionBox: cell(turnBox([1, 2, 0, 15, 10, 8], facing)),
    }, quads));
  }

  return {
    CHERRY_LOG: LOG.cherry, PALE_OAK_LOG: LOG.pale_oak, MANGROVE_LOG: LOG.mangrove, POPLAR_LOG: LOG.poplar, CHERRY_LEAVES, PALE_OAK_LEAVES, MANGROVE_LEAVES, POPLAR_LEAVES, SAPLING_PAIRS, MANGROVE_ROOTS: ROOTS, MUDDY_ROOTS, MUD, HANGING_PROPAGULE, MYCELIUM, PALE_MOSS,
    BAMBOO_BLOCK: BAMBOO_BLOCK[0], POWDER_SNOW, BUSH, FIREFLY_BUSH, SHORT_DRY_GRASS, TALL_DRY_GRASS, CACTUS_FLOWER, RED_SHRUB, CLOSED_EYEBLOSSOM, OPEN_EYEBLOSSOM, GOLDEN_DANDELION, WITHER_ROSE, TORCHFLOWER, SUNFLOWER, SUNFLOWER_UPPER,
  };
}

/** What sticks out over the top of a cell is cut off there, and its picture with it. */
function clipTop(q: Quad): Quad {
  const p = [...q.p], uv = [...q.uv], low = p[1], high = p[7];
  if (high <= 16) return q;
  const k = (16 - low) / (high - low);
  p[7] = p[10] = 16; uv[5] = uv[7] = uv[1] + (uv[5] - uv[1]) * k;
  return { ...q, p, uv };
}
/** A whole cube of sheets, a hair inside its cell. */
function boxSheets(side: string, top: string): Quad[] {
  const a = 0.02, b = 15.98;
  return [
    sheet([[a, a, b], [b, a, b], [b, b, b], [a, b, b]], side), sheet([[b, a, a], [a, a, a], [a, b, a], [b, b, a]], side), sheet([[b, a, b], [b, a, a], [b, b, a], [b, b, b]], side), sheet([[a, a, a], [a, a, b], [a, b, b], [a, b, a]], side),
    sheet([[a, b, b], [b, b, b], [b, b, a], [a, b, a]], top), { ...sheet([[a, a, a], [b, a, a], [b, a, b], [a, a, b]], top), n: [0, -1, 0] },
  ];
}
/** A fan on the ground starts at the middle of its cell, not at its edge. */
const mid = ([x, y, z]: Vec3, f: Horizontal): Vec3 => { const o = f === 'south' ? [0, 8] : f === 'north' ? [0, -8] : f === 'east' ? [8, 0] : [-8, 0]; return [x + o[0], y, z + o[1]]; };
/** One pickle, four pixels thick, with a glowing tuft when it is in water. */
function pickle(x: number, z: number, h: number, lit: boolean): Quad[] {
  const t = 'sea_pickle', s = (p: [Vec3, Vec3, Vec3, Vec3]) => sheet(p, t, [4, 11 - h, 8, 11]), X = x + 4, Z = z + 4;
  const out = [
    s([[x, 0, Z], [X, 0, Z], [X, h, Z], [x, h, Z]]), s([[X, 0, z], [x, 0, z], [x, h, z], [X, h, z]]), s([[X, 0, Z], [X, 0, z], [X, h, z], [X, h, Z]]), s([[x, 0, z], [x, 0, Z], [x, h, Z], [x, h, z]]),
    sheet([[x, h, Z], [X, h, Z], [X, h, z], [x, h, z]], t, [8, 7, 12, 11]),
  ];
  if (lit) for (const [ax, az, bx, bz] of [[0.4, 0.4, 3.6, 3.6], [0.4, 3.6, 3.6, 0.4]]) out.push(sheet([[x + ax, h, z + az], [x + bx, h, z + bz], [x + bx, h + 3.6, z + bz], [x + ax, h + 3.6, z + az]], t, [1, 12, 4, 16], true));
  return out;
}

export const GROVE_TILES: readonly string[] = [
  ...NEW_TREES.flatMap((w) => [`${w}_log`, `${w}_log_top`]), 'bamboo_block', 'bamboo_block_top', ...NEW_WOODS.map((w) => `${w}_planks`), 'bamboo_mosaic', 'bamboo_door_top', 'bamboo_door_bottom', 'bamboo_door', 'bamboo_trapdoor',
  'cherry_leaves', 'pale_oak_leaves', 'mangrove_leaves', 'orange_poplar_leaves', 'red_poplar_leaves', 'yellow_poplar_leaves', 'cherry_sapling', 'pale_oak_sapling', 'poplar_sapling', 'mangrove_propagule', 'mangrove_propagule_hanging',
  'mangrove_roots_side', 'mangrove_roots_top', 'muddy_mangrove_roots_side', 'muddy_mangrove_roots_top', 'mud', 'mycelium_top', 'mycelium_side', 'pale_moss_block', 'pale_moss_carpet_side_small', 'pale_moss_carpet_side_tall', 'pale_hanging_moss', 'pale_hanging_moss_tip',
  ...BEDS_OF, 'petal_stem', 'resin_block', 'resin_bricks', 'chiseled_resin_bricks', 'resin_clump', ...['', '_dormant', '_awake'].flatMap((s) => [`creaking_heart${s}`, `creaking_heart_top${s}`]),
  'kelp_0', 'kelp_1', 'kelp_2', 'kelp_3', 'kelp_plant_0', 'kelp_plant_1', 'kelp_plant_2', 'kelp_plant_3', 'sea_pickle', ...CORALS.flatMap((c) => ['', 'dead_'].flatMap((d) => [`${d}${c}_coral_block`, `${d}${c}_coral`, `${d}${c}_coral_fan`])), 'dried_kelp_side', 'dried_kelp_top',
  ...['ochre', 'verdant', 'pearlescent'].flatMap((f) => [`${f}_froglight_side`, `${f}_froglight_top`]), 'powder_snow', 'bush', 'firefly_bush', 'short_dry_grass', 'tall_dry_grass', 'cactus_flower', 'red_shrub', 'closed_eyeblossom', 'open_eyeblossom', 'golden_dandelion', 'wither_rose', 'torchflower',
  'sunflower_bottom', 'sunflower_top', 'sunflower_front', 'sunflower_back', 'shelf_mushroom_top', 'shelf_mushroom_bottom', 'shelf_mushroom_side',
  // Only ever items.
  'resin_brick', 'sea_pickle_item', 'kelp_item', 'dried_kelp', 'powder_snow_bucket', 'pale_moss_carpet_item', 'pink_petals_item', 'wildflowers_item', 'leaf_litter_item', 'shelf_mushroom_item',
];
