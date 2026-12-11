import { SECTION_SIZE, WORLD_HEIGHT } from '../world/constants';
import {
  AIR, BLOCKS, BLOCK_COUNT, IS_AO, IS_OPAQUE, RENDER_TYPE, RT_CROSS, RT_LIQUID, RT_NONE,
} from '../world/blocks';
import { BIRCH_FOLIAGE, SPRUCE_FOLIAGE, biomeById } from '../world/biomes';
import { FACE_TILES } from './tiles';

/**
 * Chunk-section mesher.
 *
 * Input is a padded 18x18x18 copy of the section (1 block border from the
 * neighbouring sections) so faces on section borders are culled correctly and
 * ambient occlusion / smooth lighting is seamless.
 *
 * Vertex format (18 bytes/vertex, all integer attributes):
 *   position  Uint16 x3  block coords * 16 relative to section origin
 *   tex       Uint8  x4  u*16, v*16, layer (lo, hi)
 *   tint      Uint8  x4  biome tint RGB (normalised), unused
 *   light     Uint8  x4  face shade * AO, sky light, block light (future), unused
 */
export const PAD = SECTION_SIZE + 2; // 18
export const PAD_AREA = PAD * PAD;
export const PAD_VOLUME = PAD * PAD * PAD;

export interface MeshInput {
  blocks: Uint16Array; // PAD_VOLUME, index padIndex(x,y,z) with x,y,z in [-1,16]
  heights: Uint16Array; // PAD_AREA opaque heightmap of the 18x18 columns
  biomes: Uint8Array; // PAD_AREA
  sectionY: number;
  fancyLeaves: boolean;
  smoothLighting: boolean;
}

export interface MeshData {
  position: Uint16Array;
  tex: Uint8Array;
  tint: Uint8Array;
  light: Uint8Array;
  index: Uint16Array | Uint32Array;
  vertexCount: number;
}

export interface MeshResult {
  opaque: MeshData | null;
  water: MeshData | null;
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
const FACE_SHADE = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8];
const AO_CURVE = [1.0, 0.78, 0.62, 0.5];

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
const TINT_KIND = new Uint8Array(BLOCK_COUNT); // 0 none,1 grass,2 foliage,3 birch,4 spruce
for (const b of BLOCKS) {
  IS_LEAVES[b.id] = b.renderType === 'cutout' && b.name.endsWith('_leaves') ? 1 : 0;
  CULLS_SELF[b.id] = b.cullsSelf ? 1 : 0;
  TINT_KIND[b.id] = ['none', 'grass', 'foliage', 'birch', 'spruce'].indexOf(b.tint);
}

// --- Output buffers ----------------------------------------------------------
class Builder {
  position: Uint16Array;
  tex: Uint8Array;
  tint: Uint8Array;
  light: Uint8Array;
  index: Uint32Array;
  vc = 0;
  ic = 0;
  constructor(maxQuads: number) {
    this.position = new Uint16Array(maxQuads * 12);
    this.tex = new Uint8Array(maxQuads * 16);
    this.tint = new Uint8Array(maxQuads * 16);
    this.light = new Uint8Array(maxQuads * 16);
    this.index = new Uint32Array(maxQuads * 6);
  }
  reset(): void { this.vc = 0; this.ic = 0; }
  vertex(px: number, py: number, pz: number, u: number, v: number, layer: number, tr: number, tg: number, tb: number, shade: number, sky: number): void {
    const i = this.vc++;
    this.position[i * 3] = px; this.position[i * 3 + 1] = py; this.position[i * 3 + 2] = pz;
    this.tex[i * 4] = u; this.tex[i * 4 + 1] = v; this.tex[i * 4 + 2] = layer & 255; this.tex[i * 4 + 3] = layer >> 8;
    this.tint[i * 4] = tr; this.tint[i * 4 + 1] = tg; this.tint[i * 4 + 2] = tb; this.tint[i * 4 + 3] = 255;
    this.light[i * 4] = shade; this.light[i * 4 + 1] = sky; this.light[i * 4 + 2] = 0; this.light[i * 4 + 3] = 255;
  }
  quad(flip: boolean): void {
    const b = this.vc - 4;
    const ix = this.index;
    let c = this.ic;
    if (flip) { ix[c++] = b + 1; ix[c++] = b + 2; ix[c++] = b + 3; ix[c++] = b + 1; ix[c++] = b + 3; ix[c++] = b; }
    else { ix[c++] = b; ix[c++] = b + 1; ix[c++] = b + 2; ix[c++] = b; ix[c++] = b + 2; ix[c++] = b + 3; }
    this.ic = c;
  }
  finish(): MeshData | null {
    if (this.vc === 0) return null;
    const n = this.vc;
    const index = n > 65535 ? this.index.slice(0, this.ic) : Uint16Array.from(this.index.subarray(0, this.ic));
    return {
      position: this.position.slice(0, n * 3),
      tex: this.tex.slice(0, n * 4),
      tint: this.tint.slice(0, n * 4),
      light: this.light.slice(0, n * 4),
      index,
      vertexCount: n,
    };
  }
}

