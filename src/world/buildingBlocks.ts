import type { BlockInit, Box6, Horizontal, ModelBox } from './blocks';
import { NETHER_WOODS, registerShapes, turnBox, type Family, type Registrar } from './netherBlocks';

/**
 * The blocks of Stage 8.5: stripped wood, signs, shelves, lanterns, chains,
 * campfires, lodestones, pumpkins, banners, jukeboxes and dried ghasts, and
 * the shapes of the overworld's woods and stones. Called once by blocks.ts
 * after the Nether's, so that the ids of older blocks stay as they were.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;
const OVERWORLD_WOODS = ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak'] as const;
const OLD_WOODS = [...OVERWORLD_WOODS, ...NETHER_WOODS] as const;
/** The woods of Stage 12 (groveBlocks.ts). */
export const NEW_WOODS = ['cherry', 'pale_oak', 'mangrove', 'poplar', 'bamboo'] as const;
/** Every wood there are signs and shelves of. */
export const ALL_WOODS = [...OLD_WOODS, ...NEW_WOODS] as const;
export type AnyWood = (typeof ALL_WOODS)[number];
const BANNER_COLOURS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'] as const;

/** Sixteenths of a turn, clockwise seen from above, from looking south (vanilla RotationSegment). */
export const TURN_OF: Record<Horizontal, number> = { south: 0, west: 4, north: 8, east: 12 };
const FACING_AT: Record<number, Horizontal> = { 0: 'south', 4: 'west', 8: 'north', 12: 'east' };

/** How a sign or a banner stands: which way its front looks, and what holds it. */
export interface SignState { wood: AnyWood; hanging: boolean; on: 'floor' | 'wall' | 'ceiling'; turn: number; /** Hanging from chains that meet in one point, under something narrow. */ attached?: true }
export interface BannerState { colour: string; on: 'floor' | 'wall'; turn: number }
export interface CampfireState { soul: boolean; lit: boolean; facing: Horizontal }
export interface GhastState { facing: Horizontal; hydration: number; wet: boolean }
export interface StemState { plant: 'pumpkin' | 'melon'; age: number; /** The side its fruit is on. */ to?: Horizontal }

/** Two planes crossed at 45 degrees about an upright axis, in pixels; `tint` as 0xRRGGBB, `glow` for what lights itself. */
export interface CrossedPlanes { tile: string; x: number; z: number; half: number; y0: number; y1: number; u0: number; u1: number; v0: number; v1: number; tint?: number; glow?: true }

export interface BuildingTables {
  signs: (SignState | undefined)[];
  banners: (BannerState | undefined)[];
  campfires: (CampfireState | undefined)[];
  ghasts: (GhastState | undefined)[];
  stems: (StemState | undefined)[];
  /** What an axe makes of a block (vanilla AxeItem.STRIPPABLES). */
  stripped: Map<number, number>;
  planes: (CrossedPlanes[] | undefined)[];
  /** How far a block's boxes are turned about its middle: radians, clockwise from above. */
  turns: (number | undefined)[];
}

const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const six = (t: string): string[] => [t, t, t, t, t, t];
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const STONES: Family[] = [
  { base: 'stone', display: 'Stone', hardness: 1.5, slabHardness: 2, tool: 'pickaxe', side: 'stone' },
  { base: 'cobblestone', display: 'Cobblestone', hardness: 2, tool: 'pickaxe', side: 'cobblestone', wall: true },
  { base: 'mossy_cobblestone', display: 'Mossy Cobblestone', hardness: 2, tool: 'pickaxe', side: 'mossy_cobblestone', wall: true },
  { base: 'stone_brick', display: 'Stone Brick', hardness: 1.5, slabHardness: 2, tool: 'pickaxe', side: 'stone_bricks', wall: true },
  { base: 'brick', display: 'Brick', hardness: 2, tool: 'pickaxe', side: 'bricks', wall: true },
  { base: 'sandstone', display: 'Sandstone', hardness: 0.8, slabHardness: 2, tool: 'pickaxe', side: 'sandstone', top: 'sandstone_top', bottom: 'sandstone_bottom', wall: true },
  { base: 'red_sandstone', display: 'Red Sandstone', hardness: 0.8, slabHardness: 2, tool: 'pickaxe', side: 'red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_bottom', wall: true },
  ...(['granite', 'diorite', 'andesite'] as const).flatMap((s): Family[] => [
    { base: s, display: title(s), hardness: 1.5, tool: 'pickaxe', side: s, wall: true },
    { base: `polished_${s}`, display: `Polished ${title(s)}`, hardness: 1.5, tool: 'pickaxe', side: `polished_${s}` },
  ]),
];

