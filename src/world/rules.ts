import * as B from './blocks';
import { BLOCKS, COLLISION, FLUID_KIND, FLUID_LEVEL, IGNITE_ODDS, IS_OPAQUE, IS_SOLID } from './blocks';
import { IS_TALL } from './shapes';
import { holds } from './growths';

/**
 * Block survival rules ("canSurvive" in Java Edition). The server checks
 * these when a neighbour changes and when a block is placed; blocks that can
 * no longer survive are removed (and drop their item in survival).
 *
 * Pure functions over a block reader, so they can also run on a client for
 * placement prediction.
 */
export interface BlockReader {
  getBlock(x: number, y: number, z: number): number;
  /** Combined light (max of sky and block light), 0-15. */
  getLight?(x: number, y: number, z: number): number;
}

const SUPPORT = new Array<Uint8Array | null>(B.BLOCK_COUNT).fill(null);
for (const b of BLOCKS) {
  if (!b.supportedBy) continue;
  const set = new Uint8Array(B.BLOCK_COUNT);
  for (const n of b.supportedBy) {
    const s = B.blockByName(n);
    if (s) set[s.id] = 1;
  }
  if (set[B.GRASS_BLOCK]) for (const g of B.GRASSES) set[g] = 1;
  // vanilla #supports_vegetation: whatever grows on any soil may be set on farmland too.
  if (/^(soil|dead_bush|double_lower)$/.test(b.survive) && set[B.GRASS_BLOCK] && set[B.PODZOL]) for (const f of B.FARMLAND) set[f] = 1;
  SUPPORT[b.id] = set;
}
const PARTNER = new Int32Array(B.BLOCK_COUNT).fill(-1);
/** Two halves of a pitcher crop, one of which is a step ahead of the other while it grows. */
const twins = (a: number, b: number): boolean => { const p = B.stOf(a, 'pitcher'), q = p && B.stOf(b, 'pitcher'); return !!p && !!q && p.upper !== q.upper; };
for (const b of BLOCKS) if (b.partner) PARTNER[b.id] = B.blockIdByName(b.partner);

/** Offsets of the block a vine hangs on, per vine block. */
const VINE_SUPPORT: Record<number, [number, number]> = {
  [B.VINE_NORTH]: [0, -1], [B.VINE_SOUTH]: [0, 1], [B.VINE_EAST]: [1, 0], [B.VINE_WEST]: [-1, 0],
};

export function partnerOf(id: number): number {
  return PARTNER[id];
}

function supportOk(id: number, below: number): boolean {
  const s = SUPPORT[id];
  return !!s && s[below] === 1;
}

/** Full-face solid block a vine/snow layer can rest against. */
/** A vine hangs on what is behind it, or on the same vine above. */
export const vineHolds = (id: number, behind: number, above: number): boolean => above === id || sturdy(behind);
export const vineBehind = (id: number): [number, number] => VINE_SUPPORT[id];
function sturdy(id: number): boolean {
  return IS_OPAQUE[id] === 1 || B.getBlock(id).name.endsWith('_leaves');
}

/** Does the block's top face fully support something (vanilla isFaceSturdy UP)? */
export function sturdyTop(id: number): boolean {
  if (!IS_SOLID[id]) return false;
  const s = B.SHAPE_STATE[id];
  if (s?.kind === 'stairs') return s.half === 'top';
  const o = id * 6;
  return COLLISION[o] <= 0 && COLLISION[o + 2] <= 0 && COLLISION[o + 3] >= 1 && COLLISION[o + 4] >= 1 && COLLISION[o + 5] >= 1;
}

const LEAFY = new Uint8Array(B.BLOCK_COUNT);
for (const b of BLOCKS) if (b.name.endsWith('_leaves')) LEAFY[b.id] = 1;
/** Holds up what needs firm ground all along its edge: dust, repeaters, rails (vanilla canSupportRigidBlock). A hopper's rim will do. */
export const rigidTop = (id: number): boolean => (sturdyTop(id) && !LEAFY[id]) || id === B.SOUL_SAND || B.RS_STATE[id]?.kind === 'hopper';

/** Does the block's underside hold something up (vanilla isFaceSturdy DOWN)? */
export function sturdyBottom(id: number): boolean {
  const s = B.SHAPE_STATE[id];
  return fullCube(id) || ((s?.kind === 'slab' || s?.kind === 'stairs') && s.half === 'bottom');
}