const MAX_QUADS = SECTION_SIZE * SECTION_SIZE * SECTION_SIZE * 6;
let opaqueBuilder: Builder | null = null;
let waterBuilder: Builder | null = null;
const skyLight = new Uint8Array(PAD_VOLUME);
const queue = new Int32Array(PAD_VOLUME * 6);

/**
 * Approximate sky light inside the padded volume: cells at or above the
 * column's opaque height receive full light, which then spreads (decreasing
 * by one per block) into covered cells. A full cross-chunk light engine with
 * block light sources replaces this when light-emitting blocks arrive.
 */
function computeSkyLight(input: MeshInput): void {
  const { blocks, heights } = input;
  const baseY = input.sectionY * SECTION_SIZE;
  let qh = 0, qt = 0;
  for (let py = 0; py < PAD; py++) {
    const y = baseY + py - 1;
    for (let pz = 0; pz < PAD; pz++) {
      for (let px = 0; px < PAD; px++) {
        const i = (py * PAD + pz) * PAD + px;
        if (IS_OPAQUE[blocks[i]]) { skyLight[i] = 0; continue; }
        if (y >= WORLD_HEIGHT || y >= heights[pz * PAD + px]) {
          skyLight[i] = 15;
          queue[qt++] = i;
        } else skyLight[i] = 0;
      }
    }
  }
  while (qh < qt) {
    const i = queue[qh++];
    const l = skyLight[i] - 1;
    if (l <= 0) continue;
    const px = i % PAD, pz = Math.floor(i / PAD) % PAD, py = Math.floor(i / PAD_AREA);
    if (px > 0) spread(i - 1, l);
    if (px < PAD - 1) spread(i + 1, l);
    if (pz > 0) spread(i - PAD, l);
    if (pz < PAD - 1) spread(i + PAD, l);
    if (py > 0) spread(i - PAD_AREA, l);
    if (py < PAD - 1) spread(i + PAD_AREA, l);
  }
  function spread(j: number, l: number): void {
    if (skyLight[j] >= l || IS_OPAQUE[blocks[j]]) return;
    skyLight[j] = l;
    queue[qt++] = j;
  }
}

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
    const c = kind === 1 ? bio.grassColor : bio.foliageColor;
    r += (c >> 16) & 255; g += (c >> 8) & 255; b += c & 255;
  }
  out[0] = Math.round(r / 9); out[1] = Math.round(g / 9); out[2] = Math.round(b / 9);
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
const cornerLight = [0, 0, 0, 0];
const cornerShade = [0, 0, 0, 0];

export function meshSection(input: MeshInput): MeshResult {
  opaqueBuilder ??= new Builder(MAX_QUADS);
  waterBuilder ??= new Builder(MAX_QUADS);
  const ob = opaqueBuilder, wb = waterBuilder;
  ob.reset(); wb.reset();
  const { blocks, biomes, fancyLeaves, smoothLighting } = input;
  computeSkyLight(input);

  for (let y = 0; y < SECTION_SIZE; y++) {
    for (let z = 0; z < SECTION_SIZE; z++) {
      let i = padIndex(0, y, z);
      for (let x = 0; x < SECTION_SIZE; x++, i++) {
        const id = blocks[i];
        const rt = RENDER_TYPE[id];
        if (rt === RT_NONE) continue;
        if (rt === RT_CROSS) {
          emitCross(ob, id, x, y, z, i, biomes);
          continue;
        }
        if (rt === RT_LIQUID) {
          emitLiquid(wb, id, x, y, z, i, blocks);
          continue;
        }
        // cube or cutout
        tintFor(TINT_KIND[id], biomes, x, z, tint);
        for (let f = 0; f < 6; f++) {
          const fi = i + FRONT_OFFSET[f];
          const n = blocks[fi];
          if (!shouldDrawFace(id, n, fancyLeaves)) continue;
          const layer = FACE_TILES[id * 6 + f];
          const ao = AO_OFFSETS[f];
          const fs = FACE_SHADE[f];
          for (let c = 0; c < 4; c++) {
            if (smoothLighting) {
              const s1 = fi + ao[c * 3], s2 = fi + ao[c * 3 + 1], cc = fi + ao[c * 3 + 2];
              const o1 = IS_AO[blocks[s1]], o2 = IS_AO[blocks[s2]], oc = IS_AO[blocks[cc]];
              const occ = o1 && o2 ? 3 : o1 + o2 + oc;
              // Smooth light: average of the non-opaque cells around the vertex.
              let sum = skyLight[fi], cnt = 1;
              if (!IS_OPAQUE[blocks[s1]]) { sum += skyLight[s1]; cnt++; }
              if (!IS_OPAQUE[blocks[s2]]) { sum += skyLight[s2]; cnt++; }
              if (!(o1 && o2) && !IS_OPAQUE[blocks[cc]]) { sum += skyLight[cc]; cnt++; }
              cornerLight[c] = Math.round((sum / cnt) * 17);
              cornerShade[c] = Math.round(fs * AO_CURVE[occ] * 255);
            } else {
              cornerLight[c] = skyLight[fi] * 17;
              cornerShade[c] = Math.round(fs * 255);
            }
          }
          const corners = CORNERS[f];
          for (let c = 0; c < 4; c++) {
            const k = corners[c];
            ob.vertex((x + k[0]) * 16, (y + k[1]) * 16, (z + k[2]) * 16, UVS[c][0] * 16, UVS[c][1] * 16, layer,
              tint[0], tint[1], tint[2], cornerShade[c], cornerLight[c]);
          }
          const b0 = cornerShade[0] * (cornerLight[0] + 1), b1 = cornerShade[1] * (cornerLight[1] + 1);
          const b2 = cornerShade[2] * (cornerLight[2] + 1), b3 = cornerShade[3] * (cornerLight[3] + 1);
          ob.quad(b0 + b2 < b1 + b3);
        }
      }
    }
  }
  return { opaque: ob.finish(), water: wb.finish() };
}