/** What ruined portals stand on. */
const OLD_STONES: Family[] = [{ base: 'mossy_stone_brick', display: 'Mossy Stone Brick', hardness: 1.5, slabHardness: 2, tool: 'pickaxe', side: 'mossy_stone_bricks', wall: true }];

/** Signs that stand, hang on walls and from chains, and shelves, of these woods. */
export function signsAndShelves({ boxed, turning, tables }: Pick<Registrar, 'boxed'> & { turning(ids: Record<string, number>): Record<string, number>; tables: Pick<BuildingTables, 'signs' | 'planes' | 'turns'> }, woods: readonly AnyWood[]): void {
  const B = (n: string) => `blockbound:${n}`;
  const turned = (init: BlockInit, turn: number, boxes: ModelBox[]): number => { const i = boxed(init, boxes); if (turn) tables.turns[i] = turn * Math.PI / 8; return i; };
  for (const wood of woods) {
    const d = title(wood), face = `${wood}_sign_face`, plank = `stripped_${wood}_log`;
    const common = { displayName: `${d} Sign`, hardness: 1, tool: 'axe' as const, solid: false, collisionBox: null, item: B(`${wood}_sign`), drops: B(`${wood}_sign`), textures: { all: `${wood}_planks` }, survive: 'sign' as const };
    const board = (y: number, z: number): ModelBox => ({ box: [0, y, z, 16, y + 8, z + 4 / 3], tiles: six(face), uv: [0, 8, 7, 16, 16, 9] });
    for (let turn = 0; turn < 16; turn++) {
      const i = turned({ ...common, name: B(turn ? `${wood}_sign_${turn}` : `${wood}_sign`), creative: turn === 0, selectionBox: cell([4, 0, 4, 12, 16, 12]) }, turn,
        [board(28 / 3, 22 / 3), { box: [22 / 3, 0, 22 / 3, 26 / 3, 28 / 3, 26 / 3], tiles: six(face), uv: [7, 0, 7, 9, 8, 9] }]);
      tables.signs[i] = { wood, hanging: false, on: 'floor', turn };
    }
    for (const facing of FACINGS) {
      const i = turned({ ...common, name: B(`${wood}_wall_sign_${facing}`), creative: false, facing, selectionBox: cell(turnBox([0, 4.5, 0, 16, 12.5, 2], facing)) }, TURN_OF[facing], [board(13 / 3, 1 / 3)]);
      tables.signs[i] = { wood, hanging: false, on: 'wall', turn: TURN_OF[facing] };
    }
    const hung = { ...common, displayName: `${d} Hanging Sign`, item: B(`${wood}_hanging_sign`), drops: B(`${wood}_hanging_sign`) };
    const plate: ModelBox = { box: [1, 0, 7, 15, 10, 9], tiles: six(`${wood}_hanging_sign_face`) };
    /** The two straight chains, wherever the sign is turned to. */
    const chains = (turn: number): CrossedPlanes[] => [-5, 5].map((x) => ({ tile: 'iron_chain', x: 8 + x * Math.cos(turn * Math.PI / 8), z: 8 + x * Math.sin(turn * Math.PI / 8), half: 1.5, y0: 10, y1: 16, u0: 6, u1: 9, v0: 10, v1: 16 }));
    for (const turn of [0, 4, 8, 12]) {
      const i = turned({ ...hung, name: B(turn ? `${wood}_hanging_sign_${turn}` : `${wood}_hanging_sign`), creative: turn === 0, selectionBox: cell([3, 0, 3, 13, 16, 13]) }, turn, [plate]);
      tables.signs[i] = { wood, hanging: true, on: 'ceiling', turn };
      tables.planes[i] = chains(turn);
    }
    for (let turn = 0; turn < 16; turn++) {
      const i = turned({ ...hung, name: B(`${wood}_hanging_sign_attached_${turn}`), creative: false, selectionBox: cell([3, 0, 3, 13, 16, 13]) }, turn, [plate, { box: [2, 10, 8, 14, 16, 8], tiles: [null, null, null, null, 'sign_chains', 'sign_chains'] }]);
      tables.signs[i] = { wood, hanging: true, on: 'ceiling', turn, attached: true };
    }
    for (const facing of FACINGS) {
      const bar: Box6 = [0, 14, 6, 16, 16, 10];
      const i = turned({ ...hung, name: B(`${wood}_wall_hanging_sign_${facing}`), creative: false, facing, survive: 'none', solid: true, selectionBox: cell(turnBox([0, 0, 6, 16, 16, 10], facing)), collisionBox: cell(turnBox(bar, facing)) }, TURN_OF[facing], [plate, { box: bar, tiles: six(plank) }]);
      tables.signs[i] = { wood, hanging: true, on: 'wall', turn: TURN_OF[facing] };
      tables.planes[i] = chains(TURN_OF[facing]).map((c) => ({ ...c, y1: 14, v0: 12 }));
    }

    // Shelves (vanilla ShelfBlock): a back three pixels deep with a board above and below, five deep.
    const burns = (NETHER_WOODS as readonly string[]).includes(wood) ? {} : { igniteOdds: 30, burnOdds: 20 };
    const shelf = `${wood}_shelf`, w = `stripped_${wood}_log`, f = shelf, ids: Record<string, number> = {};
    for (const facing of FACINGS) ids[facing] = turned({
      name: B(facing === 'south' ? shelf : `${shelf}_${facing}`), displayName: `${d} Shelf`, hardness: 2, resistance: 3, tool: 'axe', facing, creative: facing === 'south', item: B(shelf), drops: B(shelf), textures: { all: w }, ...burns,
      selectionBox: cell(turnBox([0, 0, 0, 16, 16, 5], facing)), collisionBox: cell(turnBox([0, 0, 0, 16, 16, 5], facing)),
    }, TURN_OF[facing], [
      { box: [0, 0, 0, 16, 16, 3], tiles: [w, w, w, w, f, w] }, { box: [0, 12, 3, 16, 16, 5], tiles: [w, w, w, w, f, null] }, { box: [0, 0, 3, 16, 4, 5], tiles: [w, w, w, w, f, null] },
    ]);
    turning(ids);
  }
}

