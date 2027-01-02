import * as THREE from 'three';
import { tilePixels } from './TexturePainter';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_ROT, FACE_SOUTH, FACE_TILES, FACE_UP, FACE_WEST, TILE_SIZE, tileIndex } from './tiles';
import { flatIcon, getItem, iconTinted } from '../inventory/items';
import { BLOCKS, BLOCK_BOXES, CHEST_STATE, type BlockDef, type ChestState } from '../world/blocks';
import { COPPER_AGES } from '../world/copperBlocks';
import { BIRCH_FOLIAGE, SPRUCE_FOLIAGE, PLAINS, biomeById } from '../world/biomes';
import { FOIL_GLSL, FOIL_TIME, GAMMA_GLSL } from './materials';
import { ATLAS_GLSL, type ChunkUniforms } from './materials';

/**
 * 3D models of items, used for dropped items and the item in the player's
 * hand. Blocks become small textured cubes; flat items (tools, food, plants)
 * become sprites extruded one texel deep with a side face on every opaque
 * edge pixel (vanilla ItemModelGenerator), so they read as solid objects.
 *
 * Geometry is in model units of one block: cubes span [-0.5, 0.5]^3 and
 * sprites [-0.5, 0.5]^2 x [-1/32, 1/32]. Each model is built once and cached.
 */
export interface ItemModel {
  geometry: THREE.BufferGeometry;
  /** True for block cubes, false for flat sprites. */
  cube: boolean;
  /** A plate or a carpet: held higher, or nobody would see it. */
  thin?: boolean;
  /** The shape as it lies on the ground, where it differs. */
  ground?: THREE.BufferGeometry;
}

const cache = new Map<string, ItemModel>();

function tintColor(def: BlockDef): [number, number, number] {
  let c = def.dye ?? 0xffffff;
  if (def.dye === null) switch (def.tint) {
    case 'grass': c = biomeById(PLAINS).grassColor; break;
    case 'foliage': c = biomeById(PLAINS).foliageColor; break;
    case 'birch': c = BIRCH_FOLIAGE; break;
    case 'spruce': c = SPRUCE_FOLIAGE; break;
    case 'water': c = biomeById(PLAINS).waterColor; break;
  }
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}

class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  uvl: number[] = [];
  tint: number[] = [];
  idx: number[] = [];

  /**
   * A quad with corners a, b, c, d (counter-clockwise seen from outside) and
   * matching UVs in image space ((0,0) is the tile's top-left texel). The
   * atlas stores tiles bottom-up for WebGL, so v is flipped here.
   */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv: number[][], layer: number, tint: number[]): void {
    const base = this.pos.length / 3;
    for (const [i, p] of [a, b, c, d].entries()) {
      this.pos.push(p[0], p[1], p[2]);
      this.nrm.push(n[0], n[1], n[2]);
      this.uvl.push(uv[i][0], 1 - uv[i][1], layer);
      this.tint.push(tint[0], tint[1], tint[2]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uvl', new THREE.Float32BufferAttribute(this.uvl, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A chest: the box a pixel in from the edges, 14 pixels high, with its lock on the front (vanilla ChestModel). */
export const chestTiles = (st: ChestState): [lock: string, top: string, side: string] => st.age === undefined ? [st.trapped ? 'chest_lock_trapped' : 'chest_lock', 'chest_top', 'chest_side'] : (['lock', 'top', 'side'] as const).map((n) => `${COPPER_AGES[st.age!]}copper_chest_${n}`) as [string, string, string];
function chestModel([lock, top, side] = ['chest_lock', 'chest_top', 'chest_side']): THREE.BufferGeometry {
  const b = new Builder(), white = [1, 1, 1];
  /** A box in pixels from the cell's corner; `uv` gives a face's picture as [u0, v0, u1, v1] in pixels from the top left. */
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layers: [top: string, side: string], uv: { top: number[]; side: number[]; end: number[] }) => {
    const p = (x: number, y: number, z: number) => [x / 16 - 0.5, y / 16 - 0.5, z / 16 - 0.5];
    const q = ([u0, v0, u1, v1]: number[]) => [[u0 / 16, v1 / 16], [u1 / 16, v1 / 16], [u1 / 16, v0 / 16], [u0 / 16, v0 / 16]];
    const T = tileIndex(layers[0]), L = tileIndex(layers[1]);
    b.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), [0, 1, 0], q(uv.top), T, white);
    b.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), [0, -1, 0], q(uv.top), T, white);
    b.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1], q(uv.side), L, white);
    b.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), [0, 0, -1], q(uv.side), L, white);
    b.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), [1, 0, 0], q(uv.end), L, white);
    b.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), [-1, 0, 0], q(uv.end), L, white);
  };
  box(1, 0, 1, 15, 14, 15, [top, side], { top: [1, 1, 15, 15], side: [1, 2, 15, 16], end: [1, 2, 15, 16] });
  box(7, 7, 15, 9, 11, 16, [lock, lock], { top: [7, 5, 9, 6], side: [7, 5, 9, 9], end: [6, 5, 7, 9] });
  return b.build();
}

