import { SECTION_SIZE } from '../world/constants';
import { COPPER_AGES } from '../world/copperBlocks';
import {
  AIR, BLOCKS, BLOCK_COUNT, FLUID_KIND, FLUID_LAVA, FLUID_LEVEL, IS_AO, IS_OPAQUE, IS_SOLID, RENDER_TYPE,
  RT_CACTUS, RT_CROSS, RT_FIRE, RT_FLAT, RT_LAYER, RT_LIQUID, RT_NONE, RT_TRANSLUCENT, RT_VINE, IGNITE_ODDS, COLLISION,
  RT_TORCH, RT_BED, RT_FARMLAND, RT_CROP, RT_DOOR, RT_BAMBOO, RT_CHEST, RT_CARPET, RT_FENCE, RT_BOXES, RT_WET_BOXES, BLOCK_PLANES, BLOCK_TURN, RT_STAIRS, RT_WALL, RT_PORTAL, BLOCK_BOXES, IS_FENCE, SHAPE_STATE, SOUL_FIRE, CHEST_STATE, BAMBOO_STATE, bambooShiftX, bambooShiftZ, DOOR_STATE, FACING_STEP,
  RT_SEAGRASS, RT_TURTLE_EGG, WATER, EGG_STATE, MAGMA_BLOCK, RT_WIRE, RT_STRING, RT_MODEL, RT_JELLY, RT_PANE, RT_CHORUS, RT_STARS, RT_WET_MODEL, CHORUS_FLOWERS, CHORUS_PLANT, MODEL_QUADS, SHORT_QUADS, RS_STATE,
} from '../world/blocks';
import { HOOK, KIND, POWER_IN, STRING, dustColour, wireShape, type SignalReader } from '../world/signals';
import { CINNABAR, IS_BARREL, PACKED_ICE, SULFUR, stOf } from '../world/blocks';
import { turnPoint } from '../world/models';
import { gateInWall, joinMask, stairShape, stairsOf, wallShape, chorusBoxes, chorusMask } from '../world/shapes';
import type { CrossedPlanes } from '../world/buildingBlocks';
import { BIRCH_FOLIAGE, ICE_CAVES, SPRUCE_FOLIAGE, SULFUR_CAVES, biomeById } from '../world/biomes';
import { FACE_ROT, FACE_TILES, LAYER_ANIM, tileIndex } from './tiles';

/**
 * Chunk-section mesher (pure; runs in workers and on the main thread).
 *
 * Input is a padded 18x18x18 copy of the section (1 block border from the
 * neighbouring sections) with block ids and packed light (sky << 4 | block,
 * from the light engine), so faces on section borders are culled correctly
 * and smooth lighting is seamless.
 *
 * Output is two meshes: `opaque` (cubes, cutouts, plants, lava; the triangles of
 * whole cubes, which have no holes, come first, see MeshData.solid) and `water`
 * (the translucent pass: water and ice), plus a visibility mask used for
 * cave culling (see `facesConnect`): which pairs of section faces are
 * connected through non-opaque blocks.
 *
 * Vertex format (18 bytes/vertex, all integer attributes):
 *   position  Uint16 x3  (block coords * 16 + POS_BIAS) * POS_SCALE relative to
 *                        the section origin: quarter-pixel steps keep tilted
 *                        shapes (wall torches) exact; the bias lets them reach
 *                        past the section's low edges without wrapping
 *                        (see decodePos)
 *   tex       Uint8  x4  u*16, v*16, layer (lo, hi)
 *   tint      Uint8  x4  biome tint RGB; alpha 255 marks water (waves)
 *   light     Uint8  x4  face shade * AO, sky light * 17, block light * 17, unused
 */
export const PAD = SECTION_SIZE + 2; // 18
/** Stored position units per model pixel (1/16 block). */
export const POS_SCALE = 4;
/** Model pixels added before storing, so shapes may reach 2 blocks below/behind the section origin. */
export const POS_BIAS = 32;
/** Stored vertex coordinate to section-local model pixels (1/16 block). */
export function decodePos(v: number): number {
  return v / POS_SCALE - POS_BIAS;
}
export const PAD_AREA = PAD * PAD;
export const PAD_VOLUME = PAD * PAD * PAD;

export interface MeshInput {
  blocks: Uint16Array; // PAD_VOLUME, index padIndex(x,y,z) with x,y,z in [-1,16]
  light: Uint8Array; // PAD_VOLUME packed light
  biomes: Uint8Array; // PAD_AREA
  sectionY: number;
  fancyLeaves: boolean;
  smoothLighting: boolean;
  /** What really stands around, where `blocks` holds only what is to be drawn: it shades the corners, and hides nothing. */
  around?: Uint16Array;
  /** Draw the head of a piston with the short arm it has while it is still near its piston. */
  shortArm?: boolean;
  /** Chests, barrels and shulker boxes that stand open here (pad indices): drawn without their lids, or, with `lid`, those alone. */
  opened?: readonly number[];
  lid?: boolean;
}

export interface MeshData {
  position: Uint16Array;
  tex: Uint8Array;
  tint: Uint8Array;
  light: Uint8Array;
  index: Uint16Array | Uint32Array;
  /** The first so many indices are faces without holes: drawn by a shader that throws no pixel away, which graphics cards can do much faster. */
  solid: number;
  vertexCount: number;
}

export interface MeshResult {
  opaque: MeshData | null;
  water: MeshData | null;
  /** Face connectivity (see header). All bits set = fully open. */
  visibility: number;
}

export function padIndex(x: number, y: number, z: number): number {
  return ((y + 1) * PAD + (z + 1)) * PAD + (x + 1);
}

// --- Face tables -----------------------------------------------------------
// Face order: east(+x) west(-x) up(+y) down(-y) south(+z) north(-z)
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// Corners in counter-clockwise order seen from outside: BL, BR, TR, TL.
const CORNERS = [
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];
const UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** The same corners with the texture turned by 0 to 3 quarters. */
const UVS_TURNED = [0, 1, 2, 3].map((q) => UVS.map((_, c) => UVS[(c - q) & 3]));
const FACE_SHADE = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8];
const AO_CURVE = [1.0, 0.78, 0.62, 0.5];
/** Bit index for each unordered pair of distinct faces (15 pairs). */
const PAIR_BIT = new Int8Array(36).fill(-1);
{
  let n = 0;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) { PAIR_BIT[a * 6 + b] = n; PAIR_BIT[b * 6 + a] = n; n++; }
}
/** Visibility mask with every pair of faces connected. */
export const FULL_VIS = (1 << 15) - 1;

// Per face & corner: padded-index offsets of side1, side2 and corner cells
// relative to the cell in front of the face.
const AO_OFFSETS: Int32Array[] = [];
const FRONT_OFFSET = new Int32Array(6);
{
  const off = (x: number, y: number, z: number) => (y * PAD + z) * PAD + x;
  for (let f = 0; f < 6; f++) {
    const n = NORMALS[f];
    FRONT_OFFSET[f] = off(n[0], n[1], n[2]);
    const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
    const tangents = [0, 1, 2].filter((a) => a !== axis);
    const arr = new Int32Array(12);
    for (let c = 0; c < 4; c++) {
      const corner = CORNERS[f][c];
      const d1 = [0, 0, 0], d2 = [0, 0, 0];
      d1[tangents[0]] = corner[tangents[0]] === 1 ? 1 : -1;
      d2[tangents[1]] = corner[tangents[1]] === 1 ? 1 : -1;
      arr[c * 3] = off(d1[0], d1[1], d1[2]);
      arr[c * 3 + 1] = off(d2[0], d2[1], d2[2]);
      arr[c * 3 + 2] = off(d1[0] + d2[0], d1[1] + d2[1], d1[2] + d2[2]);
    }
    AO_OFFSETS.push(arr);
  }
}

// Per-block render flags.
const IS_LEAVES = new Uint8Array(BLOCK_COUNT);
const CULLS_SELF = new Uint8Array(BLOCK_COUNT);
const TINT_KIND = new Uint8Array(BLOCK_COUNT); // 0 none,1 grass,2 foliage,3 birch,4 spruce,5 water
const VINE_FACE = new Int8Array(BLOCK_COUNT).fill(-1);
for (const b of BLOCKS) {
  IS_LEAVES[b.id] = b.renderType === 'cutout' && b.name.endsWith('_leaves') ? 1 : 0;
  CULLS_SELF[b.id] = b.cullsSelf ? 1 : 0;
  TINT_KIND[b.id] = ['none', 'grass', 'foliage', 'birch', 'spruce', 'water'].indexOf(b.tint);
  if (b.attach) VINE_FACE[b.id] = { east: 0, west: 1, south: 4, north: 5 }[b.attach];
}

