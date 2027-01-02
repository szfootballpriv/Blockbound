import type { BlockInit, Box6, Horizontal, ModelBox } from './blocks';
import type { CrossedPlanes } from './buildingBlocks';
import type { Way } from './redstoneBlocks';
import type { CaveState } from './caveBlocks';
import type { GroveState } from './groveBlocks';
import type { RestState } from './restBlocks';
import { registerShapes, trapdoors, turnBox, type Family, type Registrar } from './netherBlocks';

/**
 * The blocks of Stage 10: what villages, temples, monuments, mansions, ancient
 * cities and trial chambers are built of, and the ones in them that do
 * something. Called once by blocks.ts after everything older, so that the ids
 * of older blocks stay as they were. What they do is in server/structures.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;
const STAGES = ['', 'exposed_', 'weathered_', 'oxidized_'] as const;
/** The colours of terracotta there were none of before. */
export const NEW_TERRACOTTA = ['magenta', 'light_blue', 'lime', 'pink', 'gray', 'cyan', 'purple', 'blue', 'green', 'black'] as const;
/** What grows in a flower pot. */
export const POTTED = ['dandelion', 'poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy', 'cornflower', 'lily_of_the_valley', 'oak_sapling', 'birch_sapling', 'spruce_sapling',
  'jungle_sapling', 'acacia_sapling', 'dark_oak_sapling', 'red_mushroom', 'brown_mushroom', 'fern', 'dead_bush', 'cactus', 'bamboo', 'crimson_fungus', 'warped_fungus', 'crimson_roots', 'warped_roots'] as const;

export type SpawnerMode = 'inactive' | 'waiting' | 'active' | 'ejecting' | 'cooldown';
export type VaultMode = 'inactive' | 'active' | 'unlocking' | 'ejecting';
export type SkullKind = 'skeleton' | 'dragon' | 'zombie' | 'creeper' | 'piglin' | 'player';
/** What a block of this stage is, state by state. */
export type StState =
  | { kind: 'ladder'; facing: Horizontal }
  | import('./ancientPlants').AncientState
  | { kind: 'statue'; pose: import('./copperBlocks').StatuePose; facing: Horizontal; age: number; waxed: boolean; wet: boolean }
  | { kind: 'bell'; on: 'floor' | 'ceiling' | 'wall'; facing: Horizontal }
  | { kind: 'pot'; plant: string }
  | { kind: 'frame'; facing: Horizontal; eye: boolean }
  /** Sand or gravel with something in it, by how far it is brushed away. */
  | { kind: 'suspicious'; base: 'sand' | 'gravel'; dusted: number }
  | { kind: 'decorated_pot'; facing: Horizontal }
  | { kind: 'trial_spawner'; mode: SpawnerMode; ominous: boolean }
  | { kind: 'vault'; mode: VaultMode; ominous: boolean; facing: Horizontal }
  /** `power`: 0 at rest, 1 to 15 while it has heard something, -1 while it recovers. */
  | { kind: 'sensor'; power: number }
  | { kind: 'shrieker'; shrieking: boolean; summons: boolean }
  | { kind: 'catalyst'; bloom: boolean }
  | { kind: 'sculk_vein'; side: Horizontal | 'up' | 'down' }
  /** `colour`: '' is one that was never dyed. */
  | { kind: 'candle'; colour: string; count: number; lit: boolean }
  | { kind: 'bulb'; copper: string; lit: boolean; powered: boolean }
  | { kind: 'skull'; skull: SkullKind; on: 'floor' | 'wall'; turn: number }
  // Stage 11 (endBlocks.ts).
  | { kind: 'chorus_flower'; age: number }
  | { kind: 'end_rod'; facing: Way }
  /** `colour`: '' is one that was never dyed. */
  | { kind: 'shulker_box'; colour: string; facing: Way }
  // Stage 12 (caveBlocks.ts).
  | CaveState | GroveState
  // Stage 13 (restBlocks.ts).
  | RestState;
export type StKind = StState['kind'];
export type StOf<K extends StKind> = Extract<StState, { kind: K }>;

const byState = new Map<string, number>();
const key = (s: StState): string => Object.entries(s).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join();
export const ST_STATE: (StState | undefined)[] = [];
/** The block with this state. */
export function stBlock(s: StState): number { const id = byState.get(key(s)); if (id === undefined) throw new Error(`No block ${key(s)}`); return id; }
/** Say what state a block is (while it is being registered). */
export function putSt(s: StState, i: number): number { ST_STATE[i] = s; byState.set(key(s), i); return i; }
/** The state of a block if it is of this kind. */
export function stOf<K extends StKind>(id: number, kind: K): StOf<K> | undefined { const s = ST_STATE[id]; return s?.kind === kind ? s as StOf<K> : undefined; }

