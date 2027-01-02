import * as B from './blocks';
import { BLOCKS, FLUID_KIND, FLUID_LEVEL, FLUID_WATER } from './blocks';
import type { Potent, SpikePart } from './caveBlocks';
import { sturdyAt, type BlockReader } from './rules';

/**
 * How the things of caves hold on, and what shape they take beside each
 * other: spikes of dripstone, sulfur and ice, lichen, berry vines, big
 * dripleaves and springs of sulfur. Pure functions over a block reader, for
 * the server, for guesses on a client, and for the makers of land.
 */

/** Steps by side as the mesher counts them: east, west, up, down, south, north. */
export const STEPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
const WAYS = ['east', 'west', 'up', 'down', 'south', 'north'] as const;
export const sideOf = (way: B.Way): number => WAYS.indexOf(way);
export const wayOfSide = (side: number): B.Way => WAYS[side];
/** That side counted as `sturdyAt` does: 0 down, 1 up, the others round about. */
const seat = (side: number): number => (side === 2 ? 1 : side === 3 ? 0 : 2);
/** Does the block next to this cell on `side` offer a whole face to it? */
export const backs = (w: BlockReader, x: number, y: number, z: number, side: number): boolean => { const [dx, dy, dz] = STEPS[side]; return sturdyAt(w.getBlock(x + dx, y + dy, z + dz), seat(side ^ 1)); };

const named = (re: RegExp): Uint8Array => Uint8Array.from(BLOCKS, (b) => (re.test(b.name.slice(11)) ? 1 : 0));
/** vanilla #supports_vegetation and what each plant adds to it. */
const EARTH = /^(dirt|(?:\w+_)?grass_block|podzol|coarse_dirt|mycelium|rooted_dirt|moss_block|pale_moss_block|mud|muddy_mangrove_roots|farmland(_\d+)?)$/;
export const EARTHY = named(EARTH);
const AZALEA_GROUND = named(new RegExp(`${EARTH.source}|^clay$`)), LEAF_GROUND = AZALEA_GROUND, SMALL_LEAF_GROUND = named(/^(clay|moss_block)$/);
/** What moss takes over (vanilla #moss_replaceable), and what sulfur and dripstone do. */
export const MOSS_TAKES = named(/^(stone|granite|diorite|andesite|tuff|deepslate(_[xz])?|cave_vines(_\w+)?|dirt|coarse_dirt|podzol|(?:\w+_)?grass_block|mycelium|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block)$/);

export const wetSource = (id: number): boolean => FLUID_KIND[id] === FLUID_WATER && FLUID_LEVEL[id] === 0;
/** This block standing in water, or out of it: itself when it is one that cannot. */
export const soaked = (id: number, wet: boolean): number => (wet ? B.WET_OF.get(id) : B.DRY_OF.get(id)) ?? id;
const spike = (id: number) => B.stOf(id, 'spike');
export const vineOfCaves = (id: number) => B.stOf(id, 'cave_vines');