/** A block made of boxes, as it stands in the world, or of others with its pictures. */
function boxesModel(id: number, as?: readonly [number, number, number, number, number, number]): THREE.BufferGeometry {
  const b = new Builder(), white = [1, 1, 1], p = (x: number, y: number, z: number) => [x / 16 - 0.5, y / 16 - 0.5, z / 16 - 0.5];
  const q = (u0: number, v0: number, u1: number, v1: number) => [[u0 / 16, v1 / 16], [u1 / 16, v1 / 16], [u1 / 16, v0 / 16], [u0 / 16, v0 / 16]];
  for (const { box, tiles } of BLOCK_BOXES[id]!) {
    const [x0, y0, z0, x1, y1, z1] = as ?? box;
    const [e, w, u, d, s, n] = tiles.map((t) => (t ? tileIndex(t) : -1));
    if (u >= 0) b.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), [0, 1, 0], q(x0, z0, x1, z1), u, white);
    if (d >= 0) b.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), [0, -1, 0], q(x0, 16 - z1, x1, 16 - z0), d, white);
    if (s >= 0) b.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1], q(x0, 16 - y1, x1, 16 - y0), s, white);
    if (n >= 0) b.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), [0, 0, -1], q(16 - x1, 16 - y1, 16 - x0, 16 - y0), n, white);
    if (e >= 0) b.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), [1, 0, 0], q(16 - z1, 16 - y1, 16 - z0, 16 - y0), e, white);
    if (w >= 0) b.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), [-1, 0, 0], q(z0, 16 - y1, z1, 16 - y0), w, white);
  }
  return b.build();
}

/**
 * The shield (vanilla ShieldModel as its item renderer places it): a plate of
 * 12 x 22 pixels with a grip behind it, hanging down and to the left of the
 * item's own middle, which is where the fist goes.
 */