/** Copper by its block: what weather makes of it, what an axe brings back, and the same under wax. */
export const COPPER_NEXT = new Map<number, number>(), COPPER_BEFORE = new Map<number, number>(), WAXED = new Map<number, number>(), UNWAXED = new Map<number, number>();

const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const six = (t: string): string[] => [t, t, t, t, t, t];
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const FAMILIES: Family[] = [
  { base: 'smooth_stone', display: 'Smooth Stone', hardness: 2, tool: 'pickaxe', side: 'smooth_stone_slab_side', top: 'smooth_stone' },
  ...(['sandstone', 'red_sandstone'] as const).flatMap((s): Family[] => [
    { base: `cut_${s}`, display: `Cut ${title(s)}`, hardness: 0.8, slabHardness: 2, tool: 'pickaxe', side: `cut_${s}`, top: `${s}_top` },
    { base: `smooth_${s}`, display: `Smooth ${title(s)}`, hardness: 2, tool: 'pickaxe', side: `${s}_top` },
  ]),
  { base: 'mud_brick', display: 'Mud Brick', hardness: 1.5, tool: 'pickaxe', side: 'mud_bricks', wall: true },
  { base: 'prismarine', display: 'Prismarine', hardness: 1.5, tool: 'pickaxe', side: 'prismarine_0', wall: true },
  { base: 'prismarine_brick', display: 'Prismarine Brick', hardness: 1.5, tool: 'pickaxe', side: 'prismarine_bricks' },
  { base: 'dark_prismarine', display: 'Dark Prismarine', hardness: 1.5, tool: 'pickaxe', side: 'dark_prismarine' },
];

