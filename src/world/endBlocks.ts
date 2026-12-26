import type { BlockInit, Box6, Horizontal, ModelBox } from './blocks';
import { registerShapes, turnBox, type Family, type Registrar } from './netherBlocks';
import type { Way } from './redstoneBlocks';
import type { StState } from './structureBlocks';

/**
 * The blocks of Stage 11: what the End is made of and what grows there, the
 * sheet of its portals, purpur, rods, the dragon's egg and head, and the
 * shulker boxes. Called once by blocks.ts after everything older, so that
 * the ids of older blocks stay as they were.
 */

const FACINGS = ['south', 'north', 'east', 'west'] as const;
export const WAYS = ['up', 'down', 'north', 'south', 'east', 'west'] as const;
/** The colours of shulker boxes; '' is one that was never dyed. */
export const BOX_COLOURS = ['', 'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'] as const;
export type BoxColour = (typeof BOX_COLOURS)[number];
export const boxName = (colour: string): string => (colour ? `${colour}_shulker_box` : 'shulker_box');

const cell = (b: Box6): Box6 => b.map((v) => v / 16) as Box6;
const six = (t: string): string[] => [t, t, t, t, t, t];
const title = (s: string): string => s.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** A box made for something that points up, turned to point another way. In pixels. */
export function pointBox([x0, y0, z0, x1, y1, z1]: Box6, way: Way): Box6 {
  switch (way) {
    case 'up': return [x0, y0, z0, x1, y1, z1];
    case 'down': return [x0, 16 - y1, z0, x1, 16 - y0, z1];
    case 'south': return [x0, z0, y0, x1, z1, y1];
    case 'north': return [x0, z0, 16 - y1, x1, z1, 16 - y0];
    case 'east': return [y0, x0, z0, y1, x1, z1];
    default: return [16 - y1, x0, z0, 16 - y0, x1, z1];
  }
}
/** The bits that turn the grain of the sides so that it runs from the bottom to the top of a block that points this way. */
const GRAIN: Record<Way, number> = { up: 0, down: 0, south: 3, north: 3, east: 60, west: 60 };
const FACE_OF: Record<Way, 'top' | 'bottom' | Horizontal> = { up: 'top', down: 'bottom', north: 'north', south: 'south', east: 'east', west: 'west' };
const BACK: Record<Way, Way> = { up: 'down', down: 'up', north: 'south', south: 'north', east: 'west', west: 'east' };

const FAMILIES: Family[] = [
  { base: 'end_stone_brick', display: 'End Stone Brick', hardness: 3, tool: 'pickaxe', side: 'end_stone_bricks', wall: true },
  { base: 'purpur', display: 'Purpur', hardness: 1.5, slabHardness: 2, tool: 'pickaxe', side: 'purpur_block' },
];