// --- Output buffers ----------------------------------------------------------
class Builder {
  position: Uint16Array;
  tex: Uint8Array;
  tint: Uint8Array;
  light: Uint8Array;
  index: Uint32Array;
  /** The faces of whole cubes, kept apart to go first. */
  solid: Uint32Array;
  vc = 0;
  ic = 0;
  sc = 0;
  private cap: number;
  constructor(quads: number) {
    this.cap = quads;
    this.position = new Uint16Array(quads * 12);
    this.tex = new Uint8Array(quads * 16);
    this.tint = new Uint8Array(quads * 16);
    this.light = new Uint8Array(quads * 16);
    this.index = new Uint32Array(quads * 12);
    this.solid = new Uint32Array(quads * 6);
  }
  reset(): void { this.vc = 0; this.ic = 0; this.sc = 0; }
  /** Make room for `n` more quads. */
  reserve(n: number): void {
    if ((this.vc >> 2) + n <= this.cap) return;
    let cap = this.cap * 2;
    while ((this.vc >> 2) + n > cap) cap *= 2;
    const grow = <T extends Uint8Array | Uint16Array | Uint32Array>(a: T, per: number): T => {
      const b = new (a.constructor as new (n: number) => T)(cap * per);
      b.set(a);
      return b;
    };
    this.position = grow(this.position, 12); this.tex = grow(this.tex, 16); this.tint = grow(this.tint, 16);
    this.light = grow(this.light, 16); this.index = grow(this.index, 12); this.solid = grow(this.solid, 6);
    this.cap = cap;
  }
  vertex(px: number, py: number, pz: number, u: number, v: number, layer: number, tr: number, tg: number, tb: number, ta: number, shade: number, sky: number, blk: number): void {
    const i = this.vc++;
    // Emitters work in model pixels (1/16 block); store at POS_SCALE times that.
    this.position[i * 3] = Math.round((px + POS_BIAS) * POS_SCALE);
    this.position[i * 3 + 1] = Math.round((py + POS_BIAS) * POS_SCALE);
    this.position[i * 3 + 2] = Math.round((pz + POS_BIAS) * POS_SCALE);
    this.tex[i * 4] = u; this.tex[i * 4 + 1] = v; this.tex[i * 4 + 2] = layer & 255; this.tex[i * 4 + 3] = layer >> 8;
    this.tint[i * 4] = tr; this.tint[i * 4 + 1] = tg; this.tint[i * 4 + 2] = tb; this.tint[i * 4 + 3] = ta;
    this.light[i * 4] = shade; this.light[i * 4 + 1] = sky; this.light[i * 4 + 2] = blk; this.light[i * 4 + 3] = 255;
  }
  quad(flip: boolean, solid = false): void {
    const b = this.vc - 4;
    const ix = solid ? this.solid : this.index;
    let c = solid ? this.sc : this.ic;
    if (flip) { ix[c++] = b + 1; ix[c++] = b + 2; ix[c++] = b + 3; ix[c++] = b + 1; ix[c++] = b + 3; ix[c++] = b; }
    else { ix[c++] = b; ix[c++] = b + 1; ix[c++] = b + 2; ix[c++] = b; ix[c++] = b + 2; ix[c++] = b + 3; }
    if (solid) this.sc = c; else this.ic = c;
  }
  /** Also draw the last quad from behind (same vertices, reversed winding). */
  backFace(): void {
    const b = this.vc - 4;
    const ix = this.index;
    let c = this.ic;
    ix[c++] = b; ix[c++] = b + 2; ix[c++] = b + 1; ix[c++] = b; ix[c++] = b + 3; ix[c++] = b + 2;
    this.ic = c;
  }
  finish(): MeshData | null {
    if (this.vc === 0) return null;
    const n = this.vc;
    const index = new (n > 65535 ? Uint32Array : Uint16Array)(this.sc + this.ic);
    index.set(this.solid.subarray(0, this.sc)); index.set(this.index.subarray(0, this.ic), this.sc);
    return {
      position: this.position.slice(0, n * 3),
      tex: this.tex.slice(0, n * 4),
      tint: this.tint.slice(0, n * 4),
      light: this.light.slice(0, n * 4),
      index,
      solid: this.sc,
      vertexCount: n,
    };
  }
}

let opaqueBuilder: Builder | null = null;
let waterBuilder: Builder | null = null;

function tintFor(kind: number, biomes: Uint8Array, x: number, z: number, out: number[]): void {
  if (kind === 0) { out[0] = out[1] = out[2] = 255; return; }
  if (kind === 3 || kind === 4) {
    const c = kind === 3 ? BIRCH_FOLIAGE : SPRUCE_FOLIAGE;
    out[0] = (c >> 16) & 255; out[1] = (c >> 8) & 255; out[2] = c & 255;
    return;
  }
  // Blend 3x3 neighbouring biome colours for smooth transitions.
  let r = 0, g = 0, b = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const bio = biomeById(biomes[(z + 1 + dz) * PAD + (x + 1 + dx)]);
    const c = kind === 1 ? bio.grassColor : kind === 2 ? bio.foliageColor : bio.waterColor;
    r += (c >> 16) & 255; g += (c >> 8) & 255; b += c & 255;
  }
  out[0] = Math.round(r / 9); out[1] = Math.round(g / 9); out[2] = Math.round(b / 9);
}

/** The colour a block keeps wherever it stands, or -1. */
const DYE = new Int32Array(BLOCK_COUNT).fill(-1);
for (const b of BLOCKS) if (b.dye !== null) DYE[b.id] = b.dye;
/** A block's colour: its own, that of the grass it grows on when that has one (`under`: what is beneath it), or the biome's. */
function tintOf(id: number, under: number, biomes: Uint8Array, x: number, z: number, out: number[]): void {
  const c = DYE[id] >= 0 ? DYE[id] : TINT_KIND[id] === 1 ? DYE[under] : -1;
  if (c < 0) return tintFor(TINT_KIND[id], biomes, x, z, out);
  out[0] = c >> 16; out[1] = c >> 8 & 255; out[2] = c & 255;
}
function shouldDrawFace(id: number, n: number, fancyLeaves: boolean): boolean {
  if (IS_OPAQUE[n]) return false;
  if (n === id) {
    if (CULLS_SELF[id]) return false;
    if (IS_LEAVES[id]) return fancyLeaves;
  }
  if (!fancyLeaves && IS_LEAVES[id] && IS_LEAVES[n]) return false;
  return true;
}

const tint = [255, 255, 255];
const cornerSky = [0, 0, 0, 0];
const cornerBlk = [0, 0, 0, 0];
const cornerShade = [0, 0, 0, 0];

/** The biome that colours the water of the section in hand, where that is not the one above: -1 not looked at yet, 0 none. */
let caveWater = -1;
/**
 * Biomes are kept by column, so the water of sulfur and ice caves is told by
 * the rock about it: it is what those caves are made of. Not near the surface,
 * where icebergs and somebody's walls might be of the same.
 */
function waterOfCave({ blocks, sectionY }: MeshInput): number {
  if (sectionY * SECTION_SIZE >= 48) return 0;
  let sulfur = 0, ice = 0;
  for (const id of blocks) if (id === SULFUR || id === CINNABAR) sulfur++; else if (id === PACKED_ICE) ice++;
  return Math.max(sulfur, ice) < 60 ? 0 : sulfur >= ice ? SULFUR_CAVES : ICE_CAVES;
}

export function meshSection(input: MeshInput): MeshResult {
  opaqueBuilder ??= new Builder(4096);
  waterBuilder ??= new Builder(1024);
  const ob = opaqueBuilder, wb = waterBuilder;
  ob.reset(); wb.reset();
  caveWater = -1;
  const { blocks, light, biomes, fancyLeaves, smoothLighting, around: near = blocks } = input, opened = input.opened?.length ? input.opened : null;

  for (let y = 0; y < SECTION_SIZE; y++) {
    for (let z = 0; z < SECTION_SIZE; z++) {
      let i = padIndex(0, y, z);
      for (let x = 0; x < SECTION_SIZE; x++, i++) {
        const id = blocks[i];
        const rt = RENDER_TYPE[id];
        if (rt === RT_NONE) continue;
        const ajar = opened !== null && opened.includes(i);
        if (ajar && !IS_BARREL[id]) { emitOpened(ob, id, x, y, z, i, input); continue; }
        switch (rt) {
          case RT_CROSS: ob.reserve(4); emitCross(ob, id, x, y, z, i, input); continue;
          case RT_LIQUID: emitLiquid(FLUID_KIND[id] === FLUID_LAVA ? ob : wb, id, x, y, z, i, input); continue;
          case RT_CACTUS: ob.reserve(6); emitCactus(ob, id, x, y, z, i, input); continue;
          case RT_LAYER: ob.reserve(6); emitLayer(ob, id, x, y, z, i, input); continue;
          case RT_CARPET: ob.reserve(6); emitLayer(ob, id, x, y, z, i, input, 1); continue;
          case RT_FLAT: ob.reserve(2); emitFlat(ob, id, x, y, z, i, input); continue;
          case RT_VINE: ob.reserve(2); emitVine(ob, id, x, y, z, i, input); continue;
          case RT_FIRE: ob.reserve(16); emitFire(ob, id, x, y, z, i, input); continue;
          case RT_TORCH: ob.reserve(6); emitTorch(ob, id, x, y, z, i, input); continue;
          case RT_BED: ob.reserve(24); emitBed(ob, id, x, y, z, i, input); continue;
          case RT_FARMLAND: ob.reserve(6); emitFarmland(ob, id, x, y, z, i, input); continue;
          case RT_CROP: ob.reserve(8); emitCrop(ob, id, x, y, z, i, input); continue;
          // The water the plant stands in, and the plant swaying in it.
          case RT_SEAGRASS: emitLiquid(wb, WATER, x, y, z, i, input); ob.reserve(8); emitCrop(ob, id, x, y, z, i, input, 0); continue;
          case RT_TURTLE_EGG: ob.reserve(24); emitEggs(ob, id, x, y, z, i, input); continue;
          case RT_DOOR: ob.reserve(6); emitDoor(ob, id, x, y, z, i, input); continue;
          case RT_BAMBOO: ob.reserve(10); emitBamboo(ob, id, x, y, z, i, input); continue;
          case RT_FENCE: ob.reserve(54); emitFence(ob, id, x, y, z, i, input); continue;
          case RT_CHEST: ob.reserve(12); emitChest(ob, id, x, y, z, i, input); continue;
          case RT_STAIRS: ob.reserve(18); emitStairs(ob, id, x, y, z, i, input); continue;
          case RT_WALL: ob.reserve(30); emitWall(ob, id, x, y, z, i, input); continue;
          case RT_WIRE: ob.reserve(9); emitWire(ob, id, x, y, z, i, input); continue;
          case RT_STRING: ob.reserve(4); emitString(ob, id, x, y, z, i, input); continue;
          case RT_WET_MODEL: emitLiquid(wb, WATER, x, y, z, i, input); ob.reserve(MODEL_QUADS[id]!.length); emitModel(ob, id, x, y, z, i, input); continue;
          case RT_MODEL: ob.reserve(MODEL_QUADS[id]!.length); emitModel(ob, id, x, y, z, i, input); continue;
          case RT_PANE: { const pb = CLEAR_PANE[id] ? wb : ob; pb.reserve(30); emitPane(pb, id, x, y, z, i, input); continue; }
          case RT_CHORUS: ob.reserve(30); emitChorus(ob, id, x, y, z, i, input); continue;
          case RT_STARS: ob.reserve(6); emitStars(ob, id, x, y, z, i, input); continue;
          case RT_JELLY: ob.reserve(6); wb.reserve(6); emitJelly(ob, wb, id, x, y, z, i, input); continue;
          case RT_PORTAL: wb.reserve(2); emitPortal(wb, id, x, y, z, i, input); continue;
          // What stands in water: the water, and then the thing.
          case RT_WET_BOXES: emitLiquid(wb, WATER, x, y, z, i, input); ob.reserve(BLOCK_BOXES[id]!.length * 6); emitBoxes(ob, id, x, y, z, i, input); continue;
          case RT_BOXES: ob.reserve(BLOCK_BOXES[id]!.length * 6 + 4); emitBoxes(ob, id, x, y, z, i, input); continue;
        }
        // cube, cutout or translucent cube
        const b = rt === RT_TRANSLUCENT ? wb : ob;
        b.reserve(6);
        tintOf(id, 0, biomes, x, z, tint);
        for (let f = 0; f < 6; f++) {
          const fi = i + FRONT_OFFSET[f];
          const n = blocks[fi];
          if (!shouldDrawFace(id, n, fancyLeaves)) continue;
          const layer = ajar && FACE_TILES[id * 6 + f] === BARREL_TOP ? BARREL_OPEN : FACE_TILES[id * 6 + f], anim = LAYER_ANIM[layer];
          const ao = AO_OFFSETS[f];
          const fs = FACE_SHADE[f];
          for (let c = 0; c < 4; c++) {
            const lf = light[fi];
            if (smoothLighting) {
              const s1 = fi + ao[c * 3], s2 = fi + ao[c * 3 + 1], cc = fi + ao[c * 3 + 2];
              const o1 = IS_AO[near[s1]], o2 = IS_AO[near[s2]], oc = IS_AO[near[cc]];
              const occ = o1 && o2 ? 3 : o1 + o2 + oc;
              // Smooth light: average of the non-opaque cells around the vertex.
              let sky = lf >> 4, blk = lf & 15, cnt = 1;
              if (!IS_OPAQUE[near[s1]]) { sky += light[s1] >> 4; blk += light[s1] & 15; cnt++; }
              if (!IS_OPAQUE[near[s2]]) { sky += light[s2] >> 4; blk += light[s2] & 15; cnt++; }
              if (!(o1 && o2) && !IS_OPAQUE[near[cc]]) { sky += light[cc] >> 4; blk += light[cc] & 15; cnt++; }
              cornerSky[c] = Math.round((sky / cnt) * 17);
              cornerBlk[c] = Math.round((blk / cnt) * 17);
              cornerShade[c] = Math.round(fs * AO_CURVE[occ] * 255);
            } else {
              cornerSky[c] = (lf >> 4) * 17;
              cornerBlk[c] = (lf & 15) * 17;
              cornerShade[c] = Math.round(fs * 255);
            }
          }
          if (id === MAGMA_BLOCK) cornerBlk.fill(255); // it glows by itself (vanilla emissiveRendering)
          const corners = CORNERS[f];
          const uvs = UVS_TURNED[FACE_ROT[id * 6 + f]];
          for (let c = 0; c < 4; c++) {
            const k = corners[c];
            b.vertex((x + k[0]) * 16, (y + k[1]) * 16, (z + k[2]) * 16, uvs[c][0] * 16, uvs[c][1] * 16, layer,
              tint[0], tint[1], tint[2], anim, cornerShade[c], cornerSky[c], cornerBlk[c]);
          }
          const b0 = cornerShade[0] * (cornerSky[0] + cornerBlk[0] + 1), b1 = cornerShade[1] * (cornerSky[1] + cornerBlk[1] + 1);
          const b2 = cornerShade[2] * (cornerSky[2] + cornerBlk[2] + 1), b3 = cornerShade[3] * (cornerSky[3] + cornerBlk[3] + 1);
          // (Fast leaves have their holes filled: they hide what is behind them, vanilla's fast leaves too.)
          b.quad(b0 + b2 < b1 + b3, IS_OPAQUE[id] === 1 || (!fancyLeaves && IS_LEAVES[id] === 1));
        }
      }
    }
  }
  return { opaque: ob.finish(), water: wb.finish(), visibility: computeVisibility(blocks) };
}

