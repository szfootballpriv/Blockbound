import * as THREE from 'three';

/**
 * Box models for mobs. A model is a tree of parts (bones), each with a
 * pivot and boxes ("cubes") measured in pixels (1/16 block), y up, the mob
 * facing -Z. Geometry is built once per model with a bone index on every
 * vertex; the shader poses it from a small uniform array of bone matrices,
 * so a whole mob is one draw call.
 *
 * Textures are painted procedurally: every cube face gets its own region in
 * the model's texture (packed automatically, one texel per model pixel), and
 * the model's painter colours each face texel by part, cube and face. Faces
 * are painted as seen from outside, upright: on the front face, u runs from
 * the mob's right to its left.
 */
export type Face = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
export const FACES: Face[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];

export type RGB = [number, number, number];
/** A colour with alpha: below 255 marks a glowing texel (drawn unlit, like vanilla eye layers). */
export type RGBA = [number, number, number, number];
/** Alpha that marks a glowing texel. */
export const GLOW = 160;

export interface CubeDef {
  /** Minimum corner and size in pixels, in model space. */
  from: [number, number, number];
  size: [number, number, number];
  /** Grow the box by this many pixels on every side without changing its texture (vanilla CubeDeformation). */
  inflate?: number;
  /** How finely it is painted, when not one texel to the pixel. */
  texels?: [number, number, number];
  /** Wool: tinted by the sheep's colour and hidden when sheared. */
  wool?: boolean;
  /** Part of an item baked into the model (the skeleton's bow): hidden while the mob holds something else. */
  held?: boolean;
  /** Faces to leave out (hidden inside the body). */
  skip?: Face[];
}

export interface PartDef {
  name: string;
  parent?: string;
  /** Rotation point in model space (pixels). */
  pivot: [number, number, number];
  /** Rest rotation in degrees (x, y, z; applied Z, then Y, then X like vanilla). */
  rest?: [number, number, number];
  /** Rotation order (three.js Euler order; default 'ZYX' like vanilla). 'YZX' turns a limb about Y after lifting it. */
  order?: 'ZYX' | 'YZX';
  cubes: CubeDef[];
}

/**
 * Colour of one texel of a cube face, or null for transparent. `p` is the
 * texel's centre in model space (pixels), so patterns can run seamlessly
 * across faces and parts.
 */
export type Painter = (part: string, cube: number, face: Face, u: number, v: number, w: number, h: number, p: [number, number, number]) => RGB | RGBA | null;

export interface ModelDef {
  parts: PartDef[];
  paint: Painter;
}

export interface BuiltModel {
  geometry: THREE.BufferGeometry;
  texture: THREE.DataTexture;
  parts: PartDef[];
  index: Map<string, number>;
  /** Parent index per part (-1 for roots). */
  parents: number[];
  /** Model height in blocks (for shadows and picking sanity). */
  height: number;
}

/** Dimensions of a face's texture region (texels) for a cube of size (w, h, d). */
function faceSize(face: Face, [w, h, d]: [number, number, number]): [number, number] {
  switch (face) {
    case 'front': case 'back': return [w, h];
    case 'left': case 'right': return [d, h];
    default: return [w, d];
  }
}

/**
 * Corners of a face seen from outside: top-left, the step along u (right)
 * and along v (down), and the normal. "right" is the mob's right side (+X).
 */
function faceFrame(face: Face, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): { o: number[]; u: number[]; v: number[]; n: number[] } {
  switch (face) {
    case 'front': return { o: [x1, y1, z0], u: [x0 - x1, 0, 0], v: [0, y0 - y1, 0], n: [0, 0, -1] };
    case 'back': return { o: [x0, y1, z1], u: [x1 - x0, 0, 0], v: [0, y0 - y1, 0], n: [0, 0, 1] };
    case 'right': return { o: [x1, y1, z1], u: [0, 0, z0 - z1], v: [0, y0 - y1, 0], n: [1, 0, 0] };
    case 'left': return { o: [x0, y1, z0], u: [0, 0, z1 - z0], v: [0, y0 - y1, 0], n: [-1, 0, 0] };
    case 'top': return { o: [x1, y1, z1], u: [x0 - x1, 0, 0], v: [0, 0, z0 - z1], n: [0, 1, 0] };
    case 'bottom': return { o: [x1, y0, z0], u: [x0 - x1, 0, 0], v: [0, 0, z1 - z0], n: [0, -1, 0] };
  }
}