export function registerStructures(reg: Registrar & {
  turning(ids: Record<string, number>): Record<string, number>; planes: (CrossedPlanes[] | undefined)[]; turns: (number | undefined)[];
  copperDoor(kind: string, display: string, tile: string): void;
}) {
  const { register, boxed, turning, planes, turns, idOf, defOf } = reg;
  const B = (n: string) => `blockbound:${n}`;
  const id = (init: BlockInit) => register(init).id;
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  const cube = (name: string, hardness: number, more: Partial<BlockInit> = {}) => id({ ...pick, name: B(name), displayName: title(name), hardness, resistance: 6, ...more });
  const put = putSt;
  const turned = (init: BlockInit, turn: number, boxes: ModelBox[]): number => { const i = boxed(init, boxes); if (turn) turns[i] = turn * Math.PI / 8; return i; };
  const TURN: Record<Horizontal, number> = { south: 0, west: 4, north: 8, east: 12 };

  // --- Stone, mud, ice and what the sea is built of ---------------------------------------------
  const SMOOTH_STONE = cube('smooth_stone', 2);
  for (const s of ['sandstone', 'red_sandstone'] as const) {
    cube(`cut_${s}`, 0.8, { resistance: 0.8, textures: { side: `cut_${s}`, top: `${s}_top`, bottom: `${s}_top` } });
    cube(`chiseled_${s}`, 0.8, { resistance: 0.8, textures: { side: `chiseled_${s}`, top: `${s}_top`, bottom: `${s}_top` } });
    cube(`smooth_${s}`, 2, { textures: { all: `${s}_top` } });
  }
  for (const c of NEW_TERRACOTTA) cube(`${c}_terracotta`, 1.25, { resistance: 4.2 });
  id({ name: B('packed_mud'), displayName: 'Packed Mud', hardness: 1, resistance: 3 });
  const MUD_BRICKS = cube('mud_bricks', 1.5, { resistance: 3 });
  const PRISMARINE = cube('prismarine', 1.5, { textures: { all: 'prismarine_0' } }), PRISMARINE_BRICKS = cube('prismarine_bricks', 1.5), DARK_PRISMARINE = cube('dark_prismarine', 1.5);
  const SEA_LANTERN = id({ name: B('sea_lantern'), displayName: 'Sea Lantern', hardness: 0.3, lightEmission: 15, drops: B('prismarine_crystals'), textures: { all: 'sea_lantern_0' } });
  const SPONGE = id({ name: B('sponge'), displayName: 'Sponge', hardness: 0.6, tool: 'hoe' }), WET_SPONGE = id({ name: B('wet_sponge'), displayName: 'Wet Sponge', hardness: 0.6, tool: 'hoe' });
  const PACKED_ICE = id({ name: B('packed_ice'), displayName: 'Packed Ice', hardness: 0.5, tool: 'pickaxe', drops: null, slipperiness: 0.98 });
  const BLUE_ICE = id({ name: B('blue_ice'), displayName: 'Blue Ice', hardness: 2.8, tool: 'pickaxe', drops: null, slipperiness: 0.989 });
  for (const [name, hardness, harvestLevel] of [['coal', 5, 0], ['lapis', 3, 1], ['diamond', 5, 2], ['emerald', 5, 2]] as const) cube(`${name}_block`, hardness, { displayName: `Block of ${name === 'lapis' ? 'Lapis Lazuli' : title(name)}`, harvestLevel, ...(name === 'coal' ? { igniteOdds: 5, burnOdds: 5 } : {}) });
  registerShapes(reg, FAMILIES, [], []);

  // --- Copper: four ages of it, and each of them under wax (vanilla WeatheringCopper) ----------------
  const kin = new Map<string, number[]>();
  const member = (what: string, stage: number, wax: boolean, i: number): number => { const k = `${what}|${wax}`; let l = kin.get(k); if (!l) kin.set(k, l = []); l[stage] = i; return i; };
  for (const wax of [false, true]) STAGES.forEach((stage, age) => {
    const pre = `${wax ? 'waxed_' : ''}${stage}`, d = (n: string) => title(`${pre}${n}`), hard = { ...pick, hardness: 3, resistance: 6, harvestLevel: 1 };
    const plain = stage ? `${stage}copper` : 'copper_block';
    member('block', age, wax, id({ ...hard, name: B(stage ? `${pre}copper` : `${pre}copper_block`), displayName: stage ? d('copper') : `${wax ? 'Waxed ' : ''}Block of Copper`, textures: { all: plain } }));
    member('cut', age, wax, id({ ...hard, name: B(`${pre}cut_copper`), displayName: d('cut_copper'), textures: { all: `${stage}cut_copper` } }));
    member('chiseled', age, wax, id({ ...hard, name: B(`${pre}chiseled_copper`), displayName: d('chiseled_copper'), textures: { all: `${stage}chiseled_copper` } }));
    member('grate', age, wax, id({ ...hard, name: B(`${pre}copper_grate`), displayName: d('copper_grate'), renderType: 'cutout', cullsSelf: true, ao: false, textures: { all: `${stage}copper_grate` } }));
    for (const lit of [false, true]) for (const powered of [false, true]) member(`bulb${lit}${powered}`, age, wax, put({ kind: 'bulb', copper: pre, lit, powered }, id({
      ...hard, name: B(`${pre}copper_bulb${lit ? '_lit' : ''}${powered ? '_powered' : ''}`), displayName: d('copper_bulb'), lightEmission: lit ? [15, 12, 8, 4][age] : 0, creative: !lit && !powered, item: B(`${pre}copper_bulb`), drops: B(`${pre}copper_bulb`),
      textures: { all: `${stage}copper_bulb${lit ? '_lit' : ''}${powered ? '_powered' : ''}` },
    })));
    registerShapes(reg, [{ base: `${pre}cut_copper`, display: d('cut_copper'), hardness: 3, tool: 'pickaxe', side: `${stage}cut_copper` }], [], []);
    trapdoors(reg, `${pre}copper`, d('copper_trapdoor'), hard, `${stage}copper_trapdoor`);
    reg.copperDoor(`${pre}copper`, d('copper_door'), `${stage}copper`);
  });
  const chain = (list: number[], waxed: number[]) => list.forEach((i, age) => {
    if (age < 3) { COPPER_NEXT.set(i, list[age + 1]); COPPER_BEFORE.set(list[age + 1], i); }
    WAXED.set(i, waxed[age]); UNWAXED.set(waxed[age], i);
  });
  for (const [k, list] of kin) if (k.endsWith('|false')) chain(list, kin.get(k.replace('|false', '|true'))!);

  // --- Panes and bars, ladders, paths and bells --------------------------------------------------------
  const pane = (name: string, more: Partial<BlockInit>) => id({ name: B(name), displayName: title(name), renderType: 'pane', solid: true, opaque: false, ao: false, selectionBox: cell([7, 0, 7, 9, 16, 9]), collisionBox: cell([7, 0, 7, 9, 16, 9]), ...more });
  const GLASS_PANE = pane('glass_pane', { hardness: 0.3, drops: null, textures: { all: 'glass', top: 'glass_pane_top', bottom: 'glass_pane_top' } });
  const IRON_BARS = pane('iron_bars', { ...pick, hardness: 5, resistance: 6, textures: { all: 'iron_bars', top: 'iron_bars_top', bottom: 'iron_bars_top' } });
  {
    const ids = {} as Record<Horizontal, number>;
    // It faces away from the wall it is on (vanilla LadderBlock), three pixels deep to a body.
    for (const facing of FACINGS) ids[facing] = put({ kind: 'ladder', facing }, turned({
      name: B(facing === 'south' ? 'ladder' : `ladder_${facing}`), displayName: 'Ladder', hardness: 0.4, tool: 'axe', facing, survive: 'attached', creative: facing === 'south', item: B('ladder'), drops: B('ladder'), textures: { all: 'ladder' },
      attach: ({ south: 'north', north: 'south', east: 'west', west: 'east' } as const)[facing], selectionBox: cell(turnBox([0, 0, 0, 16, 16, 3], facing)), collisionBox: cell(turnBox([0, 0, 0, 16, 16, 3], facing)),
    }, TURN[facing], [{ box: [0, 0, 0.8, 16, 16, 0.8], tiles: [null, null, null, null, 'ladder', 'ladder'] }]));
    turning(ids);
  }
  /** Trodden earth (vanilla DirtPathBlock): a pixel lower than the ground. */
  const DIRT_PATH = boxed({ name: B('dirt_path'), displayName: 'Dirt Path', survive: 'farmland', hardness: 0.65, tool: 'shovel', drops: B('dirt'), textures: { top: 'dirt_path_top', side: 'dirt_path_side', bottom: 'dirt' }, selectionBox: cell([0, 0, 0, 16, 15, 16]), collisionBox: cell([0, 0, 0, 16, 15, 16]) },
    [{ box: [0, 0, 0, 16, 15, 16], tiles: ['dirt_path_side', 'dirt_path_side', 'dirt_path_top', 'dirt', 'dirt_path_side', 'dirt_path_side'] }]);
  for (const on of ['floor', 'ceiling', 'wall'] as const) {
    const ids = {} as Record<Horizontal, number>, stone = six('stone'), wood = six('dark_oak_planks'), gold = 'bell_side';
    const body: ModelBox[] = [{ box: [5, 6, 5, 11, 13, 11], tiles: [gold, gold, 'bell_top', 'bell_bottom', gold, gold] }, { box: [4, 4, 4, 12, 6, 12], tiles: [gold, gold, 'bell_bottom', 'bell_bottom', gold, gold] }];
    const hold: ModelBox[] = on === 'floor' ? [{ box: [0, 0, 6, 2, 16, 10], tiles: stone }, { box: [14, 0, 6, 16, 16, 10], tiles: stone }, { box: [2, 13, 7, 14, 15, 9], tiles: wood }]
      : on === 'ceiling' ? [{ box: [7, 13, 7, 9, 16, 9], tiles: wood }] : [{ box: [7, 13, 0, 9, 15, 13], tiles: wood }];
    const box: Box6 = on === 'floor' ? [0, 0, 4, 16, 16, 12] : on === 'ceiling' ? [4, 4, 4, 12, 16, 12] : [4, 4, 0, 12, 16, 12];
    for (const facing of FACINGS) {
      const first = on === 'floor' && facing === 'south';
      ids[facing] = put({ kind: 'bell', on, facing }, turned({ ...pick, name: B(first ? 'bell' : `bell_${on}_${facing}`), displayName: 'Bell', hardness: 5, facing, creative: first, item: B('bell'), drops: B('bell'), textures: { all: 'bell_side' }, selectionBox: cell(turnBox(box, facing)), collisionBox: cell(turnBox(box, facing)) }, TURN[facing], [...body, ...hold]));
    }
    turning(ids);
  }
  const wood = { tool: 'axe' as const, igniteOdds: 5, burnOdds: 5 };
  const CARTOGRAPHY_TABLE = id({ ...wood, name: B('cartography_table'), displayName: 'Cartography Table', hardness: 2.5, menu: 'cartography', textures: { top: 'cartography_table_top', bottom: 'dark_oak_planks', north: 'cartography_table_side3', east: 'cartography_table_side3', south: 'cartography_table_side1', west: 'cartography_table_side2' } });

  // --- Pots ----------------------------------------------------------------------------------------------
  const clay = 'flower_pot';
  const potBoxes: ModelBox[] = [
    { box: [5, 0, 5, 6, 6, 11], tiles: [null, clay, clay, clay, clay, clay] }, { box: [10, 0, 5, 11, 6, 11], tiles: [clay, null, clay, clay, clay, clay] },
    { box: [6, 0, 5, 10, 6, 6], tiles: [null, null, clay, clay, null, clay] }, { box: [6, 0, 10, 10, 6, 11], tiles: [null, null, clay, clay, clay, null] }, { box: [6, 0, 6, 10, 4, 10], tiles: [null, null, 'dirt', clay, null, null] },
  ];
  for (const plant of ['', ...POTTED]) {
    const i = put({ kind: 'pot', plant }, boxed({ name: B(plant ? `potted_${plant}` : 'flower_pot'), displayName: 'Flower Pot', hardness: 0, creative: !plant, item: B('flower_pot'), drops: B('flower_pot'), textures: { all: 'flower_pot' }, selectionBox: cell([5, 0, 5, 11, 6, 11]), collisionBox: cell([5, 0, 5, 11, 6, 11]) },
      plant === 'cactus' ? [...potBoxes, { box: [6, 4, 6, 10, 16, 10], tiles: ['cactus_side', 'cactus_side', 'cactus_top', null, 'cactus_side', 'cactus_side'] }] : plant === 'bamboo' ? [...potBoxes, { box: [7, 4, 7, 9, 16, 9], tiles: six('bamboo_stalk') }] : potBoxes));
    if (plant && plant !== 'cactus' && plant !== 'bamboo') planes[i] = [{ tile: defOf(idOf(B(plant))).textures.top, x: 8, z: 8, half: 5.5 * Math.SQRT2, y0: 4, y1: 18, u0: 0, u1: 16, v0: 0, v1: 16, ...(plant === 'fern' ? { tint: 0x7cbd6b } : {}) }];
  }
  {
    const ids = {} as Record<Horizontal, number>, side = 'decorated_pot_side', base = 'decorated_pot_base';
    for (const facing of FACINGS) ids[facing] = put({ kind: 'decorated_pot', facing }, turned({ name: B(facing === 'south' ? 'decorated_pot' : `decorated_pot_${facing}`), displayName: 'Decorated Pot', hardness: 0, facing, creative: facing === 'south', item: B('decorated_pot'), drops: B('decorated_pot'), textures: { all: side }, selectionBox: cell([1, 0, 1, 15, 16, 15]), collisionBox: cell([1, 0, 1, 15, 16, 15]) }, TURN[facing],
      [{ box: [1, 0, 1, 15, 16, 15], tiles: [side, side, base, base, side, side] }, { box: [5, 16, 5, 11, 17, 11], tiles: [side, side, base, null, side, side] }, { box: [4, 17, 4, 12, 20, 12], tiles: [base, base, 'decorated_pot_top', base, base, base] }]));
    turning(ids);
  }

  // --- What is hidden in sand and gravel --------------------------------------------------------------------
  for (const base of ['sand', 'gravel'] as const) for (let dusted = 0; dusted < 4; dusted++) put({ kind: 'suspicious', base, dusted }, id({ name: B(`suspicious_${base}${dusted ? `_${dusted}` : ''}`), displayName: `Suspicious ${title(base)}`, hardness: 0.25, tool: 'shovel', drops: null, creative: !dusted, item: B(`suspicious_${base}`), textures: { all: `suspicious_${base}_${dusted}` } }));

  // --- Strongholds: walls with something in them, and the frame of the portal ----------------------------------
  const infested = ['mossy', 'cracked', 'chiseled'].map((k) => [id({ name: B(`infested_${k}_stone_bricks`), displayName: `Infested ${title(k)} Stone Bricks`, hardness: 0.75, resistance: 0.75, tool: 'pickaxe', drops: null, textures: { all: `${k}_stone_bricks` } }), idOf(B(`${k}_stone_bricks`))] as const);
  for (const eye of [false, true]) {
    const ids = {} as Record<Horizontal, number>, side = 'end_portal_frame_side';
    for (const facing of FACINGS) {
      const first = !eye && facing === 'south', high = eye ? 16 : 13;
      ids[facing] = put({ kind: 'frame', facing, eye }, turned({ name: B(first ? 'end_portal_frame' : `end_portal_frame_${facing}${eye ? '_eye' : ''}`), displayName: 'End Portal Frame', hardness: -1, drops: null, facing, creative: first, item: B('end_portal_frame'), lightEmission: 1, textures: { side, top: 'end_portal_frame_top', bottom: 'end_stone' }, selectionBox: cell([0, 0, 0, 16, high, 16]), collisionBox: cell([0, 0, 0, 16, high, 16]) }, TURN[facing],
        [{ box: [0, 0, 0, 16, 13, 16], tiles: [side, side, 'end_portal_frame_top', 'end_stone', side, side] }, ...(eye ? [{ box: [4, 13, 4, 12, 16, 12] as Box6, tiles: ['end_portal_frame_eye', 'end_portal_frame_eye', 'end_portal_frame_eye', null, 'end_portal_frame_eye', 'end_portal_frame_eye'] }] : [])]));
    }
    turning(ids);
  }

  cube('end_stone', 3, { resistance: 9 });

  // --- The deep dark --------------------------------------------------------------------------------------------
  const dark = { tool: 'hoe' as const, drops: null };
  const SCULK = id({ ...dark, name: B('sculk'), displayName: 'Sculk', hardness: 0.2, textures: { all: 'sculk_0' } });
  for (const side of ['down', 'up', 'south', 'north', 'east', 'west'] as const) {
    const t = 'sculk_vein', thin = 0.1, box: Box6 = side === 'down' ? [0, thin, 0, 16, thin, 16] : side === 'up' ? [0, 16 - thin, 0, 16, 16 - thin, 16] : side === 'north' ? [0, 0, thin, 16, 16, thin] : side === 'south' ? [0, 0, 16 - thin, 16, 16, 16 - thin] : side === 'west' ? [thin, 0, 0, thin, 16, 16] : [16 - thin, 0, 0, 16 - thin, 16, 16];
    const tiles = side === 'down' || side === 'up' ? [null, null, t, t, null, null] : side === 'north' || side === 'south' ? [null, null, null, null, t, t] : [t, t, null, null, null, null];
    const grab: Box6 = side === 'down' ? [0, 0, 0, 16, 1, 16] : side === 'up' ? [0, 15, 0, 16, 16, 16] : side === 'north' ? [0, 0, 0, 16, 16, 1] : side === 'south' ? [0, 0, 15, 16, 16, 16] : side === 'west' ? [0, 0, 0, 1, 16, 16] : [15, 0, 0, 16, 16, 16];
    put({ kind: 'sculk_vein', side }, boxed({ ...dark, name: B(side === 'down' ? 'sculk_vein' : `sculk_vein_${side}`), displayName: 'Sculk Vein', hardness: 0.2, solid: false, collisionBox: null, creative: side === 'down', item: B('sculk_vein'), textures: { all: t }, selectionBox: cell(grab) }, [{ box, tiles }]));
  }
  for (const bloom of [false, true]) put({ kind: 'catalyst', bloom }, id({ ...dark, name: B(bloom ? 'sculk_catalyst_bloom' : 'sculk_catalyst'), displayName: 'Sculk Catalyst', hardness: 3, creative: !bloom, item: B('sculk_catalyst'), lightEmission: 6, textures: { side: `sculk_catalyst_side${bloom ? '_bloom' : ''}`, top: `sculk_catalyst_top${bloom ? '_bloom' : ''}`, bottom: 'sculk_0' } }));
  const half: Partial<BlockInit> = { ...dark, selectionBox: cell([0, 0, 0, 16, 8, 16]), collisionBox: cell([0, 0, 0, 16, 8, 16]) };
  for (let power = -1; power < 16; power++) {
    const on = power > 0, i = put({ kind: 'sensor', power }, boxed({ ...half, name: B(power ? `sculk_sensor_${power < 0 ? 'cooldown' : power}` : 'sculk_sensor'), displayName: 'Sculk Sensor', hardness: 1.5, creative: !power, item: B('sculk_sensor'), lightEmission: 1, textures: { side: 'sculk_sensor_side', top: 'sculk_sensor_top', bottom: 'sculk_sensor_bottom' } },
      [{ box: [0, 0, 0, 16, 8, 16], tiles: ['sculk_sensor_side', 'sculk_sensor_side', 'sculk_sensor_top', 'sculk_sensor_bottom', 'sculk_sensor_side', 'sculk_sensor_side'] }]));
    planes[i] = [[3, 3], [13, 3], [3, 13], [13, 13]].map(([x, z]) => ({ tile: on ? 'sculk_sensor_tendril_active' : 'sculk_sensor_tendril', x, z, half: 4, y0: 8, y1: 16, u0: 4, u1: 12, v0: 0, v1: 8, ...(on ? { glow: true as const } : {}) }));
  }
  for (const shrieking of [false, true]) for (const summons of [false, true]) {
    const s = 'sculk_shrieker_side', t = summons ? 'sculk_shrieker_can_summon_inner_top' : 'sculk_shrieker_inner_top';
    put({ kind: 'shrieker', shrieking, summons }, boxed({ ...half, name: B(`sculk_shrieker${summons ? '_summons' : ''}${shrieking ? '_on' : ''}`), displayName: 'Sculk Shrieker', hardness: 3, creative: !shrieking && !summons, item: B('sculk_shrieker'), textures: { side: s, top: 'sculk_shrieker_top', bottom: 'sculk_sensor_bottom' } }, [
      { box: [0, 0, 0, 16, 8, 16], tiles: [s, s, t, 'sculk_sensor_bottom', s, s] },
      { box: [1, 8, 1, 2, 15, 15], tiles: [s, s, 'sculk_shrieker_top', null, null, null] }, { box: [14, 8, 1, 15, 15, 15], tiles: [s, s, 'sculk_shrieker_top', null, null, null] },
      { box: [2, 8, 1, 14, 15, 2], tiles: [null, null, 'sculk_shrieker_top', null, s, s] }, { box: [2, 8, 14, 14, 15, 15], tiles: [null, null, 'sculk_shrieker_top', null, s, s] },
    ]));
  }
  const REINFORCED_DEEPSLATE = id({ name: B('reinforced_deepslate'), displayName: 'Reinforced Deepslate', hardness: 55, resistance: 1200, drops: null, textures: { side: 'reinforced_deepslate_side', top: 'reinforced_deepslate_top', bottom: 'reinforced_deepslate_bottom' } });
  const STICKS = [[[8, 8, 6]], [[6, 9, 5], [10, 7, 6]], [[6, 10, 3], [8, 7, 6], [11, 9, 5]], [[6, 5, 5], [10, 5, 6], [5, 10, 3], [9, 10, 5]]] as const;
  for (const lit of [false, true]) for (let count = 1; count <= 4; count++) {
    const i = put({ kind: 'candle', colour: '', count, lit }, boxed({ name: B(`candle${count > 1 ? `_${count}` : ''}${lit ? '_lit' : ''}`), displayName: 'Candle', hardness: 0.1, survive: 'carpet', creative: count === 1 && !lit, item: B('candle'), drops: B('candle'), lightEmission: lit ? count * 3 : 0, textures: { all: 'candle' }, selectionBox: cell(count === 1 ? [7, 0, 7, 9, 6, 9] : [4, 0, 4, 12, 6, 12]), collisionBox: cell(count === 1 ? [7, 0, 7, 9, 6, 9] : [4, 0, 4, 12, 6, 12]) },
      STICKS[count - 1].map(([x, z, h]): ModelBox => ({ box: [x - 1, 0, z - 1, x + 1, h, z + 1], tiles: six('candle'), uv: [0, 0, 0, 2, h, 2] }))));
    planes[i] = STICKS[count - 1].map(([x, z, h]) => ({ tile: lit ? 'candle_wick_lit' : 'candle_wick', x, z, half: 1.4, y0: h, y1: h + (lit ? 5 : 1), u0: 6.5, u1: 9.5, v0: 0, v1: lit ? 5 : 1, ...(lit ? { glow: true as const } : {}) }));
  }
  for (const skull of ['skeleton'] as const) {
    const t = `${skull}_skull`, common = { displayName: `${title(skull)} Skull`, hardness: 1, item: B(t), drops: B(t), textures: { all: `${t}_side` } }, tiles = [`${t}_side`, `${t}_side`, `${t}_top`, `${t}_top`, `${t}_front`, `${t}_side`];
    for (let turn = 0; turn < 16; turn++) { const box: Box6 = [4, 0, 4, 12, 8, 12]; put({ kind: 'skull', skull, on: 'floor', turn }, turned({ ...common, name: B(turn ? `${t}_floor_${turn}` : t), creative: !turn, selectionBox: cell(box), collisionBox: cell(box) }, turn, [{ box, tiles }])); }
    for (const facing of FACINGS) { const box: Box6 = [4, 4, 0, 12, 12, 8], b = cell(turnBox(box, facing)); put({ kind: 'skull', skull, on: 'wall', turn: TURN[facing] }, turned({ ...common, name: B(`${t}_wall_${facing}`), facing, creative: false, selectionBox: b, collisionBox: b }, TURN[facing], [{ box, tiles }])); }
  }

  // --- Trial chambers -----------------------------------------------------------------------------------------------
  for (const ominous of [false, true]) for (const mode of ['inactive', 'waiting', 'active', 'ejecting', 'cooldown'] as const) {
    const on = mode === 'waiting' || mode === 'active' || mode === 'ejecting', o = ominous ? '_ominous' : '', first = mode === 'inactive' && !ominous, side = `trial_spawner_side_${on ? 'active' : 'inactive'}${o}`;
    put({ kind: 'trial_spawner', mode, ominous }, id({
      name: B(first ? 'trial_spawner' : `trial_spawner_${mode}${o}`), displayName: 'Trial Spawner', renderType: 'cutout', ao: false, hardness: 50, resistance: 50, drops: null, creative: first, item: B('trial_spawner'), lightEmission: mode === 'active' ? 8 : on ? 4 : 0,
      textures: { side, top: `trial_spawner_top_${mode === 'ejecting' ? 'ejecting' : on ? 'active' : 'inactive'}${o}`, bottom: 'trial_spawner_bottom' },
    }));
  }
  for (const ominous of [false, true]) for (const mode of ['inactive', 'active', 'unlocking', 'ejecting'] as const) {
    const ids = {} as Record<Horizontal, number>, o = ominous ? '_ominous' : '', on = mode !== 'inactive';
    for (const facing of FACINGS) {
      const first = !ominous && !on && facing === 'south', side = `vault_side_${on ? 'on' : 'off'}${o}`;
      ids[facing] = put({ kind: 'vault', mode, ominous, facing }, id({
        name: B(first ? 'vault' : `vault_${mode}_${facing}${o}`), displayName: 'Vault', renderType: 'cutout', ao: false, hardness: 50, resistance: 50, drops: null, facing, creative: first, item: B('vault'), lightEmission: on ? 12 : 6,
        textures: { side, [facing]: `vault_front_${mode === 'ejecting' ? 'ejecting' : on ? 'on' : 'off'}${o}`, top: `vault_top${mode === 'ejecting' ? '_ejecting' : ''}${o}`, bottom: `vault_bottom${o}` },
      }));
    }
    turning(ids);
  }
  const HEAVY_CORE = boxed({ ...pick, name: B('heavy_core'), displayName: 'Heavy Core', hardness: 10, resistance: 1200, textures: { all: 'heavy_core' }, selectionBox: cell([4, 0, 4, 12, 8, 12]), collisionBox: cell([4, 0, 4, 12, 8, 12]) },
    [{ box: [4, 0, 4, 12, 8, 12], tiles: six('heavy_core'), uv: [0, 0, 0, 8, 8, 8] }]);
  const CONDUIT = boxed({ name: B('conduit'), displayName: 'Conduit', hardness: 3, tool: 'pickaxe', lightEmission: 15, textures: { all: 'conduit' }, selectionBox: cell([5, 5, 5, 11, 11, 11]), collisionBox: cell([5, 5, 5, 11, 11, 11]) }, [{ box: [5, 5, 5, 11, 11, 11], tiles: six('conduit') }]);

  return { SMOOTH_STONE, MUD_BRICKS, PRISMARINE, PRISMARINE_BRICKS, DARK_PRISMARINE, SEA_LANTERN, SPONGE, WET_SPONGE, PACKED_ICE, BLUE_ICE, GLASS_PANE, IRON_BARS, DIRT_PATH, CARTOGRAPHY_TABLE, SCULK, REINFORCED_DEEPSLATE, HEAVY_CORE, CONDUIT, INFESTED_BRICKS: infested };
}