/** Something narrow that still holds up the middle of what is under or over it: a fence, a wall, an upright chain (vanilla SupportType.CENTER). */
const narrow = (id: number): boolean => IS_TALL[id] === 1 || UPRIGHT[id] === 1 || B.SHAPE_STATE[id]?.kind === 'wall';
/** Chains that hang down, panes and bars, and rods that stand. */
const UPRIGHT = Uint8Array.from(BLOCKS, (b) => { const s = B.ST_STATE[b.id]; return b.renderType === 'pane' || (/_chain$/.test(b.name) && B.LOG_AXES.get(b.id)?.[0] === b.id) || ((s?.kind === 'rod' || s?.kind === 'end_rod') && (s.facing === 'up' || s.facing === 'down')) ? 1 : 0; });
/** Can something small stand on it, or hang under it? */
export const holdsAbove = (id: number): boolean => sturdyTop(id) || narrow(id) || (B.SIGN_STATE[id]?.hanging === true && B.SIGN_STATE[id]!.on === 'wall');
export const holdsBelow = (id: number): boolean => sturdyBottom(id) || narrow(id) || B.SIGN_STATE[id]?.hanging === true;
/** Solid enough for a sign or a banner (vanilla BlockState.isSolid): other signs will do. */
export const isFirm = (id: number): boolean => IS_SOLID[id] === 1 || !!B.SIGN_STATE[id] || !!B.BANNER_STATE[id];

/** A full-cube collision shape: every face is sturdy (stone, glass, leaves...). */
export function fullCube(id: number): boolean {
  return sturdyTop(id) && COLLISION[id * 6 + 1] <= 0 && B.SHAPE_STATE[id]?.kind !== 'stairs';
}

/** Is a side of it whole (0 down, 1 up, 2 to 5 round about)? */
export const sturdyAt = (id: number, face: number): boolean => (face === 1 ? sturdyTop(id) : face === 0 ? sturdyBottom(id) : fullCube(id));

/** Offset of the block a wall torch rests against, per side. */
export const ATTACH_STEP: Record<'north' | 'south' | 'east' | 'west', [number, number]> = {
  north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0],
};

/** The other half of a bed: [dx, dz] from this half. */
export function bedPartnerStep(id: number): [number, number] {
  const def = BLOCKS[id];
  const [fx, fz] = B.FACING_STEP[def.facing ?? 'south'];
  return def.bedPart === 'foot' ? [fx, fz] : [-fx, -fz];
}

/** What cocoa grows on (vanilla #jungle_logs). */
const COCOA_WOOD = new Set(BLOCKS.filter((b) => /:(stripped_)?jungle_(log|wood)(_[xz])?$/.test(b.name)).map((b) => b.id));

const SIDES6: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Is any of the six neighbours flammable (vanilla FireBlock.isValidFireLocation)? */
export function hasFlammableNeighbour(w: BlockReader, x: number, y: number, z: number): boolean {
  for (const [dx, dy, dz] of SIDES6) if (IGNITE_ODDS[w.getBlock(x + dx, y + dy, z + dz)] > 0) return true;
  return false;
}

/** The kind of growing vine a block belongs to, or undefined. */
export const vineFamily = (id: number) => (id === B.WEEPING_VINES.tip || id === B.WEEPING_VINES.still || id === B.WEEPING_VINES.plant ? B.WEEPING_VINES
  : id === B.TWISTING_VINES.tip || id === B.TWISTING_VINES.still || id === B.TWISTING_VINES.plant ? B.TWISTING_VINES : undefined);
/** What burns blue (vanilla #soul_fire_base_blocks). */
export const SOUL_GROUND = new Uint8Array(B.BLOCK_COUNT);
SOUL_GROUND[B.SOUL_SAND] = SOUL_GROUND[B.SOUL_SOIL] = 1;