/** Build a model's geometry and paint its texture. */
export function buildModel(def: ModelDef): BuiltModel {
  // 1. Pack every face region with a shelf packer (1 texel gutter).
  const regions: { part: number; cube: number; face: Face; w: number; h: number; x: number; y: number }[] = [];
  def.parts.forEach((p, pi) => p.cubes.forEach((c, ci) => {
    for (const f of FACES) {
      if (c.skip?.includes(f)) continue;
      const [w, h] = faceSize(f, c.texels ?? c.size);
      if (w > 0 && h > 0) regions.push({ part: pi, cube: ci, face: f, w: Math.ceil(w), h: Math.ceil(h), x: 0, y: 0 });
    }
  }));
  const order = [...regions].sort((a, b) => b.h - a.h);
  let size = 64;
  for (;;) {
    let x = 0, y = 0, row = 0, ok = true;
    for (const r of order) {
      if (x + r.w > size) { x = 0; y += row + 1; row = 0; }
      if (y + r.h > size) { ok = false; break; }
      r.x = x; r.y = y;
      x += r.w + 1;
      row = Math.max(row, r.h);
    }
    if (ok) break;
    size *= 2;
  }
  // 2. Paint.
  const data = new Uint8Array(size * size * 4);
  for (const r of regions) {
    const part = def.parts[r.part];
    const cube = part.cubes[r.cube];
    const [cx1, cy1, cz1] = [cube.from[0] + cube.size[0], cube.from[1] + cube.size[1], cube.from[2] + cube.size[2]];
    const fr = faceFrame(r.face, cube.from[0], cube.from[1], cube.from[2], cx1, cy1, cz1);
    const [fw, fh] = faceSize(r.face, cube.texels ?? cube.size);
    for (let v = 0; v < r.h; v++) for (let u = 0; u < r.w; u++) {
      const a = (u + 0.5) / fw, b = (v + 0.5) / fh;
      const at: [number, number, number] = [fr.o[0] + fr.u[0] * a + fr.v[0] * b, fr.o[1] + fr.u[1] * a + fr.v[1] * b, fr.o[2] + fr.u[2] * a + fr.v[2] * b];
      const c = def.paint(part.name, r.cube, r.face, u, v, r.w, r.h, at);
      if (!c) continue;
      // Stored bottom-up for WebGL (row 0 is the image's last row).
      const i = ((size - 1 - (r.y + v)) * size + r.x + u) * 4;
      data[i] = Math.max(0, Math.min(255, c[0]));
      data[i + 1] = Math.max(0, Math.min(255, c[1]));
      data[i + 2] = Math.max(0, Math.min(255, c[2]));
      data[i + 3] = c.length > 3 ? (c as RGBA)[3] : 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  // 3. Geometry.
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], bone: number[] = [], wool: number[] = [], idx: number[] = [];
  let top = 0;
  for (const r of regions) {
    const part = def.parts[r.part];
    const c = part.cubes[r.cube];
    const g = c.inflate ?? 0;
    const [x0, y0, z0] = [c.from[0] - g, c.from[1] - g, c.from[2] - g];
    const [x1, y1, z1] = [c.from[0] + c.size[0] + g, c.from[1] + c.size[1] + g, c.from[2] + c.size[2] + g];
    top = Math.max(top, y1);
    const { o, u, v, n } = faceFrame(r.face, x0, y0, z0, x1, y1, z1);
    const [fw, fh] = faceSize(r.face, c.texels ?? c.size);
    const base = pos.length / 3;
    const corners: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const [a, b] of corners) {
      pos.push((o[0] + u[0] * a + v[0] * b) / 16, (o[1] + u[1] * a + v[1] * b) / 16, (o[2] + u[2] * a + v[2] * b) / 16);
      nrm.push(n[0], n[1], n[2]);
      // Texture coordinates of the region (v flipped: the texture is stored bottom-up).
      uv.push((r.x + a * fw) / size, 1 - (r.y + b * fh) / size);
      bone.push(r.part);
      wool.push(c.wool ? 1 : c.held ? 2 : 0);
    }
    // Corners go top-left, top-right, bottom-right, bottom-left seen from outside: clockwise on screen,
    // so the triangles are wound (0, 2, 1) (0, 3, 2) to face outwards counter-clockwise.
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('bone', new THREE.Float32BufferAttribute(bone, 1));
  geometry.setAttribute('wool', new THREE.Float32BufferAttribute(wool, 1));
  geometry.setIndex(idx);
  geometry.computeBoundingSphere();
  const index = new Map(def.parts.map((p, i) => [p.name, i]));
  const parents = def.parts.map((p) => (p.parent ? index.get(p.parent)! : -1));
  return { geometry, texture, parts: def.parts, index, parents, height: top / 16 };
}

/** Bone rotations and offsets for one frame (radians and pixels), by part name. */
export interface PoseEntry { rx: number; ry: number; rz: number; ox: number; oy: number; oz: number; scale: number }

export class Pose {
  readonly entries: PoseEntry[];
  /** Scratch world matrices, one per part (reused every frame). */
  readonly world: THREE.Matrix4[];
  constructor(readonly model: BuiltModel) {
    this.entries = model.parts.map(() => ({ rx: 0, ry: 0, rz: 0, ox: 0, oy: 0, oz: 0, scale: 1 }));
    this.world = model.parts.map(() => new THREE.Matrix4());
  }
  reset(): void {
    for (const e of this.entries) { e.rx = e.ry = e.rz = e.ox = e.oy = e.oz = 0; e.scale = 1; }
  }
  get(name: string): PoseEntry {
    const i = this.model.index.get(name);
    if (i === undefined) throw new Error(`No part ${name}`);
    return this.entries[i];
  }
  has(name: string): boolean {
    return this.model.index.has(name);
  }
}

const _m = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _e = new THREE.Euler(0, 0, 0, 'ZYX');
const DEG = Math.PI / 180;

/** Write the bone matrices for a pose into `out` (16 floats per part, in blocks). */
export function poseMatrices(pose: Pose, out: Float32Array): void {
  const { parts, parents } = pose.model;
  const world = pose.world;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i], e = pose.entries[i];
    const rest = p.rest ?? [0, 0, 0];
    const px = (p.pivot[0] + e.ox) / 16, py = (p.pivot[1] + e.oy) / 16, pz = (p.pivot[2] + e.oz) / 16;
    _e.set(rest[0] * DEG + e.rx, rest[1] * DEG + e.ry, rest[2] * DEG + e.rz, p.order ?? 'ZYX');
    const w = world[i];
    if (parents[i] >= 0) w.copy(world[parents[i]]); else w.identity();
    w.multiply(_m.makeTranslation(px, py, pz));
    w.multiply(_r.makeRotationFromEuler(_e));
    if (e.scale !== 1) w.multiply(_m.makeScale(e.scale, e.scale, e.scale));
    w.multiply(_m.makeTranslation(-p.pivot[0] / 16, -p.pivot[1] / 16, -p.pivot[2] / 16));
    w.toArray(out, i * 16);
  }
}