/** The tiles these blocks (and what is made of them) are painted with. */
const frames = (base: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${base}_${i}`);
export const STRUCTURE_TILES: readonly string[] = [
  'smooth_stone_slab_side', ...['sandstone', 'red_sandstone'].flatMap((s) => [`cut_${s}`, `chiseled_${s}`]), ...NEW_TERRACOTTA.map((c) => `${c}_terracotta`), 'packed_mud', 'mud_bricks', ...frames('prismarine', 4), 'prismarine_bricks', 'dark_prismarine', ...frames('sea_lantern', 5),
  'sponge', 'wet_sponge', 'packed_ice', 'blue_ice', 'coal_block', 'lapis_block', 'diamond_block', 'emerald_block',
  ...STAGES.flatMap((s) => [s ? `${s}copper` : 'copper_block', `${s}cut_copper`, `${s}chiseled_copper`, `${s}copper_grate`, ...['', '_lit', '_powered', '_lit_powered'].map((e) => `${s}copper_bulb${e}`), `${s}copper_door_top`, `${s}copper_door_bottom`, `${s}copper_door`, `${s}copper_trapdoor`]),
  'glass_pane_top', 'iron_bars', 'iron_bars_top', 'ladder', 'dirt_path_top', 'dirt_path_side', 'bell_side', 'bell_top', 'bell_bottom', 'bell', 'cartography_table_top', 'cartography_table_side1', 'cartography_table_side2', 'cartography_table_side3',
  'flower_pot', 'flower_pot_item', 'decorated_pot_side', 'decorated_pot_base', 'decorated_pot_top', ...frames('suspicious_sand', 4), ...frames('suspicious_gravel', 4), 'end_portal_frame_side', 'end_portal_frame_top', 'end_portal_frame_eye', 'end_stone',
  ...frames('sculk', 6), 'sculk_vein', 'sculk_catalyst_side', 'sculk_catalyst_top', 'sculk_catalyst_side_bloom', 'sculk_catalyst_top_bloom', 'sculk_sensor_side', 'sculk_sensor_top', 'sculk_sensor_bottom', 'sculk_sensor_tendril', 'sculk_sensor_tendril_active',
  'sculk_shrieker_side', 'sculk_shrieker_top', 'sculk_shrieker_inner_top', 'sculk_shrieker_can_summon_inner_top', 'reinforced_deepslate_side', 'reinforced_deepslate_top', 'reinforced_deepslate_bottom', 'candle', 'candle_item', 'candle_wick', 'candle_wick_lit',
  'skeleton_skull_front', 'skeleton_skull_side', 'skeleton_skull_top', ...['', '_ominous'].flatMap((o) => [`trial_spawner_side_inactive${o}`, `trial_spawner_side_active${o}`, `trial_spawner_top_inactive${o}`, `trial_spawner_top_active${o}`, `trial_spawner_top_ejecting${o}`, `vault_side_on${o}`, `vault_side_off${o}`, `vault_front_on${o}`, `vault_front_off${o}`, `vault_front_ejecting${o}`, `vault_top${o}`, `vault_top_ejecting${o}`, `vault_bottom${o}`]),
  'trial_spawner_bottom', 'heavy_core', 'conduit',
];