/** Does what grows in caves hold here? For the kinds of `survive` that are theirs. */
export function holds(w: BlockReader, x: number, y: number, z: number, id: number): boolean {
  const s = B.ST_STATE[id];
  if (id === B.AZALEA || id === B.FLOWERING_AZALEA) return AZALEA_GROUND[w.getBlock(x, y - 1, z)] === 1;
  if (id === B.CACTUS_FLOWER) { const below = w.getBlock(x, y - 1, z); return below === B.CACTUS || B.FARMLAND_MOISTURE[below] >= 0 || sturdyAt(below, 1); }
  switch (s?.kind) {
    case 'crystal': return backs(w, x, y, z, sideOf(s.facing) ^ 1);
    case 'spike': {
      const up = s.way === 'up', on = w.getBlock(x, y + (up ? -1 : 1), z), o = spike(on);
      return o ? o.of === s.of && o.way === s.way : backs(w, x, y, z, up ? 3 : 2);
    }
    case 'growth': return facesLeft(w, x, y, z, s.faces) !== 0;
    case 'cave_vines': { const over = w.getBlock(x, y + 1, z); return !!vineOfCaves(over) || sturdyAt(over, 0); }
    case 'dripleaf': { const below = w.getBlock(x, y - 1, z); return !!B.stOf(below, 'dripleaf_stem') || !!B.stOf(below, 'dripleaf') || LEAF_GROUND[below] === 1; }
    case 'dripleaf_stem': {
      const below = w.getBlock(x, y - 1, z), over = B.ST_STATE[w.getBlock(x, y + 1, z)]?.kind;
      return (!!B.stOf(below, 'dripleaf_stem') || LEAF_GROUND[below] === 1) && (over === 'dripleaf' || over === 'dripleaf_stem');
    }
    case 'small_dripleaf': {
      const below = w.getBlock(x, y - 1, z), other = (id2: number, upper: boolean) => { const o = B.stOf(id2, 'small_dripleaf'); return !!o && o.upper === upper && o.facing === s.facing; };
      if (s.upper) return other(below, false);
      return smallLeafStands(w, x, y, z, s.wet) && other(w.getBlock(x, y + 1, z), true);
    }
    case 'propagule': return s.hanging ? B.LEAF_NAMES[B.ANY_LEAF_KIND[w.getBlock(x, y + 1, z)] - 1] === 'mangrove' : AZALEA_GROUND[w.getBlock(x, y - 1, z)] === 1;
    case 'petals': return s.of === 'leaf_litter' ? sturdyAt(w.getBlock(x, y - 1, z), 1) : EARTHY[w.getBlock(x, y - 1, z)] === 1;
    case 'kelp': { const below = w.getBlock(x, y - 1, z); return !!B.stOf(below, 'kelp') || (below !== B.MAGMA_BLOCK && sturdyAt(below, 1)); }
    case 'pickle': case 'coral': return sturdyAt(w.getBlock(x, y - 1, z), 1);
    case 'wall_coral': case 'shelf_mushroom': return backs(w, x, y, z, sideOf(s.facing) ^ 1);
    case 'pale_carpet': { const below = w.getBlock(x, y - 1, z); return s.base ? below !== B.AIR : !!B.stOf(below, 'pale_carpet')?.base; }
    case 'hanging_moss': { const over = w.getBlock(x, y + 1, z); return !!B.stOf(over, 'hanging_moss') || sturdyAt(over, 0) || B.ANY_LEAF_KIND[over] > 0; }
  }
  return true;
}
/** On clay and moss anywhere; on other earth only under water (vanilla SmallDripleafBlock). */
export function smallLeafStands(w: BlockReader, x: number, y: number, z: number, wet: boolean): boolean {
  const below = w.getBlock(x, y - 1, z);
  return SMALL_LEAF_GROUND[below] === 1 || (wet && EARTHY[below] === 1);
}
/** Which of these sides still have something behind them. */
export function facesLeft(w: BlockReader, x: number, y: number, z: number, faces: number): number {
  let left = 0;
  for (let f = 0; f < 6; f++) if (faces >> f & 1 && backs(w, x, y, z, f)) left |= 1 << f;
  return left;
}

/** How thick a spike is here (vanilla SpeleothemBlock.calculateThickness). `merge`: two tips that meet grow together. */
export function spikePart(w: BlockReader, x: number, y: number, z: number, of: string, way: 'up' | 'down', merge: boolean): SpikePart {
  const d = way === 'up' ? 1 : -1, ahead = spike(w.getBlock(x, y + d, z));
  if (ahead?.of === of && ahead.way !== way) return merge || ahead.part === 'tip_merge' ? 'tip_merge' : 'tip';
  if (ahead?.of !== of) return 'tip';
  if (ahead.part === 'tip' || ahead.part === 'tip_merge') return 'frustum';
  const behind = spike(w.getBlock(x, y - d, z));
  return behind?.of === of && behind.way === way ? 'middle' : 'base';
}