function shieldModel(): THREE.BufferGeometry {
  const b = new Builder(), white = [1, 1, 1], p = (x: number, y: number, z: number) => [(x - 8) / 16, (y - 8) / 16, (z - 8) / 16];
  const q = (u0: number, v0: number, u1: number, v1: number) => [[u0 / 16, v1 / 16], [u1 / 16, v1 / 16], [u1 / 16, v0 / 16], [u0 / 16, v0 / 16]];
  const T = (n: string) => tileIndex(`shield_${n}`);
  for (const [y0, y1, half] of [[0, 11, 'top'], [-11, 0, 'bottom']] as const) {
    const f = T(`front_${half}`), k = T(`back_${half}`);
    b.quad(p(-6, y0, 2), p(6, y0, 2), p(6, y1, 2), p(-6, y1, 2), [0, 0, 1], q(0, 0, 12, 11), f, white);
    b.quad(p(6, y0, 1), p(-6, y0, 1), p(-6, y1, 1), p(6, y1, 1), [0, 0, -1], q(0, 0, 12, 11), k, white);
    b.quad(p(6, y0, 2), p(6, y0, 1), p(6, y1, 1), p(6, y1, 2), [1, 0, 0], q(11, 0, 12, 11), f, white);
    b.quad(p(-6, y0, 1), p(-6, y0, 2), p(-6, y1, 2), p(-6, y1, 1), [-1, 0, 0], q(0, 0, 1, 11), f, white);
  }
  b.quad(p(-6, 11, 2), p(6, 11, 2), p(6, 11, 1), p(-6, 11, 1), [0, 1, 0], q(0, 0, 12, 1), T('front_top'), white);
  b.quad(p(-6, -11, 1), p(6, -11, 1), p(6, -11, 2), p(-6, -11, 2), [0, -1, 0], q(0, 10, 12, 11), T('front_bottom'), white);
  const g = T('back_top');
  b.quad(p(-1, 3, 1), p(1, 3, 1), p(1, 3, -5), p(-1, 3, -5), [0, 1, 0], q(12, 0, 14, 6), g, white);
  b.quad(p(-1, -3, -5), p(1, -3, -5), p(1, -3, 1), p(-1, -3, 1), [0, -1, 0], q(12, 0, 14, 6), g, white);
  b.quad(p(1, -3, -5), p(-1, -3, -5), p(-1, 3, -5), p(1, 3, -5), [0, 0, -1], q(12, 0, 14, 6), g, white);
  b.quad(p(1, -3, 1), p(1, -3, -5), p(1, 3, -5), p(1, 3, 1), [1, 0, 0], q(12, 0, 16, 6), g, white);
  b.quad(p(-1, -3, -5), p(-1, -3, 1), p(-1, 3, 1), p(-1, 3, -5), [-1, 0, 0], q(12, 0, 16, 6), g, white);
  return b.build();
}

/** A length of fence, as it lies in the hand (vanilla fence_inventory): two posts and four rail ends. */
function fenceModel(def: BlockDef): THREE.BufferGeometry {
  const b = new Builder(), T = FACE_TILES[def.id * 6], white = [1, 1, 1];
  for (const [x0, y0, z0, x1, y1, z1] of [[6, 0, 0, 10, 16, 4], [6, 0, 12, 10, 16, 16], [7, 12, 4, 9, 15, 12], [7, 5, 4, 9, 8, 12], [7, 12, -2, 9, 15, 0], [7, 5, -2, 9, 8, 0], [7, 12, 16, 9, 15, 18], [7, 5, 16, 9, 8, 18]]) {
    const p = (x: number, y: number, z: number) => [x / 16 - 0.5, y / 16 - 0.5, z / 16 - 0.5], c = (v: number) => Math.max(0, Math.min(16, v));
    const q = (u0: number, v0: number, u1: number, v1: number) => [[c(u0) / 16, c(v1) / 16], [c(u1) / 16, c(v1) / 16], [c(u1) / 16, c(v0) / 16], [c(u0) / 16, c(v0) / 16]];
    const flat = q(x0, z0, x1, z1), sx = q(x0, 16 - y1, x1, 16 - y0), sz = q(z0, 16 - y1, z1, 16 - y0);
    b.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), [0, 1, 0], flat, T, white);
    b.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), [0, -1, 0], flat, T, white);
    b.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1], sx, T, white);
    b.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), [0, 0, -1], sx, T, white);
    b.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), [1, 0, 0], sz, T, white);
    b.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), [-1, 0, 0], sz, T, white);
  }
  return b.build();
}