/** Light of a cell for non-cube shapes: the cell's own light. */
function cellLight(light: Uint8Array, i: number): [number, number] {
  const l = light[i];
  return [(l >> 4) * 17, (l & 15) * 17];
}

function emitCross(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  // (The upper half of a tall one asks what is beneath the lower.)
  let under = input.blocks[i + FRONT_OFFSET[3]];
  if (y > 0 && TINT_KIND[id] === 1 && TINT_KIND[under] === 1 && DYE[under] < 0) under = input.blocks[i + 2 * FRONT_OFFSET[3]];
  tintOf(id, under, input.biomes, x, z, tint);
  const layer = FACE_TILES[id * 6 + 2];
  const [sky, blk] = cellLight(input.light, i);
  const lo = 1, hi = 15; // inset like the vanilla cross model
  const X = x * 16, Y = y * 16, Z = z * 16;
  // Two diagonal planes, each drawn from both sides.
  const P = [[lo, lo, hi, hi], [lo, hi, hi, lo]];
  for (const [ax, az, bx, bz] of P) {
    for (let side = 0; side < 2; side++) {
      const x0 = side ? bx : ax, z0 = side ? bz : az, x1 = side ? ax : bx, z1 = side ? az : bz;
      b.vertex(X + x0, Y, Z + z0, 0, 0, layer, tint[0], tint[1], tint[2], 0, 255, sky, blk);
      b.vertex(X + x1, Y, Z + z1, 16, 0, layer, tint[0], tint[1], tint[2], 0, 255, sky, blk);
      b.vertex(X + x1, Y + 16, Z + z1, 16, 16, layer, tint[0], tint[1], tint[2], 0, 255, sky, blk);
      b.vertex(X + x0, Y + 16, Z + z0, 0, 16, layer, tint[0], tint[1], tint[2], 0, 255, sky, blk);
      b.quad(false);
    }
  }
}

/**
 * Farmland: a full block 15/16 tall (vanilla FarmBlock shape). The sides
 * show the lower 15 rows of the dirt texture; each face takes the light in
 * front of it, and faces against opaque blocks are culled.
 */
function emitFarmland(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const box = [0, 0, 0, 16, 15, 16];
  for (let f = 0; f < 6; f++) {
    const fi = i + FRONT_OFFSET[f];
    if (f !== 2 && IS_OPAQUE[blocks[fi]]) continue;
    // Side neighbours that are farmland too hide the face (same height).
    if (f !== 2 && f !== 3 && RENDER_TYPE[blocks[fi]] === RT_FARMLAND) continue;
    const [sky, blk] = cellLight(light, f === 2 ? i : fi);
    boxFace(b, f, x, y, z, box, FACE_TILES[id * 6 + f], 255, sky, blk);
  }
}

/**
 * Crops (vanilla template_crop): four planes in a # pattern at 4/16 and
 * 12/16, sunk 1/16 so they stand on the lower farmland surface, drawn from
 * both sides without face shading.
 */
function emitCrop(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput, sunk = 1): void {
  const layer = FACE_TILES[id * 6 + 2], anim = LAYER_ANIM[layer];
  const [sky, blk] = cellLight(input.light, i);
  const X = x * 16, Y = y * 16 - sunk, Z = z * 16;
  // [x0, z0, x1, z1] for each plane.
  const planes = [[4, 0, 4, 16], [12, 0, 12, 16], [0, 4, 16, 4], [0, 12, 16, 12]];
  for (const [ax, az, bx, bz] of planes) {
    for (let side = 0; side < 2; side++) {
      const x0 = side ? bx : ax, z0 = side ? bz : az, x1 = side ? ax : bx, z1 = side ? az : bz;
      b.vertex(X + x0, Y, Z + z0, side ? 16 : 0, 0, layer, 255, 255, 255, anim, 255, sky, blk);
      b.vertex(X + x1, Y, Z + z1, side ? 0 : 16, 0, layer, 255, 255, 255, anim, 255, sky, blk);
      b.vertex(X + x1, Y + 16, Z + z1, side ? 0 : 16, 16, layer, 255, 255, 255, anim, 255, sky, blk);
      b.vertex(X + x0, Y + 16, Z + z0, side ? 16 : 0, 16, layer, 255, 255, 255, anim, 255, sky, blk);
      b.quad(false);
    }
  }
}

/** Where each of up to four turtle eggs lies in its block, a big one and smaller ones around it (vanilla template_four_turtle_eggs). */
const EGG_BOXES = [[5, 0, 4, 11, 7, 10], [1, 0, 7, 5, 5, 11], [11, 0, 7, 14, 4, 10], [6, 0, 11, 10, 4, 15]];
function emitEggs(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const layer = FACE_TILES[id * 6 + 2];
  const [sky, blk] = cellLight(input.light, i);
  for (let k = 0; k < EGG_STATE[id]!.eggs; k++) for (let f = 0; f < 6; f++) if (f !== 3) boxFace(b, f, x, y, z, EGG_BOXES[k], layer, 255, sky, blk);
}

/**
 * Doors (vanilla door models): a 3/16 slab along one side of the cell. The
 * broad faces show the whole door texture, mirrored for a right-hand hinge
 * so the handle sits away from the hinge; the thin edges show a strip of it.
 */
function emitDoor(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { light } = input;
  const st = DOOR_STATE[id];
  const sel = BLOCKS[id].selectionBox;
  const box = sel.map((v) => v * 16);
  const layer = FACE_TILES[id * 6 + 2];
  const [sky, blk] = cellLight(light, i);
  // The broad faces are those across the thin axis.
  const thinX = box[3] - box[0] < 8;
  const mirror = st?.hinge === 'right';
  for (let f = 0; f < 6; f++) {
    const broad = thinX ? f <= 1 : f >= 4;
    const fi = i + FRONT_OFFSET[f];
    const [s2, b2] = f === 2 || f === 3 ? cellLight(light, fi) : [sky, blk];
    boxFace(b, f, x, y, z, box, layer, 255, Math.max(sky, s2), Math.max(blk, b2), 255, 255, 255, broad && mirror !== (f === 1 || f === 5));
  }
}

/** Axis-aligned box face emitter used by cactus, snow layers, vines and doors (`mirror` flips u). */
function boxFace(b: Builder, f: number, x: number, y: number, z: number, box: number[], layer: number, shade: number, sky: number, blk: number, tr = 255, tg = 255, tb = 255, mirror = false, anim = LAYER_ANIM[layer], uv = box): void {
  // box in 1/16 units: [x0,y0,z0,x1,y1,z1]
  const corners = CORNERS[f];
  for (let c = 0; c < 4; c++) {
    const k = corners[c];
    const px = k[0] ? box[3] : box[0], py = k[1] ? box[4] : box[1], pz = k[2] ? box[5] : box[2];
    // UVs follow the face plane so partial faces show the matching part of the texture.
    let u: number, v: number;
    const sx = k[0] ? uv[3] : uv[0], sy = k[1] ? uv[4] : uv[1], sz = k[2] ? uv[5] : uv[2];
    if (f <= 1) { u = f === 0 ? 16 - sz : sz; v = sy; }
    else if (f <= 3) { u = sx; v = f === 2 ? 16 - sz : sz; }
    else { u = f === 4 ? sx : 16 - sx; v = sy; }
    if (mirror) u = 16 - u;
    b.vertex(x * 16 + px, y * 16 + py, z * 16 + pz, u, v, layer, tr, tg, tb, anim, Math.round(FACE_SHADE[f] * shade), sky, blk);
  }
  b.quad(false);
}