/** What a spring of sulfur does here: by the water over it and the heat under it. */
export function potentAt(w: BlockReader, x: number, y: number, z: number): Potent {
  if (!wetSource(w.getBlock(x, y + 1, z))) return 'dry';
  let deep = 1;
  while (deep < 5 && wetSource(w.getBlock(x, y + 1 + deep, z))) deep++;
  const below = w.getBlock(x, y - 1, z);
  if (deep > 4) return 'wet';
  return below === B.LAVA ? 'continuous' : below === B.MAGMA_BLOCK ? 'dormant' : 'wet';
}

/** What a block becomes now that something beside it is another (it does hold). */
export function reshape(w: BlockReader, x: number, y: number, z: number, id: number): number {
  const s = B.ST_STATE[id];
  switch (s?.kind) {
    case 'spike': return B.stBlock({ ...s, part: spikePart(w, x, y, z, s.of, s.way, s.part === 'tip_merge') });
    case 'growth': return B.stBlock({ ...s, faces: facesLeft(w, x, y, z, s.faces) || s.faces });
    case 'cave_vines': {
      const goesOn = !!vineOfCaves(w.getBlock(x, y - 1, z));
      return goesOn === (s.part === 'plant') ? id : B.stBlock({ ...s, part: goesOn ? 'plant' : 'tip' });
    }
    // vanilla BigDripleafBlock.updateShape: with another leaf on top it is only a stem.
    case 'dripleaf': return B.stOf(w.getBlock(x, y + 1, z), 'dripleaf') ? B.stBlock({ kind: 'dripleaf_stem', facing: s.facing, wet: s.wet }) : id;
    // vanilla KelpBlock and KelpPlantBlock: what has more over it has no tip.
    case 'kelp': { const on = !!B.stOf(w.getBlock(x, y + 1, z), 'kelp'); return on === (s.part === 'plant') ? id : B.stBlock({ kind: 'kelp', part: on ? 'plant' : 'tip' }); }
    case 'hanging_moss': return B.stBlock({ ...s, tip: !B.stOf(w.getBlock(x, y - 1, z), 'hanging_moss') });
    case 'pale_carpet': return paleCarpet(w, x, y, z, s.base, false);
    case 'potent': { const now = potentAt(w, x, y, z); return now === s.state || (now === 'dormant' && s.state === 'erupting') ? id : B.POTENT_SULFUR[now]; }
  }
  return id;
}
/** Blocks whose looks depend on their neighbours, for the server to ask about. */
export const RESHAPES = Uint8Array.from(BLOCKS, (b) => (/^(spike|growth|cave_vines|dripleaf|potent|kelp|hanging_moss|pale_carpet)$/.test(B.ST_STATE[b.id]?.kind ?? '') ? 1 : 0));

/**
 * Pale moss carpet as it lies here, with what climbs the walls about it
 * (vanilla MossyCarpetBlock.getUpdatedState). `climb`: it goes up every wall
 * it can, or only one `dice` says yes to. An upper part keeps to the sides
 * the carpet under it has. No sides and no carpet: AIR.
 */
export function paleCarpet(w: BlockReader, x: number, y: number, z: number, base: boolean, climb: boolean, dice: () => boolean = () => true): number {
  const here = B.stOf(w.getBlock(x, y, z), 'pale_carpet'), over = base ? B.stOf(w.getBlock(x, y + 1, z), 'pale_carpet') : undefined, under = base ? undefined : B.stOf(w.getBlock(x, y - 1, z), 'pale_carpet');
  const digit = (sides: number, i: number) => Math.floor(sides / 3 ** i) % 3;
  let sides = 0;
  [0, 1, 4, 5].forEach((side, i) => {
    let h = backs(w, x, y, z, side) ? (climb ? (base || dice() ? 1 : 0) : here && here.base === base ? digit(here.sides, i) : 0) : 0;
    if (h && over && !over.base) h = digit(over.sides, i) ? 2 : 1;
    if (h && !base && !digit(under?.sides ?? 0, i)) h = 0;
    sides += h * 3 ** i;
  });
  return base || sides ? B.stBlock({ kind: 'pale_carpet', base, sides }) : B.AIR;
}