/** A block as a little cube, or its bottom `high` pixels (a carpet lies flat). */
function cubeModel(def: BlockDef, high = 16): THREE.BufferGeometry {
  const b = new Builder();
  const t = tintColor(def);
  const L = (face: number) => FACE_TILES[def.id * 6 + face];
  const h = 0.5, turned = (face: number, at: number[][]) => { const q = FACE_ROT[def.id * 6 + face]; return q ? at.map((_, c) => at[(c - q) & 3]) : at; };
  // UVs are in image space: (0,0) is the top-left texel.
  const full = [[0, 1], [1, 1], [1, 0], [0, 0]], v0 = 1 - high / 16, uv = [[0, 1], [1, 1], [1, v0], [0, v0]], T = high / 16 - h;
  b.quad([-h, T, h], [h, T, h], [h, T, -h], [-h, T, -h], [0, 1, 0], turned(FACE_UP, full), L(FACE_UP), t);
  b.quad([-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h], [0, -1, 0], turned(FACE_DOWN, full), L(FACE_DOWN), t);
  b.quad([-h, -h, h], [h, -h, h], [h, T, h], [-h, T, h], [0, 0, 1], turned(FACE_SOUTH, uv), L(FACE_SOUTH), t);
  b.quad([h, -h, -h], [-h, -h, -h], [-h, T, -h], [h, T, -h], [0, 0, -1], turned(FACE_NORTH, uv), L(FACE_NORTH), t);
  b.quad([h, -h, h], [h, -h, -h], [h, T, -h], [h, T, h], [1, 0, 0], turned(FACE_EAST, uv), L(FACE_EAST), t);
  b.quad([-h, -h, -h], [-h, -h, h], [-h, T, h], [-h, T, -h], [-1, 0, 0], turned(FACE_WEST, uv), L(FACE_WEST), t);
  return b.build();
}

/**
 * A sprite extruded one texel deep: front and back faces plus a 1-texel side
 * face wherever an opaque pixel borders a transparent one.
 */
function spriteModel(tile: string, tint: [number, number, number]): THREE.BufferGeometry {
  const px = tilePixels().get(tile);
  const layer = tileIndex(tile);
  const S = TILE_SIZE;
  const b = new Builder();
  const d = 0.5 / S; // half depth: one texel thick overall
  const h = 0.5;
  b.quad([-h, -h, d], [h, -h, d], [h, h, d], [-h, h, d], [0, 0, 1], [[0, 1], [1, 1], [1, 0], [0, 0]], layer, tint);
  b.quad([h, -h, -d], [-h, -h, -d], [-h, h, -d], [h, h, -d], [0, 0, -1], [[1, 1], [0, 1], [0, 0], [1, 0]], layer, tint);
  if (px) {
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && px[(y * S + x) * 4 + 3] >= 77;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (!solid(x, y)) continue;
      // Texel centre UV so the whole side face takes this pixel's colour.
      const u = (x + 0.5) / S, v = (y + 0.5) / S;
      const uvs = [[u, v], [u, v], [u, v], [u, v]];
      const x0 = -h + x / S, x1 = x0 + 1 / S;
      const y1 = h - y / S, y0 = y1 - 1 / S; // texture rows go down, model y goes up
      if (!solid(x, y - 1)) b.quad([x0, y1, d], [x1, y1, d], [x1, y1, -d], [x0, y1, -d], [0, 1, 0], uvs, layer, tint);
      if (!solid(x, y + 1)) b.quad([x0, y0, -d], [x1, y0, -d], [x1, y0, d], [x0, y0, d], [0, -1, 0], uvs, layer, tint);
      if (!solid(x - 1, y)) b.quad([x0, y0, -d], [x0, y0, d], [x0, y1, d], [x0, y1, -d], [-1, 0, 0], uvs, layer, tint);
      if (!solid(x + 1, y)) b.quad([x1, y0, d], [x1, y0, -d], [x1, y1, -d], [x1, y1, d], [1, 0, 0], uvs, layer, tint);
    }
  }
  return b.build();
}