function emitCross(b: Builder, id: number, x: number, y: number, z: number, i: number, biomes: Uint8Array): void {
  tintFor(TINT_KIND[id], biomes, x, z, tint);
  const layer = FACE_TILES[id * 6 + 2];
  const sky = skyLight[i] * 17;
  const lo = 2, hi = 14; // inset like the vanilla cross model
  const X = x * 16, Y = y * 16, Z = z * 16;
  const planes = [
    [[lo, lo], [hi, hi]],
    [[lo, hi], [hi, lo]],
  ];
  for (const [[ax, az], [bx, bz]] of planes) {
    for (let side = 0; side < 2; side++) {
      const p0 = side === 0 ? [ax, az] : [bx, bz];
      const p1 = side === 0 ? [bx, bz] : [ax, az];
      b.vertex(X + p0[0], Y, Z + p0[1], 0, 0, layer, tint[0], tint[1], tint[2], 255, sky);
      b.vertex(X + p1[0], Y, Z + p1[1], 16, 0, layer, tint[0], tint[1], tint[2], 255, sky);
      b.vertex(X + p1[0], Y + 16, Z + p1[1], 16, 16, layer, tint[0], tint[1], tint[2], 255, sky);
      b.vertex(X + p0[0], Y + 16, Z + p0[1], 0, 16, layer, tint[0], tint[1], tint[2], 255, sky);
      b.quad(false);
    }
  }
}

const LIQUID_TOP = 14; // 14/16 block

function emitLiquid(b: Builder, id: number, x: number, y: number, z: number, i: number, blocks: Uint16Array): void {
  const above = blocks[i + PAD_AREA];
  const topH = above === id ? 16 : LIQUID_TOP;
  for (let f = 0; f < 6; f++) {
    const fi = i + FRONT_OFFSET[f];
    const n = blocks[fi];
    if (n === id || IS_OPAQUE[n]) continue;
    if (f === 3 && RENDER_TYPE[n] !== RT_NONE && RENDER_TYPE[n] !== RT_CROSS) continue;
    const layer = FACE_TILES[id * 6 + f];
    const sky = skyLight[fi] * 17;
    const shade = Math.round(FACE_SHADE[f] * 255);
    const corners = CORNERS[f];
    for (let c = 0; c < 4; c++) {
      const k = corners[c];
      const py = k[1] === 1 ? topH : 0;
      b.vertex((x + k[0]) * 16, y * 16 + py, (z + k[2]) * 16, UVS[c][0] * 16, k[1] === 1 && f !== 2 ? topH : UVS[c][1] * 16, layer,
        255, 255, 255, shade, sky);
    }
    b.quad(false);
  }
}

/** True when a section has nothing to draw without running the mesher. */
export function isTriviallyEmpty(blocks: Uint16Array): boolean {
  for (let y = 0; y < SECTION_SIZE; y++) for (let z = 0; z < SECTION_SIZE; z++) {
    const i = padIndex(0, y, z);
    for (let x = 0; x < SECTION_SIZE; x++) if (blocks[i + x] !== AIR) return false;
  }
  return true;
}