function emitCactus(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const [sky, blk] = cellLight(light, i);
  const box = [0, 0, 0, 16, 16, 16];
  for (let f = 0; f < 6; f++) {
    const fi = i + FRONT_OFFSET[f];
    const n = blocks[fi];
    if (f === 2 || f === 3) {
      if (IS_OPAQUE[n] || n === id) continue;
      const [s2, b2] = cellLight(light, fi);
      boxFace(b, f, x, y, z, box, FACE_TILES[id * 6 + f], 255, s2, b2);
      continue;
    }
    // Sides are planes inset by 1/16 and always drawn.
    const inset = [0, 0, 0, 16, 16, 16];
    if (f === 0) inset[0] = inset[3] = 15;
    else if (f === 1) inset[0] = inset[3] = 1;
    else if (f === 4) inset[2] = inset[5] = 15;
    else inset[2] = inset[5] = 1;
    boxFace(b, f, x, y, z, inset, FACE_TILES[id * 6 + f], 255, sky, blk);
  }
}

const BAMBOO_LEAF_TILES = { none: 0, small: tileIndex('bamboo_small_leaves'), large: tileIndex('bamboo_large_leaves') };

/** A bamboo stalk (vanilla bamboo1/2_age0/1 and its leaf models): 2 or 3 pixels wide, off the middle of the cell, with two crossed planes of leaves. */
function emitBamboo(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const s = BAMBOO_STATE[id]!;
  const [sky, blk] = cellLight(light, i);
  // Section coordinates are world coordinates modulo 16, which is all the shift needs.
  const X = x + bambooShiftX(x, z), Z = z + bambooShiftZ(x, z);
  const w = s.thick ? 1.5 : 1;
  const box = [8 - w, 0, 8 - w, 8 + w, 16, 8 + w];
  for (let f = 0; f < 6; f++) {
    if (f === 2 || f === 3) {
      const n = blocks[i + FRONT_OFFSET[f]];
      if (BAMBOO_STATE[n] || IS_OPAQUE[n]) continue;
    }
    boxFace(b, f, X, y, Z, box, FACE_TILES[id * 6 + f], 255, sky, blk);
  }
  if (s.leaves === 'none') return;
  const layer = BAMBOO_LEAF_TILES[s.leaves];
  for (let side = 0; side < 2; side++) {
    const at = (t: number, v: number) => {
      const px = side ? 8 : t, pz = side ? t : 8;
      b.vertex(X * 16 + px, y * 16 + v, Z * 16 + pz, t, v, layer, 255, 255, 255, 0, 255, sky, blk);
    };
    at(0, 0); at(16, 0); at(16, 16); at(0, 16);
    b.quad(false);
    b.backFace();
  }
}

/** The block next to a cell of the padded section, as the shared shapes ask for it. */
const beside = (blocks: Uint16Array, i: number) => (dx: number, dy: number, dz: number): number => blocks[i + (dy * PAD + dz) * PAD + dx] ?? AIR;
/** Is a face of a box flush with its cell and against a solid block? */
const hidden = (f: number, bx: number[], blocks: Uint16Array, i: number): boolean =>
  (f === 0 ? bx[3] === 16 : f === 1 ? bx[0] === 0 : f === 2 ? bx[4] === 16 : f === 3 ? bx[1] === 0 : f === 4 ? bx[5] === 16 : bx[2] === 0) && IS_OPAQUE[blocks[i + FRONT_OFFSET[f]]] === 1;
const FACE_TO = { east: 0, west: 1, south: 4, north: 5 };

/** A flight of stairs: a slab and its step, round the corner where another flight meets it. */
function emitStairs(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const [sky, blk] = cellLight(light, i);
  const s = SHAPE_STATE[id] as { facing: keyof typeof FACE_TO; half: 'bottom' | 'top' }, shape = stairShape(id, beside(blocks, i));
  stairsOf(id, shape).forEach((part, k) => {
    const bx = part.map((v) => v * 16);
    for (let f = 0; f < 6; f++) {
      // Where the step sits on the slab, and the inner corner against the step, nothing shows.
      if ((k > 0 && f === (s.half === 'bottom' ? 3 : 2)) || (k === 2 && f === FACE_TO[s.facing]) || hidden(f, bx, blocks, i)) continue;
      boxFace(b, f, x, y, z, bx, FACE_TILES[id * 6 + f], 255, sky, blk);
    }
  });
}

/** A wall: its post, and an arm to each side it reaches out to (vanilla template_wall_post, template_wall_side and _tall). */
function emitWall(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const [sky, blk] = cellLight(light, i);
  const shape = wallShape(id, beside(blocks, i)), post = shape & 256;
  const box = (bx: number[], skip: number) => { for (let f = 0; f < 6; f++) if (!(skip >> f & 1) && !hidden(f, bx, blocks, i)) boxFace(b, f, x, y, z, bx, FACE_TILES[id * 6 + f], 255, sky, blk); };
  if (post) box([4, 0, 4, 12, 16, 12], 0);
  const high = (bit: number) => ((shape >> 4) & bit ? 16 : 14), edge = post ? 4 : 8;
  // (The inner end of an arm shows only where it stands higher than the arm across from it.)
  if (shape & 1) box([16 - edge, 0, 5, 16, high(1), 11], post || high(1) <= high(2) ? 3 : 1);
  if (shape & 2) box([0, 0, 5, edge, high(2), 11], post || high(2) <= high(1) ? 3 : 2);
  if (shape & 4) box([5, 0, 16 - edge, 11, high(4), 16], post || high(4) <= high(8) ? 48 : 16);
  if (shape & 8) box([5, 0, 0, 11, high(8), edge], post || high(8) <= high(4) ? 48 : 32);
}

/** Panes of dyed glass let light of their colour through. */
const CLEAR_PANE = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) if (b.name.endsWith('_stained_glass_pane')) CLEAR_PANE[b.id] = 1;
/** A pane or bars (vanilla PaneBlock): an arm to each side it joins, two pixels thick; alone it is only the post. Its ends and top show the edge. */
function emitPane(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input, [sky, blk] = cellLight(light, i), mask = joinMask(id, beside(blocks, i)), side = FACE_TILES[id * 6], edge = FACE_TILES[id * 6 + 2];
  const same = (f: number) => blocks[i + FRONT_OFFSET[f]] === id || IS_OPAQUE[blocks[i + FRONT_OFFSET[f]]] === 1;
  const lid = (same(2) ? 4 : 0) | (same(3) ? 8 : 0);
  const box = (bx: number[], skip: number, broad: number) => { for (let f = 0; f < 6; f++) if (!((skip | lid) >> f & 1)) boxFace(b, f, x, y, z, bx, broad >> f & 1 ? side : edge, 255, sky, blk); };
  // The post's own sides show where no arm leaves it.
  box([7, 0, 7, 9, 16, 9], mask, mask & 12 ? 3 : mask & 3 ? 48 : 0);
  if (mask & 1) box([9, 0, 7, 16, 16, 9], 2 | (same(0) ? 1 : 0), 48);
  if (mask & 2) box([0, 0, 7, 7, 16, 9], 1 | (same(1) ? 2 : 0), 48);
  if (mask & 4) box([7, 0, 9, 9, 16, 16], 32 | (same(4) ? 16 : 0), 3);
  if (mask & 8) box([7, 0, 0, 9, 16, 7], 16 | (same(5) ? 32 : 0), 3);
}

/** A chorus stem, with an arm to each side it holds on to. */
function emitChorus(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input, [sky, blk] = cellLight(light, i), mask = chorusMask(beside(blocks, i)), layer = FACE_TILES[id * 6];
  chorusBoxes(mask, 4, 12).forEach((box, k) => {
    // The first is the middle, whose sides show where no arm is; of an arm the two ends are hidden.
    let skip = mask;
    if (k) {
      const f = box[3] === 16 ? 0 : box[0] === 0 ? 1 : box[4] === 16 ? 2 : box[1] === 0 ? 3 : box[5] === 16 ? 4 : 5, n = blocks[i + FRONT_OFFSET[f]];
      skip = 1 << (f ^ 1) | (n === CHORUS_PLANT || CHORUS_FLOWERS.includes(n) || IS_OPAQUE[n] ? 1 << f : 0);
    }
    for (let f = 0; f < 6; f++) if (!(skip >> f & 1)) boxFace(b, f, x, y, z, box, layer, 255, sky, blk);
  });
}

/** What the shader draws as a depth of stars: see materials.ts. */
const STARS = 255;
/** The End's portals: a sheet, seen from above and below, and the whole block of a gateway. */
function emitStars(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks } = input, sheet = BLOCKS[id].selectionBox[1] > 0, box = sheet ? [0, 6, 0, 16, 12, 16] : [0, 0, 0, 16, 16, 16];
  for (const f of sheet ? [2, 3] : [0, 1, 2, 3, 4, 5]) if (sheet || !IS_OPAQUE[blocks[i + FRONT_OFFSET[f]]]) boxFace(b, f, x, y, z, box, FACE_TILES[id * 6], 255, 255, 255, 255, 255, 255, false, STARS);
}

/** The sheet of a portal: two faces four pixels apart, swirling (drawn with the water, as one sees through it). */
function emitPortal(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const [sky, blk] = cellLight(input.light, i), layer = FACE_TILES[id * 6 + 2], along = BLOCKS[id].selectionBox[0] === 0;
  const bx = along ? [0, 0, 6, 16, 16, 10] : [6, 0, 0, 10, 16, 16];
  for (const f of along ? [4, 5] : [0, 1]) boxFace(b, f, x, y, z, bx, layer, 255, sky, blk, 255, 255, 255, false, LAYER_ANIM[layer]);
}

/** A fence: a post, and two rails towards each block it joins (vanilla fence_post and fence_side models). */
function emitFence(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const [sky, blk] = cellLight(light, i);
  const box = (bx: number[], skip: number) => { for (let f = 0; f < 6; f++) if (!(skip >> f & 1)) boxFace(b, f, x, y, z, bx, FACE_TILES[id * 6 + f], 255, sky, blk); };
  const up = blocks[i + FRONT_OFFSET[2]], down = blocks[i + FRONT_OFFSET[3]];
  box([6, 0, 6, 10, 16, 10], (IS_FENCE[up] || IS_OPAQUE[up] ? 4 : 0) | (IS_FENCE[down] || IS_OPAQUE[down] ? 8 : 0));
  const mask = joinMask(id, beside(blocks, i));
  for (const lo of [6, 12]) {
    const hi = lo + 3;
    if (mask & 1) box([10, lo, 7, 16, hi, 9], 3);
    if (mask & 2) box([0, lo, 7, 6, hi, 9], 3);
    if (mask & 4) box([7, lo, 10, 9, hi, 16], 48);
    if (mask & 8) box([7, lo, 0, 9, hi, 6], 48);
  }
}