/**
 * A spear for the hand, lying along the rising diagonal like the other
 * tools: a straight slim shaft, a binding, and a long leaf-shaped blade with
 * a ridge down its middle that runs out to a point. (A sprite's staircase
 * of pixels is all shaft when it points away from the eye.)
 */
function spearModel(tile: string): THREE.BufferGeometry {
  const b = new Builder(), layer = tileIndex(tile), r = Math.SQRT1_2, P = Math.SQRT2 / 28, white = [1, 1, 1];
  // `l` along the spear from its butt, `c` across it, both in pixels of a 28th of its length.
  const at = (l: number, c: number, z: number) => [-0.5 + (l * r - c * r) * P, -0.5 + (l * r + c * r) * P, z * P];
  const box = (l0: number, l1: number, half: number, deep: number, col: number, row: number, shift = 0) => {
    const u = (col + 0.5) / 16, v = (row + 0.5) / 16, uv = [[u, v], [u, v], [u, v], [u, v]], c0 = shift - half, c1 = shift + half;
    b.quad(at(l0, c0, deep), at(l1, c0, deep), at(l1, c1, deep), at(l0, c1, deep), [0, 0, 1], uv, layer, white);
    b.quad(at(l0, c1, -deep), at(l1, c1, -deep), at(l1, c0, -deep), at(l0, c0, -deep), [0, 0, -1], uv, layer, white);
    b.quad(at(l0, c1, deep), at(l1, c1, deep), at(l1, c1, -deep), at(l0, c1, -deep), [-r, r, 0], uv, layer, white);
    b.quad(at(l0, c0, -deep), at(l1, c0, -deep), at(l1, c0, deep), at(l0, c0, deep), [r, -r, 0], uv, layer, white);
    b.quad(at(l1, c0, deep), at(l1, c0, -deep), at(l1, c1, -deep), at(l1, c1, deep), [r, r, 0], uv, layer, white);
    b.quad(at(l0, c0, -deep), at(l0, c0, deep), at(l0, c1, deep), at(l0, c1, -deep), [-r, -r, 0], uv, layer, white);
  };
  for (let i = 0; i < 16; i++) box(i, i + 1, 0.42, 0.42, i % 16, 0);
  for (let i = 0; i < 3; i++) box(15.5 + i * 0.7, 16.2 + i * 0.7, 0.66, 0.66, 5 + (i & 1), 1);
  // Socket, then the blade row by row: a thin edge on both sides of a thicker ridge.
  box(17.6, 18.7, 0.9, 0.7, 0, 1);
  const rows = [1.25, 1.85, 2.1, 2.05, 1.95, 1.8, 1.65, 1.5, 1.3, 1.1, 0.9, 0.7, 0.45, 0.22];
  rows.forEach((w, i) => {
    const l = 18.7 + i;
    if (w > 0.7) for (const s of [-1, 1]) {
      box(l, l + 1, 0.3, 0.2, s > 0 ? 4 : 1, 1, s * (w - 0.3));
      if (w > 1.2) box(l, l + 1, (w - 1.1) / 2, 0.34, s > 0 ? 3 : 2, 1, s * (0.5 + (w - 1.1) / 2));
    }
    box(l, l + 1, w > 0.7 ? 0.5 : w, i > 11 ? 0.3 : 0.56, i > 11 ? 4 : i > 8 ? 2 : 1, 1);
  });
  return b.build();
}

/**
 * A trident as it is held and thrown (vanilla TridentModel): a shaft of 25
 * pixels, a crosspiece and three points, upright, with its middle point four
 * pixels above the spot everything else is measured from.
 */