export function canSurvive(w: BlockReader, x: number, y: number, z: number, id: number): boolean {
  const def = BLOCKS[id];
  switch (def.survive) {
    case 'none':
      return true;
    case 'torch': {
      // Vanilla: a standing torch needs a sturdy centre below; a wall torch a sturdy face behind it.
      if (!def.attach) return sturdyTop(w.getBlock(x, y - 1, z)) || IS_TALL[w.getBlock(x, y - 1, z)] === 1;
      const [dx, dz] = ATTACH_STEP[def.attach];
      return fullCube(w.getBlock(x + dx, y, z + dz));
    }
    case 'bed': {
      const [dx, dz] = bedPartnerStep(id);
      return w.getBlock(x + dx, y, z + dz) === PARTNER[id];
    }
    case 'fire':
      return sturdyTop(w.getBlock(x, y - 1, z)) || hasFlammableNeighbour(w, x, y, z);
    case 'soil':
    case 'dead_bush':
      return supportOk(id, w.getBlock(x, y - 1, z));
    case 'double_lower':
      return supportOk(id, w.getBlock(x, y - 1, z)) && (w.getBlock(x, y + 1, z) === PARTNER[id] || twins(id, w.getBlock(x, y + 1, z)));
    case 'double_upper':
      return w.getBlock(x, y - 1, z) === PARTNER[id] || twins(id, w.getBlock(x, y - 1, z));
    case 'vine': {
      const [dx, dz] = VINE_SUPPORT[id];
      return vineHolds(id, w.getBlock(x + dx, y, z + dz), w.getBlock(x, y + 1, z));
    }
    case 'farmland': {
      // vanilla FarmBlock.canSurvive: nothing solid on top.
      const above = w.getBlock(x, y + 1, z);
      return !B.IS_SOLID[above] || B.CROP_KIND[above] > 0; // (the bulb of a pitcher crop is hard, but small)
    }
    case 'hanging': {
      const above = w.getBlock(x, y + 1, z);
      return vineFamily(above) === B.WEEPING_VINES || sturdyBottom(above);
    }
    case 'standing': {
      const below = w.getBlock(x, y - 1, z);
      return vineFamily(below) === B.TWISTING_VINES || sturdyTop(below);
    }
    case 'soul_fire': return SOUL_GROUND[w.getBlock(x, y - 1, z)] === 1;
    case 'attached': {
      const ladder = B.stOf(id, 'ladder'), s = (ladder ? { face: 'wall', facing: ladder.facing } : B.SHAPE_STATE[id] ?? B.RS_STATE[id]) as { face: 'floor' | 'wall' | 'ceiling'; facing: B.Horizontal };
      if (s.face === 'floor') return sturdyTop(w.getBlock(x, y - 1, z));
      if (s.face === 'ceiling') return sturdyBottom(w.getBlock(x, y + 1, z));
      const [dx, dz] = B.FACING_STEP[s.facing];
      return fullCube(w.getBlock(x - dx, y, z - dz));
    }
    case 'plate': {
      const below = w.getBlock(x, y - 1, z);
      return sturdyTop(below) || rigidTop(below) || IS_TALL[below] === 1;
    }
    case 'wire': case 'diode': return rigidTop(w.getBlock(x, y - 1, z));
    case 'rail': {
      if (!rigidTop(w.getBlock(x, y - 1, z))) return false;
      // One that goes up leans on the block there.
      const up = /^ascending_(\w+)$/.exec((B.RS_STATE[id] as B.RsOf<'rail'>).shape), step = up && B.FACING_STEP[up[1] as B.Horizontal];
      return !step || rigidTop(w.getBlock(x + step[0], y, z + step[1]));
    }
    case 'hook': {
      const [dx, dz] = B.FACING_STEP[(B.RS_STATE[id] as B.RsOf<'hook'>).facing];
      return fullCube(w.getBlock(x - dx, y, z - dz));
    }
    case 'sign': {
      const s = B.SIGN_STATE[id] ?? B.BANNER_STATE[id]!;
      if (s.on === 'floor') return isFirm(w.getBlock(x, y - 1, z));
      if (s.on === 'ceiling') return holdsBelow(w.getBlock(x, y + 1, z));
      const [dx, dz] = B.FACING_STEP[def.facing as B.Horizontal];
      return isFirm(w.getBlock(x - dx, y, z - dz));
    }
    case 'lantern': return holdsAbove(w.getBlock(x, y - 1, z));
    case 'hung': return holdsBelow(w.getBlock(x, y + 1, z));
    case 'bubbles': { const below = w.getBlock(x, y - 1, z); return below === id || below === (id === B.BUBBLES_UP ? B.SOUL_SAND : B.MAGMA_BLOCK); }
    // vanilla ChorusPlantBlock and ChorusFlowerBlock: on end stone or on each other, or held from one side.
    case 'chorus': {
      const below = w.getBlock(x, y - 1, z), between = w.getBlock(x, y + 1, z) !== B.AIR && below !== B.AIR;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.getBlock(x + dx, y, z + dz) === B.CHORUS_PLANT) {
        if (between) return false;
        const under = w.getBlock(x + dx, y - 1, z + dz);
        if (under === B.CHORUS_PLANT || under === B.END_STONE) return true;
      }
      return below === B.CHORUS_PLANT || below === B.END_STONE;
    }
    case 'chorus_flower': {
      const below = w.getBlock(x, y - 1, z);
      if (below === B.CHORUS_PLANT || below === B.END_STONE) return true;
      if (below !== B.AIR) return false;
      let held = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = w.getBlock(x + dx, y, z + dz); if (n === B.CHORUS_PLANT) held++; else if (n !== B.AIR) return false; }
      return held === 1;
    }
    case 'crystal': case 'spike': case 'growth': case 'cave_vines': case 'azalea': case 'dripleaf': case 'small_dripleaf': case 'propagule': case 'pale_carpet': case 'hanging_moss': case 'litter': case 'kelp': case 'pickle': case 'coral': case 'cactus_flower': case 'shelf_mushroom': return holds(w, x, y, z, id);
    // vanilla CakeBlock: on anything solid; CocoaBlock: on the side of a jungle tree.
    case 'cake': return isFirm(w.getBlock(x, y - 1, z));
    case 'cocoa': { const [dx, dz] = B.FACING_STEP[(B.ST_STATE[id] as B.StOf<'cocoa'>).facing]; return COCOA_WOOD.has(w.getBlock(x + dx, y, z + dz)); }
    case 'wart': return w.getBlock(x, y - 1, z) === B.SOUL_SAND;
    case 'crop':
      return B.FARMLAND_MOISTURE[w.getBlock(x, y - 1, z)] >= 0;
    case 'door': {
      // vanilla DoorBlock: the lower half stands on a sturdy top with its upper half above; the upper half needs its lower half.
      const st = B.DOOR_STATE[id]!;
      if (st.half === 'upper') {
        const below = B.DOOR_STATE[w.getBlock(x, y - 1, z)];
        return !!below && below.half === 'lower' && below.kind === st.kind;
      }
      const above = B.DOOR_STATE[w.getBlock(x, y + 1, z)];
      return !!above && above.half === 'upper' && above.kind === st.kind && sturdyTop(w.getBlock(x, y - 1, z));
    }
    case 'cactus': {
      const below = w.getBlock(x, y - 1, z);
      if (below !== B.CACTUS && below !== B.SAND && below !== B.RED_SAND) return false;
      // Vanilla: a cactus breaks when any solid block or fluid touches its sides.
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = w.getBlock(x + dx, y, z + dz);
        if (IS_SOLID[n] || FLUID_KIND[n] === B.FLUID_LAVA) return false;
      }
      return true;
    }
    case 'sugar_cane': {
      const below = w.getBlock(x, y - 1, z);
      if (below === B.SUGAR_CANE) return true;
      if (!supportOk(id, below)) return false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = w.getBlock(x + dx, y - 1, z + dz);
        if (FLUID_KIND[n] === B.FLUID_WATER || n === B.ICE) return true;
      }
      return false;
    }
    case 'bamboo': {
      // vanilla BambooStalkBlock.canSurvive (#bamboo_plantable_on).
      const below = w.getBlock(x, y - 1, z);
      return !!B.BAMBOO_STATE[below] || below === B.BAMBOO_SAPLING || supportOk(id, below);
    }
    case 'frogspawn': {
      const below = w.getBlock(x, y - 1, z);
      return FLUID_KIND[below] === B.FLUID_WATER && FLUID_LEVEL[below] === 0;
    }
    case 'lily_pad': {
      const below = w.getBlock(x, y - 1, z);
      return (FLUID_KIND[below] === B.FLUID_WATER && FLUID_LEVEL[below] === 0) || below === B.ICE;
    }
    case 'carpet': return w.getBlock(x, y - 1, z) !== B.AIR;
    case 'seagrass':
      // vanilla SeagrassBlock and TallSeagrassBlock: rooted on a sturdy top; a tall one needs both its halves.
      if (id === B.TALL_SEAGRASS_UPPER) return w.getBlock(x, y - 1, z) === B.TALL_SEAGRASS;
      return sturdyTop(w.getBlock(x, y - 1, z)) && (id === B.SEAGRASS || w.getBlock(x, y + 1, z) === B.TALL_SEAGRASS_UPPER);
    case 'snow_layer': {
      const below = w.getBlock(x, y - 1, z);
      return below !== B.ICE && sturdy(below);
    }
    case 'mushroom': {
      const below = w.getBlock(x, y - 1, z);
      if (below === B.PODZOL || below === B.CRIMSON.nylium || below === B.WARPED.nylium) return true;
      if (!IS_OPAQUE[below]) return false;
      return !w.getLight || w.getLight(x, y, z) < 13;
    }
  }
  return true;
}

/** Vine block id that attaches to the block on side `face` (0 east .. 5 north, mesher order). */
export function vineForSide(face: number): number {
  switch (face) {
    case 0: return B.VINE_EAST;
    case 1: return B.VINE_WEST;
    case 4: return B.VINE_SOUTH;
    case 5: return B.VINE_NORTH;
  }
  return -1;
}