/** Which face of the cell a face looks out of after quarter turns clockwise (seen from above). */
const TURNED_FACE = [0, 1, 2, 3].map((q) => [0, 1, 2, 3, 4, 5].map((f) => { for (let k = 0; k < q; k++) f = [4, 5, 2, 3, 1, 0][f]; return f; }));

/** A shape made of boxes (composters, signs, grindstones...): faces flush with the cell are left out against a solid neighbour. */
function emitBoxes(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const [sky, blk] = cellLight(light, i);
  const turn = BLOCK_TURN[id] ?? 0, quarters = turn / (Math.PI / 2), way = Number.isInteger(quarters) ? TURNED_FACE[quarters] : null;
  // A gate between walls hangs three pixels lower (vanilla in_wall).
  const down = SHAPE_STATE[id]?.kind === 'gate' && gateInWall(id, beside(blocks, i)) ? 3 : 0;
  for (const { box, tiles, water, uv } of BLOCK_BOXES[id]!) {
    if (water) tintFor(TINT_KIND[id], input.biomes, x, z, tint);
    for (let f = 0; f < 6; f++) {
      const t = tiles[f];
      if (!t) continue;
      const flush = f === 0 ? box[3] === 16 : f === 1 ? box[0] === 0 : f === 2 ? box[4] === 16 : f === 3 ? box[1] === 0 : f === 4 ? box[5] === 16 : box[2] === 0;
      if (flush && !down && (way || f === 2 || f === 3) && IS_OPAQUE[blocks[i + FRONT_OFFSET[way ? way[f] : f]]]) continue;
      if (water) boxFace(b, f, x, y, z, box, tileIndex(t), 255, sky, blk, tint[0], tint[1], tint[2]);
      else if (turn) turnedFace(b, f, x, y, z, box, tileIndex(t), sky, blk, uv ?? box, turn);
      else if (down) boxFace(b, f, x, y, z, [box[0], box[1] - down, box[2], box[3], box[4] - down, box[5]], tileIndex(t), 255, sky, blk, 255, 255, 255, false, undefined, box);
      else boxFace(b, f, x, y, z, box, tileIndex(t), 255, sky, blk, 255, 255, 255, false, undefined, uv);
    }
  }
  const planes = BLOCK_PLANES[id];
  if (planes) for (const p of planes) emitPlanes(b, p, x, y, z, sky, blk);
}

/** A face of a box turned about the middle of its cell, `turn` radians clockwise from above. */
function turnedFace(b: Builder, f: number, x: number, y: number, z: number, box: number[], layer: number, sky: number, blk: number, uv: number[], turn: number): void {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  // Light by the way it looks now: between the sides that look east and west and those that look north and south.
  let shade = FACE_SHADE[f];
  if (f !== 2 && f !== 3) { const nx = f === 0 ? cos : f === 1 ? -cos : f === 4 ? -sin : sin; shade = FACE_SHADE[0] * nx * nx + FACE_SHADE[4] * (1 - nx * nx); }
  const anim = LAYER_ANIM[layer], q = (v: number) => Math.round(v * POS_SCALE) / POS_SCALE;
  for (const k of CORNERS[f]) {
    const px = (k[0] ? box[3] : box[0]) - 8, py = k[1] ? box[4] : box[1], pz = (k[2] ? box[5] : box[2]) - 8;
    const sx = k[0] ? uv[3] : uv[0], sy = k[1] ? uv[4] : uv[1], sz = k[2] ? uv[5] : uv[2];
    const u = f === 0 ? 16 - sz : f === 1 ? sz : f === 5 ? 16 - sx : sx, v = f === 2 ? 16 - sz : f === 3 ? sz : sy;
    b.vertex(q(x * 16 + 8 + px * cos - pz * sin), y * 16 + py, q(z * 16 + 8 + px * sin + pz * cos), u, v, layer, 255, 255, 255, anim, Math.round(shade * 255), sky, blk);
  }
  b.quad(false);
}

/** Two upright planes crossed at 45 degrees, seen from both sides: chains, the flames of a campfire, stems. */
function emitPlanes(b: Builder, p: CrossedPlanes, x: number, y: number, z: number, sky: number, blk: number): void {
  const layer = tileIndex(p.tile), anim = LAYER_ANIM[layer], d = p.half * Math.SQRT1_2, X = x * 16 + p.x, Y = y * 16, Z = z * 16 + p.z, c = p.tint ?? 0xffffff;
  const q = (v: number) => Math.round(v * POS_SCALE) / POS_SCALE, shade = p.glow ? 255 : 230, light = p.glow ? 255 : blk;
  for (const s of [1, -1]) {
    const at = (e: number, py: number, u: number, v: number) => b.vertex(q(X + e * d), Y + py, q(Z + e * d * s), u, v, layer, c >> 16, (c >> 8) & 255, c & 255, anim, shade, sky, light);
    at(-1, p.y0, p.u0, p.v0); at(1, p.y0, p.u1, p.v0); at(1, p.y1, p.u1, p.v1); at(-1, p.y1, p.u0, p.v1);
    b.quad(false);
    b.backFace();
  }
}

/** A flat layer: snow two pixels deep, carpet one. */
function emitLayer(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput, high = 2): void {
  const { blocks, light } = input;
  const box = [0, 0, 0, 16, high, 16];
  const [sky, blk] = cellLight(light, i);
  for (let f = 0; f < 6; f++) {
    if (f !== 2) {
      const n = blocks[i + FRONT_OFFSET[f]];
      if (IS_OPAQUE[n] || (f !== 3 && (n === id || (high === 1 && RENDER_TYPE[n] === RT_CARPET)))) continue;
    }
    boxFace(b, f, x, y, z, box, FACE_TILES[id * 6 + f], 255, sky, blk);
  }
}

function emitFlat(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  tintFor(TINT_KIND[id], input.biomes, x, z, tint);
  const [sky, blk] = cellLight(input.light, i);
  const layer = FACE_TILES[id * 6 + 2];
  const box = [0, 0, 0, 16, 1, 16];
  boxFace(b, 2, x, y, z, box, layer, 255, sky, blk, tint[0], tint[1], tint[2]);
  boxFace(b, 3, x, y, z, [0, 1, 0, 16, 1, 16], layer, 255, sky, blk, tint[0], tint[1], tint[2]);
}

function emitVine(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  tintFor(TINT_KIND[id], input.biomes, x, z, tint);
  const [sky, blk] = cellLight(input.light, i);
  const f = VINE_FACE[id];
  const layer = FACE_TILES[id * 6 + f];
  // A thin plane 0.8/16 in front of the supporting face, visible from both sides.
  const d = 1;
  let box: number[];
  if (f === 0) box = [16 - d, 0, 0, 16 - d, 16, 16];
  else if (f === 1) box = [d, 0, 0, d, 16, 16];
  else if (f === 4) box = [0, 0, 16 - d, 16, 16, 16 - d];
  else box = [0, 0, d, 16, 16, d];
  boxFace(b, f, x, y, z, box, layer, 255, sky, blk, tint[0], tint[1], tint[2]);
  boxFace(b, f ^ 1, x, y, z, box, layer, 255, sky, blk, tint[0], tint[1], tint[2]);
}

/** A full-bright, animated, two-sided quad for fire (corners in 1/16 units, bottom edge first). */
function fireQuad(b: Builder, X: number, Y: number, Z: number, p: number[], layer: number, anim: number, sky: number): void {
  // p = [x0,y0,z0, x1,y1,z1, x2,y2,z2, x3,y3,z3]: bottom-left, bottom-right, top-right, top-left.
  const uv = [[0, 0], [16, 0], [16, 16], [0, 16]];
  for (let side = 0; side < 2; side++) {
    for (let c = 0; c < 4; c++) {
      const k = side ? [1, 0, 3, 2][c] : c;
      b.vertex(X + p[k * 3], Y + p[k * 3 + 1], Z + p[k * 3 + 2], uv[k][0], uv[k][1], layer, 255, 255, 255, anim, 255, sky, 255);
    }
    b.quad(false);
  }
}

/** Is the block's top face full and solid (fire burns on it as floor fire)? */
function fireFloor(id: number): boolean {
  if (IGNITE_ODDS[id] > 0) return true;
  if (!IS_SOLID[id]) return false;
  const o = id * 6;
  return COLLISION[o] <= 0 && COLLISION[o + 2] <= 0 && COLLISION[o + 3] >= 1 && COLLISION[o + 4] >= 1 && COLLISION[o + 5] >= 1;
}

/**
 * Fire (vanilla fire_floor / fire_side / fire_up models): on a floor, four
 * planes leaning across each other in an X, 1.4 blocks tall; otherwise a
 * sheet of flame against each flammable neighbour, and hanging from a
 * flammable block above. Animated, two-sided and always full-bright.
 */
function emitFire(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const layer = FACE_TILES[id * 6 + 2];
  const anim = LAYER_ANIM[layer];
  const sky = (light[i] >> 4) * 17;
  const X = x * 16, Y = y * 16, Z = z * 16;
  const H = 22; // 1.4 blocks
  if (id === SOUL_FIRE || fireFloor(blocks[i - PAD_AREA])) {
    // Two leaning planes across each axis (vanilla rotates them 22.5 degrees).
    fireQuad(b, X, Y, Z, [0, 0, 12, 16, 0, 12, 16, H, 3, 0, H, 3], layer, anim, sky);
    fireQuad(b, X, Y, Z, [16, 0, 4, 0, 0, 4, 0, H, 13, 16, H, 13], layer, anim, sky);
    fireQuad(b, X, Y, Z, [12, 0, 16, 12, 0, 0, 3, H, 0, 3, H, 16], layer, anim, sky);
    fireQuad(b, X, Y, Z, [4, 0, 0, 4, 0, 16, 13, H, 16, 13, H, 0], layer, anim, sky);
    return;
  }
  // Sheets against flammable sides (faces: east, west, south, north).
  const e = 0; // flush with the neighbour's face, like vanilla's 0.01 offset
  if (IGNITE_ODDS[blocks[i + 1]]) fireQuad(b, X, Y, Z, [16 - e, 0, 16, 16 - e, 0, 0, 16 - e, H, 0, 16 - e, H, 16], layer, anim, sky);
  if (IGNITE_ODDS[blocks[i - 1]]) fireQuad(b, X, Y, Z, [e, 0, 0, e, 0, 16, e, H, 16, e, H, 0], layer, anim, sky);
  if (IGNITE_ODDS[blocks[i + PAD]]) fireQuad(b, X, Y, Z, [0, 0, 16 - e, 16, 0, 16 - e, 16, H, 16 - e, 0, H, 16 - e], layer, anim, sky);
  if (IGNITE_ODDS[blocks[i - PAD]]) fireQuad(b, X, Y, Z, [16, 0, e, 0, 0, e, 0, H, e, 16, H, e], layer, anim, sky);
  if (IGNITE_ODDS[blocks[i + PAD_AREA]]) {
    // Flames licking the underside of the block above.
    fireQuad(b, X, Y, Z, [0, 6, 16, 16, 6, 16, 16, 16, 0, 0, 16, 0], layer, anim, sky);
    fireQuad(b, X, Y, Z, [16, 6, 0, 0, 6, 0, 0, 16, 16, 16, 16, 16], layer, anim, sky);
  }
}