function tridentModel(tile: string): THREE.BufferGeometry {
  const b = new Builder(), layer = tileIndex(tile), white = [1, 1, 1];
  const p = (x: number, y: number, z: number) => [x / 16 - 0.5, y / 16 - 0.5, z / 16 - 0.5];
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, row: number, ends = true) => {
    const u = (col + 0.5) / 16, v = (row + 0.5) / 16, uv = [[u, v], [u, v], [u, v], [u, v]];
    b.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1], uv, layer, white);
    b.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), [0, 0, -1], uv, layer, white);
    b.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), [1, 0, 0], uv, layer, white);
    b.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), [-1, 0, 0], uv, layer, white);
    if (!ends) return;
    b.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), [0, 1, 0], uv, layer, white);
    b.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), [0, -1, 0], uv, layer, white);
  };
  // The shaft, a pixel at a time, with a cord wound round where the fist goes, and a butt.
  for (let i = 0; i < 25; i++) { const grip = i >= 6 && i < 12; box(-0.5, -3 - i, -0.5, 0.5, -2 - i, 0.5, grip ? 5 + (i & 1) : i === 24 ? 0 : i % 16, grip || i === 24 ? 1 : 0, i === 0 || i === 24); }
  // The crosspiece, darker below.
  box(-1.5, -1, -0.5, 1.5, 0, 0.5, 2, 1);
  box(-1.5, -2, -0.5, 1.5, -1, 0.5, 1, 1);
  // The points: dark at the root, bright at the tip, each with a barb.
  for (const [x, low, high] of [[-2.5, -1, 3], [-0.5, 0, 4], [1.5, -1, 3]]) for (let y = low; y < high; y++) { const k = y - low; box(x, y, -0.5, x + 1, y + 1, 0.5, k < 3 ? k + 1 : 4, 1, k === 0 || k === 3); }
  return b.build();
}

/** A spyglass: a thin tube in a thick one, a gold ring where they meet and a crystal at the far end (the boxes are vanilla's spyglass_in_hand). */
function spyglassModel(tile: string): THREE.BufferGeometry {
  const b = new Builder(), layer = tileIndex(tile), white = [1, 1, 1];
  const p = (x: number, y: number, z: number) => [x / 16 - 0.5, y / 16 - 0.5, z / 16 - 0.5];
  /** Four sides lit from the left, out of row `row` of the picture's four, and its ends. */
  const tube = (r: number, y0: number, y1: number, row: number, top: number | null = null, bottom: number | null = null) => {
    const a = 8 - r, c = 8 + r, at = (n: number) => { const v0 = n * 4 / 16 + 0.02, v1 = n * 4 / 16 + 0.23; return [[0, v1], [0.25, v1], [0.25, v0], [0, v0]]; }, uv = at(row);
    b.quad(p(a, y0, c), p(c, y0, c), p(c, y1, c), p(a, y1, c), [0, 0, 1], uv, layer, white);
    b.quad(p(c, y0, a), p(a, y0, a), p(a, y1, a), p(c, y1, a), [0, 0, -1], uv, layer, white);
    b.quad(p(c, y0, c), p(c, y0, a), p(c, y1, a), p(c, y1, c), [1, 0, 0], uv, layer, white);
    b.quad(p(a, y0, a), p(a, y0, c), p(a, y1, c), p(a, y1, a), [-1, 0, 0], uv, layer, white);
    if (top !== null) b.quad(p(a, y1, c), p(c, y1, c), p(c, y1, a), p(a, y1, a), [0, 1, 0], at(top), layer, white);
    if (bottom !== null) b.quad(p(a, y0, a), p(c, y0, a), p(c, y0, c), p(a, y0, c), [0, -1, 0], at(bottom), layer, white);
  };
  tube(1, 8.5, 12.7, 0, null);
  tube(1.12, 12.7, 13.5, 2, 1);
  tube(1.1, 3.2, 7.8, 1);
  tube(1.24, 7.8, 8.6, 2, 2, 2);
  tube(1.24, 2.4, 3.2, 2, 2, 3);
  return b.build();
}