type Set3 = (x: number, y: number, z: number, id: number) => void;
/** Grow a big dripleaf `high` cells tall from here up; in water where there is some (vanilla BigDripleafBlock.placeWithRandomHeight). */
export function placeDripleaf(w: BlockReader, set: Set3, x: number, y: number, z: number, high: number, facing: B.Horizontal): void {
  let n = 0;
  while (n < high && (w.getBlock(x, y + n, z) === B.AIR || wetSource(w.getBlock(x, y + n, z)) || B.stOf(w.getBlock(x, y + n, z), 'small_dripleaf'))) n++;
  for (let i = 0; i < n; i++) {
    const wet = wetSource(w.getBlock(x, y + i, z));
    set(x, y + i, z, B.stBlock(i < n - 1 ? { kind: 'dripleaf_stem', facing, wet } : { kind: 'dripleaf', facing, tilt: 'none', wet }));
  }
}
/** A column of a spike `high` cells long, its root here (vanilla SpeleothemUtils.growSpeleothem). `merge`: its tip meets another. */
export function placeSpike(w: BlockReader, set: Set3, x: number, y: number, z: number, of: 'pointed_dripstone' | 'sulfur_spike' | 'icicle', way: 'up' | 'down', high: number, merge: boolean): void {
  const d = way === 'up' ? 1 : -1;
  for (let i = 0; i < high; i++) {
    const left = high - i, part: SpikePart = left === 1 ? (merge ? 'tip_merge' : 'tip') : left === 2 ? 'frustum' : i === 0 ? 'base' : 'middle';
    set(x, y + i * d, z, B.stBlock({ kind: 'spike', of, way, part, wet: wetSource(w.getBlock(x, y + i * d, z)) }));
  }
}

/** Where lichen could go on to from here: cell and side (vanilla MultifaceSpreader: the same cell, the same wall, round the corner). */
export function lichenSpots(w: BlockReader, x: number, y: number, z: number, of: 'glow_lichen' | 'resin_clump'): [x: number, y: number, z: number, side: number][] {
  const s = B.stOf(w.getBlock(x, y, z), 'growth'), out: [number, number, number, number][] = [];
  if (!s) return out;
  const free = (cx: number, cy: number, cz: number, side: number): boolean => {
    const id = w.getBlock(cx, cy, cz), o = B.stOf(id, 'growth');
    return (id === B.AIR || wetSource(id) || (o?.of === of && !(o.faces >> side & 1))) && backs(w, cx, cy, cz, side);
  };
  for (let f = 0; f < 6; f++) {
    if (!(s.faces >> f & 1)) continue;
    for (let to = 0; to < 6; to++) {
      if (to >> 1 === f >> 1) continue;
      const [dx, dy, dz] = STEPS[to], [fx, fy, fz] = STEPS[f];
      if (free(x, y, z, to)) out.push([x, y, z, to]);
      else if (free(x + dx, y + dy, z + dz, f)) out.push([x + dx, y + dy, z + dz, f]);
      else if (free(x + dx + fx, y + dy + fy, z + dz + fz, to ^ 1)) out.push([x + dx + fx, y + dy + fy, z + dz + fz, to ^ 1]);
    }
  }
  return out;
}
/** Add a side to what grows in a cell. */
export function withFace(id: number, side: number, of: 'glow_lichen' | 'resin_clump'): number {
  const s = B.stOf(id, 'growth');
  return B.stBlock({ kind: 'growth', of, faces: (s?.of === of ? s.faces : 0) | 1 << side, wet: wetSource(id) });
}

/** A creaking heart between two pale oak logs of its own axis has life in it: awake by night, dormant by day (vanilla CreakingHeartBlock). */
export function heartState(w: BlockReader, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', night: boolean): 'uprooted' | 'dormant' | 'awake' {
  const [dx, dy, dz] = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1], i = axis === 'y' ? 0 : axis === 'x' ? 1 : 2;
  const pale = (id: number) => /^blockbound:(stripped_)?pale_oak_(log|wood)/.test(BLOCKS[id].name) && B.LOG_AXES.get(id)![i] === id;
  return pale(w.getBlock(x + dx, y + dy, z + dz)) && pale(w.getBlock(x - dx, y - dy, z - dz)) ? (night ? 'awake' : 'dormant') : 'uprooted';
}