// --- Torches and beds -----------------------------------------------------------

/**
 * Emit a quad from four model-space corners (1/16 units, any orientation;
 * counter-clockwise seen from the front) and their UVs (texels, v up).
 */
function modelQuad(b: Builder, X: number, Y: number, Z: number, p: number[], uv: number[], layer: number, shade: number, sky: number, blk: number): void {
  for (let c = 0; c < 4; c++) b.vertex(X + p[c * 3], Y + p[c * 3 + 1], Z + p[c * 3 + 2], uv[c * 2], uv[c * 2 + 1], layer, 255, 255, 255, 0, shade, sky, blk);
  b.quad(false);
}

/** Rotate a model-space point about the block's vertical axis: local +x maps to (ox, oz). */
function yaw(p: number[], ox: number, oz: number): number[] {
  const out = p.slice();
  for (let c = 0; c < p.length; c += 3) {
    const lx = p[c] - 8, lz = p[c + 2] - 8;
    out[c] = 8 + lx * ox - lz * oz;
    out[c + 2] = 8 + lx * oz + lz * ox;
  }
  return out;
}

const TORCH_TILT = (-22.5 * Math.PI) / 180;
const WALL_OUT: Record<string, [number, number]> = { west: [1, 0], east: [-1, 0], north: [0, 1], south: [0, -1] };
const TORCH_ATTACH = new Array<string | null>(BLOCK_COUNT).fill(null);
for (const b of BLOCKS) if (b.renderType === 'torch') TORCH_ATTACH[b.id] = b.attach;

/**
 * Torch (vanilla template_torch / template_torch_wall): four planes carrying
 * the whole texture (only the 2-texel stick is opaque) plus a top cap and,
 * on walls, an underside. A wall torch stands at the wall, tilted 22.5
 * degrees away from it. Unshaded, like vanilla's "shade": false.
 */
function emitTorch(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const layer = FACE_TILES[id * 6 + 2];
  const [sky, blk] = cellLight(input.light, i);
  const X = x * 16, Y = y * 16, Z = z * 16;
  const attach = TORCH_ATTACH[id];
  // The model's four planes carry the whole texture, but only the stick's
  // two texel columns (7..8) and rows 6..15 are opaque: emit just that part.
  const lo = attach ? 3.5 : 0, hi = lo + 10, cx0 = attach ? -1 : 7, cx1 = attach ? 1 : 9, ox = attach ? 0 : 8;
  const side = [7, 0, 9, 0, 9, 10, 7, 10];
  const quads: [number[], number[]][] = [
    [[cx0, lo, 7, cx0, lo, 9, cx0, hi, 9, cx0, hi, 7], side], // west
    [[cx1, lo, 9, cx1, lo, 7, cx1, hi, 7, cx1, hi, 9], side], // east
    [[ox - 1, lo, 9, ox + 1, lo, 9, ox + 1, hi, 9, ox - 1, hi, 9], side], // south
    [[ox + 1, lo, 7, ox - 1, lo, 7, ox - 1, hi, 7, ox + 1, hi, 7], side], // north
    // top cap: texels (7..9, rows 6..8 from the top)
    [[cx0, hi, 9, cx1, hi, 9, cx1, hi, 7, cx0, hi, 7], [7, 8, 9, 8, 9, 10, 7, 10]],
  ];
  // The underside only shows on wall torches (rows 13..15).
  if (attach) quads.push([[cx0, lo, 7, cx1, lo, 7, cx1, lo, 9, cx0, lo, 9], [7, 1, 9, 1, 9, 3, 7, 3]]);
  const out = attach ? WALL_OUT[attach] : null;
  const cos = Math.cos(TORCH_TILT), sin = Math.sin(TORCH_TILT);
  for (const [p, uv] of quads) {
    let q = p;
    if (out) {
      // Tilt about (0, 3.5, 8) around z, then turn the east-facing model to face away from its wall.
      q = p.slice();
      for (let c = 0; c < 12; c += 3) {
        const dx = p[c], dy = p[c + 1] - 3.5;
        q[c] = dx * cos - dy * sin;
        q[c + 1] = 3.5 + dx * sin + dy * cos;
      }
      q = yaw(q, out[0], out[1]);
    }
    modelQuad(b, X, Y, Z, q, uv, layer, 255, sky, blk);
  }
}

const BED_INFO = new Int8Array(BLOCK_COUNT * 3); // [ox, oz] the local -z (head) direction, head flag
for (const b of BLOCKS) {
  if (b.renderType !== 'bed') continue;
  const [fx, fz] = FACING_STEP[b.facing ?? 'south'];
  BED_INFO[b.id * 3] = fx; BED_INFO[b.id * 3 + 1] = fz; BED_INFO[b.id * 3 + 2] = b.bedPart === 'head' ? 1 : 0;
}

/**
 * One half of a bed (vanilla BedRenderer shape): a 6-pixel mattress from 3
 * to 9 pixels up on two 3x3x3 legs at the outer corners. Modelled facing
 * north (head towards -z) and turned to the bed's facing. The face between
 * the halves is never drawn; outer faces against opaque blocks are culled.
 */
function emitBed(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const [sky, blk] = cellLight(light, i);
  const X = x * 16, Y = y * 16, Z = z * 16;
  const fx = BED_INFO[id * 3], fz = BED_INFO[id * 3 + 1], head = BED_INFO[id * 3 + 2] === 1;
  // Local +x maps to world (-fz, fx) when local -z maps to the facing (fx, fz).
  const ox = -fz, oz = fx;
  const top = FACE_TILES[id * 6 + 2], side = FACE_TILES[id * 6], t = { bottom: FACE_TILES[id * 6 + 3], footEnd: FACE_TILES[id * 6 + 4], headEnd: FACE_TILES[id * 6 + 5] };
  // World face index for a local face, and whether an opaque neighbour hides it.
  const worldFace = (f: number): number => {
    const n = NORMALS[f];
    const wx = n[0] * ox - n[2] * oz, wz = n[0] * oz + n[2] * ox;
    return wx > 0.5 ? 0 : wx < -0.5 ? 1 : n[1] > 0 ? 2 : n[1] < 0 ? 3 : wz > 0.5 ? 4 : 5;
  };
  const hidden = (f: number) => IS_OPAQUE[blocks[i + FRONT_OFFSET[worldFace(f)]]] === 1;
  const face = (f: number, box: number[], layer: number, uvFn: (px: number, py: number, pz: number) => [number, number]) => {
    const corners = CORNERS[f];
    const p: number[] = [], uv: number[] = [];
    for (let c = 0; c < 4; c++) {
      const k = corners[c];
      const px = k[0] ? box[3] : box[0], py = k[1] ? box[4] : box[1], pz = k[2] ? box[5] : box[2];
      p.push(px, py, pz);
      const [u, v] = uvFn(px, py, pz);
      uv.push(u, v);
    }
    modelQuad(b, X, Y, Z, yaw(p, ox, oz), uv, layer, Math.round(FACE_SHADE[worldFace(f)] * 255), sky, blk);
  };
  const m = [0, 3, 0, 16, 9, 16];
  // Top: texture top row towards the head. Sides: u runs towards the head (u = 16 at the head end).
  face(2, m, top, (px, _py, pz) => [px, 16 - pz]);
  face(3, m, t.bottom, (px, _py, pz) => [px, pz]);
  if (!hidden(0)) face(0, m, side, (_px, py, pz) => [16 - pz, py]);
  if (!hidden(1)) face(1, m, side, (_px, py, pz) => [16 - pz, py]);
  if (head && !hidden(5)) face(5, m, t.headEnd, (px, py) => [16 - px, py]);
  if (!head && !hidden(4)) face(4, m, t.footEnd, (px, py) => [px, py]);
  // Legs at the two outer corners of this half.
  const lz0 = head ? 0 : 13;
  for (const lx0 of [0, 13]) {
    const leg = [lx0, 0, lz0, lx0 + 3, 3, lz0 + 3];
    for (const f of [0, 1, 4, 5]) face(f, leg, t.bottom, (px, py, pz) => (f <= 1 ? [pz, py] : [px, py]));
    face(3, leg, t.bottom, (px, _py, pz) => [px, pz]);
  }
}

const CHEST_TILES = { side: tileIndex('chest_side'), half: tileIndex('chest_side_half'), top: tileIndex('chest_top'), topHalf: tileIndex('chest_top_half'), lock: tileIndex('chest_lock'), trapped: tileIndex('chest_lock_trapped') };
const COPPER_CHEST_TILES = COPPER_AGES.map((a) => { const t = (n: string) => tileIndex(`${a}copper_chest_${n}`); return { side: t('side'), half: t('side_half'), top: t('top'), topHalf: t('top_half'), lock: t('lock'), trapped: t('lock') }; });

/**
 * A chest (vanilla ChestModel): 14 pixels high and a pixel in from the edges
 * of its cell, with a metal lock on the front; a half of a double chest runs
 * on to its partner's side, where neither draws a face. Modelled facing north
 * and turned to its facing. The "half" tiles have no frame at their right end.
 */