/** A flat sprite model of a texture tile by name (bow pulling stages). */
export function iconModel(tile: string): ItemModel {
  const key = `icon:${tile}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const model = { geometry: tile === 'trident_held' ? tridentModel(tile) : tile === 'spyglass_held' ? spyglassModel(tile) : tile.endsWith('_spear_held') ? spearModel(tile) : spriteModel(tile, [1, 1, 1]), cube: false };
  cache.set(key, model);
  return model;
}

/** A block as it stands in the world, a block wide about its middle. */
export function blockModel(id: number): ItemModel {
  const key = `block:${id}`, hit = cache.get(key);
  if (hit) return hit;
  const def = BLOCKS[id];
  const model = { geometry: def.renderType === 'chest' ? chestModel(chestTiles(CHEST_STATE[def.id]!)) : ['boxes', 'stairs', 'wall'].includes(def.renderType) ? boxesModel(def.id) : def.renderType === 'fence' ? fenceModel(def) : def.renderType === 'carpet' ? cubeModel(def, 1) : cubeModel(def), cube: true };
  cache.set(key, model);
  return model;
}

export function itemModel(itemId: string): ItemModel {
  const hit = cache.get(itemId);
  if (hit) return hit;
  const item = getItem(itemId);
  let model: ItemModel;
  if (item && item.block !== null) {
    const def = BLOCKS[item.block];
    const flat = flatIcon(item);
    if (flat) {
      model = { geometry: spriteModel(flat, iconTinted(item, flat) ? tintColor(def) : [1, 1, 1]), cube: false };
    } else {
      // (vanilla button_inventory: one that nobody has pressed, in the middle of its block.)
      model = def.name.endsWith('_button') ? { geometry: boxesModel(def.id, [5, 6, 6, 11, 10, 10]), cube: true } : blockModel(def.id);
    }
  } else if (item?.use === 'block') {
    const geometry = shieldModel();
    model = { geometry, cube: false, ground: geometry.clone().translate(0.5, 0.5, 0.4).scale(0.62, 0.62, 0.62) };
  } else if (item?.icon) {
    model = { geometry: spriteModel(item.icon, [1, 1, 1]), cube: false };
  } else {
    model = { geometry: cubeModel(BLOCKS[1]), cube: true };
  }
  if (item && item.block !== null && model.cube && (BLOCKS[item.block].renderType === 'carpet' || itemId.endsWith('_pressure_plate'))) model = { ...model, thin: true };
  cache.set(itemId, model);
  return model;
}

const VERT = /* glsl */ `
in vec3 uvl;
in vec3 tint;
#ifdef INSTANCED_LIGHT
in vec2 iLight;
out vec2 vLight;
out float vShine;
#endif
out vec3 vUv;
out vec3 vTint;
out float vShade;
out float vFogDepth;
void main() {
#ifdef USE_INSTANCING
  mat4 model = modelMatrix * instanceMatrix;
#else
  mat4 model = modelMatrix;
#endif
#ifdef INSTANCED_LIGHT
  // (An enchanted one's sky light is two higher, that of lit TNT as it flashes four.)
  vShine = floor(iLight.x * 0.5);
  vLight = vec2(iLight.x - 2.0 * vShine, iLight.y);
#endif
  vec4 mv = viewMatrix * model * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = uvl;
  vTint = tint;
  // Vanilla entity lighting: two fixed lights from above plus ambient.
  vec3 n = normalize(mat3(model) * normal);
  vec3 l0 = normalize(vec3(0.2, 1.0, -0.7));
  vec3 l1 = normalize(vec3(-0.2, 1.0, 0.7));
  vShade = min(1.0, 0.4 + 0.6 * (max(dot(n, l0), 0.0) + max(dot(n, l1), 0.0)));
#ifdef IN_HAND
  // What one holds oneself is seen from its dark side, from most ways one can look: it keeps more of its own colour there, so iron is not taken for stone.
  vShade = mix(vShade, 1.0, 0.5);
#endif
#ifdef FLAT_SHADE
  // A camera-facing sprite (thrown items): lit like an icon, its face is never turned from the light.
  vShade = n.y < -0.5 ? 0.5 : 1.0;
#endif
  vFogDepth = length(mv.xyz);
}`;

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
${ATLAS_GLSL}
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uDaylight;
uniform float uGamma;
uniform vec2 uLight;
uniform float uFog;
uniform vec3 uFlash;
uniform float uShine;
${FOIL_GLSL}
#ifdef INSTANCED_LIGHT
in vec2 vLight;
in float vShine;
#endif
in vec3 vUv;
in vec3 vTint;
in float vShade;
in float vFogDepth;
layout(location = 0) out highp vec4 outColor;
void main() {
  vec4 c = atlasTexture(uAtlas, vUv);
  if (c.a < 0.3) discard;
  if (c.a < 0.9) c.rgb *= vTint;
#ifdef INSTANCED_LIGHT
  vec2 l = vec2(vLight.x * uDaylight, vLight.y);
#else
  vec2 l = vec2(uLight.x * uDaylight, uLight.y);
#endif
  vec2 b = l / (4.0 - 3.0 * l);
  ${GAMMA_GLSL}
  vec3 lightCol = max(vec3(b.x), vec3(b.y) * vec3(1.0, 0.93, 0.82));
  vec3 col = c.rgb * vShade * mix(vec3(0.06), vec3(1.0), lightCol) + uFlash;
#ifdef INSTANCED_LIGHT
  if (vShine > 1.5) col = mix(col, mix(vec3(0.06), vec3(1.0), lightCol), 0.75);
  else if (vShine > 0.5) col += foil(vUv.xy, col);
#else
  if (uShine > 0.5) col += foil(vUv.xy, col);
#endif
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth) * uFog;
  outColor = vec4(mix(col, uFogColor, fog), 1.0);
}`;

/**
 * Material for item models. The light (sky, block in 0..1) is either the
 * `uLight` uniform, set per object just before it is drawn, or, with
 * `instanced`, a per-instance `iLight` attribute (dropped items are drawn as
 * one InstancedMesh per item type). `uFog` is 0 for the first-person hand.
 * `flat` lights every face fully (camera-facing sprites such as thrown eggs).
 */
export function createItemMaterial(shared: ChunkUniforms, fog = true, instanced = false, flat = false): THREE.ShaderMaterial {
  const defines: Record<string, string> = {};
  if (instanced) defines.INSTANCED_LIGHT = '';
  if (flat) defines.FLAT_SHADE = '';
  if (!fog) defines.IN_HAND = '';
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines,
    uniforms: {
      uAtlas: shared.uAtlas, uAtlasPack: shared.uAtlasPack, uFogColor: shared.uFogColor, uFogNear: shared.uFogNear, uFogFar: shared.uFogFar,
      uDaylight: shared.uDaylight, uGamma: shared.uGamma,
      uLight: { value: new THREE.Vector2(1, 0) }, uFog: { value: fog ? 1 : 0 }, uFlash: { value: new THREE.Vector3() }, uShine: { value: 0 }, uFoil: FOIL_TIME,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
}

/** Set an item mesh's light, and whether it shimmers, just before drawing it (the material is shared). */
export function lightPerObject(mesh: THREE.Object3D, light: () => [number, number], shines: () => boolean = () => false): void {
  mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
    const m = material as THREE.ShaderMaterial;
    const [sky, block] = light();
    const u = m.uniforms.uLight.value as THREE.Vector2;
    const shine = shines() ? 1 : 0;
    if (u.x !== sky || u.y !== block || m.uniforms.uShine.value !== shine) { u.set(sky, block); m.uniforms.uShine.value = shine; m.uniformsNeedUpdate = true; }
  };
}

/** Free cached geometry (closing a world keeps models; they are small). */
export function disposeItemModels(): void {
  for (const m of cache.values()) { m.geometry.dispose(); m.ground?.dispose(); }
  cache.clear();
}