export function registerEnd(reg: Registrar & { turning(ids: Record<string, number>): Record<string, number>; turns: (number | undefined)[]; put(s: StState, id: number): number }) {
  const { register, boxed, turning, turns, put, logAxes } = reg;
  const B = (n: string) => `blockbound:${n}`;
  const id = (init: BlockInit) => register(init).id;
  const pick = { tool: 'pickaxe' as const, requiresTool: true };
  const turned = (init: BlockInit, turn: number, boxes: ModelBox[]): number => { const i = boxed(init, boxes); if (turn) turns[i] = turn * Math.PI / 8; return i; };
  const TURN: Record<Horizontal, number> = { south: 0, west: 4, north: 8, east: 12 };

  // --- What leads in and out (vanilla EndPortalBlock, EndGatewayBlock): stars, drawn by the shader -----------------
  const stars = { renderType: 'stars' as const, solid: false, opaque: false, ao: false, collisionBox: null, hardness: -1, drops: null, item: null, creative: false, lightEmission: 15 };
  const END_PORTAL = id({ ...stars, name: B('end_portal'), displayName: 'End Portal', selectable: false, selectionBox: cell([0, 6, 0, 16, 12, 16]), textures: { all: 'end_portal' } });
  const END_GATEWAY = id({ ...stars, name: B('end_gateway'), displayName: 'End Gateway', selectable: false, textures: { all: 'end_portal' } });

  // --- Stone ------------------------------------------------------------------------------------------------------
  const END_STONE_BRICKS = id({ ...pick, name: B('end_stone_bricks'), displayName: 'End Stone Bricks', hardness: 3, resistance: 9 });
  const PURPUR_BLOCK = id({ ...pick, name: B('purpur_block'), displayName: 'Purpur Block', hardness: 1.5, resistance: 6 });
  const side = 'purpur_pillar', end = 'purpur_pillar_top', pillar = { ...pick, displayName: 'Purpur Pillar', hardness: 1.5, resistance: 6, item: B('purpur_pillar'), drops: B('purpur_pillar') };
  const PURPUR_PILLAR: [number, number, number] = [
    id({ ...pillar, name: B('purpur_pillar'), textures: { side, top: end, bottom: end } }),
    id({ ...pillar, name: B('purpur_pillar_x'), creative: false, textures: { east: end, west: end, top: side, bottom: side, north: side, south: side }, rotatedFaces: 4 | 8 | 16 | 32 }),
    id({ ...pillar, name: B('purpur_pillar_z'), creative: false, textures: { north: end, south: end, top: side, bottom: side, east: side, west: side }, rotatedFaces: 1 | 2 }),
  ];
  for (const i of PURPUR_PILLAR) logAxes.set(i, PURPUR_PILLAR);
  registerShapes(reg, FAMILIES, [], []);

  // --- What grows (vanilla ChorusPlantBlock, ChorusFlowerBlock) ----------------------------------------------------
  /** Its arms reach whatever it holds on to (shapes.ts). */
  const CHORUS_PLANT = id({
    name: B('chorus_plant'), displayName: 'Chorus Plant', renderType: 'chorus', solid: true, opaque: false, ao: false, hardness: 0.4, tool: 'axe', survive: 'chorus', drops: null, creative: true,
    selectionBox: cell([3, 3, 3, 13, 13, 13]), collisionBox: cell([3, 3, 3, 13, 13, 13]), textures: { all: 'chorus_plant' },
  });
  /** By age; at 5 it is dead and grows no more. */
  const CHORUS_FLOWERS = [0, 1, 2, 3, 4, 5].map((age) => {
    const t = age === 5 ? 'chorus_flower_dead' : 'chorus_flower';
    return put({ kind: 'chorus_flower', age }, boxed({
      name: B(age ? `chorus_flower_${age}` : 'chorus_flower'), displayName: 'Chorus Flower', hardness: 0.4, tool: 'axe', survive: 'chorus_flower', creative: !age, item: B('chorus_flower'), drops: B('chorus_flower'), textures: { all: t },
      selectionBox: [0, 0, 0, 1, 1, 1], collisionBox: [0, 0, 0, 1, 1, 1],
    }, [
      { box: [2, 14, 2, 14, 16, 14], tiles: [t, t, t, null, t, t] }, { box: [0, 2, 2, 2, 14, 14], tiles: [null, t, t, t, t, t] }, { box: [14, 2, 2, 16, 14, 14], tiles: [t, null, t, t, t, t] },
      { box: [2, 2, 0, 14, 14, 2], tiles: [t, t, t, t, null, t] }, { box: [2, 2, 14, 14, 14, 16], tiles: [t, t, t, t, t, null] }, { box: [2, 0, 2, 14, 14, 14], tiles: ['chorus_plant', 'chorus_plant', null, 'chorus_plant', 'chorus_plant', 'chorus_plant'] },
    ]));
  });

  // --- Rods, the egg and the head ----------------------------------------------------------------------------------
  {
    const ids: Record<string, number> = {}, rod: Box6 = [7, 1, 7, 9, 16, 9], foot: Box6 = [6, 0, 6, 10, 1, 10];
    for (const facing of WAYS) {
      const grab = cell(pointBox([6, 0, 6, 10, 16, 10], facing));
      ids[facing] = put({ kind: 'end_rod', facing }, boxed({
        name: B(facing === 'up' ? 'end_rod' : `end_rod_${facing}`), displayName: 'End Rod', hardness: 0, lightEmission: 14, creative: facing === 'up', item: B('end_rod'), drops: B('end_rod'), textures: { all: 'end_rod' }, selectionBox: grab, collisionBox: grab,
      }, [{ box: pointBox(rod, facing), tiles: six('end_rod') }, { box: pointBox(foot, facing), tiles: six('end_rod_base') }]));
    }
    turning(ids);
  }
  const DRAGON_EGG = boxed({ name: B('dragon_egg'), displayName: 'Dragon Egg', hardness: 3, resistance: 9, lightEmission: 1, textures: { all: 'dragon_egg' }, selectionBox: cell([1, 0, 1, 15, 16, 15]), collisionBox: cell([1, 0, 1, 15, 16, 15]) },
    ([[6, 15, 6, 10, 16, 10], [5, 13, 5, 11, 15, 11], [3, 11, 3, 13, 13, 13], [2, 8, 2, 14, 11, 14], [1, 3, 1, 15, 8, 15], [2, 1, 2, 14, 3, 14], [3, 0, 3, 13, 1, 13]] as Box6[]).map((box) => ({ box, tiles: six('dragon_egg') })));
  {
    /** The head looks south: skull, snout, jaw a little open, horns, nostrils. `dy` and `dz` are where it hangs on a wall. */
    const head = (dy: number, dz: number): ModelBox[] => {
      const s = 'dragon_head_side', at = (b: Box6, tiles: (string | null)[], uv?: Box6): ModelBox => ({ box: [b[0], b[1] + dy, b[2] + dz, b[3], b[4] + dy, b[5] + dz], tiles, uv: uv ?? b });
      const snout: Box6 = [3.5, 0, 0, 12.5, 4, 12], horn = 'dragon_horn';
      return [
        at([2, 0, 2, 14, 12, 14], [s, s, 'dragon_head_top', s, 'dragon_head_front', s], [2, 0, 2, 14, 12, 14]),
        at([3.5, 3, 14, 12.5, 6.75, 26], ['dragon_snout_side', 'dragon_snout_side', 'dragon_snout_top', 'dragon_snout_side', 'dragon_snout_front', null], snout),
        at([3.5, 0, 14, 12.5, 2, 25], ['dragon_jaw', 'dragon_jaw', 'dragon_mouth', 'dragon_jaw', 'dragon_jaw', null], [3.5, 0, 0, 12.5, 2, 11]),
        at([4, 12, 5, 5.5, 15, 9.5], six(horn)), at([10.5, 12, 5, 12, 15, 9.5], six(horn)),
        at([4.5, 6.75, 23, 6, 8, 25], six(horn), [4, 12, 5, 5.5, 13, 7]), at([10, 6.75, 23, 11.5, 8, 25], six(horn), [4, 12, 5, 5.5, 13, 7]),
      ];
    };
    const t = 'dragon_head', common = { displayName: 'Dragon Head', hardness: 1, item: B(t), drops: B(t), textures: { all: 'dragon_head_side', south: 'dragon_head_front', top: 'dragon_head_top' } };
    for (let turn = 0; turn < 16; turn++) { const box: Box6 = [2, 0, 2, 14, 12, 14]; put({ kind: 'skull', skull: 'dragon', on: 'floor', turn }, turned({ ...common, name: B(turn ? `${t}_floor_${turn}` : t), creative: !turn, selectionBox: cell(box), collisionBox: cell(box) }, turn, head(0, 0))); }
    for (const facing of FACINGS) { const b = cell(turnBox([2, 2, 0, 14, 14, 12], facing)); put({ kind: 'skull', skull: 'dragon', on: 'wall', turn: TURN[facing] }, turned({ ...common, name: B(`${t}_wall_${facing}`), facing, creative: false, selectionBox: b, collisionBox: b }, TURN[facing], head(2, -2))); }
  }

  // --- Shulker boxes (vanilla ShulkerBoxBlock): their lid is where they point ------------------------------------------
  for (const colour of BOX_COLOURS) {
    const ids: Record<string, number> = {}, base = boxName(colour);
    for (const facing of WAYS) {
      ids[facing] = put({ kind: 'shulker_box', colour, facing }, id({
        name: B(facing === 'up' ? base : `${base}_${facing}`), displayName: title(base), renderType: 'cutout', ao: true, hardness: 2, tool: 'pickaxe', menu: 'shulker', creative: facing === 'up', item: B(base), drops: null,
        textures: { all: `${base}_side`, [FACE_OF[facing]]: `${base}_top`, [FACE_OF[BACK[facing]]]: `${base}_bottom` }, rotatedFaces: GRAIN[facing],
      }));
    }
    turning(ids);
  }

  // --- Dyed glass, as in the windows of the cities ---------------------------------------------------------------------
  for (const colour of BOX_COLOURS) if (colour) id({
    name: B(`${colour}_stained_glass`), displayName: title(`${colour}_stained_glass`), renderType: 'translucent', hardness: 0.3, drops: null, cullsSelf: true, ao: false, lightOpacity: 0,
  });

  return { END_PORTAL, END_GATEWAY, END_STONE_BRICKS, PURPUR_BLOCK, PURPUR_PILLAR, CHORUS_PLANT, CHORUS_FLOWERS, DRAGON_EGG };
}

/** The tiles these blocks (and what is made of them) are painted with. */
export const END_TILES: readonly string[] = [
  'end_portal', 'end_stone_bricks', 'purpur_block', 'purpur_pillar', 'purpur_pillar_top', 'chorus_plant', 'chorus_flower', 'chorus_flower_dead', 'end_rod', 'end_rod_base', 'dragon_egg',
  'dragon_head_side', 'dragon_head_top', 'dragon_head_front', 'dragon_snout_side', 'dragon_snout_top', 'dragon_snout_front', 'dragon_jaw', 'dragon_mouth', 'dragon_horn', 'dragon_head_item',
  ...BOX_COLOURS.filter(Boolean).map((c) => `${c}_stained_glass`),
  ...BOX_COLOURS.flatMap((c) => ['side', 'top', 'bottom'].map((f) => `${boxName(c)}_${f}`)),
];