function emitChest(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input;
  const st = CHEST_STATE[id]!;
  const [sky, blk] = cellLight(light, i);
  const X = x * 16, Y = y * 16, Z = z * 16;
  const [fx, fz] = FACING_STEP[st.facing];
  const ox = -fz, oz = fx; // local +x, clockwise of the front
  const shadeOf = (f: number): number => {
    const n = NORMALS[f];
    const wx = n[0] * ox - n[2] * oz, wz = n[0] * oz + n[2] * ox;
    return FACE_SHADE[wx > 0.5 ? 0 : wx < -0.5 ? 1 : n[1] > 0 ? 2 : n[1] < 0 ? 3 : wz > 0.5 ? 4 : 5];
  };
  const face = (f: number, box: number[], layer: number, uvFn: (px: number, py: number, pz: number) => [number, number]) => {
    const p: number[] = [], uv: number[] = [];
    for (const k of CORNERS[f]) {
      const px = k[0] ? box[3] : box[0], py = k[1] ? box[4] : box[1], pz = k[2] ? box[5] : box[2];
      p.push(px, py, pz);
      const [u, v] = uvFn(px, py, pz);
      uv.push(u, v);
    }
    modelQuad(b, X, Y, Z, yaw(p, ox, oz), uv, layer, Math.round(shadeOf(f) * 255), sky, blk);
  };
  const { type } = st;
  const m = [type === 'right' ? 0 : 1, 0, 1, type === 'left' ? 16 : 15, 14, 15];
  const T = st.age === undefined ? CHEST_TILES : COPPER_CHEST_TILES[st.age], wide = type === 'single' ? T.side : T.half, lid = type === 'single' ? T.top : T.topHalf;
  // The partner is at +x of a left half and at -x of a right one; flip the picture so its open end is there.
  const right = (px: number) => (type === 'right' ? 16 - px : px);
  face(5, m, wide, (px, py) => [type === 'single' ? 16 - px : right(px), py]);
  face(4, m, wide, (px, py) => [right(px), py]);
  if (type !== 'left') face(0, m, T.side, (_px, py, pz) => [16 - pz, py]);
  if (type !== 'right') face(1, m, T.side, (_px, py, pz) => [pz, py]);
  face(2, m, lid, (px, _py, pz) => [right(px), 16 - pz]);
  if (!IS_OPAQUE[blocks[i + FRONT_OFFSET[3]]]) face(3, m, lid, (px, _py, pz) => [right(px), pz]);
  // The lock, a pixel out of the front (half of it on each half of a double chest).
  const lock = st.trapped ? T.trapped : T.lock, lk = type === 'single' ? [7, 7, 0, 9, 11, 1] : type === 'left' ? [15, 7, 0, 16, 11, 1] : [0, 7, 0, 1, 11, 1];
  const at = (px: number) => (type === 'left' ? px - 8 : type === 'right' ? px + 8 : px);
  face(5, lk, lock, (px, py) => [16 - at(px), py]);
  if (type !== 'left') face(0, lk, lock, (_px, py, pz) => [10 - pz, py]);
  if (type !== 'right') face(1, lk, lock, (_px, py, pz) => [6 + pz, py]);
  face(2, lk, lock, (px, _py, pz) => [at(px), 11 - pz]);
  face(3, lk, lock, (px, _py, pz) => [at(px), 7 + pz]);
}

const BARREL_TOP = tileIndex('barrel_top'), BARREL_OPEN = tileIndex('barrel_top_open');
const ENDER_TILES = { side: tileIndex('ender_chest_side'), half: tileIndex('ender_chest_side'), top: tileIndex('ender_chest_top'), topHalf: tileIndex('ender_chest_top'), lock: tileIndex('ender_chest_lock'), trapped: tileIndex('ender_chest_lock') };
const INSIDE = { chest: tileIndex('chest_inside'), copper: tileIndex('copper_chest_inside'), ender: tileIndex('ender_chest_inside') };
const BOX_TURN: Record<string, readonly [number, number]> = { up: [0, 0], down: [2, 0], north: [1, 0], east: [1, 1], south: [1, 2], west: [1, 3] };

/** One that stands open: its lower part, or its lid by itself as if it were shut (Lids turns it). */
function emitOpened(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const [sky, blk] = cellLight(input.light, i), X = x * 16, Y = y * 16, Z = z * 16, lid = !!input.lid;
  const quad = (f: number, box: number[], turn: (p: number[]) => number[], layer: number, uvFn: (px: number, py: number, pz: number) => [number, number]) => {
    const p: number[] = [], uv: number[] = [];
    for (const k of CORNERS[f]) { const px = k[0] ? box[3] : box[0], py = k[1] ? box[4] : box[1], pz = k[2] ? box[5] : box[2]; p.push(px, py, pz); uv.push(...uvFn(px, py, pz)); }
    const n = turn([8 + NORMALS[f][0], 8 + NORMALS[f][1], 8 + NORMALS[f][2]]).map((v) => Math.round(v - 8));
    modelQuad(b, X, Y, Z, turn(p), uv, layer, Math.round(FACE_SHADE[n[0] > 0 ? 0 : n[0] < 0 ? 1 : n[1] > 0 ? 2 : n[1] < 0 ? 3 : n[2] > 0 ? 4 : 5] * 255), sky, blk);
  };
  const box = stOf(id, 'shulker_box');
  if (box) {
    const [qx, qy] = BOX_TURN[box.facing], turn = (p: number[]): number[] => { const o: number[] = []; for (let c = 0; c < p.length; c += 3) o.push(...turnPoint([p[c], p[c + 1], p[c + 2]], qx, qy)); return o; };
    const base = `${box.colour ? `${box.colour}_` : ''}shulker_box`, side = tileIndex(`${base}_side`), m = lid ? [0, 4, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16];
    for (const f of [0, 1, 4, 5]) quad(f, m, turn, side, (px, py, pz) => [f === 0 ? 16 - pz : f === 1 ? pz : f === 4 ? px : 16 - px, py]);
    quad(2, m, turn, lid ? tileIndex(`${base}_top`) : INSIDE.ender, (px, _py, pz) => [px, 16 - pz]);
    quad(3, m, turn, lid ? INSIDE.ender : tileIndex(`${base}_bottom`), (px, _py, pz) => [px, pz]);
    return;
  }
  const st = CHEST_STATE[id], facing = st?.facing ?? stOf(id, 'ender_chest')?.facing;
  if (!facing) return;
  const [fx, fz] = FACING_STEP[facing], turn = (p: number[]) => yaw(p, -fz, fx), type = st?.type ?? 'single';
  const T = !st ? ENDER_TILES : st.age === undefined ? CHEST_TILES : COPPER_CHEST_TILES[st.age], within = !st ? INSIDE.ender : st.age === undefined ? INSIDE.chest : INSIDE.copper;
  const m = [type === 'right' ? 0 : 1, lid ? 9 : 0, 1, type === 'left' ? 16 : 15, lid ? 14 : 9, 15], wide = type === 'single' ? T.side : T.half;
  const right = (px: number) => (type === 'right' ? 16 - px : px);
  quad(5, m, turn, wide, (px, py) => [type === 'single' ? 16 - px : right(px), py]);
  quad(4, m, turn, wide, (px, py) => [right(px), py]);
  if (type !== 'left') quad(0, m, turn, T.side, (_px, py, pz) => [16 - pz, py]);
  if (type !== 'right') quad(1, m, turn, T.side, (_px, py, pz) => [pz, py]);
  const top = type === 'single' ? T.top : T.topHalf;
  // (A half's picture of the inside goes on to its partner: its open end is drawn past the edge.)
  const inner = (px: number): number => (type === 'single' ? px : Math.min(13, right(px)));
  quad(2, m, turn, lid ? top : within, (px, _py, pz) => [lid ? right(px) : inner(px), 16 - pz]);
  quad(3, m, turn, lid ? within : top, (px, _py, pz) => [lid ? inner(px) : right(px), pz]);
  if (!lid) return;
  const lock = st?.trapped ? T.trapped : T.lock, lk = type === 'single' ? [7, 7, 0, 9, 11, 1] : type === 'left' ? [15, 7, 0, 16, 11, 1] : [0, 7, 0, 1, 11, 1];
  const at = (px: number) => (type === 'left' ? px - 8 : type === 'right' ? px + 8 : px);
  quad(5, lk, turn, lock, (px, py) => [16 - at(px), py]);
  quad(4, lk, turn, lock, (px, py) => [at(px), py]);
  if (type !== 'left') quad(0, lk, turn, lock, (_px, py, pz) => [10 - pz, py]);
  if (type !== 'right') quad(1, lk, turn, lock, (_px, py, pz) => [6 + pz, py]);
  quad(2, lk, turn, lock, (px, _py, pz) => [at(px), 11 - pz]);
  quad(3, lk, turn, lock, (px, _py, pz) => [at(px), 7 + pz]);
}

// --- Redstone ----------------------------------------------------------------

const DUST = { dot: tileIndex('redstone_dust_dot'), lines: [tileIndex('redstone_dust_line0'), tileIndex('redstone_dust_line1')] }, THREAD = tileIndex('tripwire');
/** The padded section, as the rules of redstone ask for its blocks. */
const around: SignalReader & { blocks: Uint16Array } = { blocks: new Uint16Array(0), getBlock(x, y, z) { return this.blocks[padIndex(x, y, z)] ?? AIR; } };

/** Dust on the ground: lines to the sides it is joined to and up the blocks it climbs, a heap where they meet (vanilla redstone_dust_side, _dot and _up). */
function emitWire(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  around.blocks = input.blocks;
  const shape = wireShape(around, x, y, z, (RS_STATE[id] as { dot: boolean }).dot), on = shape & 15, c = dustColour(POWER_IN[id]);
  const [sky, blk] = cellLight(input.light, i), X = x * 16, Y = y * 16, Z = z * 16, r = c >> 16, g = (c >> 8) & 255, u = c & 255;
  const put = (layer: number, p: number[], uv: number[]) => {
    for (let k = 0; k < 4; k++) b.vertex(X + p[k * 3], Y + p[k * 3 + 1], Z + p[k * 3 + 2], uv[k * 2], uv[k * 2 + 1], layer, r, g, u, 0, 255, sky, blk);
    b.quad(false);
    b.backFace();
  };
  const flat = (layer: number, x0: number, z0: number, x1: number, z1: number, along: boolean) => put(layer, [x0, 0.25, z1, x1, 0.25, z1, x1, 0.25, z0, x0, 0.25, z0],
    along ? [z1, x0, z1, x1, z0, x1, z0, x0] : [x0, 16 - z1, x1, 16 - z1, x1, 16 - z0, x0, 16 - z0]);
  const [NS, EW] = DUST.lines;
  if (on & 3) flat(EW, on & 2 ? 0 : 8, 0, on & 1 ? 16 : 8, 16, true);
  if (on & 12) flat(NS, 0, on & 8 ? 0 : 8, 16, on & 4 ? 16 : 8, false);
  if (on !== 3 && on !== 12) flat(DUST.dot, 0, 0, 16, 16, false);
  if (shape & 16) put(NS, [15.75, 0, 0, 15.75, 0, 16, 15.75, 16, 16, 15.75, 16, 0], [0, 0, 16, 0, 16, 16, 0, 16]);
  if (shape & 32) put(NS, [0.25, 0, 16, 0.25, 0, 0, 0.25, 16, 0, 0.25, 16, 16], [0, 0, 16, 0, 16, 16, 0, 16]);
  if (shape & 64) put(NS, [16, 0, 15.75, 0, 0, 15.75, 0, 16, 15.75, 16, 16, 15.75], [0, 0, 16, 0, 16, 16, 0, 16]);
  if (shape & 128) put(NS, [0, 0, 0.25, 16, 0, 0.25, 16, 16, 0.25, 0, 16, 0.25], [0, 0, 16, 0, 16, 16, 0, 16]);
}

