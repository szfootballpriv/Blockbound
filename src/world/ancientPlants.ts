import type { BlockInit } from './blocks';
import { crossed, makers, type CaveRegistrar } from './caveBlocks';
import { quadsOf, type Part, type Quad } from './models';

/**
 * What a sniffer digs up and what comes of it (vanilla TorchflowerCropBlock,
 * PitcherCropBlock, DoublePlantBlock for the pitcher plant, SnifferEggBlock),
 * and beetroots, which the farms of this game went without for long.
 */
export type AncientState =
  | { kind: 'pitcher'; age: number; upper: boolean }
  | { kind: 'sniffer_egg'; hatch: number };

/** From this age a pitcher crop is two blocks high (vanilla DOUBLE_PLANT_AGE_INTERSECTION). */
export const PITCHER_TALL = 3;
export const PITCHER_RIPE = 4;

export const ANCIENT_TILES: readonly string[] = [
  'beetroots_stage0', 'beetroots_stage1', 'beetroots_stage2', 'beetroots_stage3', 'beetroot', 'beetroot_seeds', 'beetroot_soup',
  'torchflower_crop_0', 'torchflower_crop_1', 'torchflower_seeds', 'pitcher_pod', 'pitcher_bulb_side', 'pitcher_bulb_top',
  'pitcher_crop_1', 'pitcher_crop_2', 'pitcher_crop_3', 'pitcher_crop_3_upper', 'pitcher_crop_4', 'pitcher_crop_4_upper', 'pitcher_plant_bottom', 'pitcher_plant_top',
  ...[0, 1, 2].flatMap((h) => [`sniffer_egg_side_${h}`, `sniffer_egg_top_${h}`]), 'sniffer_egg',
];

export function registerAncient(reg: CaveRegistrar & { soil: readonly string[] }) {
  const { id, model } = makers(reg), { put } = reg, B = (n: string) => `blockbound:${n}`;
  const px = (b: readonly number[]) => b.map((v) => v / 16) as [number, number, number, number, number, number];
  const crop = (name: string, displayName: string, seed: string, high: number, wide = 0): number => id({
    name: B(name), displayName, renderType: 'crop', solid: false, opaque: false, hardness: 0, survive: 'crop', drops: null, item: B(seed), creative: false,
    textures: { all: name.replace(/_(?=\d$)/, name.startsWith('beet') ? '_stage' : '_') }, selectionBox: px([wide, 0, wide, 16 - wide, high, 16 - wide]), collisionBox: null,
  });
  const BEETROOTS = [2, 4, 6, 8].map((h, age) => crop(`beetroots_${age}`, 'Beetroots', 'beetroot_seeds', h));
  const TORCHFLOWER_CROP = [6, 10].map((h, age) => crop(`torchflower_crop_${age}`, 'Torchflower Crop', 'torchflower_seeds', h, 5));

  // The bulb sits in the soil and swells; what grows out of it is two crossed sheets, from the fourth age in both cells.
  const bulb = (w: number, h: number): Quad[] => {
    const a = 8 - w / 2, b = 8 + w / 2, side = { t: 'pitcher_bulb_side', uv: [a, 16 - h, b, 16] as [number, number, number, number] }, parts: Part[] = [{ a: [a, 0, a], b: [b, h, b], f: { e: side, w: side, s: side, n: side, u: { t: 'pitcher_bulb_top', uv: [a, a, b, b] } } }];
    return quadsOf(parts, [0, 0]);
  };
  const PITCHER: number[] = [], PITCHER_UPPER: number[] = [];
  const base = { displayName: 'Pitcher Crop', item: B('pitcher_pod'), creative: false, hardness: 0, drops: null };
  const farmland = Array.from({ length: 8 }, (_, m) => B(m ? `farmland_${m}` : 'farmland'));
  for (let age = 0; age <= PITCHER_RIPE; age++) {
    const tall = age >= PITCHER_TALL, w = age ? 10 : 6, h = age ? 5 : 3;
    PITCHER[age] = put({ kind: 'pitcher', age, upper: false }, model({
      ...base, name: B(`pitcher_crop_${age}`), solid: true, textures: { all: age ? `pitcher_crop_${age}` : 'pitcher_bulb_side' }, selectionBox: tall ? [0, 0, 0, 1, 1, 1] : px([3, 0, 3, 13, [3, 9, 13][age], 13]),
      collisionBox: px([8 - w / 2, 0, 8 - w / 2, 8 + w / 2, h, 8 + w / 2]), ...(tall ? { survive: 'double_lower' as const, partner: B(`pitcher_crop_${age}_upper`), supportedBy: farmland } : { survive: 'crop' as const }),
    }, [...bulb(w, h), ...(age ? crossed(`pitcher_crop_${age}`) : [])]));
    if (tall) PITCHER_UPPER[age] = put({ kind: 'pitcher', age, upper: true }, model({
      ...base, name: B(`pitcher_crop_${age}_upper`), textures: { all: `pitcher_crop_${age}_upper` }, survive: 'double_upper', partner: B(`pitcher_crop_${age}`), selectionBox: px([3, 0, 3, 13, age === 4 ? 13 : 8, 13]),
    }, crossed(`pitcher_crop_${age}_upper`)));
  }
  const flower: BlockInit = { name: '', displayName: 'Pitcher Plant', renderType: 'cross', solid: false, opaque: false, hardness: 0, igniteOdds: 60, burnOdds: 100, selectionBox: [0, 0, 0, 1, 1, 1], item: B('pitcher_plant') };
  const PITCHER_PLANT = id({ ...flower, name: B('pitcher_plant'), displayName: 'Pitcher Plant', textures: { all: 'pitcher_plant_bottom', top: 'pitcher_plant_top' }, survive: 'double_lower', partner: B('pitcher_plant_upper'), supportedBy: [...reg.soil, ...farmland], drops: B('pitcher_plant') });
  const PITCHER_PLANT_UPPER = id({ ...flower, name: B('pitcher_plant_upper'), displayName: 'Pitcher Plant', textures: { all: 'pitcher_plant_top' }, survive: 'double_upper', partner: B('pitcher_plant'), creative: false, drops: null });

  const SNIFFER_EGG = [0, 1, 2].map((hatch) => {
    const side = `sniffer_egg_side_${hatch}`, top = `sniffer_egg_top_${hatch}`, at = (x0: number, x1: number) => ({ t: side, uv: [x0, 0, x1, 16] as [number, number, number, number] });
    return put({ kind: 'sniffer_egg', hatch }, model({
      name: B(hatch ? `sniffer_egg_${hatch}` : 'sniffer_egg'), displayName: 'Sniffer Egg', hardness: 0.5, solid: true, creative: !hatch, item: B('sniffer_egg'), drops: B('sniffer_egg'), textures: { all: side, top }, selectionBox: px([1, 0, 2, 15, 16, 14]), collisionBox: px([1, 0, 2, 15, 16, 14]),
    }, quadsOf([{ a: [1, 0, 2], b: [15, 16, 14], f: { e: at(2, 14), w: at(2, 14), s: at(1, 15), n: at(1, 15), u: { t: top, uv: [1, 2, 15, 14] }, d: { t: top, uv: [1, 2, 15, 14] } } }], [0, 0])));
  });
  return { BEETROOTS, TORCHFLOWER_CROP, PITCHER, PITCHER_UPPER, PITCHER_PLANT, PITCHER_PLANT_UPPER, SNIFFER_EGG };
}