export function registerBuilding(reg: Registrar & { turning(ids: Record<string, number>): Record<string, number>; tables: BuildingTables; skulls: Record<Horizontal, number>; isLog: Uint8Array }) {
  const { register, boxed, logAxes, turning, tables, skulls, isLog } = reg;
  const B = (n: string) => `blockbound:${n}`;
  const id = (init: BlockInit) => register(init).id;
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  /** A block in four or sixteen turns: its boxes are as it looks south, and the mesher turns them. */
  const turned = (init: BlockInit, turn: number, boxes: ModelBox[]): number => {
    const i = boxed(init, boxes);
    if (turn) tables.turns[i] = turn * Math.PI / 8;
    return i;
  };

  // --- Wood: bark all round, and what an axe leaves --------------------------------------
  const pillar = (name: string, displayName: string, side: string, end: string, common: Partial<BlockInit>, log = false): [number, number, number] => {
    const base = { displayName, item: B(name), drops: B(name), ...common };
    const y = id({ ...base, name: B(name), textures: { side, top: end, bottom: end } });
    const x = id({ ...base, name: B(`${name}_x`), creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 });
    const z = id({ ...base, name: B(`${name}_z`), creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 });
    const all: [number, number, number] = [y, x, z];
    for (const i of all) { logAxes.set(i, all); if (log) isLog[i] = 1; }
    return all;
  };
  const strips = (from: readonly number[], to: readonly number[]) => from.forEach((f, i) => tables.stripped.set(f, to[i]));
  const known = (name: string) => logAxes.get(reg.idOf(B(name)))!;
  for (const wood of OVERWORLD_WOODS) {
    const d = title(wood), common = { hardness: 2, tool: 'axe' as const, igniteOdds: 5, burnOdds: 5 };
    const bark = pillar(`${wood}_wood`, `${d} Wood`, `${wood}_log`, `${wood}_log`, common, true);
    const log = pillar(`stripped_${wood}_log`, `Stripped ${d} Log`, `stripped_${wood}_log`, `stripped_${wood}_log_top`, common, true);
    const bare = pillar(`stripped_${wood}_wood`, `Stripped ${d} Wood`, `stripped_${wood}_log`, `stripped_${wood}_log`, common, true);
    strips(known(`${wood}_log`), log);
    strips(bark, bare);
  }
  for (const wood of NETHER_WOODS) {
    const d = title(wood), common = { hardness: 2, tool: 'axe' as const };
    strips(known(`${wood}_stem`), pillar(`stripped_${wood}_stem`, `Stripped ${d} Stem`, `stripped_${wood}_log`, `stripped_${wood}_log_top`, common));
    strips(known(`${wood}_hyphae`), pillar(`stripped_${wood}_hyphae`, `Stripped ${d} Hyphae`, `stripped_${wood}_log`, `stripped_${wood}_log`, common));
  }

  // --- The shapes of the overworld's woods and stones -------------------------------------
  registerShapes(reg, OVERWORLD_WOODS.map((w): Family => ({ base: w, display: title(w), hardness: 2, tool: 'axe', side: `${w}_planks` })), OVERWORLD_WOODS, OVERWORLD_WOODS.map((w) => [w, `${w}_planks`] as const), true);
  registerShapes(reg, STONES, [], [['stone', 'stone']]);

  // --- Signs (vanilla StandingSignBlock, WallSignBlock, CeilingHangingSignBlock, WallHangingSignBlock) --
  signsAndShelves(reg, OLD_WOODS);

  // --- Lanterns and chains (vanilla LanternBlock, ChainBlock) ------------------------------
  const lantern = (name: string, displayName: string, light: number): { floor: number; hanging: number } => {
    const common = { displayName, hardness: 3.5, tool: 'pickaxe' as const, lightEmission: light, item: B(name), drops: B(name), textures: { all: name } };
    const side = name, top = `${name}_top`;
    const make = (y: number): ModelBox[] => [
      { box: [5, y, 5, 11, y + 7, 11], tiles: [side, side, top, top, side, side], uv: [5, 0, 5, 11, 7, 11] },
      { box: [6, y + 7, 6, 10, y + 9, 10], tiles: [side, side, top, null, side, side], uv: [6, 7, 6, 10, 9, 10] },
    ];
    const floor = boxed({ ...common, name: B(name), survive: 'lantern', selectionBox: cell([5, 0, 5, 11, 9, 11]), collisionBox: cell([5, 0, 5, 11, 9, 11]) }, make(0));
    const hanging = boxed({ ...common, name: B(`${name}_hanging`), survive: 'hung', creative: false, selectionBox: cell([5, 1, 5, 11, 10, 11]), collisionBox: cell([5, 1, 5, 11, 10, 11]) }, make(1));
    const ring = { tile: 'iron_chain', x: 8, z: 8, half: 1.5, u0: 6, u1: 9 };
    tables.planes[floor] = [{ ...ring, y0: 9, y1: 11, v0: 0, v1: 2 }];
    tables.planes[hanging] = [{ ...ring, y0: 10, y1: 16, v0: 10, v1: 16 }];
    return { floor, hanging };
  };
  const LANTERN = lantern('lantern', 'Lantern', 15), SOUL_LANTERN = lantern('soul_lantern', 'Soul Lantern', 10);
  const IRON_CHAIN = ([['y', ''], ['x', '_x'], ['z', '_z']] as const).map(([axis, end]) => {
    const box: Box6 = axis === 'y' ? [6.5, 0, 6.5, 9.5, 16, 9.5] : axis === 'x' ? [0, 6.5, 6.5, 16, 9.5, 9.5] : [6.5, 6.5, 0, 9.5, 9.5, 16];
    const along = 'iron_chain_along', flat: ModelBox[] = axis === 'x'
      ? [{ box: [0, 6.5, 8, 16, 9.5, 8], tiles: [null, null, null, null, along, along] }, { box: [0, 8, 6.5, 16, 8, 9.5], tiles: [null, null, along, along, null, null] }]
      : axis === 'z' ? [{ box: [8, 6.5, 0, 8, 9.5, 16], tiles: [along, along, null, null, null, null] }, { box: [6.5, 8, 0, 9.5, 8, 16], tiles: [null, null, 'iron_chain', 'iron_chain', null, null], uv: [6, 8, 0, 9, 8, 16] }] : [];
    const i = boxed({ name: B(`iron_chain${end}`), displayName: 'Iron Chain', ...pick, hardness: 5, resistance: 6, creative: axis === 'y', item: B('iron_chain'), drops: B('iron_chain'), textures: { all: 'iron_chain' }, selectionBox: cell(box), collisionBox: cell(box) }, flat);
    if (axis === 'y') tables.planes[i] = [{ tile: 'iron_chain', x: 8, z: 8, half: 1.5, y0: 0, y1: 16, u0: 6, u1: 9, v0: 0, v1: 16 }];
    return i;
  }) as [number, number, number];
  for (const i of IRON_CHAIN) logAxes.set(i, IRON_CHAIN);

  // --- Campfires (vanilla CampfireBlock) ----------------------------------------------------
  const campfires = new Map<string, number>();
  for (const soul of [false, true]) {
    const name = soul ? 'soul_campfire' : 'campfire';
    for (const lit of [true, false]) {
      const ids: Record<string, number> = {}, log = 'campfire_log', hot = lit ? `${name}_log_lit` : log;
      for (const facing of FACINGS) {
        const first = lit && facing === 'south';
        const i = ids[facing] = turned({
          name: B(first ? name : `${name}_${facing}${lit ? '' : '_out'}`), displayName: soul ? 'Soul Campfire' : 'Campfire', hardness: 2, tool: 'axe', facing, creative: first, lightEmission: lit ? (soul ? 10 : 15) : 0,
          item: B(name), drops: B(name), textures: { all: log }, survive: 'none', selectionBox: [0, 0, 0, 1, 7 / 16, 1], collisionBox: [0, 0, 0, 1, 7 / 16, 1],
        }, TURN_OF[facing], [
          { box: [1, 0, 0, 5, 4, 16], tiles: [hot, 'campfire_log_side', 'campfire_log_along', 'campfire_log_along', 'campfire_log_end', 'campfire_log_end'], uv: [1, 0, 0, 5, 4, 16] },
          { box: [11, 0, 0, 15, 4, 16], tiles: ['campfire_log_side', hot, 'campfire_log_along', 'campfire_log_along', 'campfire_log_end', 'campfire_log_end'], uv: [1, 0, 0, 5, 4, 16] },
          { box: [5, 0, 0, 11, 1, 16], tiles: [null, null, lit ? `${name}_ash_lit` : 'campfire_ash', 'campfire_ash', 'campfire_ash', 'campfire_ash'] },
          { box: [0, 3, 1, 16, 7, 5], tiles: ['campfire_log_end', 'campfire_log_end', 'campfire_log_side', 'campfire_log_side', hot, 'campfire_log_side'], uv: [0, 0, 1, 16, 4, 5] },
          { box: [0, 3, 11, 16, 7, 15], tiles: ['campfire_log_end', 'campfire_log_end', 'campfire_log_side', 'campfire_log_side', 'campfire_log_side', hot], uv: [0, 0, 1, 16, 4, 5] },
        ]);
        tables.campfires[i] = { soul, lit, facing };
        campfires.set(`${soul}|${lit}|${facing}`, i);
        if (lit) tables.planes[i] = [{ tile: `${name}_fire_0`, x: 8, z: 8, half: 7.2 * Math.SQRT2, y0: 1, y1: 17, u0: 0, u1: 16, v0: 0, v1: 16, glow: true }];
      }
      turning(ids);
    }
  }
  const campfireBlock = (s: CampfireState): number => campfires.get(`${s.soul}|${s.lit}|${s.facing}`)!;

  const LODESTONE = id({ name: B('lodestone'), displayName: 'Lodestone', ...pick, hardness: 3.5, textures: { side: 'lodestone_side', top: 'lodestone_top', bottom: 'lodestone_top' } });
  const RAW_GOLD_BLOCK = id({ name: B('raw_gold_block'), displayName: 'Block of Raw Gold', ...pick, hardness: 5, resistance: 6, harvestLevel: 2 });
  const JUKEBOX = id({ name: B('jukebox'), displayName: 'Jukebox', hardness: 2, resistance: 6, tool: 'axe', textures: { side: 'jukebox_side', top: 'jukebox_top', bottom: 'jukebox_side' } });

  // --- Pumpkins, and the stems they and melons grow on --------------------------------------
  const PUMPKIN = id({ name: B('pumpkin'), displayName: 'Pumpkin', hardness: 1, tool: 'axe', textures: { side: 'pumpkin_side', top: 'pumpkin_top', bottom: 'pumpkin_top' } });
  const carved = (name: string, displayName: string, front: string, light: number) => {
    const ids = {} as Record<Horizontal, number>;
    for (const facing of FACINGS) ids[facing] = id({
      name: B(facing === 'south' ? name : `${name}_${facing}`), displayName, hardness: 1, tool: 'axe', facing, creative: facing === 'south', item: B(name), drops: B(name), lightEmission: light,
      textures: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side', [facing]: front },
    });
    turning(ids);
    return ids;
  };
  const CARVED_PUMPKINS = carved('carved_pumpkin', 'Carved Pumpkin', 'carved_pumpkin', 0), JACK_O_LANTERNS = carved('jack_o_lantern', "Jack o'Lantern", 'jack_o_lantern', 15);
  const stem = (plant: 'pumpkin' | 'melon') => {
    const common = { displayName: `${title(plant)} Stem`, solid: false, hardness: 0, survive: 'crop' as const, creative: false, item: B(`${plant}_seeds`), drops: B(`${plant}_seeds`), collisionBox: null, textures: { all: 'stem' } };
    const ages: number[] = [];
    for (let age = 0; age < 8; age++) {
      const high = 2 + age * 2;
      const i = boxed({ ...common, name: B(`${plant}_stem${age ? `_${age}` : ''}`), selectionBox: cell([7, 0, 7, 9, high, 9]) }, []);
      // vanilla StemBlock colours: from green to yellow as it ripens. The picture comes up out of the ground.
      tables.planes[i] = [{ tile: 'stem', x: 8, z: 8, half: 7.2 * Math.SQRT2, y0: -1, y1: high - 1, u0: 0, u1: 16, v0: 16 - high, v1: 16, tint: ((age * 32) << 16) | ((255 - age * 8) << 8) | (age * 4) }];
      tables.stems[i] = { plant, age };
      ages.push(i);
    }
    const attached = {} as Record<Horizontal, number>;
    for (const to of FACINGS) {
      const box = turnBox([6, 0, 6, 10, 10, 16], to), arm: ModelBox = { box: to === 'south' || to === 'north' ? [8, 0, 0, 8, 16, 16] : [0, 0, 8, 16, 16, 8], tiles: to === 'south' ? ['stem_attached_e', 'stem_attached_w', null, null, null, null] : to === 'north' ? ['stem_attached_w', 'stem_attached_e', null, null, null, null] : to === 'east' ? [null, null, null, null, 'stem_attached_w', 'stem_attached_e'] : [null, null, null, null, 'stem_attached_e', 'stem_attached_w'] };
      const i = attached[to] = boxed({ ...common, name: B(`attached_${plant}_stem_${to}`), selectionBox: cell(box) }, [arm]);
      tables.planes[i] = [{ tile: 'stem', x: 8, z: 8, half: 7.2 * Math.SQRT2, y0: -1, y1: 7, u0: 0, u1: 16, v0: 8, v1: 16, tint: 0xe0c71c }];
      tables.stems[i] = { plant, age: 7, to };
    }
    return { ages, attached };
  };
  const PUMPKIN_STEMS = stem('pumpkin'), MELON_STEMS = stem('melon');

  // --- Skulls between the quarters (vanilla SkullBlock.ROTATION) ------------------------------
  /** The skull on the ground by its sixteenth of a turn. */
  const SKULL_TURNS = Array.from({ length: 16 }, (_, turn) => {
    if (FACING_AT[turn]) return skulls[FACING_AT[turn]];
    const box: Box6 = [4, 0, 4, 12, 8, 12], front = 'wither_skeleton_skull_front', side = 'wither_skeleton_skull_side', top = 'wither_skeleton_skull_top';
    return turned({ name: B(`wither_skeleton_skull_floor_${turn}`), displayName: 'Wither Skeleton Skull', hardness: 1, creative: false, item: B('wither_skeleton_skull'), drops: B('wither_skeleton_skull'), textures: { all: side }, selectionBox: cell(box), collisionBox: cell(box) },
      turn, [{ box, tiles: [side, side, top, top, front, side] }]);
  });

  // --- Banners (vanilla BannerBlock, WallBannerBlock): the pole; the cloth waves and is drawn by itself --
  const banners = new Map<string, number>();
  for (const colour of BANNER_COLOURS) {
    const name = `${colour}_banner`, common = { displayName: `${title(colour)} Banner`, hardness: 1, tool: 'axe' as const, solid: false, collisionBox: null, item: B(name), drops: B(name), textures: { all: 'oak_planks' } };
    for (let turn = 0; turn < 16; turn++) {
      const i = turned({ ...common, name: B(turn ? `${name}_${turn}` : name), creative: turn === 0, survive: 'sign', selectionBox: cell([4, 0, 4, 12, 16, 12]) }, turn, [
        { box: [22 / 3, 0, 22 / 3, 26 / 3, 28, 26 / 3], tiles: six('banner_pole'), uv: [0, 0, 0, 2, 16, 2] }, { box: [4 / 3, 28, 22 / 3, 44 / 3, 88 / 3, 26 / 3], tiles: six('banner_pole_bar'), uv: [0, 0, 0, 16, 2, 2] },
      ]);
      tables.banners[i] = { colour, on: 'floor', turn };
      banners.set(`${colour}|floor|${turn}`, i);
    }
    for (const facing of FACINGS) {
      const i = turned({ ...common, name: B(`${colour}_wall_banner_${facing}`), creative: false, facing, survive: 'sign', selectionBox: cell(turnBox([0, 0, 0, 16, 12.5, 2], facing)) }, TURN_OF[facing], [{ box: [4 / 3, 12, 1 / 3, 44 / 3, 40 / 3, 5 / 3], tiles: six('banner_pole_bar'), uv: [0, 0, 0, 16, 2, 2] }]);
      tables.banners[i] = { colour, on: 'wall', turn: TURN_OF[facing] };
      banners.set(`${colour}|wall|${TURN_OF[facing]}`, i);
    }
  }
  const bannerBlock = (s: BannerState): number => banners.get(`${s.colour}|${s.on}|${s.turn}`)!;

  // --- Dried ghasts (vanilla DriedGhastBlock): the more water they have had, the livelier they look --
  const ghasts = new Map<string, number>();
  for (const wet of [false, true]) for (let hydration = 0; hydration < 4; hydration++) {
    const ids: Record<string, number> = {}, t = `dried_ghast_${hydration}`;
    for (const facing of FACINGS) {
      const first = !wet && !hydration && facing === 'south', arm = `${t}_tentacles`;
      const i = ids[facing] = turned({
        name: B(first ? 'dried_ghast' : `dried_ghast_${hydration}_${facing}${wet ? '_wet' : ''}`), displayName: 'Dried Ghast', hardness: 0, facing, creative: first, item: B('dried_ghast'), drops: B('dried_ghast'), textures: { all: `${t}_side` },
        ...(wet ? { fluid: { kind: 'water' as const, level: 0 }, renderType: 'wet_boxes' as const, lightOpacity: 1 } : {}), selectionBox: cell([3, 0, 3, 13, 10, 13]), collisionBox: cell([3, 0, 3, 13, 10, 13]),
      }, TURN_OF[facing], [
        { box: [3, 0, 3, 13, 10, 13], tiles: [`${t}_side`, `${t}_side`, `${t}_top`, `${t}_side`, `${t}_front`, `${t}_side`] },
        // Its tentacles lie round it, a pixel high.
        ...([[1, 0, 4, 3, 1, 6], [0, 0, 10, 3, 1, 12], [13, 0, 4, 16, 1, 6], [13, 0, 10, 15, 1, 12], [4, 0, 1, 6, 1, 3], [10, 0, 0, 12, 1, 3], [7, 0, 13, 9, 1, 15]] as Box6[]).map((box) => ({ box, tiles: six(arm) })),
      ]);
      tables.ghasts[i] = { facing, hydration, wet };
      ghasts.set(`${facing}|${hydration}|${wet}`, i);
    }
    turning(ids);
  }
  const ghastBlock = (s: GhastState): number => ghasts.get(`${s.facing}|${s.hydration}|${s.wet}`)!;

  // --- Bubble columns (vanilla BubbleColumnBlock): water that carries up from soul sand, or drags down to magma --
  const column = (name: string) => id({
    name: B(name), displayName: 'Bubble Column', renderType: 'liquid', solid: false, opaque: false, hardness: 100, drops: null, item: null, creative: false, replaceable: true, selectable: false,
    fluid: { kind: 'water', level: 0 }, lightOpacity: 1, tint: 'water', textures: { all: 'water' }, survive: 'bubbles',
  });
  const BUBBLES_UP = column('bubble_column_up'), BUBBLES_DOWN = column('bubble_column_down');

  const [MOSSY_STONE_BRICKS, CRACKED_STONE_BRICKS] = (['mossy', 'cracked'] as const).map((k) => id({ name: B(`${k}_stone_bricks`), displayName: `${title(k)} Stone Bricks`, hardness: 1.5, resistance: 6, ...pick }));
  registerShapes(reg, OLD_STONES, [], [['light_weighted', 'gold_block'], ['heavy_weighted', 'iron_block']]);

  return { LANTERN, SOUL_LANTERN, IRON_CHAIN, campfireBlock, LODESTONE, RAW_GOLD_BLOCK, JUKEBOX, PUMPKIN, CARVED_PUMPKINS, JACK_O_LANTERNS, PUMPKIN_STEMS, MELON_STEMS, SKULL_TURNS, bannerBlock, ghastBlock, BUBBLES_UP, BUBBLES_DOWN, MOSSY_STONE_BRICKS, CRACKED_STONE_BRICKS };
}