/** A string across the ground, to the strings and hooks beside it. */
function emitString(b: Builder, _id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input, [sky, blk] = cellLight(light, i);
  const joins = (f: number, facing: string) => { const n = blocks[i + FRONT_OFFSET[f]]; return KIND[n] === STRING || (KIND[n] === HOOK && (RS_STATE[n] as { facing: string }).facing === facing); };
  const e = joins(0, 'west'), w = joins(1, 'east'), s = joins(4, 'north'), n = joins(5, 'south');
  const line = (x0: number, z0: number, x1: number, z1: number) => { boxFace(b, 2, x, y, z, [x0, 0, z0, x1, 1.5, z1], THREAD, 255, sky, blk); b.backFace(); };
  if (e || w) line(w || !(n || s) ? 0 : 7.75, 7.75, e || !(n || s) ? 16 : 8.25, 8.25);
  if (n || s || !(e || w)) line(7.75, n || !(e || w) ? 0 : 7.75, 8.25, s || !(e || w) ? 16 : 8.25);
}

/** A block with a shape of its own (models.ts), already turned and cut into quads. */
function emitModel(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input, [sky, blk] = cellLight(light, i);
  for (const q of (input.shortArm && SHORT_QUADS[id]) || MODEL_QUADS[id]!) {
    let s = sky, l = blk;
    if (q.cull >= 0) {
      const fi = i + FRONT_OFFSET[q.cull];
      if (IS_OPAQUE[blocks[fi]]) continue;
      [s, l] = cellLight(light, fi);
      s = Math.max(s, sky); l = Math.max(l, blk);
    }
    const [nx, ny, nz] = q.n, layer = tileIndex(q.tile), shade = q.glow ? 255 : Math.round(255 * (0.6 * nx * nx + (ny > 0 ? 1 : 0.5) * ny * ny + 0.8 * nz * nz));
    for (let k = 0; k < 4; k++) b.vertex(x * 16 + q.p[k * 3], y * 16 + q.p[k * 3 + 1], z * 16 + q.p[k * 3 + 2], q.uv[k * 2], q.uv[k * 2 + 1], layer, 255, 255, 255, LAYER_ANIM[layer], shade, s, q.glow ? 255 : l);
    b.quad(false);
    if (q.both) b.backFace();
  }
}

/** Slime and honey: a cube one sees into, with a core (vanilla slime_block, honey_block). */
function emitJelly(ob: Builder, wb: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light } = input, [sky, blk] = cellLight(light, i), slime = (RS_STATE[id] as { kind: string }).kind === 'slime';
  const core = slime ? [3, 3, 3, 13, 13, 13] : [1, 1, 1, 15, 15, 15], cell = [0, 0, 0, 16, 16, 16];
  // (Honey's core shows its underside everywhere.)
  for (let f = 0; f < 6; f++) boxFace(slime ? ob : wb, f, x, y, z, core, FACE_TILES[id * 6 + 3], 255, sky, blk);
  for (let f = 0; f < 6; f++) {
    const fi = i + FRONT_OFFSET[f];
    if (IS_OPAQUE[blocks[fi]] || blocks[fi] === id) continue;
    const [s, l] = cellLight(light, fi);
    boxFace(wb, f, x, y, z, cell, FACE_TILES[id * 6 + f], 255, s, l);
  }
}

// --- Fluids ------------------------------------------------------------------

/** Surface height of a fluid cell in 1/16 units: sources 8/9, flowing (8 - level)/9. */
function fluidHeight(id: number): number {
  const l = FLUID_LEVEL[id];
  return l === 0 || l >= 8 ? 8 / 9 : (8 - l) / 9;
}

/** Height of a fluid surface corner shared by the four cells around it (vanilla averaging). */
function cornerHeight(blocks: Uint16Array, kind: number, cells: number[]): number {
  let sum = 0, w = 0;
  for (const c of cells) {
    const n = blocks[c];
    if (FLUID_KIND[n] === kind) {
      if (FLUID_KIND[blocks[c + PAD_AREA]] === kind) return 1;
      const h = fluidHeight(n);
      if (h >= 0.8) { sum += h * 10; w += 10; } else { sum += h; w += 1; }
    } else if (!IS_SOLID[n]) {
      w += 1;
    }
  }
  return w > 0 ? sum / w : 0;
}

const fluidCorner = [0, 0, 0, 0];

function emitLiquid(b: Builder, id: number, x: number, y: number, z: number, i: number, input: MeshInput): void {
  const { blocks, light, biomes } = input;
  const kind = FLUID_KIND[id];
  const lava = kind === FLUID_LAVA;
  if (lava) { tint[0] = tint[1] = tint[2] = 255; } else {
    if (caveWater < 0) caveWater = waterOfCave(input);
    if (caveWater) { const c = biomeById(caveWater).waterColor; tint[0] = c >> 16; tint[1] = c >> 8 & 255; tint[2] = c & 255; } else tintFor(5, biomes, x, z, tint);
  }
  // Lava is animated: the tint alpha carries its frame count (water's flags its own shading).
  const ta = lava ? LAYER_ANIM[FACE_TILES[id * 6 + 2]] : 255;
  b.reserve(6);
  const above = blocks[i + PAD_AREA];
  const covered = FLUID_KIND[above] === kind;
  // Corner heights in 1/16 units for corners (x0z0, x1z0, x1z1, x0z1).
  if (covered) {
    fluidCorner[0] = fluidCorner[1] = fluidCorner[2] = fluidCorner[3] = 16;
  } else {
    const xm = i - 1, xp = i + 1, zm = i - PAD, zp = i + PAD;
    fluidCorner[0] = Math.round(16 * cornerHeight(blocks, kind, [i, xm, zm, zm - 1]));
    fluidCorner[1] = Math.round(16 * cornerHeight(blocks, kind, [i, xp, zm, zm + 1]));
    fluidCorner[2] = Math.round(16 * cornerHeight(blocks, kind, [i, xp, zp, zp + 1]));
    fluidCorner[3] = Math.round(16 * cornerHeight(blocks, kind, [i, xm, zp, zp - 1]));
  }
  const heightAt = (cx: number, cz: number) => fluidCorner[cx ? (cz ? 2 : 1) : (cz ? 3 : 0)];
  for (let f = 0; f < 6; f++) {
    const fi = i + FRONT_OFFSET[f];
    const n = blocks[fi];
    if (f === 2) {
      if (covered) continue;
    } else {
      if (FLUID_KIND[n] === kind || IS_OPAQUE[n]) continue;
      if (f === 3 && IS_SOLID[n]) continue;
    }
    const layer = FACE_TILES[id * 6 + f];
    const l = f === 2 ? light[i + PAD_AREA] : light[fi];
    const own = light[i];
    const sky = Math.max(l >> 4, own >> 4) * 17;
    const blk = lava ? 255 : Math.max(l & 15, own & 15) * 17;
    const shade = lava ? 255 : Math.round(FACE_SHADE[f] * 255);
    const corners = CORNERS[f];
    for (let c = 0; c < 4; c++) {
      const k = corners[c];
      const py = k[1] === 1 ? heightAt(k[0], k[2]) : 0;
      const v = f === 2 || f === 3 ? UVS[c][1] * 16 : py;
      b.vertex((x + k[0]) * 16, y * 16 + py, (z + k[2]) * 16, UVS[c][0] * 16, v, layer, tint[0], tint[1], tint[2], ta, shade, sky, blk);
    }
    b.quad(f === 2 && fluidCorner[0] + fluidCorner[2] < fluidCorner[1] + fluidCorner[3]);
    // Water surfaces are seen from inside the water too.
    if (!lava) b.backFace();
  }
}

// --- Visibility (cave culling) ----------------------------------------------

const visQueue = new Int16Array(4096);
const visSeen = new Uint8Array(4096);

/**
 * Which pairs of section faces can see each other through non-opaque blocks
 * (Minecraft's VisGraph). Query the result with `facesConnect`.
 */
export function computeVisibility(blocks: Uint16Array): number {
  let opaqueCount = 0;
  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) {
    const row = padIndex(0, y, z);
    for (let x = 0; x < 16; x++) {
      const op = IS_OPAQUE[blocks[row + x]];
      visSeen[(y << 8) | (z << 4) | x] = op;
      opaqueCount += op;
    }
  }
  // Few opaque blocks cannot separate any faces (a wall needs at least 256).
  if (opaqueCount < 256) return FULL_VIS;
  let vis = 0;
  for (let start = 0; start < 4096; start++) {
    if (visSeen[start]) continue;
    let faces = 0, qh = 0, qt = 0;
    visQueue[qt++] = start;
    visSeen[start] = 1;
    while (qh < qt) {
      const c = visQueue[qh++];
      const x = c & 15, z = (c >> 4) & 15, y = c >> 8;
      if (x === 15) faces |= 1; else if (!visSeen[c + 1]) { visSeen[c + 1] = 1; visQueue[qt++] = c + 1; }
      if (x === 0) faces |= 2; else if (!visSeen[c - 1]) { visSeen[c - 1] = 1; visQueue[qt++] = c - 1; }
      if (y === 15) faces |= 4; else if (!visSeen[c + 256]) { visSeen[c + 256] = 1; visQueue[qt++] = c + 256; }
      if (y === 0) faces |= 8; else if (!visSeen[c - 256]) { visSeen[c - 256] = 1; visQueue[qt++] = c - 256; }
      if (z === 15) faces |= 16; else if (!visSeen[c + 16]) { visSeen[c + 16] = 1; visQueue[qt++] = c + 16; }
      if (z === 0) faces |= 32; else if (!visSeen[c - 16]) { visSeen[c - 16] = 1; visQueue[qt++] = c - 16; }
    }
    for (let a = 0; a < 6; a++) {
      if (!(faces & (1 << a))) continue;
      for (let b = a + 1; b < 6; b++) if (faces & (1 << b)) vis |= 1 << PAIR_BIT[a * 6 + b];
    }
    if (vis === FULL_VIS) break;
  }
  return vis;
}

/** True when faces a and b (a != b) of a section with visibility `vis` connect. */
export function facesConnect(vis: number, a: number, b: number): boolean {
  return (vis & (1 << PAIR_BIT[a * 6 + b])) !== 0;
}

/** True when a section has nothing to draw without running the mesher. */
export function isTriviallyEmpty(blocks: Uint16Array): boolean {
  for (let y = 0; y < SECTION_SIZE; y++) for (let z = 0; z < SECTION_SIZE; z++) {
    const i = padIndex(0, y, z);
    for (let x = 0; x < SECTION_SIZE; x++) if (blocks[i + x] !== AIR) return false;
  }
  return true;
}
